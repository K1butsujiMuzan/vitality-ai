import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { addAbortSignal } from 'node:stream';
import { z } from 'zod';
import { PrismaService } from '@database/prisma.service.js';
import type { Prisma } from '@database/generated/prisma/client.js';
import {
  DOCX_MIME,
  PDF_MIME,
  MAX_ASSISTANT_OBJECT_BYTES,
  ObjectStorage,
} from '@documents/object-storage.module.js';
import {
  type Actor,
  AuthorizationService,
} from '../access/authorization.service.js';
import {
  canonicalJson,
  TemplateSnapshotsService,
} from '../ai/template-snapshots.service.js';
import { AuditService } from '../audit/audit.service.js';
import { StoredObjectsService } from '../documents/stored-objects.service.js';
import {
  DocxFillingService,
  MAX_TEMPLATE_BYTES,
  PdfConversionService,
} from './docx.service.js';
import { validateRenderFields } from './render-fields.js';
import { enqueueRender, type RenderMessage } from './render-outbox.js';

export const generationInput = z.strictObject({
  requestKey: z.uuid(),
  templateVersionId: z.uuid(),
  values: z.record(z.string(), z.unknown()),
});
type Command = z.infer<typeof generationInput>;
const kind = 'TEMPLATE_RENDER';
const reservedFile = z.object({
  key: z.string().regex(/^generated\/[a-f0-9-]{36}$/),
  extension: z.enum(['docx', 'pdf']),
  size: z.number().int().positive().max(MAX_ASSISTANT_OBJECT_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
type ReservedFile = z.infer<typeof reservedFile>;
const metadata = z.object({
  requestDigest: z.string(),
  departmentId: z.uuid(),
  title: z.string(),
  documentKind: z.string(),
  uploads: z.array(
    z.object({
      fence: z.number(),
      keys: z.array(z.string()),
      files: z.array(reservedFile).optional(),
    }),
  ),
});
const frozenFields = z.object({
  fields: z.array(z.object({ key: z.string(), value: z.json() })),
});
const hash = (value: string | Buffer) =>
  createHash('sha256').update(value).digest('hex');
const formats = {
  docx: { mime: DOCX_MIME, role: 'MAIN' },
  pdf: { mime: PDF_MIME, role: 'PREVIEW' },
} as const;

@Injectable()
export class DraftGenerationService {
  private readonly logger = new Logger(DraftGenerationService.name);
  constructor(
    private readonly db: PrismaService,
    private readonly access: AuthorizationService,
    private readonly snapshots: TemplateSnapshotsService,
    private readonly audit: AuditService,
    private readonly objects: StoredObjectsService,
    private readonly storage: ObjectStorage,
    private readonly filling: DocxFillingService,
    private readonly pdf: PdfConversionService,
  ) {}

  async generate(actor: Actor, templateId: string, command: Command) {
    const queued = await this.prepare(
      actor,
      templateId,
      command,
      process.env.DOCUMENT_RENDER_ASYNC === 'true',
    );
    if (queued.delivery === 0) {
      const claim = await this.db.claimTask(queued.id, kind);
      if (claim.success)
        await this.execute(
          actor,
          templateId,
          queued.id,
          claim.data.fencingToken,
        );
    }
    return this.status(actor, queued.id);
  }

  async consume(
    message: RenderMessage,
    signal: AbortSignal,
    onClaim: (id: string, fence: number) => void,
  ) {
    const task = await this.db.analysisTask.findFirst({
      where: {
        id: message.generationId,
        kind,
        dispatchGeneration: message.delivery,
      },
      select: {
        id: true,
        createdById: true,
        requesterEmployeeId: true,
        templateVersion: { select: { templateId: true } },
      },
    });
    if (!task) return;
    signal.throwIfAborted();
    const claim = await this.db.claimTask(task.id, kind, message.delivery);
    if (!claim.success) return;
    const fence = claim.data.fencingToken;
    onClaim(task.id, fence);
    if (
      !task.createdById ||
      !task.requesterEmployeeId ||
      !task.templateVersion
    ) {
      await this.recordFailure(task.id, fence, 'TEMPLATE_UNAVAILABLE');
      return;
    }
    await this.execute(
      { userId: task.createdById, employeeId: task.requesterEmployeeId },
      task.templateVersion.templateId,
      task.id,
      fence,
      signal,
    );
  }

  private async execute(
    actor: Actor,
    templateId: string,
    taskId: string,
    fence: number,
    signal?: AbortSignal,
  ) {
    const keys = [randomUUID(), randomUUID()].map((id) => 'generated/' + id);
    let reserved = false;
    let stage = 'TEMPLATE_UNAVAILABLE';
    try {
      signal?.throwIfAborted();
      const snapshot = await this.snapshots.getForRetry(actor, taskId);
      const template = await this.eligible(
        this.db,
        actor,
        templateId,
        snapshot.templateVersionId,
      );
      stage = 'STORAGE_READ_FAILED';
      const task = await this.lockClaim(this.db, taskId, fence, false);
      let files =
        task.dispatchGeneration > 0
          ? await this.recoverUploads(
              metadata.parse(task.input).uploads,
              fence,
              signal,
            )
          : undefined;
      if (!files) {
        const stream = addAbortSignal(
          AbortSignal.any([
            AbortSignal.timeout(25_000),
            ...(signal ? [signal] : []),
          ]),
          await this.storage.download(template.object.objectKey),
        );
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of stream) {
          const bytes = Buffer.from(chunk);
          size += bytes.length;
          if (size > MAX_TEMPLATE_BYTES)
            throw new Error('Invalid template size');
          chunks.push(bytes);
        }
        const source = Buffer.concat(chunks);
        stage = 'TEMPLATE_INTEGRITY_FAILED';
        if (
          hash(source) !== template.object.sha256 ||
          BigInt(size) !== template.object.verifiedBytes
        ) {
          throw new Error('Invalid template integrity');
        }
        const values = Object.fromEntries(
          frozenFields
            .parse(snapshot.valuesWithProvenance)
            .fields.map(({ key, value }) => [key, value]),
        );
        const known = new Set(
          template.fields.flatMap((field) => {
            const rules = z
              .object({
                members: z.array(z.object({ key: z.string() })).optional(),
              })
              .parse(field.validationRules);
            return [
              field.key,
              ...(rules.members ?? []).map((member) => member.key),
            ];
          }),
        );
        stage = 'DOCX_RENDER_FAILED';
        const docx = await this.filling.render(source, values, known);
        stage = 'PDF_CONVERSION_FAILED';
        const pdf = await this.pdf.convert(docx, signal);
        stage = 'STORAGE_WRITE_FAILED';
        const rendered = [
          { key: keys[0], extension: 'docx' as const, bytes: docx },
          { key: keys[1], extension: 'pdf' as const, bytes: pdf },
        ];
        const manifest: ReservedFile[] = rendered.map(
          ({ key, extension, bytes }) => ({
            key,
            extension,
            size: bytes.length,
            sha256: hash(bytes),
          }),
        );
        await this.db.$transaction(async (tx) => {
          const task = await this.lockClaim(tx, taskId, fence);
          const input = metadata.parse(task.input);
          await tx.storedObject.createMany({
            data: manifest.map((file) => ({
              objectKey: file.key,
              mediaType: formats[file.extension].mime,
              originalName: 'draft.' + file.extension,
              status: 'PENDING',
              expectedBytes: BigInt(file.size),
              sha256: file.sha256,
              createdById: actor.employeeId,
            })),
          });
          await tx.analysisTask.update({
            where: { id: taskId },
            data: {
              input: {
                ...input,
                uploads: [...input.uploads, { fence, keys, files: manifest }],
              },
            },
          });
        });
        reserved = true;
        for (const file of rendered) {
          signal?.throwIfAborted();
          await this.lockClaim(this.db, taskId, fence, false);
          const { mime } = formats[file.extension];
          await this.storage.upload('generated', file.bytes, mime, file.key);
          const head = await this.storage.head(file.key);
          if (head.bytes !== file.bytes.length || head.mime !== mime)
            throw new Error('Storage metadata mismatch');
        }
        files = manifest;
      }
      const completedFiles = files;
      stage = 'DRAFT_COMMIT_FAILED';
      signal?.throwIfAborted();
      await this.db.$transaction(async (tx) => {
        const task = await this.lockClaim(tx, taskId, fence);
        await tx.$queryRaw`SELECT id FROM "DocumentTemplate" WHERE id = ${templateId}::uuid FOR UPDATE`;
        const current = await this.eligible(
          tx,
          actor,
          templateId,
          snapshot.templateVersionId,
        );
        const { departmentId, title, documentKind } = metadata.parse(
          task.input,
        );
        await this.access.requirePermission(
          tx,
          actor,
          'document.edit',
          departmentId,
        );
        await this.access.requirePermission(
          tx,
          actor,
          'document.read',
          departmentId,
        );
        const base = task.documentVersionId
          ? await tx.documentVersion.findUniqueOrThrow({
              where: { id: task.documentVersionId },
            })
          : null;
        if (base) {
          await tx.$queryRaw`SELECT id FROM "Document" WHERE id = ${base.documentId}::uuid FOR UPDATE`;
          const subject = await this.access.requireDocument(
            tx,
            actor,
            base.documentId,
            'document.edit',
          );
          await this.access.requireDocument(
            tx,
            actor,
            base.documentId,
            'ai.run',
          );
          const live = await tx.documentVersion.findUniqueOrThrow({
            where: { id: base.id },
          });
          if (
            subject.workingVersionId !== base.id ||
            live.status !== 'DRAFT' ||
            live.sealedAt
          ) {
            throw new ConflictException('Draft revision changed');
          }
          const previousFiles = await tx.documentFile.findMany({
            where: { versionId: base.id },
            orderBy: [{ role: 'asc' }, { ordinal: 'asc' }],
            select: {
              role: true,
              ordinal: true,
              object: { select: { sha256: true } },
            },
          });
          await tx.documentVersion.update({
            where: { id: base.id },
            data: {
              status: 'WITHDRAWN',
              sealedAt: new Date(),
              manifestHash: hash(canonicalJson(previousFiles)),
            },
          });
        }
        const document = base
          ? { id: base.documentId }
          : await tx.document.create({
              data: {
                title,
                departmentId,
                ownerEmployeeId: actor.employeeId,
                kind: documentKind,
              },
            });
        const revision = base
          ? ((
              await tx.documentVersion.aggregate({
                where: { documentId: base.documentId },
                _max: { revision: true },
              })
            )._max.revision ?? base.revision) + 1
          : 1;
        const version = await tx.documentVersion.create({
          data: {
            documentId: document.id,
            templateVersionId: current.id,
            title,
            revision,
            predecessorId: base?.id,
            createdById: actor.employeeId,
          },
        });
        for (const file of completedFiles) {
          const length = BigInt(file.size);
          const { mime, role } = formats[file.extension];
          const object = await tx.storedObject.update({
            where: {
              objectKey: file.key,
              mediaType: mime,
              status: 'PENDING',
              expectedBytes: length,
              sha256: file.sha256,
              createdById: actor.employeeId,
            },
            data: { status: 'VERIFIED', verifiedBytes: length },
          });
          await this.objects.claimVerified(
            tx,
            object.id,
            'DOCUMENT_FILE',
            actor.employeeId,
          );
          await tx.documentFile.create({
            data: {
              versionId: version.id,
              objectId: object.id,
              role,
              ordinal: 0,
            },
          });
        }
        await tx.document.update({
          where: { id: document.id },
          data: { workingVersionId: version.id, lockVersion: { increment: 1 } },
        });
        await tx.aiResult.create({
          data: {
            taskId,
            producedVersionId: version.id,
            schemaVersion: '1',
            provider: 'internal',
            model: 'deterministic-docx',
            promptVersion: 'none',
            payload: { reviewStatus: 'AWAITING_EMPLOYEE_REVIEW' },
          },
        });
        await tx.analysisTask.update({
          where: {
            id: taskId,
            kind,
            status: 'PROCESSING',
            fencingToken: fence,
            leaseExpiresAt: { gt: new Date() },
          },
          data: {
            status: 'SUCCESS',
            completedAt: new Date(),
            error: null,
            leaseExpiresAt: null,
          },
        });
        await this.audit.append(tx, {
          correlationId: taskId,
          actorEmployeeId: actor.employeeId,
          action: 'DOCUMENT_DRAFT_GENERATED',
          resourceType: 'Document',
          resourceKey: document.id,
          metadata: { versionId: version.id },
        });
      });
    } catch {
      this.logger.warn({
        event: 'draft.generation.failed',
        correlationId: taskId,
        stage,
      });
      // Keys were persisted before the first PUT. Retain them for reconciliation, including ambiguous commits.
      if (reserved)
        this.logger.warn({
          event: 'draft.generation.reconcile',
          correlationId: taskId,
          fence,
        });
      try {
        if (!signal?.aborted) await this.recordFailure(taskId, fence, stage);
      } catch {
        throw new ServiceUnavailableException({
          message: 'Generation state temporarily unavailable',
          correlationId: taskId,
        });
      }
    }
  }

  async enqueueRevision(
    tx: Prisma.TransactionClient,
    actor: Actor,
    documentId: string,
    baseVersionId: string,
    requestKey: string,
    values: Record<string, unknown>,
  ) {
    if (process.env.DOCUMENT_RENDER_ASYNC !== 'true') {
      throw new ServiceUnavailableException(
        'Asynchronous rendering is required for edits',
      );
    }
    await tx.$queryRaw`SELECT id FROM "Document" WHERE id = ${documentId}::uuid FOR UPDATE`;
    const document = await this.access.requireDocument(
      tx,
      actor,
      documentId,
      'document.edit',
    );
    await this.access.requireDocument(tx, actor, documentId, 'ai.run');
    const base = await tx.documentVersion.findFirst({
      where: {
        id: baseVersionId,
        documentId,
        status: 'DRAFT',
        sealedAt: null,
      },
      include: { templateVersion: true },
    });
    if (document.workingVersionId !== baseVersionId || !base?.templateVersion) {
      throw new ConflictException('Draft revision changed');
    }
    if (
      await tx.analysisTask.findFirst({
        where: {
          kind,
          documentVersionId: base.id,
          status: { in: ['CREATED', 'SENT', 'PROCESSING'] },
        },
        select: { id: true },
      })
    )
      throw new ConflictException('Draft revision already queued');
    const template = await this.eligible(
      tx,
      actor,
      base.templateVersion.templateId,
      base.templateVersion.id,
    );
    const validated = validateRenderFields(template.fields, values);
    const task = await tx.analysisTask.create({
      data: {
        kind,
        track: 'DOCUMENTS',
        type: 'DOCUMENT',
        documentVersionId: base.id,
        templateVersionId: template.id,
        requesterEmployeeId: actor.employeeId,
        createdById: actor.userId,
        requestKey,
        input: {
          departmentId: document.departmentId,
          title: base.title,
          documentKind: document.kind,
          requestDigest: hash(canonicalJson(values)),
          uploads: [],
        },
      },
    });
    await this.snapshots.freezeIn(
      tx,
      actor,
      task.id,
      task.inputRevision,
      validated,
      true,
    );
    await tx.analysisTask.update({
      where: { id: task.id },
      data: { dispatchGeneration: 1 },
    });
    await enqueueRender(tx, task.id, 1);
    return task.id;
  }

  private async recoverUploads(
    uploads: z.infer<typeof metadata>['uploads'],
    fence: number,
    signal?: AbortSignal,
  ) {
    for (const attempt of [...uploads].reverse()) {
      const files = attempt.files;
      if (
        attempt.fence >= fence ||
        files?.length !== 2 ||
        new Set(files.map((file) => file.extension)).size !== 2 ||
        files.some((file) => !attempt.keys.includes(file.key))
      )
        continue;
      try {
        let verified = 0;
        for (const file of files) {
          const head = await this.storage.head(file.key);
          if (
            head.bytes !== file.size ||
            head.mime !== formats[file.extension].mime
          )
            break;
          const digest = createHash('sha256');
          const stream = addAbortSignal(
            AbortSignal.any([
              AbortSignal.timeout(25000),
              ...(signal ? [signal] : []),
            ]),
            await this.storage.download(file.key),
          );
          let size = 0;
          for await (const chunk of stream) {
            size += Buffer.byteLength(chunk);
            if (size > file.size) break;
            digest.update(chunk);
          }
          if (size !== file.size || digest.digest('hex') !== file.sha256) break;
          verified++;
        }
        if (verified === files.length) return files;
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
      }
    }
    return undefined;
  }

  private async recordFailure(id: string, fence: number, stage: string) {
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "analysisTask" WHERE id = ${id} FOR UPDATE`;
      const task = await tx.analysisTask.findFirst({
        where: {
          id,
          kind,
          status: 'PROCESSING',
          fencingToken: fence,
          leaseExpiresAt: { gt: new Date() },
        },
      });
      if (!task) return;
      const transient = [
        'PDF_CONVERSION_FAILED',
        'STORAGE_READ_FAILED',
        'STORAGE_WRITE_FAILED',
        'DRAFT_COMMIT_FAILED',
      ].includes(stage);
      const retry =
        task.dispatchGeneration > 0 && task.attemptCount < 3 && transient;
      const availableAt = new Date(Date.now() + 5000 * task.attemptCount);
      const delivery = task.dispatchGeneration + (retry ? 1 : 0);
      await tx.analysisTask.update({
        where: { id },
        data: {
          status: retry ? 'CREATED' : 'FAILED',
          error: retry ? null : stage,
          completedAt: retry ? null : new Date(),
          leaseExpiresAt: null,
          dispatchGeneration: delivery,
          nextRunAt: retry ? availableAt : null,
        },
      });
      if (retry) await enqueueRender(tx, id, delivery, availableAt);
    });
  }

  private prepare(
    actor: Actor,
    templateId: string,
    command: Command,
    queued: boolean,
  ) {
    const requestDigest = hash(
      canonicalJson({
        templateId,
        templateVersionId: command.templateVersionId,
        values: command.values,
      }),
    );
    return this.db.$transaction(async (tx) => {
      const lockKey = actor.employeeId + ':' + command.requestKey;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
      const existing = await tx.analysisTask.findUnique({
        where: {
          requesterEmployeeId_kind_requestKey: {
            requesterEmployeeId: actor.employeeId,
            kind,
            requestKey: command.requestKey,
          },
        },
      });
      if (existing) {
        const saved = metadata.parse(existing.input);
        if (saved.requestDigest !== requestDigest) {
          throw new ConflictException(
            'Request key already used with different values',
          );
        }
        const template = await tx.documentTemplate.findUniqueOrThrow({
          where: { id: templateId },
        });
        await this.access.requirePermission(
          tx,
          actor,
          'ai.run',
          template.departmentId,
        );
        await this.access.requirePermission(
          tx,
          actor,
          'document.read',
          saved.departmentId,
        );
        if (existing.status !== 'SUCCESS') {
          await this.access.requirePermission(
            tx,
            actor,
            'document.edit',
            saved.departmentId,
          );
        }
        return { id: existing.id, delivery: existing.dispatchGeneration };
      }
      await tx.$queryRaw`SELECT id FROM "DocumentTemplate" WHERE id = ${templateId}::uuid FOR UPDATE`;
      const template = await this.eligible(
        tx,
        actor,
        templateId,
        command.templateVersionId,
      );
      const employee = await this.access.requirePermission(
        tx,
        actor,
        'ai.run',
        template.template.departmentId,
      );
      const departmentId =
        template.template.departmentId ?? employee.departmentId;
      await this.access.requirePermission(
        tx,
        actor,
        'document.edit',
        departmentId,
      );
      await this.access.requirePermission(
        tx,
        actor,
        'document.read',
        departmentId,
      );
      const values = validateRenderFields(template.fields, command.values);
      const task = await tx.analysisTask.create({
        data: {
          track: 'DOCUMENTS',
          type: 'DOCUMENT',
          kind,
          requestKey: command.requestKey,
          templateVersionId: template.id,
          requesterEmployeeId: actor.employeeId,
          createdById: actor.userId,
          input: {
            departmentId,
            title: template.template.title,
            documentKind: template.template.kind,
            requestDigest,
            uploads: [],
          },
        },
      });
      await this.snapshots.freezeIn(
        tx,
        actor,
        task.id,
        task.inputRevision,
        values,
      );
      if (queued) {
        await tx.analysisTask.update({
          where: { id: task.id },
          data: { dispatchGeneration: 1 },
        });
        await enqueueRender(tx, task.id, 1);
      }
      return { id: task.id, delivery: queued ? 1 : 0 };
    });
  }

  private async eligible(
    tx: Prisma.TransactionClient,
    actor: Actor,
    templateId: string,
    versionId: string,
  ) {
    const now = new Date();
    const template = await tx.templateVersion.findFirst({
      where: {
        id: versionId,
        templateId,
        status: 'APPROVED',
        sourceType: 'EMPTY_TEMPLATE',
        template: { active: true },
        object: { status: 'ATTACHED', mediaType: DOCX_MIME },
        AND: [
          { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
          { OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
        ],
      },
      include: { template: true, fields: true, object: true },
    });
    if (!template)
      throw new NotFoundException('Eligible template version not found');
    await this.access.requirePermission(
      tx,
      actor,
      'ai.run',
      template.template.departmentId,
    );
    return template;
  }

  private async lockClaim(
    tx: Prisma.TransactionClient,
    id: string,
    fence: number,
    lock = true,
  ) {
    if (lock)
      await tx.$queryRaw`SELECT id FROM "analysisTask" WHERE id = ${id} FOR UPDATE`;
    const task = await tx.analysisTask.findFirst({
      where: {
        id,
        kind,
        status: 'PROCESSING',
        fencingToken: fence,
        leaseExpiresAt: { gt: new Date() },
      },
    });
    if (!task) throw new ConflictException('Generation claim expired');
    return task;
  }

  async status(actor: Actor, id: string) {
    const task = await this.db.analysisTask.findFirst({
      where: { id, kind, requesterEmployeeId: actor.employeeId },
      include: {
        documentVersion: { select: { documentId: true } },
        templateVersion: {
          select: { template: { select: { departmentId: true } } },
        },
        structuredResult: {
          select: {
            producedVersion: {
              select: { id: true, documentId: true, revision: true },
            },
          },
        },
      },
    });
    if (!task?.templateVersion)
      throw new NotFoundException('Generation not found');
    await this.access.requirePermission(
      this.db,
      actor,
      'ai.run',
      task.templateVersion.template.departmentId,
    );
    await this.access.requirePermission(
      this.db,
      actor,
      'document.read',
      metadata.parse(task.input).departmentId,
    );
    const version = task.structuredResult?.producedVersion;
    const subject = version ?? task.documentVersion;
    if (subject)
      await this.access.requireDocument(
        this.db,
        actor,
        subject.documentId,
        'document.read',
      );
    const expired =
      task.status === 'PROCESSING' &&
      (!task.leaseExpiresAt || task.leaseExpiresAt <= new Date());
    return {
      generationId: task.id,
      status:
        task.dispatchGeneration > 0
          ? task.status === 'CREATED' || task.status === 'SENT' || expired
            ? 'QUEUED'
            : task.status === 'SUCCESS'
              ? 'COMPLETED'
              : task.status
          : expired
            ? 'FAILED'
            : task.status,
      startedAt: task.startedAt,
      retryable:
        task.dispatchGeneration === 0 &&
        (expired || task.status === 'FAILED') &&
        task.attemptCount < 3,
      createdAt: task.createdAt,
      completedAt: task.completedAt,
      error:
        task.dispatchGeneration > 0
          ? task.status === 'FAILED'
            ? { code: task.error ?? 'GENERATION_FAILED' }
            : null
          : expired
            ? 'GENERATION_INTERRUPTED'
            : task.error,
      document: version
        ? {
            id: version.documentId,
            versionId: version.id,
            revision: version.revision,
            status: 'AWAITING_EMPLOYEE_REVIEW',
            files: {
              docx: '/api/draft-generations/' + id + '/files/docx',
              pdf: '/api/draft-generations/' + id + '/files/pdf',
            },
          }
        : null,
    };
  }

  async download(actor: Actor, id: string, format: keyof typeof formats) {
    const { role, mime } = formats[format];
    const result = await this.db.aiResult.findFirst({
      where: { taskId: id, task: { kind, status: 'SUCCESS' } },
      select: { producedVersion: { select: { id: true, documentId: true } } },
    });
    const version = result?.producedVersion;
    if (!version) throw new NotFoundException('Generated document not found');
    await this.access.requireDocument(
      this.db,
      actor,
      version.documentId,
      'document.read',
    );
    const file = await this.db.documentFile.findFirst({
      where: {
        versionId: version.id,
        role,
        object: { status: 'ATTACHED', mediaType: mime },
      },
      select: { object: { select: { objectKey: true } } },
    });
    if (!file) throw new NotFoundException('Generated file not found');
    return { stream: await this.storage.download(file.object.objectKey), mime };
  }
}
