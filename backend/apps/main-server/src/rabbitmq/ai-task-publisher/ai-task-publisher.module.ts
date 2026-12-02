import { Module } from '@nestjs/common';
import { AiTaskPublisherService } from './ai-task-publisher.service.js';
import { RabbitmqModule } from '@rabbitmq/rabbitmq.module.js';
import { AiTaskPublisherController } from './ai-task-publisher.contoller.js';
import { FilesModule } from '@app/files/files.module.js';

@Module({
  imports: [RabbitmqModule, FilesModule],
  providers: [AiTaskPublisherService],
  controllers: [AiTaskPublisherController],
  exports: [AiTaskPublisherService],
})
export class AiTaskPublisherModule {}
