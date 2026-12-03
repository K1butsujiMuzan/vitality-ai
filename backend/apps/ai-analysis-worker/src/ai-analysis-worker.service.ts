import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import type { Channel, ConsumeMessage, Replies } from 'amqplib';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import { PrismaService } from '@database/prisma.service.js';
import { AiTaskAnalysisResult } from '@common/index.js';

@Injectable()
export class AiAnalysisWorkerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly analysisQueueName = 'vitality-ai.analysis-task';
  private consumer?: Replies.Consume;
  private consumerChannel?: Channel;

  private readonly logger = new Logger(AiAnalysisWorkerService.name);

  constructor(
    private readonly rabbitmq: RabbitmqService,
    private readonly prisma: PrismaService,
  ) {
    this.rabbitmq.registerConsumerRecoveryHandler(() => this.setupConsumer());
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.setupConsumer();
  }

  private async setupConsumer(): Promise<void> {
    const channel = this.rabbitmq.getChannelOrThrow();
    await channel.prefetch(1);
    this.consumerChannel = channel;

    this.consumer = await channel.consume(this.analysisQueueName, (msg) => {
      if (!msg) {
        this.logger.warn('RabbitMQ consumer was cancelled');
        return;
      }

      void this.messageProcessing(msg, channel).catch((error) => {
        this.logger.error('Unhandled message processing error', error);
      });
    });

    this.logger.log('RabbitMQ consumer registered successfully');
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

    if (!task) {
      throw new Error(`Task ${taskId} not found or ownership has been lost`);
    }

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

  async messageProcessing(msg: ConsumeMessage | null, channel: Channel) {
    if (!msg) {
      this.logger.warn('Received empty message. Skipping processing.');
      return;
    }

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
        channel.nack(msg, false, true);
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
