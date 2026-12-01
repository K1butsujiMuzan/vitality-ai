import { PrismaService } from '@database/prisma.service.js';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import { type AiTaskInput } from '@common/index.js';
import { RabbitmqReturnedMessageFields } from '@rabbitmq/types/rabbitmq-returned-message.types.js';

@Injectable()
export class AiTaskPublisherService implements OnApplicationBootstrap {
  constructor(
    private readonly rabbitmq: RabbitmqService,
    private readonly prisma: PrismaService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.rabbitmq.createConfirmChannel();
    await this.setupTopology();
  }

  private readonly exchangeName = 'vitality-ai.exchange';
  private readonly analysisQueueName = 'vitality-ai.analysis-task';
  private readonly taskRoutingKey = 'vitality-ai.analysis-task.requested';

  private readonly logger = new Logger(AiTaskPublisherService.name);

  private readonly returnedTaskIds = new Set<string>();

  private async setupTopology() {
    const channel = this.rabbitmq.getConfirmChannelOrThrow();
    const exchange = await channel.assertExchange(this.exchangeName, 'direct', {
      durable: true,
    });
    const queue = await channel.assertQueue(this.analysisQueueName, {
      durable: true,
    });

    await channel.bindQueue(
      queue.queue,
      exchange.exchange,
      this.taskRoutingKey,
    );

    channel.on('return', (message) => {
      const { taskId } = JSON.parse(message.content.toString('utf-8'));

      this.returnedTaskIds.add(taskId);

      const fields = message.fields as typeof message.fields &
        RabbitmqReturnedMessageFields;

      this.logger.warn(
        `Task ${taskId} was returned. Code: ${fields.replyCode} Reason: ${fields.replyText}`,
      );
    });
  }

  async publishTask(input: AiTaskInput) {
    const createdTask = await this.prisma.analysisTask.create({
      data: {
        track: 'SURVEILLANCE',
        type: 'IMAGE',
        status: 'CREATED',
        input,
      },
      select: {
        id: true,
      },
    });

    try {
      const channel = this.rabbitmq.getConfirmChannelOrThrow();

      const message = {
        taskId: createdTask.id,
      };

      const content = Buffer.from(JSON.stringify(message), 'utf8');

      channel.publish(this.exchangeName, this.taskRoutingKey, content, {
        persistent: true,
        mandatory: true,
      });

      await channel.waitForConfirms();

      if (this.returnedTaskIds.has(createdTask.id)) {
        this.returnedTaskIds.delete(createdTask.id);

        throw new Error(`Task ${createdTask.id} was returned by RabbitMQ`);
      }

      await this.prisma.analysisTask.update({
        where: {
          id: createdTask.id,
        },
        data: {
          status: 'SENT',
        },
      });

      this.logger.log(`Task ${createdTask.id} sent successfully`);

      return createdTask;
    } catch (e) {
      if (this.returnedTaskIds.has(createdTask.id)) {
        this.returnedTaskIds.delete(createdTask.id);
      }
      this.logger.error(`Failed to publish task ${createdTask.id}`, e);

      throw e;
    }
  }
}
