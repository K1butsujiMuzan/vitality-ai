import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Inject,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
import databaseConfig from '@common/config/database.config.js';
import { type ConfigType } from '@nestjs/config';
import { AiTaskAnalysisResult, aiTaskResultSchema } from '@common/index.js';
import {
  type DocumentResult,
  documentResultSchema,
} from '@common/schemas/analysis/document.schema.js';

import {
  ClaimTaskResult,
  SaveAnalysisTaskResult,
} from './types/analysis-task.types.js';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(
    @Inject(databaseConfig.KEY)
    private readonly config: ConfigType<typeof databaseConfig>,
  ) {
    const adapter = new PrismaPg({
      connectionString: config.connUrl,
    });

    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async claimTask(
    taskId: string,
    kind: 'DOCUMENT_ANALYSIS' | 'TEMPLATE_RENDER' | null = null,
    delivery = 0,
  ): Promise<ClaimTaskResult> {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + 5 * 60_000);
    const [data] = await this.analysisTask.updateManyAndReturn({
      data: {
        status: 'PROCESSING',
        fencingToken: {
          increment: 1,
        },
        startedAt: now,
        error: null,
        leaseExpiresAt,
        recoveryScheduledAt: null,
        attemptCount: {
          increment: 1,
        },
      },
      where: {
        id: taskId,
        kind,
        OR: [
          { status: 'CREATED' },
          { status: 'SENT' },
          ...(kind === 'TEMPLATE_RENDER'
            ? [{ status: 'FAILED' as const, attemptCount: { lt: 3 } }]
            : []),
          {
            status: 'PROCESSING',
            leaseExpiresAt: { lte: now },
          },
        ],
        ...(kind === 'TEMPLATE_RENDER'
          ? {
              attemptCount: { lt: 3 },
              renderSnapshot: { isNot: null },
              dispatchGeneration: delivery,
              ...(delivery > 0 && {
                status: 'CREATED' as const,
                AND: [
                  { OR: [{ nextRunAt: null }, { nextRunAt: { lte: now } }] },
                ],
              }),
            }
          : {}),
      },
      select: {
        status: true,
        startedAt: true,
        leaseExpiresAt: true,
        fencingToken: true,
        attemptCount: true,
      },
    });
    if (!data) {
      return {
        taskId,
        success: false,
        data: null,
      };
    }
    return {
      taskId,
      success: true,
      data,
    };
  }

  async renewLease(taskId: string, token: number) {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + 5 * 60_000);
    const result = await this.analysisTask.updateMany({
      data: {
        leaseExpiresAt: leaseExpiresAt,
      },
      where: {
        id: taskId,
        status: 'PROCESSING',
        fencingToken: token,
        OR: [{ track: { not: 'DOCUMENTS' } }, { error: null }],
        leaseExpiresAt: {
          gt: now,
        },
      },
    });
    return result.count === 1;
  }

  async saveAnalysisTask(
    taskId: string,
    token: number,
    analysisTask: AiTaskAnalysisResult | DocumentResult,
    track?: 'DOCUMENTS',
  ): Promise<SaveAnalysisTaskResult> {
    const now = new Date();
    const schema =
      track === 'DOCUMENTS' ? documentResultSchema : aiTaskResultSchema;
    const validData = schema.safeParse(analysisTask);

    if (!validData.success) {
      throw new Error('AI analysis result validation failed');
    }

    const result = await this.analysisTask.updateMany({
      data: {
        result: validData.data,
        status: 'SUCCESS',
        error: null,
        completedAt: now,
        leaseExpiresAt: null,
        recoveryScheduledAt: null,
      },
      where: {
        id: taskId,
        track: track ?? { not: 'DOCUMENTS' },
        status: 'PROCESSING',
        fencingToken: token,
        leaseExpiresAt: {
          gt: now,
        },
      },
    });
    if (result.count === 1) {
      return {
        success: true,
        data: {
          id: taskId,
          fencingToken: token,
          result: validData.data,
          status: 'SUCCESS',
          completedAt: now,
        },
      };
    }
    return {
      success: false,
      data: null,
    };
  }

  async recordDocumentFailure(
    taskId: string,
    token: number,
    error: string,
    terminal: boolean,
  ) {
    const now = new Date();
    const result = await this.analysisTask.updateMany({
      where: {
        id: taskId,
        track: 'DOCUMENTS',
        status: 'PROCESSING',
        fencingToken: token,
        leaseExpiresAt: { gt: now },
      },
      data: terminal
        ? {
            status: 'FAILED',
            error,
            completedAt: now,
            leaseExpiresAt: null,
            recoveryScheduledAt: null,
          }
        : { error, leaseExpiresAt: now, recoveryScheduledAt: null },
    });
    return result.count === 1;
  }
}
