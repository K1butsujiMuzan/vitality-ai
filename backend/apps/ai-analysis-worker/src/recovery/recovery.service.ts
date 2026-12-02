import { PrismaService } from '@database/prisma.service.js';
import { Injectable } from '@nestjs/common';

@Injectable()
export class RecoveryService {
  constructor(private readonly prisma: PrismaService) {}

  findExpiredTasks() {
    return this.prisma.analysisTask.findMany({
      where: {
        status: 'PROCESSING',
        leaseExpiresAt: {
          lte: new Date(),
        },
        orderBy: {
          leaseExpiresAt: 'asc',
        },
      },
      select: { id: true },
      take: 50,
    });
  }

  async releaseTaskReservation(taskId: string, reservationTime: Date) {
    const result = await this.prisma.analysisTask.updateMany({
      where: {
        id: taskId,
        recoveryScheduledAt: reservationTime,
      },
      data: {
        recoveryScheduledAt: null,
      },
    });

    return result.count === 1;
  }

  async reserveTaskForRecovery(taskId: string) {
    const now = new Date();
    const reservationExpiresAt = new Date(now.getTime() - 2 * 60_000);
    const result = await this.prisma.analysisTask.updateMany({
      where: {
        id: taskId,
        status: 'PROCESSING',
        leaseExpiresAt: {
          lte: now,
        },
        OR: [
          {
            recoveryScheduledAt: null,
          },
          {
            recoveryScheduledAt: {
              lt: reservationExpiresAt,
            },
          },
        ],
      },
      data: {
        recoveryScheduledAt: now,
      },
    });

    return result.count === 1 ? now : null;
  }
}
