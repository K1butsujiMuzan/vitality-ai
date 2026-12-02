import { Module } from '@nestjs/common';
import { AiAnalysisWorkerController } from './ai-analysis-worker.controller.js';
import { AiAnalysisWorkerService } from './ai-analysis-worker.service.js';
import { ConfigModule } from '@nestjs/config';
import { validate } from '@common/config/env.validation.js';
import appConfig from '@common/config/app.config.js';
import rabbitmqConfig from '@common/config/rabbitmq.config.js';
import databaseConfig from '@common/config/database.config.js';
import { PrismaService } from '@database/prisma.service.js';
import { RabbitmqService } from '@rabbitmq/rabbitmq.service.js';
import { RecoveryModule } from './recovery/recovery.module.js';
import { RecoverySchedulerModule } from './recovery-scheduler/recovery-scheduler.module.js';
import { WorkerRabbitmqModule } from './worker-rabbitmq/worker-rabbitmq.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, rabbitmqConfig, databaseConfig],
      validate,
    }),
    PrismaService,
    RabbitmqService,
    RecoveryModule,
    RecoverySchedulerModule,
    WorkerRabbitmqModule,
  ],
  controllers: [AiAnalysisWorkerController],
  providers: [AiAnalysisWorkerService],
})
export class AiAnalysisWorkerModule {}
