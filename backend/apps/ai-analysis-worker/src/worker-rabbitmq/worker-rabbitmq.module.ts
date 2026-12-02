import { Module } from '@nestjs/common';
import { WorkerRabbitmqService } from './worker-rabbitmq.service.js';

@Module({
  providers: [WorkerRabbitmqService],
  exports: [WorkerRabbitmqService],
})
export class WorkerRabbitmqModule {}
