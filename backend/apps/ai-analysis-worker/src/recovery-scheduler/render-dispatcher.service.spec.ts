import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '@database/prisma.service.js';
import type { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import {
  renderEventType,
  renderExchange,
  renderRoutingKey,
} from '@domain/assistant/render-outbox.js';
import { RenderDispatcherService } from './render-dispatcher.service.js';

const generationId = 'c18494b1-978e-46ae-b887-9baf0e0a828e';
const event = {
  id: 'event',
  aggregateId: generationId,
  lockToken: 'lock',
  schemaVersion: 1,
  publishAttempts: 1,
  payload: { generationId, delivery: 1, version: 1 },
};

function fixture(rows: { id: string }[]) {
  const updateMany = vi.fn().mockResolvedValue({ count: 1 });
  const sql = vi.fn().mockResolvedValue(rows);
  const tx = {
    $queryRaw: sql,
    outboxEvent: { update: vi.fn().mockResolvedValue(event) },
  };
  const db = {
    $transaction: (query: (client: typeof tx) => unknown) => query(tx),
    outboxEvent: { updateMany },
  };
  const send = vi.fn();
  const dispatcher = new RenderDispatcherService(
    db as unknown as PrismaService,
    { sendMessage: send } as unknown as RabbitmqService,
  );
  return { dispatcher, send, sql, updateMany };
}

describe('RenderDispatcherService', () => {
  it('only claims due unpublished render events without blocking another dispatcher', async () => {
    const { dispatcher, send, sql } = fixture([]);
    expect(await dispatcher.dispatchNext()).toBe(false);
    const [query, type] = sql.mock.calls[0];
    expect(query.join('')).toContain('FOR UPDATE SKIP LOCKED');
    expect(query.join('')).toContain('"publishedAt" IS NULL');
    expect(query.join('')).toContain('"availableAt" <= now()');
    expect(type).toBe(renderEventType);
    expect(send).not.toHaveBeenCalled();
  });

  it('waits for confirmation and records publication only with the current token', async () => {
    const { dispatcher, send, updateMany } = fixture([{ id: event.id }]);
    let confirm!: () => void;
    send.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          confirm = resolve;
        }),
    );
    const dispatch = dispatcher.dispatchNext();
    await expect.poll(() => send.mock.calls.length).toBe(1);
    expect(send).toHaveBeenCalledWith(
      renderExchange,
      renderRoutingKey,
      event.payload,
      10000,
    );
    expect(updateMany).not.toHaveBeenCalled();
    confirm();
    expect(await dispatch).toBe(true);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: event.id, lockToken: 'lock', publishedAt: null },
      data: {
        publishedAt: expect.any(Date),
        lockedUntil: null,
        lockToken: null,
      },
    });
  });

  it('keeps unconfirmed events available for a later attempt', async () => {
    const { dispatcher, send, updateMany } = fixture([{ id: event.id }]);
    send.mockRejectedValue(new Error('broker unavailable'));
    expect(await dispatcher.dispatchNext()).toBe(false);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: event.id, lockToken: 'lock', publishedAt: null },
      data: {
        availableAt: expect.any(Date),
        lockedUntil: null,
        lockToken: null,
      },
    });
  });
});
