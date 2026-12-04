import { PrismaService } from '@database/prisma.service.js';
import { Injectable } from '@nestjs/common';

@Injectable()
export class RecoveryService {
  constructor(private readonly prisma: PrismaService) {}

  private recoverableTasks(now: Date) {
    return {
      kind: null,
      AND: [
        {
          OR: [
            { status: 'PROCESSING' as const, leaseExpiresAt: { lte: now } },
            {
              status: 'CREATED' as const,
              track: 'DOCUMENTS' as const,
              createdAt: { lte: new Date(now.getTime() - 30_000) },
            },
          ],
        },
        {
          OR: [
            { recoveryScheduledAt: null },
            { recoveryScheduledAt: { lt: new Date(now.getTime() - 120_000) } },
          ],
        },
      ],
    };
  }

  findExpiredTasks() {
    return this.prisma.analysisTask.findMany({
      where: this.recoverableTasks(new Date()),
      orderBy: [{ leaseExpiresAt: 'asc' }, { createdAt: 'asc' }],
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
    const result = await this.prisma.analysisTask.updateMany({
      where: {
        id: taskId,
        ...this.recoverableTasks(now),
      },
      data: {
        recoveryScheduledAt: now,
      },
    });

    return result.count === 1 ? now : null;
  }
}
