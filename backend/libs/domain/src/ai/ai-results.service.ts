import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@database/generated/prisma/client.js';
import { PrismaService } from '@database/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  type Actor,
  AuthorizationService,
} from '../access/authorization.service.js';

type Citation = {
  chunkId: string;
  startOffset: number;
  endOffset: number;
  quoteText: string;
  purpose: string;
};

@Injectable()
export class AiResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  /** Prepares a typed run without sending it to the legacy RabbitMQ queue. */
  prepare(
    actor: Actor,
    subjectVersionId: string,
    sourceVersionIds: readonly string[] = [],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const versionIds = [...new Set([subjectVersionId, ...sourceVersionIds])];
      const versions = await tx.documentVersion.findMany({
        where: { id: { in: versionIds } },
      });
      if (
        versions.length !== versionIds.length ||
        versions.some(({ sealedAt }) => sealedAt === null)
      ) {
        throw new ConflictException('Analysis requires sealed input versions');
      }
      for (const version of versions) {
        await this.authorization.requireDocument(
          tx,
          actor,
          version.documentId,
          version.id === subjectVersionId ? 'ai.run' : 'document.read',
        );
      }
      const task = await tx.analysisTask.create({
        data: {
          track: 'DOCUMENTS',
          type: 'DOCUMENT',
          kind: 'DOCUMENT_ANALYSIS',
          createdById: actor.userId,
          requesterEmployeeId: actor.employeeId,
          documentVersionId: subjectVersionId,
          inputVersions: {
            createMany: {
              data: versionIds.map((versionId) => ({
                versionId,
                purpose: 'analysis-input',
              })),
            },
          },
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'DOCUMENT_ANALYSIS_PREPARED',
        resourceType: 'AnalysisTask',
        resourceKey: task.id,
        metadata: { subjectVersionId },
      });
      return task;
    });
  }

  /** Persists a validated result for a typed run, inside the worker's fenced commit. */
  complete(
    actor: Actor,
    taskId: string,
    token: number,
    input: {
      schemaVersion: string;
      provider: string;
      model: string;
      promptVersion: string;
      payload: Prisma.InputJsonValue;
      sources: readonly Citation[];
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "analysisTask" WHERE "id" = ${taskId} FOR UPDATE`;
      const task = await this.authorizeRun(tx, actor, taskId, 'ai.run');
      if (
        task.status !== 'PROCESSING' ||
        task.fencingToken !== token ||
        !task.leaseExpiresAt ||
        task.leaseExpiresAt <= new Date() ||
        task.kind !== 'DOCUMENT_ANALYSIS'
      ) {
        throw new ConflictException('No valid lease for this analysis result');
      }

      const pinned = new Set(
        task.inputVersions.map(({ versionId }) => versionId),
      );
      if (task.documentVersionId) pinned.add(task.documentVersionId);
      if (
        task.inputVersions.some(({ version }) => !version.sealedAt) ||
        (task.documentVersion && !task.documentVersion.sealedAt)
      ) {
        throw new ConflictException('Analysis sources must be sealed versions');
      }
      const chunks = await tx.extractionChunk.findMany({
        where: {
          id: { in: [...new Set(input.sources.map(({ chunkId }) => chunkId))] },
        },
        include: {
          extraction: { select: { file: { select: { versionId: true } } } },
        },
      });
      const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]));
      const seen = new Set<string>();
      for (const source of input.sources) {
        const chunk = byId.get(source.chunkId);
        if (
          !chunk ||
          !pinned.has(chunk.extraction.file.versionId) ||
          !Number.isInteger(source.startOffset) ||
          !Number.isInteger(source.endOffset) ||
          source.startOffset < chunk.startOffset ||
          source.endOffset > chunk.endOffset ||
          source.startOffset >= source.endOffset ||
          !source.quoteText.trim() ||
          chunk.text.slice(
            source.startOffset - chunk.startOffset,
            source.endOffset - chunk.startOffset,
          ) !== source.quoteText
        ) {
          throw new ConflictException(
            'Source does not match the pinned document excerpt',
          );
        }
        seen.add(chunk.extraction.file.versionId);
      }
      if ([...pinned].some((id) => !seen.has(id))) {
        throw new ConflictException(
          'Every pinned source version must be represented in the evidence',
        );
      }

      const now = new Date();
      const completed = await tx.analysisTask.updateMany({
        where: {
          id: taskId,
          status: 'PROCESSING',
          fencingToken: token,
          leaseExpiresAt: { gt: now },
        },
        data: {
          status: 'SUCCESS',
          completedAt: now,
          leaseExpiresAt: null,
          recoveryScheduledAt: null,
          error: null,
        },
      });
      if (!completed.count)
        throw new ConflictException('Analysis lease expired');
      const { sources, ...result } = input;
      const saved = await tx.aiResult.create({
        data: {
          ...result,
          taskId,
          sources: { createMany: { data: [...sources] } },
        },
      });
      await this.audit.append(tx, {
        actorEmployeeId: actor.employeeId,
        action: 'DOCUMENT_ANALYSIS_COMPLETED',
        resourceType: 'AnalysisTask',
        resourceKey: taskId,
        metadata: { resultId: saved.id, evidenceCount: sources.length },
      });
      return saved;
    });
  }

  get(actor: Actor, taskId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        await this.authorizeRun(tx, actor, taskId, 'document.read');
        const result = await tx.aiResult.findUnique({
          where: { taskId },
          include: {
            sources: {
              include: {
                chunk: {
                  select: {
                    extraction: {
                      select: {
                        file: {
                          select: { version: { select: { documentId: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
            producedVersion: { select: { documentId: true } },
          },
        });
        if (!result) throw new NotFoundException('Analysis result not found');
        const documents = new Set(
          result.sources.map(
            ({ chunk }) => chunk.extraction.file.version.documentId,
          ),
        );
        if (result.producedVersion)
          documents.add(result.producedVersion.documentId);
        for (const documentId of documents)
          await this.authorization.requireDocument(
            tx,
            actor,
            documentId,
            'document.read',
          );
        return result;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  private async authorizeRun(
    tx: Prisma.TransactionClient,
    actor: Actor,
    taskId: string,
    action: 'ai.run' | 'document.read',
  ) {
    const task = await tx.analysisTask.findFirst({
      where: {
        id: taskId,
        requesterEmployeeId: actor.employeeId,
        kind: { not: null },
      },
      include: {
        documentVersion: true,
        inputVersions: { include: { version: true } },
      },
    });
    if (!task) throw new NotFoundException('Analysis task not found');
    const documents = new Set(
      task.inputVersions.map(({ version }) => version.documentId),
    );
    if (task.documentVersion) documents.add(task.documentVersion.documentId);
    if (!documents.size)
      await this.authorization.requirePermission(tx, actor, action, null);
    for (const documentId of documents)
      await this.authorization.requireDocument(tx, actor, documentId, action);
    return task;
  }
}
