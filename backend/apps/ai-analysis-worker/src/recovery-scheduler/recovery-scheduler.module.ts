import { Module } from '@nestjs/common';
import { RecoverySchedulerService } from './recovery-scheduler.service.js';
import { WorkerRabbitmqModule } from '@worker/worker-rabbitmq/worker-rabbitmq.module.js';

@Module({
  imports: [WorkerRabbitmqModule],
  providers: [RecoverySchedulerService],
})
export class RecoverySchedulerModule {}
