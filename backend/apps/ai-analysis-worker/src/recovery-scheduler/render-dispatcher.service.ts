import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@database/generated/prisma/client.js';
import { PrismaService } from '@database/prisma.service.js';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import {
  enqueueRender,
  renderEventType,
  renderExchange,
  renderMessage,
  renderRoutingKey,
} from '@domain/assistant/render-outbox.js';

@Injectable()
export class RenderDispatcherService {
  private readonly logger = new Logger(RenderDispatcherService.name);
  constructor(
    private readonly db: PrismaService,
    private readonly broker: RabbitmqService,
  ) {}

  @Cron('*/2 * * * * *', {
    name: 'vitality-template-render-dispatch',
    waitForCompletion: true,
  })
  async dispatch() {
    try {
      await this.dispatchNext();
    } catch {
      this.logger.warn({ event: 'render.outbox.dispatch_unavailable' });
    }
  }

  async dispatchNext() {
    const event = await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "OutboxEvent"
        WHERE "eventType" = ${renderEventType} AND "publishedAt" IS NULL
          AND "availableAt" <= now() AND ("lockedUntil" IS NULL OR "lockedUntil" <= now())
        ORDER BY "availableAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
      `;
      if (!row) return null;
      return tx.outboxEvent.update({
        where: { id: row.id },
        data: {
          lockToken: randomUUID(),
          lockedUntil: new Date(Date.now() + 45000),
          publishAttempts: { increment: 1 },
        },
      });
    });
    if (!event) return false;
    const owner = {
      id: event.id,
      lockToken: event.lockToken,
      publishedAt: null,
    };
    try {
      const payload = renderMessage.parse(event.payload);
      if (
        payload.generationId !== event.aggregateId ||
        event.schemaVersion !== 1
      )
        throw Error('Invalid render event');
      await this.broker.sendMessage(
        renderExchange,
        renderRoutingKey,
        payload,
        10000,
      );
    } catch {
      const wait = Math.min(
        300000,
        2000 * 2 ** Math.min(event.publishAttempts, 8),
      );
      await this.db.outboxEvent.updateMany({
        where: owner,
        data: {
          lockToken: null,
          lockedUntil: null,
          availableAt: new Date(Date.now() + wait),
        },
      });
      this.logger.warn({
        event: 'render.outbox.will_retry',
        correlationId: event.aggregateId,
      });
      return false;
    }
    await this.db.outboxEvent.updateMany({
      where: owner,
      data: { publishedAt: new Date(), lockToken: null, lockedUntil: null },
    });
    return true;
  }

  @Cron('*/15 * * * * *', {
    name: 'vitality-template-render-recovery',
    waitForCompletion: true,
  })
  async recover() {
    try {
      await this.db.$transaction(async (tx) => {
        const expired = await tx.$queryRaw<
          {
            id: string;
            dispatchGeneration: number;
            attemptCount: number;
          }[]
        >`
          SELECT id, "dispatchGeneration", "attemptCount" FROM "analysisTask"
          WHERE kind = 'TEMPLATE_RENDER' AND "dispatchGeneration" > 0
            AND status = 'PROCESSING' AND "leaseExpiresAt" <= now()
          ORDER BY "leaseExpiresAt" LIMIT 20 FOR UPDATE SKIP LOCKED
        `;
        for (const task of expired) {
          const retry = task.attemptCount < 3;
          const delivery = task.dispatchGeneration + (retry ? 1 : 0);
          const data: Prisma.AnalysisTaskUpdateInput = {
            status: retry ? 'CREATED' : 'FAILED',
            error: retry ? null : 'GENERATION_INTERRUPTED',
            completedAt: retry ? null : new Date(),
            leaseExpiresAt: null,
            nextRunAt: null,
            fencingToken: { increment: 1 },
            dispatchGeneration: delivery,
          };
          await tx.analysisTask.update({ where: { id: task.id }, data });
          if (retry) await enqueueRender(tx, task.id, delivery);
        }
      });
    } catch {
      this.logger.warn({ event: 'render.recovery.unavailable' });
    }
  }
}
