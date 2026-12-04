import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Document, Prisma } from '@database/generated/prisma/client.js';
import { PrismaService } from '@database/prisma.service.js';
import {
  type Actor,
  AuthorizationService,
} from '../access/authorization.service.js';
import { AuditService } from '../audit/audit.service.js';

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  start(
    actor: Actor,
    documentId: string,
    versionId: string,
    assigneeIds: string[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockDocument(tx, documentId);
      const document = await this.authorization.requireDocument(
        tx,
        actor,
        documentId,
        'approval.manage',
      );
      if (!assigneeIds.length || document.workingVersionId !== versionId) {
        throw new ConflictException(
          'A working version and approval steps are required',
        );
      }
      const version = await tx.documentVersion.findFirst({
        where: { id: versionId, documentId, status: 'DRAFT', sealedAt: null },
        include: {
          files: {
            orderBy: [{ role: 'asc' }, { ordinal: 'asc' }],
            include: { object: true },
          },
        },
      });
      if (
        !version ||
        version.files.filter((file) => file.role === 'MAIN').length !== 1 ||
        version.files.some(
          (file) => !file.object.sha256 || file.object.status !== 'ATTACHED',
        )
      ) {
        throw new ConflictException(
          'One verified main file and a complete manifest are required',
        );
      }
      for (const id of assigneeIds) {
        if (!(await this.eligible(tx, document, id)))
          throw new ForbiddenException('Approver is not eligible');
      }
      const manifestHash = createHash('sha256')
        .update(
          JSON.stringify(
            version.files.map((file) => ({
              id: file.id,
              role: file.role,
              ordinal: file.ordinal,
              sha256: file.object.sha256,
            })),
          ),
        )
        .digest('hex');
      await tx.documentVersion.update({
        where: { id: versionId },
        data: { status: 'IN_REVIEW', sealedAt: new Date(), manifestHash },
      });
      const latest = await tx.approval.findFirst({
        where: { versionId },
        orderBy: { runNumber: 'desc' },
        select: { runNumber: true },
      });
      const approval = await tx.approval.create({
        data: {
          versionId,
          initiatedById: actor.employeeId,
          status: 'RUNNING',
          startedAt: new Date(),
          runNumber: (latest?.runNumber ?? 0) + 1,
          steps: {
            create: assigneeIds.map((assigneeId, index) => ({
              assigneeId,
              sequence: index + 1,
              status: index === 0 ? 'ACTIVE' : 'PENDING',
            })),
          },
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'APPROVAL_STARTED',
        resourceType: 'Approval',
        resourceKey: approval.id,
        metadata: { documentId, versionId },
      });
      return approval;
    });
  }

  decide(
    actor: Actor,
    approvalId: string,
    stepId: string,
    requestId: string,
    decision: 'APPROVED' | 'RETURNED',
    comment?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const approval = await this.lockApproval(tx, approvalId);
      const document = await this.authorization.requireDocument(
        tx,
        actor,
        approval.version.documentId,
        'approval.decide',
      );
      const step = approval.steps.find((item) => item.id === stepId);
      if (!step || step.assigneeId !== actor.employeeId)
        throw new ForbiddenException();

      const previous = await tx.approvalAction.findUnique({
        where: { stepId_requestId: { stepId, requestId } },
      });
      if (previous) {
        if (
          previous.actorId !== actor.employeeId ||
          previous.kind !== decision ||
          previous.comment !== (comment ?? null)
        )
          throw new ConflictException('Conflicting request ID');
        return previous;
      }
      if (
        approval.status !== 'RUNNING' ||
        step.status !== 'ACTIVE' ||
        document.workingVersionId !== approval.versionId ||
        approval.version.status !== 'IN_REVIEW'
      ) {
        throw new ConflictException('Approval step is not active');
      }
      if (decision === 'RETURNED' && !comment?.trim())
        throw new ConflictException('A reason is required');

      const record = await tx.approvalAction.create({
        data: {
          stepId,
          actorId: actor.employeeId,
          requestId,
          kind: decision,
          comment,
        },
      });
      await tx.approvalStep.update({
        where: { id: stepId },
        data: { status: decision },
      });
      const next = approval.steps.find((item) => item.status === 'PENDING');
      if (decision === 'RETURNED') {
        await tx.approvalStep.updateMany({
          where: { approvalId, status: 'PENDING' },
          data: { status: 'CANCELLED' },
        });
        await tx.approval.update({
          where: { id: approvalId },
          data: { status: 'RETURNED', completedAt: new Date() },
        });
        await tx.documentVersion.update({
          where: { id: approval.versionId },
          data: { status: 'REWORK_REQUIRED' },
        });
        await tx.document.update({
          where: { id: document.id },
          data: { workingVersionId: null, lockVersion: { increment: 1 } },
        });
      } else if (!next) {
        await tx.approval.update({
          where: { id: approvalId },
          data: { status: 'APPROVED', completedAt: new Date() },
        });
        await tx.documentVersion.update({
          where: { id: approval.versionId },
          data: { status: 'APPROVED' },
        });
      } else if (await this.eligible(tx, document, next.assigneeId)) {
        await tx.approvalStep.update({
          where: { id: next.id },
          data: { status: 'ACTIVE' },
        });
      } else {
        await tx.approval.update({
          where: { id: approvalId },
          data: { status: 'BLOCKED' },
        });
      }

      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'APPROVAL_STEP_DECIDED',
        resourceType: 'Approval',
        resourceKey: approvalId,
        correlationId: requestId,
        metadata: { stepId, decision },
      });
      return record;
    });
  }

  reassign(
    actor: Actor,
    approvalId: string,
    stepId: string,
    newAssigneeId: string,
    requestId: string,
    reason: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const approval = await this.lockApproval(tx, approvalId);
      const document = await this.authorization.requireDocument(
        tx,
        actor,
        approval.version.documentId,
        'approval.manage',
      );
      const step = approval.steps.find((item) => item.id === stepId);
      if (!step) throw new NotFoundException('Approval step not found');

      const previous = await tx.approvalAction.findUnique({
        where: { stepId_requestId: { stepId, requestId } },
      });
      if (previous) {
        if (
          previous.actorId !== actor.employeeId ||
          previous.kind !== 'REASSIGNED' ||
          previous.newAssigneeId !== newAssigneeId ||
          previous.comment !== reason
        ) {
          throw new ConflictException('Conflicting request ID');
        }
        return previous;
      }
      if (
        !reason.trim() ||
        !['RUNNING', 'BLOCKED'].includes(approval.status) ||
        !['PENDING', 'ACTIVE'].includes(step.status) ||
        step.assigneeId === newAssigneeId ||
        document.workingVersionId !== approval.versionId ||
        approval.version.status !== 'IN_REVIEW'
      ) {
        throw new ConflictException(
          'Only an unfinished step can be reassigned with a reason',
        );
      }
      if (!(await this.eligible(tx, document, newAssigneeId)))
        throw new ForbiddenException('Approver is not eligible');
      await tx.approvalStep.update({
        where: { id: stepId },
        data: { assigneeId: newAssigneeId },
      });
      const record = await tx.approvalAction.create({
        data: {
          stepId,
          requestId,
          kind: 'REASSIGNED',
          actorId: actor.employeeId,
          previousAssigneeId: step.assigneeId,
          newAssigneeId,
          comment: reason,
        },
      });
      const pending = approval.steps.filter((item) =>
        ['ACTIVE', 'PENDING'].includes(item.status),
      );
      let canRun = true;
      for (const item of pending) {
        if (
          !(await this.eligible(
            tx,
            document,
            item.id === stepId ? newAssigneeId : item.assigneeId,
          ))
        ) {
          canRun = false;
          break;
        }
      }
      if (canRun && !pending.some(({ status }) => status === 'ACTIVE')) {
        await tx.approvalStep.update({
          where: { id: pending[0].id },
          data: { status: 'ACTIVE' },
        });
      }
      await tx.approval.update({
        where: { id: approvalId },
        data: { status: canRun ? 'RUNNING' : 'BLOCKED' },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'APPROVAL_STEP_REASSIGNED',
        resourceType: 'Approval',
        resourceKey: approvalId,
        correlationId: requestId,
        metadata: {
          stepId,
          previousAssigneeId: step.assigneeId,
          newAssigneeId,
        },
      });
      return record;
    });
  }

  private async eligible(
    tx: Prisma.TransactionClient,
    document: Document,
    employeeId: string,
  ) {
    return (
      (await this.authorization.canAccessDocument(
        tx,
        employeeId,
        document,
        'document.read',
      )) &&
      (await this.authorization.canAccessDocument(
        tx,
        employeeId,
        document,
        'approval.decide',
      ))
    );
  }

  refreshAvailability(actor: Actor, approvalId: string) {
    return this.prisma.$transaction(async (tx) => {
      const approval = await this.lockApproval(tx, approvalId);
      const document = await this.authorization.requireDocument(
        tx,
        actor,
        approval.version.documentId,
        'approval.manage',
      );
      if (approval.status !== 'RUNNING') return approval.status;
      for (const step of approval.steps) {
        if (
          ['ACTIVE', 'PENDING'].includes(step.status) &&
          !(await this.eligible(tx, document, step.assigneeId))
        ) {
          await tx.approval.update({
            where: { id: approvalId },
            data: { status: 'BLOCKED' },
          });
          await this.audit.append(tx, {
            actorEmployeeId: actor.employeeId,
            action: 'APPROVAL_BLOCKED',
            resourceType: 'Approval',
            resourceKey: approvalId,
            metadata: { stepId: step.id, reason: 'ASSIGNEE_NOT_ELIGIBLE' },
          });
          return 'BLOCKED';
        }
      }
      return approval.status;
    });
  }

  private async lockDocument(tx: Prisma.TransactionClient, documentId: string) {
    await tx.$queryRaw`SELECT "id" FROM "Document" WHERE "id" = ${documentId}::uuid FOR UPDATE`;
  }

  private async lockApproval(tx: Prisma.TransactionClient, approvalId: string) {
    const target = await tx.approval.findUnique({
      where: { id: approvalId },
      select: { version: { select: { documentId: true } } },
    });
    if (!target) throw new NotFoundException('Approval not found');
    // Maintain one lock order for document registration, sealing and decisions.
    await this.lockDocument(tx, target.version.documentId);
    await tx.$queryRaw`SELECT "id" FROM "Approval" WHERE "id" = ${approvalId}::uuid FOR UPDATE`;
    const approval = await tx.approval.findUnique({
      where: { id: approvalId },
      include: { version: true, steps: { orderBy: { sequence: 'asc' } } },
    });
    if (!approval) throw new NotFoundException('Approval not found');
    return approval;
  }
}
