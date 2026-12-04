import type { Prisma } from '@database/generated/prisma/client.js';
import { z } from 'zod';

export const renderExchange = 'vitality-ai.exchange';
export const renderQueue = 'vitality-ai.analysis-task';
export const renderRoutingKey = 'vitality-ai.template-render.requested';
export const renderEventType = 'TEMPLATE_RENDER_REQUESTED';
export const renderMessage = z.strictObject({
  generationId: z.uuid(),
  delivery: z.number().int().positive(),
  version: z.literal(1),
});
export type RenderMessage = z.infer<typeof renderMessage>;

export function enqueueRender(
  tx: Prisma.TransactionClient,
  taskId: string,
  delivery: number,
  availableAt?: Date,
) {
  return tx.outboxEvent.create({
    data: {
      eventType: renderEventType,
      aggregateType: 'AnalysisTask',
      aggregateId: taskId,
      dedupKey: 'template-render:' + taskId + ':' + delivery,
      schemaVersion: 1,
      payload: { generationId: taskId, delivery, version: 1 },
      availableAt,
    },
  });
}
