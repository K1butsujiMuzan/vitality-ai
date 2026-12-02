import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { type ConsumeMessage, Replies } from 'amqplib';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import { PrismaService } from '@database/prisma.service.js';
import { AiTaskAnalysisResult } from '@common/index.js';

@Injectable()
export class AiAnalysisWorkerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly analysisQueueName = 'vitality-ai.analysis-task';
  consumer?: Replies.Consume;

  private readonly logger = new Logger(AiAnalysisWorkerService.name);
  constructor(
    private readonly rabbitmq: RabbitmqService,
    private readonly prisma: PrismaService,
  ) {}

  async onApplicationBootstrap() {
    const channel = this.rabbitmq.getChannelOrThrow();
    await channel.prefetch(1);
    this.consumer = await channel.consume(this.analysisQueueName, (msg) => {
      if (msg) {
        void this.messageProcessing(msg).catch((error) => {
          this.logger.error('Unhandled message processing error', error);
        });
      }
    });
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

  async processTask(taskId: string, token: number, signal: AbortSignal) {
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
      },
    });

    //ai processing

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
  }

  async messageProcessing(msg: ConsumeMessage | null) {
    if (!msg) {
      this.logger.warn('Received empty message. Skipping processing.');
      return;
    }

    const channel = this.rabbitmq.getChannelOrThrow();

    let heartbeatPromise: Promise<void> | null = null;
    let controller: AbortController | null = null;
    let processingSucceeded = false;

    try {
      const content = msg.content.toString('utf8');
      const data = JSON.parse(content);

      const claimedTask = await this.prisma.claimTask(data.taskId);

      if (!claimedTask.success) {
        channel.ack(msg);
        return;
      }

      const token = claimedTask.data.fencingToken;
      controller = new AbortController();
      heartbeatPromise = this.heartbeat(claimedTask.taskId, token, controller);

      await this.processTask(claimedTask.taskId, token, controller.signal);

      processingSucceeded = true;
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
      channel.ack(msg);
    } else {
      channel.nack(msg, false, true); //TODO: ограниченный ретри потом
    }
  }

  async onModuleDestroy() {
    if (this.consumer) {
      try {
        const channel = this.rabbitmq.getChannelOrThrow();
        await channel.cancel(this.consumer.consumerTag);
      } catch (e) {
        this.logger.error('Failed to stop RabbitMQ consumer.', e);
      } finally {
        this.consumer = undefined;
      }
    }
  }
}
