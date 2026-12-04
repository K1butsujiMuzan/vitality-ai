import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import type { Channel, ConsumeMessage, Replies } from 'amqplib';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import { assertAnalysisTopology } from '@rabbitmq/analysis-topology.js';
import { PrismaService } from '@database/prisma.service.js';
import { AiTaskAnalysisResult } from '@common/index.js';
import { z } from 'zod';
import { documentInputSchema } from '@common/schemas/analysis/document.schema.js';
import { DocumentStorage } from '@documents/document-storage.js';
import {
  DocumentReadError,
  extractDocument,
} from '@documents/document-extractor.js';
import { AiDocumentAnalysisService } from './ai/ai-document-analysis.service.js';
import { DraftGenerationService } from '@domain/assistant/draft-generation.service.js';
import {
  renderExchange,
  renderMessage,
  renderRoutingKey,
} from '@domain/assistant/render-outbox.js';

const taskMessage = z.object({ taskId: z.uuid() });

@Injectable()
export class AiAnalysisWorkerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly analysisQueueName = 'vitality-ai.analysis-task';
  private consumer?: Replies.Consume;
  private consumerChannel?: Channel;
  private readonly renders = new Map<AbortController, Promise<void>>();
  private stopping = false;

  private readonly logger = new Logger(AiAnalysisWorkerService.name);

  constructor(
    private readonly rabbitmq: RabbitmqService,
    private readonly prisma: PrismaService,
    private readonly storage: DocumentStorage,
    private readonly documentAnalysis: AiDocumentAnalysisService,
    private readonly drafts: DraftGenerationService,
  ) {
    this.rabbitmq.registerConsumerRecoveryHandler(() => this.setupConsumer());
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.setupConsumer();
  }

  private async setupConsumer(): Promise<void> {
    if (this.stopping) return;
    const channel = this.rabbitmq.getChannelOrThrow();
    await assertAnalysisTopology(channel);
    await channel.prefetch(1);
    await channel.bindQueue(
      this.analysisQueueName,
      renderExchange,
      renderRoutingKey,
    );
    this.consumerChannel = channel;

    this.consumer = await channel.consume(this.analysisQueueName, (msg) => {
      if (!msg) {
        this.consumer = undefined;
        this.logger.warn('RabbitMQ consumer was cancelled');
        return;
      }
      if (msg.fields.routingKey === renderRoutingKey) {
        if (this.stopping) {
          channel.nack(msg, false, true);
          return;
        }
        const controller = new AbortController();
        const work = this.processRender(msg, channel, controller).finally(() =>
          this.renders.delete(controller),
        );
        this.renders.set(controller, work);
        return;
      }

      void this.messageProcessing(msg, channel).catch((error) => {
        this.logger.error('Unhandled message processing error', error);
      });
    });

    this.logger.log('RabbitMQ consumer registered successfully');
  }

  isRenderReady() {
    try {
      return (
        !this.stopping &&
        Boolean(this.consumer) &&
        this.consumerChannel === this.rabbitmq.getChannelOrThrow()
      );
    } catch {
      return false;
    }
  }

  private async processRender(
    msg: ConsumeMessage,
    channel: Channel,
    controller: AbortController,
  ) {
    let heartbeat: Promise<void> | undefined;
    try {
      let payload: unknown;
      try {
        payload = JSON.parse(msg.content.toString('utf8'));
      } catch {
        payload = null;
      }
      const parsed = renderMessage.safeParse(payload);
      if (!parsed.success) {
        channel.nack(msg, false, false);
        return;
      }
      await this.drafts.consume(parsed.data, controller.signal, (id, fence) => {
        heartbeat = this.heartbeat(id, fence, controller);
      });
      if (!this.stopping) channel.ack(msg);
    } catch {
      this.logger.warn({ event: 'draft.consumer.interrupted' });
      // DB errors before claim are recovered from the broker; throttle immediate requeues.
      if (!controller.signal.aborted) {
        await this.delay(2000, controller.signal);
        try {
          if (!controller.signal.aborted) channel.nack(msg, false, true);
        } catch {
          /* channel already closed */
        }
      }
    } finally {
      controller.abort();
      await heartbeat;
    }
  }

  delay(ms: number, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);

      const onAbort = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        resolve();
      };

      signal.addEventListener('abort', onAbort);
    });
  }

  async heartbeat(taskId: string, token: number, controller: AbortController) {
    let recoveryStartedAt: number | null = null;
    while (!controller.signal.aborted) {
      try {
        const result = await this.renewLease(taskId, token, controller);
        if (result) {
          recoveryStartedAt = null;
        } else {
          this.logger.warn(
            `Task lease lost. Task ID: ${taskId}. Aborting processing.`,
          );

          controller.abort(new Error('LEASE_LOST'));
        }
      } catch (error) {
        this.logger.error(
          `Failed to renew task lease. Task ID: ${taskId}.`,
          error,
        );
        if (controller.signal.aborted) {
          return;
        }
        if (recoveryStartedAt === null) {
          recoveryStartedAt = Date.now();
        }
        if (Date.now() - recoveryStartedAt >= 120_000) {
          controller.abort(new Error('OWNERSHIP_UNCONFIRMED'));
        }
      }

      await this.delay(10_000, controller.signal);
    }
  }

  async renewLease(taskId: string, token: number, controller: AbortController) {
    controller.signal.throwIfAborted();
    try {
      const result = await this.prisma.renewLease(taskId, token);
      return result;
    } catch (e) {
      this.logger.error('Updating lease error', e);
      throw e;
    }
  }

  async processTask(
    taskId: string,
    token: number,
    signal: AbortSignal,
    attempt = 1,
  ) {
    signal.throwIfAborted();
    const now = new Date();
    const task = await this.prisma.analysisTask.findFirst({
      where: {
        id: taskId,
        fencingToken: token,
        status: 'PROCESSING',
        leaseExpiresAt: { gt: now },
      },
      select: {
        id: true,
        input: true,
        track: true,
      },
    });

    if (!task) {
      throw new Error(`Task ${taskId} not found or ownership has been lost`);
    }

    if (task.track === 'DOCUMENTS') {
      return this.processDocument(taskId, token, signal, attempt, task.input);
    }

    const aiResult: AiTaskAnalysisResult = {
      incidentDetected: true,
      incidentType: 'OPEN_MANHOLE',
      severity: 'MEDIUM',
      confidence: 0.78,
      description: '',
      evidence: [],
      recommendedAction: '',
      requiresHumanReview: false,
    };

    signal.throwIfAborted();

    const dbResult = await this.prisma.saveAnalysisTask(
      taskId,
      token,
      aiResult,
    );

    if (!dbResult.success) {
      throw new Error('Task not saved');
    }

    this.logger.log(`Task ${taskId} completed successfully.`);
    return true;
  }

  private async processDocument(
    taskId: string,
    token: number,
    signal: AbortSignal,
    attempt: number,
    input: unknown,
  ) {
    try {
      const parsed = documentInputSchema.safeParse(input);
      if (!parsed.success)
        throw new DocumentReadError('Invalid document task metadata.');
      if (attempt > 3)
        throw new DocumentReadError('Document analysis attempts exhausted.');
      const { documentKey, fileSize, originalFileName, mimeType, context } =
        parsed.data;
      this.logger.log({
        event: 'document.extraction.started',
        taskId,
        attempt,
      });
      const buffer = await this.storage.get(documentKey, fileSize);
      const document = await extractDocument(
        buffer,
        originalFileName,
        mimeType,
      );
      signal.throwIfAborted();
      this.logger.log({
        event: 'document.extraction.completed',
        taskId,
        format: document.format,
        textBytes: Buffer.byteLength(document.text),
      });
      const result = await this.documentAnalysis.analyze(
        taskId,
        document.text,
        document.format,
        context,
        signal,
      );
      signal.throwIfAborted();
      const saved = await this.prisma.saveAnalysisTask(
        taskId,
        token,
        result,
        'DOCUMENTS',
      );
      if (!saved.success) throw new Error('Task not saved');
      this.logger.log({ event: 'document.analysis.completed', taskId });
      return true;
    } catch (error) {
      signal.throwIfAborted();
      const invalid = error instanceof DocumentReadError;
      const terminal = invalid || attempt >= 3;
      const reason = invalid
        ? error.message
        : 'Document analysis failed. Check worker and provider availability.';
      const recorded = await this.prisma.recordDocumentFailure(
        taskId,
        token,
        reason,
        terminal,
      );
      if (!recorded) throw new Error('Document failure could not be recorded');
      this.logger.warn({
        event: terminal
          ? 'document.analysis.failed'
          : 'document.analysis.retry_scheduled',
        taskId,
        attempt,
      });
      return false;
    }
  }

  async messageProcessing(msg: ConsumeMessage | null, channel: Channel) {
    if (!msg) {
      this.logger.warn('Received empty message. Skipping processing.');
      return;
    }

    let heartbeatPromise: Promise<void> | null = null;
    let controller: AbortController | null = null;
    let processingSucceeded = false;
    let requeue = true;

    try {
      let payload: unknown;
      try {
        payload = JSON.parse(msg.content.toString('utf8'));
      } catch {
        payload = null;
      }
      const message = taskMessage.safeParse(payload);
      if (!message.success) {
        channel.nack(msg, false, false);
        return;
      }

      const claimedTask = await this.prisma.claimTask(message.data.taskId);

      if (!claimedTask.success) {
        const pending = await this.prisma.analysisTask.findFirst({
          where: {
            id: message.data.taskId,
            track: 'DOCUMENTS',
            status: { not: 'SUCCESS' },
          },
          select: { id: true },
        });
        if (pending) channel.nack(msg, false, false);
        else channel.ack(msg);
        return;
      }

      const token = claimedTask.data.fencingToken;
      this.logger.log({
        event: 'analysis.task.claimed',
        taskId: claimedTask.taskId,
        attempt: claimedTask.data.attemptCount,
      });
      controller = new AbortController();
      heartbeatPromise = this.heartbeat(claimedTask.taskId, token, controller);

      processingSucceeded = await this.processTask(
        claimedTask.taskId,
        token,
        controller.signal,
        claimedTask.data.attemptCount,
      );
      requeue = false;
    } catch (error) {
      this.logger.error('Message processing error', error);
    } finally {
      if (controller) {
        controller.abort(new Error('PROCESSING_COMPLETED'));
      }

      if (heartbeatPromise) {
        await heartbeatPromise;
      }
    }

    if (processingSucceeded) {
      try {
        channel.ack(msg);
      } catch (error) {
        this.logger.warn(
          'Failed to acknowledge message. Channel may already be closed.',
          error,
        );
      }
    } else {
      try {
        channel.nack(msg, false, requeue);
      } catch (error) {
        this.logger.warn(
          //TODO: ограниченный ретри потом
          'Failed to reject message. Channel may already be closed.',
          error,
        );
      }
    }
  }

  async onModuleDestroy() {
    this.stopping = true;
    for (const controller of this.renders.keys()) controller.abort();
    await Promise.allSettled(this.renders.values());
    const channel = this.consumerChannel;
    const consumer = this.consumer;

    this.consumer = undefined;
    this.consumerChannel = undefined;

    if (!channel || !consumer) {
      return;
    }

    try {
      await channel.cancel(consumer.consumerTag);
      this.logger.log('RabbitMQ consumer stopped successfully');
    } catch (e) {
      this.logger.error('Failed to stop RabbitMQ consumer.', e);
    }
  }
}
