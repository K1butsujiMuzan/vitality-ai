import {
  ConflictException,
  ForbiddenException,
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

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  create(
    actor: Actor,
    input: {
      title: string;
      reviewerEmployeeId: string;
      executorEmployeeId: string;
      sourceVersionId?: string;
      dueAt?: Date;
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const document = await this.sourceDocument(
        tx,
        input.sourceVersionId ?? null,
      );
      if (document) {
        await this.authorization.requireDocument(
          tx,
          actor,
          document.id,
          'task.assign',
        );
      } else {
        await this.authorization.requirePermission(
          tx,
          actor,
          'task.assign',
          null,
        );
      }
      for (const [employeeId, action] of [
        [input.reviewerEmployeeId, 'task.accept'],
        [input.executorEmployeeId, 'task.execute'],
      ] as const) {
        const eligible = document
          ? await this.authorization.canAccessDocument(
              tx,
              employeeId,
              document,
              action,
            )
          : await this.authorization.hasPermission(
              tx,
              employeeId,
              action,
              null,
            );
        if (
          !eligible ||
          (document &&
            !(await this.authorization.canAccessDocument(
              tx,
              employeeId,
              document,
              'document.read',
            )))
        ) {
          throw new ForbiddenException('Task participant is not eligible');
        }
      }
      const task = await tx.task.create({
        data: {
          title: input.title,
          createdById: actor.employeeId,
          sourceVersionId: input.sourceVersionId,
          dueAt: input.dueAt,
          reviewerEmployeeId: input.reviewerEmployeeId,
          assignments: {
            create: { employeeId: input.executorEmployeeId, role: 'EXECUTOR' },
          },
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'TASK_CREATED',
        resourceType: 'Task',
        resourceKey: task.id,
        metadata: {
          reviewerEmployeeId: input.reviewerEmployeeId,
          executorEmployeeId: input.executorEmployeeId,
        },
      });
      return task;
    });
  }

  transition(
    actor: Actor,
    taskId: string,
    operation: 'start' | 'submit' | 'accept' | 'return',
  ) {
    const transitions = {
      start: ['OPEN', 'IN_PROGRESS'],
      submit: ['IN_PROGRESS', 'IN_REVIEW'],
      accept: ['IN_REVIEW', 'COMPLETED'],
      return: ['IN_REVIEW', 'IN_PROGRESS'],
    } as const;

    return this.prisma.$transaction(async (tx) => {
      const task = await this.lockTask(tx, taskId);
      const document = await this.sourceDocument(tx, task.sourceVersionId);
      const reviews = operation === 'accept' || operation === 'return';
      const permission = reviews ? 'task.accept' : 'task.execute';
      if (document)
        await this.authorization.requireDocument(
          tx,
          actor,
          document.id,
          permission,
        );
      else
        await this.authorization.requirePermission(tx, actor, permission, null);
      const authorizedParticipant = reviews
        ? task.reviewerEmployeeId === actor.employeeId
        : Boolean(
            await tx.taskAssignment.findFirst({
              where: {
                taskId,
                employeeId: actor.employeeId,
                role: 'EXECUTOR',
                status: 'ACTIVE',
              },
              select: { id: true },
            }),
          );
      if (!authorizedParticipant) throw new ForbiddenException();

      const [from, to] = transitions[operation];
      if (task.status !== from)
        throw new ConflictException('Invalid task transition');
      const updated = await tx.task.update({
        where: { id: taskId },
        data: { status: to, lockVersion: { increment: 1 } },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'TASK_TRANSITION',
        resourceType: 'Task',
        resourceKey: taskId,
        metadata: { from, to, operation },
      });
      return updated;
    });
  }

  replaceReviewer(
    actor: Actor,
    taskId: string,
    reviewerId: string,
    reason: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const task = await this.lockTask(tx, taskId);
      const document = await this.sourceDocument(tx, task.sourceVersionId);
      if (document)
        await this.authorization.requireDocument(
          tx,
          actor,
          document.id,
          'task.assign',
        );
      else
        await this.authorization.requirePermission(
          tx,
          actor,
          'task.assign',
          null,
        );
      if (!reason.trim() || ['COMPLETED', 'CANCELLED'].includes(task.status)) {
        throw new ConflictException(
          'A replacement requires an open task and a reason',
        );
      }
      const eligible = document
        ? (await this.authorization.canAccessDocument(
            tx,
            reviewerId,
            document,
            'document.read',
          )) &&
          (await this.authorization.canAccessDocument(
            tx,
            reviewerId,
            document,
            'task.accept',
          ))
        : await this.authorization.hasPermission(
            tx,
            reviewerId,
            'task.accept',
            null,
          );
      if (!eligible) throw new ForbiddenException('Reviewer is not eligible');

      const updated = await tx.task.update({
        where: { id: taskId },
        data: { reviewerEmployeeId: reviewerId, lockVersion: { increment: 1 } },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'TASK_REVIEWER_REPLACED',
        resourceType: 'Task',
        resourceKey: taskId,
        metadata: {
          previousReviewerId: task.reviewerEmployeeId,
          reviewerId,
          reason,
        },
      });
      return updated;
    });
  }

  private async lockTask(tx: Prisma.TransactionClient, taskId: string) {
    await tx.$queryRaw`SELECT "id" FROM "Task" WHERE "id" = ${taskId}::uuid FOR UPDATE`;
    const task = await tx.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }

  private async sourceDocument(
    tx: Prisma.TransactionClient,
    sourceVersionId: string | null,
  ) {
    if (!sourceVersionId) return null;
    const source = await tx.documentVersion.findUnique({
      where: { id: sourceVersionId },
      select: { document: true },
    });
    if (!source) throw new NotFoundException('Source version not found');
    return source.document;
  }
}
