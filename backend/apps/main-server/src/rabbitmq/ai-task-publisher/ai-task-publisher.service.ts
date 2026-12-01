import { PrismaService } from '@database/prisma.service.js';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import { PublishTaskDto } from './dto/publish-task.dto.js';

@Injectable()
export class AiTaskPublisherService implements OnApplicationBootstrap {
  constructor(
    private readonly rabbitmq: RabbitmqService,
    private readonly prisma: PrismaService,
  ) {}
  async onApplicationBootstrap() {
    await this.rabbitmq.createConfirmChannel();
    await this.setupTopology();
  }

  private readonly exchangeName = 'vitality-ai.exchange';
  private readonly analysisQueueName = 'vitality-ai.analysis-task';
  private readonly taskRoutingKey = 'vitality-ai.analysis-task.requested';

  private readonly logger = new Logger(AiTaskPublisherService.name);

  async setupTopology() {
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
  }
}
