import { Module } from '@nestjs/common';
import { WorkerRabbitmqService } from './worker-rabbitmq.service.js';
import { RabbitmqModule } from '@rabbitmq/rabbitmq.module.js';
import { RecoveryModule } from '@worker/recovery/recovery.module.js';

@Module({
  imports: [RabbitmqModule, RecoveryModule],
  providers: [WorkerRabbitmqService],
  exports: [WorkerRabbitmqService],
})
export class WorkerRabbitmqModule {}
