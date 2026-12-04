import { Module } from '@nestjs/common';
import { AiTaskPublisherService } from './ai-task-publisher.service.js';
import { RabbitmqModule } from '@rabbitmq/rabbitmq.module.js';
import { AiTaskPublisherController } from './ai-task-publisher.contoller.js';
import { FilesModule } from '@app/files/files.module.js';
import { DocumentStorageModule } from '@documents/document-storage.js';
import { DocumentTasksController } from './document-tasks.controller.js';

@Module({
  imports: [RabbitmqModule, FilesModule, DocumentStorageModule],
  providers: [AiTaskPublisherService],
  controllers: [AiTaskPublisherController, DocumentTasksController],
  exports: [AiTaskPublisherService],
})
export class AiTaskPublisherModule {}
