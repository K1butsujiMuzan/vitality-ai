import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AiAnalysisWorkerController } from './ai-analysis-worker.controller.js';
import { AiAnalysisWorkerService } from './ai-analysis-worker.service.js';
import { ConfigModule } from '@nestjs/config';
import { validate } from '@common/config/env.validation.js';
import appConfig from '@common/config/app.config.js';
import rabbitmqConfig from '@common/config/rabbitmq.config.js';
import databaseConfig from '@common/config/database.config.js';
import { PrismaModule } from '@database/prisma.module.js';
import { RabbitmqModule } from '@rabbitmq/rabbitmq.module.js';

import { RecoveryModule } from './recovery/recovery.module.js';
import { RecoverySchedulerModule } from './recovery-scheduler/recovery-scheduler.module.js';
import { WorkerRabbitmqModule } from './worker-rabbitmq/worker-rabbitmq.module.js';
import { AiModule } from './ai/ai.module.js';
import { DocumentStorageModule } from '@documents/document-storage.js';
import { DraftGenerationModule } from '@domain/assistant/draft-generation.module.js';
import { RenderDispatcherService } from './recovery-scheduler/render-dispatcher.service.js';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, rabbitmqConfig, databaseConfig],
      validate,
    }),
    PrismaModule,
    RabbitmqModule,
    RecoveryModule,
    RecoverySchedulerModule,
    WorkerRabbitmqModule,
    AiModule,
    DocumentStorageModule,
    DraftGenerationModule,
  ],
  controllers: [AiAnalysisWorkerController],
  providers: [AiAnalysisWorkerService, RenderDispatcherService],
})
export class AiAnalysisWorkerModule {}
