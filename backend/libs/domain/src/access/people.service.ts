import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { type Actor, AuthorizationService } from './authorization.service.js';

@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  onboard(
    actor: Actor,
    input: {
      userId: string;
      departmentId: string;
      positionId: string;
      personnelCode: string;
      displayName: string;
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorization.requirePermission(
        tx,
        actor,
        'organization.manage',
        null,
      );
      const department = await tx.department.findUnique({
        where: { id: input.departmentId },
      });
      const position = await tx.position.findUnique({
        where: { id: input.positionId },
      });
      if (!department?.active || !position?.active) {
        throw new ConflictException('Active department and position required');
      }
      const user = await tx.user.findUnique({
        where: { id: input.userId },
        select: { id: true },
      });
      if (!user) throw new NotFoundException('Better Auth account not found');

      const employee = await tx.employee.create({
        data: {
          userId: user.id,
          departmentId: department.id,
          positionId: position.id,
          personnelCode: input.personnelCode,
          displayName: input.displayName,
          status: 'ACTIVE',
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'EMPLOYEE_ONBOARDED',
        resourceType: 'Employee',
        resourceKey: employee.id,
        metadata: { departmentId: department.id, positionId: position.id },
      });
      return employee;
    });
  }

  deactivate(actor: Actor, employeeId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorization.requirePermission(
        tx,
        actor,
        'organization.manage',
        null,
      );
      const update = await tx.employee.updateMany({
        where: { id: employeeId, status: 'ACTIVE' },
        data: { status: 'INACTIVE' },
      });
      if (update.count === 0) return false;
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'EMPLOYEE_DEACTIVATED',
        resourceType: 'Employee',
        resourceKey: employeeId,
      });
      return true;
    });
  }

  assignRole(
    actor: Actor,
    target: {
      employeeId: string;
      roleId: string;
      departmentId?: string;
      validUntil?: Date;
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorization.requirePermission(
        tx,
        actor,
        'organization.manage',
        null,
      );
      await tx.$queryRaw`SELECT "id" FROM "Employee" WHERE "id" = ${target.employeeId}::uuid FOR UPDATE`;
      const employee = await tx.employee.findUnique({
        where: { id: target.employeeId },
      });
      const role = await tx.role.findUnique({ where: { id: target.roleId } });
      const departmentId = target.departmentId ?? null;
      const department =
        departmentId &&
        (await tx.department.findUnique({ where: { id: departmentId } }));
      const now = new Date();
      if (
        employee?.status !== 'ACTIVE' ||
        !role?.active ||
        (departmentId && (!department || !department.active)) ||
        (target.validUntil && target.validUntil <= now)
      ) {
        throw new ConflictException(
          'Role assignment requires a valid role, scope, employee and period',
        );
      }
      await tx.roleAssignment.updateMany({
        where: {
          employeeId: employee.id,
          roleId: role.id,
          departmentId,
          revokedAt: null,
          validUntil: { lte: now },
        },
        data: { revokedAt: now },
      });
      const assignment = await tx.roleAssignment.create({
        data: {
          employeeId: employee.id,
          roleId: role.id,
          departmentId,
          validUntil: target.validUntil,
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'EMPLOYEE_ROLE_ASSIGNED',
        resourceType: 'Employee',
        resourceKey: employee.id,
        metadata: {
          assignmentId: assignment.id,
          roleId: role.id,
          departmentId,
        },
      });
      return assignment;
    });
  }

  revokeRole(actor: Actor, assignmentId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.authorization.requirePermission(
        tx,
        actor,
        'organization.manage',
        null,
      );
      const [assignment] = await tx.roleAssignment.updateManyAndReturn({
        where: { id: assignmentId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (!assignment) return false;
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'EMPLOYEE_ROLE_REVOKED',
        resourceType: 'Employee',
        resourceKey: assignment.employeeId,
        metadata: { assignmentId },
      });
      return true;
    });
  }
}
