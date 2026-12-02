import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { WorkerRabbitmqService } from '../worker-rabbitmq/worker-rabbitmq.service.js';

@Injectable()
export class RecoverySchedulerService {
  constructor(private readonly rabbitmq: WorkerRabbitmqService) {}

  logger = new Logger(RecoverySchedulerService.name);

  @Cron(CronExpression.EVERY_30_SECONDS, {
    name: 'vitality-ai-recovery',
    waitForCompletion: true,
  })
  async resendTasks() {
    await this.rabbitmq.recoverExpiredTasks();
    this.logger.log('Recovery scheduler triggered');
  }
}
