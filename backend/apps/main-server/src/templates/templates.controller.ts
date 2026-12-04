import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Session, type UserSession } from '@thallesp/nestjs-better-auth';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '@database/prisma.service.js';
import {
  AuthorizationService,
  type Actor,
} from '@domain/access/authorization.service.js';
import { AuditService } from '@domain/audit/audit.service.js';
import {
  DocxFillingService,
  MAX_TEMPLATE_BYTES,
} from '@domain/assistant/docx.service.js';
import { TemplateVersionsService } from '@domain/documents/template-versions.service.js';
import { DOCX_MIME, ObjectStorage } from '@documents/object-storage.module.js';
import type { TemplateVersionStatus } from '@database/generated/prisma/client.js';

const key = z.string().regex(/^[a-z][a-z0-9_]{0,62}$/);
const field = z.strictObject({
  key,
  label: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  type: z.enum([
    'STRING',
    'NUMBER',
    'DATE',
    'MONEY',
    'BOOLEAN',
    'ENUM',
    'GROUP',
  ]),
  required: z.boolean(),
  source: z.enum(['MANUAL', 'DOCUMENT', 'DEFAULT']).default('MANUAL'),
  format: z.string().max(100).optional(),
  aiHint: z.string().max(1000).optional(),
  autofill: z.boolean().default(false),
  choices: z.array(z.string().trim().min(1).max(200)).min(1).max(50).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
});
const manifest = z
  .strictObject({
    sourceType: z.enum([
      'EMPTY_TEMPLATE',
      'FILLED_EXAMPLE',
      'REFERENCE',
      'UNVERIFIED',
    ]),
    validFrom: z.iso.datetime({ offset: true }).optional(),
    validUntil: z.iso.datetime({ offset: true }).optional(),
    fields: z
      .array(
        field.extend({ members: z.array(field).min(1).max(30).optional() }),
      )
      .max(80),
  })
  .superRefine((value, ctx) => {
    const keys = new Set<string>();
    for (const [index, item] of value.fields.entries()) {
      for (const entry of [item, ...(item.members ?? [])]) {
        if (
          keys.has(entry.key) ||
          (entry.type === 'ENUM' && !entry.choices) ||
          (entry.min !== undefined &&
            entry.max !== undefined &&
            entry.min > entry.max)
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['fields', index],
            message: 'Invalid or duplicate field',
          });
        }
        keys.add(entry.key);
      }
      if (
        (item.type === 'GROUP') !== Boolean(item.members) ||
        item.members?.some((member) => member.type === 'GROUP')
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['fields', index],
          message: 'Group requires scalar members',
        });
      }
    }
    if (
      value.validFrom &&
      value.validUntil &&
      Date.parse(value.validFrom) >= Date.parse(value.validUntil)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['validUntil'],
        message: 'Invalid validity period',
      });
    }
  });
const metadata = z.strictObject({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  kind: z.string().trim().min(1).max(80),
});
const catalogData = z.strictObject({
  ...metadata.shape,
  code: z.string().regex(/^[a-z][a-z0-9_-]{0,79}$/),
  departmentId: z.uuid().nullable(),
});
const versionView = {
  id: true,
  templateId: true,
  sourceType: true,
  revision: true,
  status: true,
  validFrom: true,
  validUntil: true,
  approvedAt: true,
  approvedById: true,
  manifestHash: true,
  fields: {
    orderBy: { ordinal: 'asc' as const },
    select: {
      key: true,
      label: true,
      type: true,
      source: true,
      required: true,
      validationRules: true,
      defaultValue: true,
    },
  },
};

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new BadRequestException({
      message: 'Invalid template metadata',
      issues: result.error.issues.map(({ path, message }) => ({
        path,
        message,
      })),
    });
  return result.data;
}

@ApiTags('Document templates')
@Controller('document-templates')
export class TemplatesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AuthorizationService,
    private readonly versions: TemplateVersionsService,
    private readonly audit: AuditService,
    private readonly storage: ObjectStorage,
    private readonly docx: DocxFillingService,
  ) {}

  @Get()
  async list(@Session() session: UserSession) {
    const actor = await this.access.resolveEmployee(session);
    const now = new Date();
    const available = await this.prisma.documentTemplate.findMany({
      where: {
        active: true,
        versions: {
          some: {
            status: 'APPROVED',
            sourceType: 'EMPTY_TEMPLATE',
            AND: [
              { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
              { OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
            ],
          },
        },
      },
      orderBy: { code: 'asc' },
    });
    const decisions = new Map<string | null, boolean>();
    const allowed = [];
    for (const template of available) {
      if (!decisions.has(template.departmentId)) {
        decisions.set(
          template.departmentId,
          await this.access.hasPermission(
            this.prisma,
            actor.employeeId,
            'ai.run',
            template.departmentId,
          ),
        );
      }
      if (decisions.get(template.departmentId)) allowed.push(template);
    }
    return { items: allowed };
  }

  @Get(':templateId')
  async detail(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) id: string,
  ) {
    const actor = await this.access.resolveEmployee(session);
    const template = await this.find(id);
    const edit = await this.access.hasPermission(
      this.prisma,
      actor.employeeId,
      'template.edit',
      template.departmentId,
    );
    const approve = await this.access.hasPermission(
      this.prisma,
      actor.employeeId,
      'template.approve',
      template.departmentId,
    );
    const manage = edit || approve;
    if (!manage)
      await this.access.requirePermission(
        this.prisma,
        actor,
        'ai.run',
        template.departmentId,
      );
    if (!manage && !template.active)
      throw new NotFoundException('Template not found');
    const now = new Date();
    const versions = await this.prisma.templateVersion.findMany({
      where: manage
        ? { templateId: id }
        : {
            templateId: id,
            status: 'APPROVED',
            sourceType: 'EMPTY_TEMPLATE',
            AND: [
              { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
              { OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
            ],
          },
      orderBy: { revision: 'desc' },
      select: versionView,
    });
    if (!manage && !versions.length)
      throw new NotFoundException('Template not found');
    return { ...template, versions };
  }

  @Get(':templateId/versions/:versionId/fields')
  async fields(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ) {
    const template = await this.detail(session, id);
    const version = template.versions.find((item) => item.id === versionId);
    if (!version) throw new NotFoundException('Template version not found');
    return { versionId, fields: version.fields };
  }

  @Get(':templateId/generation-fields')
  async generationFields(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) id: string,
  ) {
    const actor = await this.access.resolveEmployee(session);
    const template = await this.find(id);
    await this.access.requirePermission(
      this.prisma,
      actor,
      'ai.run',
      template.departmentId,
    );
    if (!template.active)
      throw new NotFoundException('Active template not found');
    const now = new Date();
    const version = await this.prisma.templateVersion.findFirst({
      where: {
        templateId: id,
        status: 'APPROVED',
        sourceType: 'EMPTY_TEMPLATE',
        object: { status: 'ATTACHED', mediaType: DOCX_MIME },
        AND: [
          { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
          { OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
        ],
      },
      select: versionView,
    });
    if (!version)
      throw new NotFoundException('Eligible template version not found');
    return {
      templateId: id,
      title: template.title,
      description: template.description,
      templateVersionId: version.id,
      revision: version.revision,
      manifestHash: version.manifestHash,
      requiredFields: version.fields.filter((field) => field.required),
      optionalFields: version.fields.filter((field) => !field.required),
    };
  }

  @Get(':templateId/versions/:versionId/source')
  @Header('Cache-Control', 'private, no-store')
  async source(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ) {
    const actor = await this.access.resolveEmployee(session);
    const template = await this.find(id);
    if (
      !(await this.access.hasPermission(
        this.prisma,
        actor.employeeId,
        'template.approve',
        template.departmentId,
      ))
    ) {
      await this.access.requirePermission(
        this.prisma,
        actor,
        'template.edit',
        template.departmentId,
      );
    }
    const version = await this.prisma.templateVersion.findFirst({
      where: {
        id: versionId,
        templateId: id,
        object: { status: 'ATTACHED', mediaType: DOCX_MIME },
      },
      select: { object: { select: { objectKey: true } } },
    });
    if (!version)
      throw new NotFoundException('Template version source not found');
    return new StreamableFile(
      await this.storage.download(version.object.objectKey),
      {
        type: DOCX_MIME,
        disposition: 'attachment; filename="template.docx"',
      },
    );
  }

  @Post()
  async create(@Session() session: UserSession, @Body() input: unknown) {
    const actor = await this.access.resolveEmployee(session);
    const data = parse(catalogData, input);
    return this.prisma.$transaction(async (tx) => {
      await this.access.requirePermission(
        tx,
        actor,
        'template.edit',
        data.departmentId,
      );
      const template = await tx.documentTemplate.create({ data });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'DOCUMENT_TEMPLATE_CREATED',
        resourceType: 'DocumentTemplate',
        resourceKey: template.id,
      });
      return template;
    });
  }

  @Patch(':templateId')
  async update(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    const actor = await this.access.resolveEmployee(session);
    const data = parse(
      metadata.pick({ title: true, description: true }).partial(),
      input,
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DocumentTemplate" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const template = await tx.documentTemplate.findUnique({ where: { id } });
      if (!template?.active)
        throw new NotFoundException('Active template not found');
      await this.access.requirePermission(
        tx,
        actor,
        'template.edit',
        template.departmentId,
      );
      const updated = await tx.documentTemplate.update({ where: { id }, data });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'DOCUMENT_TEMPLATE_UPDATED',
        resourceType: 'DocumentTemplate',
        resourceKey: id,
      });
      return updated;
    });
  }

  @Post(':templateId/versions')
  @UseInterceptors(
    FileInterceptor('document', {
      limits: {
        fileSize: MAX_TEMPLATE_BYTES,
        files: 1,
        fields: 1,
        fieldSize: 128 * 1024,
        parts: 2,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['document', 'manifest'],
      properties: {
        document: { type: 'string', format: 'binary' },
        manifest: { type: 'string', description: 'JSON field manifest' },
      },
    },
  })
  async upload(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('manifest') raw: unknown,
  ) {
    const actor = await this.access.resolveEmployee(session);
    const template = await this.find(id);
    await this.access.requirePermission(
      this.prisma,
      actor,
      'template.edit',
      template.departmentId,
    );
    if (!template.active)
      throw new NotFoundException('Active template not found');
    if (!file?.buffer || file.mimetype !== DOCX_MIME)
      throw new BadRequestException('DOCX is required');
    let body: unknown;
    try {
      if (typeof raw !== 'string') throw new Error();
      body = JSON.parse(raw);
    } catch {
      throw new BadRequestException('Manifest must be JSON');
    }
    const data = parse(manifest, body);
    const declared = data.fields.flatMap((item) => [
      item,
      ...(item.members ?? []),
    ]);
    await this.docx.render(
      file.buffer,
      {},
      new Set(declared.map((item) => item.key)),
      new Set(declared.filter((item) => item.required).map((item) => item.key)),
    );
    const objectKey = await this.storage.upload(
      'templates',
      file.buffer,
      DOCX_MIME,
    );
    const size = BigInt(file.buffer.length);
    // Keep uploaded evidence if a database commit outcome is uncertain.
    const object = await this.prisma.storedObject.create({
      data: {
        objectKey,
        originalName: 'template.docx',
        mediaType: DOCX_MIME,
        expectedBytes: size,
        verifiedBytes: size,
        status: 'VERIFIED',
        sha256: createHash('sha256').update(file.buffer).digest('hex'),
        createdById: actor.employeeId,
      },
      select: { id: true },
    });
    const version = await this.versions.createDraft(actor, id, {
      objectId: object.id,
      sourceType: data.sourceType,
      validFrom: data.validFrom ? new Date(data.validFrom) : undefined,
      validUntil: data.validUntil ? new Date(data.validUntil) : undefined,
      manifestHash: createHash('sha256')
        .update(JSON.stringify(data))
        .digest('hex'),
      fields: data.fields.map(
        ({ key, label, type, required, source, ...rules }, ordinal) => ({
          key,
          label,
          type,
          required,
          source,
          ordinal,
          validationRules: rules,
        }),
      ),
    });
    return {
      id: version.id,
      templateId: id,
      revision: version.revision,
      status: version.status,
    };
  }

  @Post(':templateId/versions/:versionId/submit')
  async submit(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ) {
    return this.transition(
      await this.access.resolveEmployee(session),
      id,
      versionId,
      'IN_REVIEW',
    );
  }

  @Post(':templateId/versions/:versionId/approve')
  async approve(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ) {
    const version = await this.versions.approve(
      await this.access.resolveEmployee(session),
      id,
      versionId,
      true,
    );
    return {
      id: version.id,
      templateId: id,
      revision: version.revision,
      status: version.status,
    };
  }

  @Post(':templateId/versions/:versionId/archive')
  async archive(
    @Session() session: UserSession,
    @Param('templateId', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
  ) {
    return this.transition(
      await this.access.resolveEmployee(session),
      id,
      versionId,
      'RETIRED',
    );
  }

  private async transition(
    actor: Actor,
    id: string,
    versionId: string,
    status: TemplateVersionStatus,
  ) {
    const submitting = status === 'IN_REVIEW';
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DocumentTemplate" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const template = await tx.documentTemplate.findUnique({ where: { id } });
      if (!template?.active)
        throw new NotFoundException('Active template not found');
      await this.access.requirePermission(
        tx,
        actor,
        submitting ? 'template.edit' : 'template.approve',
        template.departmentId,
      );
      const result = await tx.templateVersion.updateMany({
        where: {
          id: versionId,
          templateId: id,
          status: {
            in: submitting ? ['DRAFT'] : ['DRAFT', 'IN_REVIEW', 'APPROVED'],
          },
        },
        data: { status },
      });
      if (result.count !== 1)
        throw new ConflictException('Invalid template version transition');
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: submitting
          ? 'TEMPLATE_VERSION_SUBMITTED'
          : 'TEMPLATE_VERSION_ARCHIVED',
        resourceType: 'DocumentTemplate',
        resourceKey: id,
        metadata: { versionId },
      });
      return { id: versionId, templateId: id, status };
    });
  }

  private async find(id: string) {
    const template = await this.prisma.documentTemplate.findUnique({
      where: { id },
    });
    if (!template) throw new NotFoundException('Template not found');
    return template;
  }
}
