import { Module } from '@nestjs/common';
import { AiTaskPublisherService } from './ai-task-publisher.service.js';
import { RabbitmqModule } from '@rabbitmq/rabbitmq.module.js';

@Module({
  imports: [RabbitmqModule],
  providers: [AiTaskPublisherService],
  exports: [AiTaskPublisherService],
})
export class AiTaskPublisherModule {}
