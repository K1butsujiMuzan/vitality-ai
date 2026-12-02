import { Module } from '@nestjs/common';
import { RecoverySchedulerService } from './recovery-scheduler.service.js';

@Module({
  providers: [RecoverySchedulerService],
})
export class RecoverySchedulerModule {}
