import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  Prisma,
  TemplateSourceType,
} from '@database/generated/prisma/client.js';
import { PrismaService } from '@database/prisma.service.js';
import {
  type Actor,
  AuthorizationService,
} from '../access/authorization.service.js';
import { AuditService } from '../audit/audit.service.js';
import { StoredObjectsService } from './stored-objects.service.js';

@Injectable()
export class TemplateVersionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
    private readonly objects: StoredObjectsService,
  ) {}

  createDraft(
    actor: Actor,
    templateId: string,
    input: {
      objectId: string;
      manifestHash: string;
      candidate?: Prisma.InputJsonObject;
      sourceType?: TemplateSourceType;
      validFrom?: Date;
      validUntil?: Date;
      fields: Prisma.TemplateFieldCreateWithoutTemplateVersionInput[];
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DocumentTemplate" WHERE "id" = ${templateId}::uuid FOR UPDATE`;
      const template = await tx.documentTemplate.findUnique({
        where: { id: templateId },
      });
      if (!template || !template.active)
        throw new NotFoundException('Active template not found');
      await this.authorization.requirePermission(
        tx,
        actor,
        'template.edit',
        template.departmentId,
      );

      const latest = await tx.templateVersion.findFirst({
        where: { templateId },
        orderBy: { revision: 'desc' },
        select: { revision: true },
      });
      if (!/^[a-f0-9]{64}$/.test(input.manifestHash))
        throw new ConflictException('Invalid manifest hash');
      await this.objects.claimVerified(
        tx,
        input.objectId,
        'TEMPLATE_VERSION',
        actor.employeeId,
      );
      const version = await tx.templateVersion.create({
        data: {
          templateId,
          objectId: input.objectId,
          createdById: actor.employeeId,
          revision: (latest?.revision ?? 0) + 1,
          manifestHash: input.manifestHash,
          candidate: input.candidate,
          sourceType: input.sourceType,
          validFrom: input.validFrom,
          validUntil: input.validUntil,
          fields: {
            create: input.fields.map(
              ({
                key,
                label,
                type,
                source,
                required,
                validationRules,
                defaultValue,
                ordinal,
              }) => ({
                key,
                label,
                type,
                source,
                required,
                validationRules,
                defaultValue,
                ordinal,
              }),
            ),
          },
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'TEMPLATE_VERSION_DRAFT_CREATED',
        resourceType: 'DocumentTemplate',
        resourceKey: templateId,
        metadata: { versionId: version.id },
      });
      return version;
    });
  }

  approve(
    actor: Actor,
    templateId: string,
    versionId: string,
    requireReview = false,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DocumentTemplate" WHERE "id" = ${templateId}::uuid FOR UPDATE`;
      const template = await tx.documentTemplate.findUnique({
        where: { id: templateId },
      });
      if (!template || !template.active)
        throw new NotFoundException('Active template not found');
      await this.authorization.requirePermission(
        tx,
        actor,
        'template.approve',
        template.departmentId,
      );
      const version = await tx.templateVersion.findFirst({
        where: {
          id: versionId,
          templateId,
          status: requireReview ? 'IN_REVIEW' : 'DRAFT',
          ...(requireReview && { sourceType: 'EMPTY_TEMPLATE' }),
        },
        include: { object: true },
      });
      if (
        !version ||
        version.object.status !== 'ATTACHED' ||
        !version.object.sha256
      ) {
        throw new ConflictException('Template version has no verified object');
      }
      const now = new Date();
      if (version.candidate && !requireReview) {
        throw new ConflictException(
          'Archive candidate must be reviewed before approval',
        );
      }
      if (
        requireReview &&
        ((version.validFrom && version.validFrom > now) ||
          (version.validUntil && version.validUntil <= now))
      ) {
        throw new ConflictException(
          'Template version must be within its validity period to approve',
        );
      }
      await tx.templateVersion.updateMany({
        where: { templateId, status: 'APPROVED' },
        data: { status: 'RETIRED' },
      });
      const approved = await tx.templateVersion.update({
        where: { id: versionId },
        data: {
          status: 'APPROVED',
          approvedById: actor.employeeId,
          approvedAt: now,
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'TEMPLATE_VERSION_APPROVED',
        resourceType: 'DocumentTemplate',
        resourceKey: templateId,
        metadata: { versionId },
      });
      return approved;
    });
  }
}
