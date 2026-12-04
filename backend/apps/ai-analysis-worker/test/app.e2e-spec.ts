import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AiAnalysisWorkerModule } from './../src/ai-analysis-worker.module.js';
import { SchedulerRegistry } from '@nestjs/schedule';
import { PrismaService } from '@database/prisma.service.js';
import { RecoverySchedulerService } from './../src/recovery-scheduler/recovery-scheduler.service.js';

describe('AiAnalysisWorkerController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AiAnalysisWorkerModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('does not expose a public root handler', () => {
    return request(app.getHttpServer()).get('/').expect(404);
  });

  it('registers RabbitMQ recovery', () => {
    expect(
      app.get(SchedulerRegistry).getCronJob('vitality-ai-recovery'),
    ).toBeDefined();
  });

  it.runIf(Boolean(process.env.VITALITY_DOMAIN_TEST_DATABASE_URL))(
    'recovers a legacy task through RabbitMQ and persists its result',
    async () => {
      const url = new URL(process.env.DATABASE_URL!);
      if (
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        !/^\/vitality_domain_test_[a-z0-9]+$/.test(url.pathname)
      ) {
        throw new Error('Recovery test requires an isolated local database');
      }
      const prisma = app.get(PrismaService);
      const task = await prisma.analysisTask.create({
        data: {
          track: 'SURVEILLANCE',
          type: 'IMAGE',
          status: 'PROCESSING',
          leaseExpiresAt: new Date(Date.now() - 60_000),
        },
      });
      await app.get(RecoverySchedulerService).resendTasks();
      await expect
        .poll(
          () =>
            prisma.analysisTask.findUnique({
              where: { id: task.id },
              select: { status: true },
            }),
          { timeout: 5000, interval: 100 },
        )
        .toMatchObject({ status: 'SUCCESS' });
    },
    10000,
  );

  afterEach(async () => {
    await app.close();
  });
});
