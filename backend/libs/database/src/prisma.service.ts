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
import { type AnalysisTaskDto } from './dto/analysis-task.dto.js';
import { analysisResultSchema } from '@common/index.js';
import { ClaimedTask } from '@common/types/index.js';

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

  async claimTask(taskId: string): Promise<
    | {
        taskId: string;
        success: false;
        count: 0;
        data: null;
      }
    | {
        taskId: string;
        success: true;
        count: 1;
        data: ClaimedTask;
      }
  > {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + 5 * 60_000);
    const [data] = await this.analysisTask.updateManyAndReturn({
      data: {
        status: 'PROCESSING',
        fencingToken: {
          increment: 1,
        },
        startedAt: now,
        leaseExpiresAt,
        recoveryScheduledAt: null,
        attemptCount: {
          increment: 1,
        },
      },
      where: {
        id: taskId,
        OR: [
          { status: 'SENT' },
          {
            status: 'PROCESSING',
            leaseExpiresAt: { lt: now },
          },
        ],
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
        count: 0,
        data: null,
      };
    }
    return {
      taskId,
      success: true,
      count: 1,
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
    analysisTask: AnalysisTaskDto,
  ) {
    const now = new Date();

    const validation = analysisResultSchema.safeParse(analysisTask.result);

    if (!validation.success) {
      throw new Error(`Invalid AI result: ${validation.error.message}`);
    }

    const validData = validation.data;

    const result = await this.analysisTask.updateMany({
      data: {
        result: validData,
        status: 'SUCCESS',
        completedAt: now,
        leaseExpiresAt: null,
        recoveryScheduledAt: null,
      },
      where: {
        id: taskId,
        status: 'PROCESSING',
        fencingToken: token,
        leaseExpiresAt: {
          gt: now,
        },
      },
    });
    return {
      success: result.count === 1,
      data:
        result.count === 1
          ? {
              id: taskId,
              fencingToken: token,
              result: validData,
              status: 'SUCCESS',
              completedAt: now,
            }
          : null,
    };
  }
}
