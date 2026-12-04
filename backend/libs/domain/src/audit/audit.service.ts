import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@database/generated/prisma/client.js';

@Injectable()
export class AuditService {
  append(
    tx: Prisma.TransactionClient,
    data: {
      actorEmployeeId?: string;
      action: string;
      resourceType: string;
      resourceKey: string;
      correlationId?: string;
      metadata?: Prisma.InputJsonObject;
    },
  ) {
    return tx.auditLog.create({
      data: {
        ...data,
        correlationId: data.correlationId ?? randomUUID(),
        metadata: data.metadata ?? {},
        outcome: 'SUCCESS',
      },
    });
  }
}
