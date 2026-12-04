import { PrismaService } from '@database/prisma.service.js';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import {
  analysisExchange,
  analysisRoutingKey,
  assertAnalysisTopology,
} from '@rabbitmq/analysis-topology.js';
import { type AiTaskInput } from '@common/index.js';
import type { DocumentInput } from '@common/schemas/analysis/document.schema.js';

@Injectable()
export class AiTaskPublisherService implements OnApplicationBootstrap {
  constructor(
    private readonly rabbitmq: RabbitmqService,
    private readonly prisma: PrismaService,
  ) {
    this.rabbitmq.registerTopologyRecoveryHandler(() => this.setupTopology());
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.rabbitmq.createConfirmChannel();
    await this.setupTopology();
  }

  private readonly exchangeName = analysisExchange;
  private readonly taskRoutingKey = analysisRoutingKey;

  private readonly logger = new Logger(AiTaskPublisherService.name);

  private async setupTopology() {
    await assertAnalysisTopology(this.rabbitmq.getConfirmChannelOrThrow());
  }

  async publishTask(input: AiTaskInput | DocumentInput, ownerId?: string) {
    const isDocument = 'documentKey' in input;
    if (isDocument && !ownerId)
      throw new Error('Document task requires an owner');
    const createdTask = await this.prisma.analysisTask.create({
      data: {
        track: isDocument ? 'DOCUMENTS' : 'SURVEILLANCE',
        type: isDocument ? 'DOCUMENT' : 'IMAGE',
        createdById: ownerId,
        status: 'CREATED',
        input,
      },
      select: {
        id: true,
      },
    });

    try {
      await this.rabbitmq.sendMessage(this.exchangeName, this.taskRoutingKey, {
        taskId: createdTask.id,
      });

      await this.prisma.analysisTask.updateMany({
        where: {
          id: createdTask.id,
          status: 'CREATED',
        },
        data: {
          status: 'SENT',
        },
      });

      this.logger.log({
        event: 'analysis.task.published',
        taskId: createdTask.id,
      });

      return createdTask;
    } catch (error) {
      if (isDocument) {
        this.logger.warn({
          event: 'document.publish.pending_recovery',
          taskId: createdTask.id,
        });
        return createdTask;
      }
      this.logger.error(`Failed to publish task ${createdTask.id}`, error);

      throw error;
    }
  }
}
