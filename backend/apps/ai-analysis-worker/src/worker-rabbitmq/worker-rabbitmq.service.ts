import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import { RecoveryService } from '@worker/recovery/recovery.service.js';

@Injectable()
export class WorkerRabbitmqService implements OnApplicationBootstrap {
  constructor(
    private readonly rabbitmq: RabbitmqService,
    private readonly recovery: RecoveryService,
  ) {}

  async onApplicationBootstrap() {
    await this.rabbitmq.createChannel();
    await this.rabbitmq.createConfirmChannel();
  }

  private readonly exchangeName = 'vitality-ai.exchange';
  private readonly taskRoutingKey = 'vitality-ai.analysis-task.requested';

  private readonly logger = new Logger(WorkerRabbitmqService.name);

  async resendTask(taskId: string) {
    const reservationTime = await this.recovery.reserveTaskForRecovery(taskId);

    if (reservationTime === null) {
      return {
        success: false,
        taskId,
      };
    }

    try {
      await this.rabbitmq.sendMessage(this.exchangeName, this.taskRoutingKey, {
        taskId,
      });

      this.logger.log(`Task ${taskId} resent successfully`);

      return {
        success: true,
        taskId,
      };
    } catch (error) {
      try {
        await this.recovery.releaseTaskReservation(taskId, reservationTime);
      } catch (releaseError) {
        this.logger.error(
          `Failed to release reservation for task ${taskId}`,
          releaseError,
        );

        throw releaseError;
      }

      this.logger.error(`Failed to resend task ${taskId}`, error);
      throw error;
    }
  }

  async recoverExpiredTasks() {
    const tasks = await this.recovery.findExpiredTasks();
    for (const task of tasks) {
      try {
        await this.resendTask(task.id);
      } catch (e) {
        this.logger.error(`Task #${task.id} wasn't sent`);
      }
    }
  }
}
