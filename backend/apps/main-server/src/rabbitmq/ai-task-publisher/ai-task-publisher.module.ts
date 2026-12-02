import { Module } from '@nestjs/common';
import { AiTaskPublisherService } from './ai-task-publisher.service.js';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';

@Module({
  imports: [RabbitmqService],
  providers: [AiTaskPublisherService],
  exports: [AiTaskPublisherModule],
})
export class AiTaskPublisherModule {}
