import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@database/generated/prisma/client.js';
import { PrismaService } from '@database/prisma.service.js';
import {
  type Actor,
  AuthorizationService,
} from '../access/authorization.service.js';
import { AuditService } from '../audit/audit.service.js';
import { StoredObjectsService } from './stored-objects.service.js';

@Injectable()
export class DocumentLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
    private readonly objects: StoredObjectsService,
  ) {}

  createDraft(
    actor: Actor,
    input: { departmentId: string; kind: string; title: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const employee = await this.authorization.requirePermission(
        tx,
        actor,
        'document.edit',
        input.departmentId,
      );
      const document = await tx.document.create({
        data: {
          departmentId: input.departmentId,
          kind: input.kind,
          title: input.title,
          ownerEmployeeId: employee.id,
        },
      });
      return this.addWorkingVersion(
        tx,
        document.id,
        employee.id,
        input.title,
        null,
      );
    });
  }

  createRevision(
    actor: Actor,
    documentId: string,
    title: string,
    predecessorId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockDocument(tx, documentId);
      const document = await this.authorization.requireDocument(
        tx,
        actor,
        documentId,
        'document.edit',
      );
      if (
        document.workingVersionId ||
        !['DRAFT', 'ACTIVE'].includes(document.status)
      ) {
        throw new ConflictException(
          'Document cannot open another working version',
        );
      }
      const predecessor = predecessorId ?? document.effectiveVersionId;
      return this.addWorkingVersion(
        tx,
        document.id,
        actor.employeeId,
        title,
        predecessor,
      );
    });
  }

  attachFile(
    actor: Actor,
    documentId: string,
    versionId: string,
    input: { objectId: string; role: string; ordinal: number },
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockDocument(tx, documentId);
      const document = await this.authorization.requireDocument(
        tx,
        actor,
        documentId,
        'document.edit',
      );
      const version = await tx.documentVersion.findFirst({
        where: { id: versionId, documentId, status: 'DRAFT', sealedAt: null },
        select: { id: true },
      });
      if (document.workingVersionId !== versionId || !version) {
        throw new ConflictException(
          'Only the unsealed working version accepts files',
        );
      }
      await this.objects.claimVerified(
        tx,
        input.objectId,
        'DOCUMENT_FILE',
        actor.employeeId,
      );
      const file = await tx.documentFile.create({
        data: {
          versionId,
          objectId: input.objectId,
          role: input.role,
          ordinal: input.ordinal,
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'DOCUMENT_FILE_ATTACHED',
        resourceType: 'Document',
        resourceKey: documentId,
        metadata: { versionId, fileId: file.id },
      });
      return file;
    });
  }

  register(
    actor: Actor,
    documentId: string,
    versionId: string,
    input: { series: string; number: string; date: Date },
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockDocument(tx, documentId);
      const document = await this.authorization.requireDocument(
        tx,
        actor,
        documentId,
        'document.register',
      );
      if (
        document.workingVersionId !== versionId ||
        !['DRAFT', 'ACTIVE'].includes(document.status)
      ) {
        throw new ConflictException('Version is not the working version');
      }
      if (document.effectiveVersionId) {
        await tx.documentVersion.update({
          where: { id: document.effectiveVersionId },
          data: { status: 'SUPERSEDED' },
        });
      }
      const changed = await tx.documentVersion.updateMany({
        where: {
          id: versionId,
          documentId,
          status: 'APPROVED',
          sealedAt: { not: null },
        },
        data: { status: 'REGISTERED' },
      });
      if (changed.count !== 1)
        throw new ConflictException('Version is not approved');
      const registered = await tx.document.update({
        where: { id: documentId },
        data: {
          status: 'ACTIVE',
          effectiveVersionId: versionId,
          workingVersionId: null,
          registrySeries: input.series,
          number: input.number,
          registeredOn: input.date,
          lockVersion: { increment: 1 },
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'DOCUMENT_REGISTERED',
        resourceType: 'Document',
        resourceKey: documentId,
        metadata: { versionId },
      });
      return registered;
    });
  }

  grantAccess(
    actor: Actor,
    documentId: string,
    input: {
      employeeId: string;
      action:
        | 'document.read'
        | 'document.edit'
        | 'document.register'
        | 'approval.manage'
        | 'approval.decide'
        | 'task.assign'
        | 'task.execute'
        | 'task.accept'
        | 'ai.run';
      validUntil?: Date;
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockDocument(tx, documentId);
      const document = await this.authorization.requireDocument(
        tx,
        actor,
        documentId,
        'document.grant',
      );
      if (input.validUntil && input.validUntil <= new Date()) {
        throw new ConflictException('Grant expiry must be in the future');
      }
      if (
        !(await this.authorization.hasPermission(
          tx,
          input.employeeId,
          input.action,
          document.departmentId,
        ))
      ) {
        throw new ConflictException(
          'Recipient lacks the underlying permission',
        );
      }
      // An expired assignment is retained for audit but no longer occupies the open slot.
      await tx.documentGrant.updateMany({
        where: {
          documentId,
          employeeId: input.employeeId,
          action: input.action,
          revokedAt: null,
          validUntil: { lte: new Date() },
        },
        data: { revokedAt: new Date() },
      });
      const grant = await tx.documentGrant.create({
        data: {
          documentId,
          employeeId: input.employeeId,
          grantedById: actor.employeeId,
          action: input.action,
          validUntil: input.validUntil,
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'DOCUMENT_GRANT_CREATED',
        resourceType: 'Document',
        resourceKey: documentId,
        metadata: {
          grantId: grant.id,
          recipientId: input.employeeId,
          permission: input.action,
        },
      });
      return grant;
    });
  }

  private async lockDocument(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT "id" FROM "Document" WHERE "id" = ${id}::uuid FOR UPDATE`;
  }

  private async addWorkingVersion(
    tx: Prisma.TransactionClient,
    documentId: string,
    createdById: string,
    title: string,
    predecessorId: string | null,
  ) {
    if (
      predecessorId &&
      !(await tx.documentVersion.findFirst({
        where: { id: predecessorId, documentId },
        select: { id: true },
      }))
    )
      throw new ConflictException('Predecessor must belong to this document');

    const latest = await tx.documentVersion.findFirst({
      where: { documentId },
      orderBy: { revision: 'desc' },
      select: { revision: true },
    });
    const version = await tx.documentVersion.create({
      data: {
        documentId,
        createdById,
        title,
        predecessorId,
        revision: (latest?.revision ?? 0) + 1,
      },
    });
    await tx.document.update({
      where: { id: documentId },
      data: { workingVersionId: version.id, lockVersion: { increment: 1 } },
    });
    await this.audit.append(tx, {
      actorEmployeeId: createdById,
      action: 'DOCUMENT_DRAFT_CREATED',
      resourceType: 'Document',
      resourceKey: documentId,
      metadata: { versionId: version.id },
    });
    return version;
  }
}
