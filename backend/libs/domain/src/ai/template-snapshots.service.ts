import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '@database/prisma.service.js';
import type { Prisma } from '@database/generated/prisma/client.js';
import {
  type Actor,
  AuthorizationService,
} from '../access/authorization.service.js';
import { AuditService } from '../audit/audit.service.js';

const provenance = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('manual') }).strict(),
  z.object({ kind: z.literal('default') }).strict(),
  z
    .object({
      kind: z.literal('document'),
      versionId: z.uuid(),
      chunkId: z.uuid().optional(),
      startOffset: z.number().int().nonnegative().optional(),
      endOffset: z.number().int().positive().optional(),
    })
    .strict()
    .refine(
      (value) =>
        (value.startOffset === undefined) === (value.endOffset === undefined) &&
        (value.startOffset === undefined ||
          (value.chunkId !== undefined &&
            value.endOffset! > value.startOffset)),
    ),
]);

const valuesSchema = z.record(
  z.string().min(1),
  z.object({ value: z.json(), provenance }).strict(),
);

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value))
    return '[' + value.map(canonicalJson).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => JSON.stringify(key) + ':' + canonicalJson(item))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value);
}

@Injectable()
export class TemplateSnapshotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  getForRetry(actor: Actor, taskId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const task = await tx.analysisTask.findFirst({
          where: {
            id: taskId,
            requesterEmployeeId: actor.employeeId,
            kind: 'TEMPLATE_RENDER',
          },
          include: {
            renderSnapshot: {
              include: {
                templateVersion: { include: { template: true, object: true } },
              },
            },
            documentVersion: true,
            inputVersions: { include: { version: true } },
          },
        });
        if (!task?.renderSnapshot)
          throw new NotFoundException('Render snapshot not found');
        const { templateVersion: template, ...snapshot } = task.renderSnapshot;
        await this.authorization.requirePermission(
          tx,
          actor,
          'ai.run',
          template.template.departmentId,
        );
        if (task.documentVersion) {
          await this.authorization.requireDocument(
            tx,
            actor,
            task.documentVersion.documentId,
            'ai.run',
          );
        }
        for (const { version } of task.inputVersions) {
          await this.authorization.requireDocument(
            tx,
            actor,
            version.documentId,
            'document.read',
          );
        }
        const manifest = z
          .object({ templateSha256: z.string() })
          .safeParse(snapshot.valuesWithProvenance);
        if (
          template.status !== 'APPROVED' ||
          !template.template.active ||
          template.id !== task.templateVersionId ||
          snapshot.inputRevision !== task.inputRevision ||
          !manifest.success ||
          manifest.data.templateSha256 !== template.object.sha256 ||
          createHash('sha256')
            .update(canonicalJson(snapshot.valuesWithProvenance))
            .digest('hex') !== snapshot.snapshotSha256
        ) {
          throw new ConflictException('Render snapshot is no longer usable');
        }
        return snapshot;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  // Preparation only. Dispatch is enabled by the future template renderer rollout.
  freeze(actor: Actor, taskId: string, inputRevision: number, input: unknown) {
    return this.prisma.$transaction((tx) =>
      this.freezeIn(tx, actor, taskId, inputRevision, input),
    );
  }

  async freezeIn(
    tx: Prisma.TransactionClient,
    actor: Actor,
    taskId: string,
    inputRevision: number,
    input: unknown,
    inheritBase = false,
  ) {
    const parsed = valuesSchema.safeParse(input);
    if (!parsed.success) throw new ConflictException('Invalid template input');
    await tx.$queryRaw`SELECT "id" FROM "analysisTask" WHERE "id" = ${taskId} FOR UPDATE`;
    const task = await tx.analysisTask.findFirst({
      where: {
        id: taskId,
        requesterEmployeeId: actor.employeeId,
        kind: 'TEMPLATE_RENDER',
      },
      include: {
        templateVersion: {
          include: {
            template: true,
            fields: { orderBy: { ordinal: 'asc' } },
            object: true,
          },
        },
      },
    });
    if (!task) throw new NotFoundException('Template task not found');
    const template = task.templateVersion;
    if (
      !template ||
      template.status !== 'APPROVED' ||
      !template.template.active ||
      !template.object.sha256 ||
      task.inputRevision !== inputRevision ||
      task.status !== 'CREATED' ||
      task.dispatchGeneration !== 0
    ) {
      throw new ConflictException('Template task is not ready to freeze');
    }
    await this.authorization.requirePermission(
      tx,
      actor,
      'ai.run',
      template.template.departmentId,
    );
    if (task.documentVersionId) {
      const subject = await tx.documentVersion.findUniqueOrThrow({
        where: { id: task.documentVersionId },
      });
      await this.authorization.requireDocument(
        tx,
        actor,
        subject.documentId,
        'ai.run',
      );
    }
    if (await tx.templateRenderSnapshot.findUnique({ where: { taskId } })) {
      throw new ConflictException('Template snapshot already exists');
    }

    const byKey = new Map(template.fields.map((field) => [field.key, field]));
    if (
      Object.keys(parsed.data).some((key) => !byKey.has(key)) ||
      template.fields.some(
        (field) => field.required && parsed.data[field.key]?.value == null,
      )
    ) {
      throw new ConflictException(
        'Unexpected or missing template field values',
      );
    }

    const predecessor =
      inheritBase && task.documentVersionId
        ? await tx.aiResult.findUnique({
            where: { producedVersionId: task.documentVersionId },
            select: {
              task: { select: { renderSnapshot: true, inputVersions: true } },
            },
          })
        : null;
    const inherited = predecessor?.task.renderSnapshot;
    if (inheritBase && !inherited) {
      throw new ConflictException('Original render snapshot is missing');
    }
    const inheritedFields = inherited
      ? z
          .object({
            fields: z.array(z.object({ key: z.string(), value: z.json() })),
          })
          .parse(inherited.valuesWithProvenance).fields
      : [];
    const fields = [];
    const sourceVersionIds = new Set<string>();
    for (const reference of predecessor?.task.inputVersions ?? []) {
      const version = await tx.documentVersion.findUniqueOrThrow({
        where: { id: reference.versionId },
      });
      await this.authorization.requireDocument(
        tx,
        actor,
        version.documentId,
        'document.read',
      );
      sourceVersionIds.add(version.id);
    }
    for (const field of template.fields) {
      const supplied = parsed.data[field.key];
      if (!supplied) {
        fields.push({
          key: field.key,
          value: null,
          provenance: { kind: 'missing' },
        });
        continue;
      }
      let source: Record<string, string | number> = {
        kind: supplied.provenance.kind,
      };
      const previous = inheritedFields.find((entry) => entry.key === field.key);
      if (
        inherited &&
        previous &&
        canonicalJson(previous.value) === canonicalJson(supplied.value)
      ) {
        source = {
          kind: 'inherited',
          taskId: inherited.taskId,
          fieldKey: field.key,
          snapshotSha256: inherited.snapshotSha256,
        };
      } else if (supplied.provenance.kind === 'manual') {
        source = {
          kind: 'manual',
          employeeId: actor.employeeId,
          confirmedAt: new Date().toISOString(),
        };
      } else if (supplied.provenance.kind === 'default') {
        if (
          field.defaultValue === null ||
          canonicalJson(field.defaultValue) !== canonicalJson(supplied.value)
        ) {
          throw new ConflictException('Template default does not match');
        }
        source = {
          kind: 'default',
          templateVersionId: template.id,
          fieldKey: field.key,
        };
      } else {
        const { versionId, chunkId, startOffset, endOffset } =
          supplied.provenance;
        const version = await tx.documentVersion.findUnique({
          where: { id: versionId },
        });
        if (!version?.sealedAt)
          throw new ConflictException('Source version must be sealed');
        await this.authorization.requireDocument(
          tx,
          actor,
          version.documentId,
          'document.read',
        );
        if (chunkId) {
          const chunk = await tx.extractionChunk.findFirst({
            where: { id: chunkId, extraction: { file: { versionId } } },
            select: { startOffset: true, endOffset: true },
          });
          if (
            !chunk ||
            (startOffset !== undefined &&
              (startOffset < chunk.startOffset || endOffset! > chunk.endOffset))
          ) {
            throw new ConflictException('Invalid source locator');
          }
        }
        sourceVersionIds.add(versionId);
        source = { kind: 'document', versionId };
        if (chunkId) source.chunkId = chunkId;
        if (startOffset !== undefined)
          Object.assign(source, { startOffset, endOffset });
      }
      fields.push({
        key: field.key,
        value: supplied.value,
        provenance: source,
      });
    }
    for (const versionId of sourceVersionIds) {
      await tx.analysisInputVersion.upsert({
        where: {
          taskId_versionId_purpose: {
            taskId,
            versionId,
            purpose: 'template-field',
          },
        },
        create: { taskId, versionId, purpose: 'template-field' },
        update: {},
      });
    }
    const manifest = {
      templateId: template.templateId,
      employeeId: actor.employeeId,
      templateVersionId: template.id,
      templateRevision: template.revision,
      templateSha256: template.object.sha256,
      templateManifestHash: template.manifestHash,
      schemaVersion: 1,
      ...(inherited && { predecessorTaskId: inherited.taskId }),
      inputRevision,
      fields,
    };
    const snapshot = await tx.templateRenderSnapshot.create({
      data: {
        taskId,
        templateVersionId: template.id,
        schemaVersion: manifest.schemaVersion,
        inputRevision,
        valuesWithProvenance: manifest,
        snapshotSha256: createHash('sha256')
          .update(canonicalJson(manifest))
          .digest('hex'),
      },
    });
    await this.audit.append(tx, {
      actorEmployeeId: actor.employeeId,
      action: 'TEMPLATE_INPUT_FROZEN',
      resourceType: 'AnalysisTask',
      resourceKey: taskId,
    });
    return snapshot;
  }
}
