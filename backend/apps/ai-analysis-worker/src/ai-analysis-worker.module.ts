import { Module } from '@nestjs/common';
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

@Module({
  imports: [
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
  ],
  controllers: [AiAnalysisWorkerController],
  providers: [AiAnalysisWorkerService],
})
export class AiAnalysisWorkerModule {}
