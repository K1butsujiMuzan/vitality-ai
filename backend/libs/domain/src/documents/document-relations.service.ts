import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@database/generated/prisma/client.js';
import { PrismaService } from '@database/prisma.service.js';
import {
  type Actor,
  AuthorizationService,
} from '../access/authorization.service.js';
import { AuditService } from '../audit/audit.service.js';

type RelationKind = 'AMENDS' | 'REFERENCES' | 'IMPLEMENTS' | 'ATTACHMENT_OF';

@Injectable()
export class DocumentRelationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  propose(
    actor: Actor,
    sourceVersionId: string,
    targetVersionId: string,
    kind: RelationKind,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorizeVersions(tx, actor, sourceVersionId, targetVersionId);
      const relation = await tx.documentRelation.create({
        data: {
          sourceVersionId,
          targetVersionId,
          kind,
          createdById: actor.employeeId,
        },
      });
      await this.record(tx, actor, relation.id, 'CANDIDATE');
      return relation;
    });
  }

  transition(actor: Actor, id: string, status: 'CONFIRMED' | 'REVOKED') {
    return this.prisma.$transaction(async (tx) => {
      const relation = await tx.documentRelation.findUnique({ where: { id } });
      if (!relation) throw new NotFoundException('Relation not found');
      await this.authorizeVersions(
        tx,
        actor,
        relation.sourceVersionId,
        relation.targetVersionId,
      );
      const changed = await tx.documentRelation.updateMany({
        where: {
          id,
          status:
            status === 'CONFIRMED'
              ? 'CANDIDATE'
              : { in: ['CANDIDATE', 'CONFIRMED'] },
        },
        data: { status },
      });
      if (!changed.count)
        throw new ConflictException('Invalid relation transition');
      await this.record(tx, actor, id, status);
      return tx.documentRelation.findUniqueOrThrow({ where: { id } });
    });
  }

  private async authorizeVersions(
    tx: Prisma.TransactionClient,
    actor: Actor,
    sourceId: string,
    targetId: string,
  ) {
    if (sourceId === targetId)
      throw new ConflictException('Versions must differ');
    const versions = await tx.documentVersion.findMany({
      where: { id: { in: [sourceId, targetId] } },
    });
    const source = versions.find(({ id }) => id === sourceId);
    const target = versions.find(({ id }) => id === targetId);
    if (!source || !target) throw new NotFoundException('Version not found');
    for (const id of [
      ...new Set([source.documentId, target.documentId]),
    ].sort()) {
      await tx.$queryRaw`SELECT "id" FROM "Document" WHERE "id" = ${id}::uuid FOR UPDATE`;
    }
    await this.access.requireDocument(
      tx,
      actor,
      source.documentId,
      'document.edit',
    );
    const visible = await this.access.requireDocument(
      tx,
      actor,
      target.documentId,
      'document.read',
    );
    if (
      !['REGISTERED', 'SUPERSEDED'].includes(target.status) ||
      visible.effectiveVersionId !== target.id
    ) {
      await this.access.requireDocument(
        tx,
        actor,
        target.documentId,
        'document.edit',
      );
    }
  }

  private record(
    tx: Prisma.TransactionClient,
    actor: Actor,
    id: string,
    status: string,
  ) {
    return this.audit.append(tx, {
      actorEmployeeId: actor.employeeId,
      action: 'DOCUMENT_RELATION_CHANGED',
      resourceType: 'DocumentRelation',
      resourceKey: id,
      metadata: { status },
    });
  }
}
