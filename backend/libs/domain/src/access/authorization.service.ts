import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Document, Prisma } from '@database/generated/prisma/client.js';
import { PrismaService } from '@database/prisma.service.js';

export const permissions = [
  'organization.manage',
  'document.read',
  'document.edit',
  'document.register',
  'document.grant',
  'template.edit',
  'template.approve',
  'approval.manage',
  'approval.decide',
  'task.assign',
  'task.execute',
  'task.accept',
  'ai.run',
] as const;

export type Permission = (typeof permissions)[number];
export type Actor = Readonly<{ userId: string; employeeId: string }>;

type AccessDb = Pick<
  Prisma.TransactionClient,
  'employee' | 'roleAssignment' | 'document' | 'documentGrant'
>;

@Injectable()
export class AuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveEmployee(
    session: { user: { id: string } } | null,
  ): Promise<Actor> {
    if (!session) throw new UnauthorizedException();
    const employee = await this.prisma.employee.findFirst({
      where: {
        userId: session.user.id,
        status: 'ACTIVE',
        department: { active: true },
      },
      select: { id: true },
    });
    if (!employee) throw new ForbiddenException('Active employee required');
    return { userId: session.user.id, employeeId: employee.id };
  }

  async requirePermission(
    db: AccessDb,
    actor: Actor,
    action: Permission,
    departmentId: string | null,
  ) {
    const employee = await db.employee.findFirst({
      where: {
        id: actor.employeeId,
        userId: actor.userId,
        status: 'ACTIVE',
        department: { active: true },
      },
      select: { id: true, departmentId: true },
    });
    if (
      !employee ||
      !(await this.hasPermission(db, employee.id, action, departmentId))
    ) {
      throw new ForbiddenException();
    }
    return employee;
  }

  // The target ID comes from a domain assignment, never from an actor header.
  async hasPermission(
    db: AccessDb,
    employeeId: string,
    action: Permission,
    departmentId: string | null,
  ) {
    const now = new Date();
    return Boolean(
      await db.roleAssignment.findFirst({
        where: {
          employeeId,
          employee: {
            status: 'ACTIVE',
            userId: { not: null },
            department: { active: true },
          },
          revokedAt: null,
          validFrom: { lte: now },
          AND: [
            {
              OR:
                departmentId === null
                  ? [{ departmentId: null }]
                  : [{ departmentId: null }, { departmentId }],
            },
            { OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
          ],
          role: {
            active: true,
            permissions: { some: { permissionCode: action } },
          },
        },
        select: { id: true },
      }),
    );
  }

  async canAccessDocument(
    db: AccessDb,
    employeeId: string,
    document: Document,
    action: Permission,
  ) {
    if (
      document.status === 'DELETED' ||
      !(await this.hasPermission(db, employeeId, action, document.departmentId))
    )
      return false;
    if (
      document.accessClass === 'DEPARTMENT' ||
      document.ownerEmployeeId === employeeId
    )
      return true;
    return Boolean(
      await db.documentGrant.findFirst({
        where: {
          documentId: document.id,
          employeeId,
          action,
          revokedAt: null,
          OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }],
        },
        select: { id: true },
      }),
    );
  }

  async requireDocument(
    db: AccessDb,
    actor: Actor,
    documentId: string,
    action: Permission,
  ) {
    const document = await db.document.findUnique({
      where: { id: documentId },
    });
    if (!document) throw new NotFoundException('Document not found');
    const employee = await db.employee.findFirst({
      where: { id: actor.employeeId, userId: actor.userId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (
      !employee ||
      !(await this.canAccessDocument(
        db,
        employee.id,
        document,
        'document.read',
      ))
    ) {
      throw new NotFoundException('Document not found');
    }
    if (
      action !== 'document.read' &&
      !(await this.canAccessDocument(db, employee.id, document, action))
    ) {
      throw new ForbiddenException();
    }
    return document;
  }
}
