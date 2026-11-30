import { Module } from '@nestjs/common';
import { AiAnalysisWorkerController } from './ai-analysis-worker.controller.js';
import { AiAnalysisWorkerService } from './ai-analysis-worker.service.js';
import { ConfigModule } from '@nestjs/config';
import { validate } from '@common/config/env.validation.js';
import appConfig from '@common/config/app.config.js';
import rabbitmqConfig from '@common/config/rabbitmq.config.js';
import databaseConfig from '@common/config/database.config.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, rabbitmqConfig, databaseConfig],
      validate,
    }),
  ],
  controllers: [AiAnalysisWorkerController],
  providers: [AiAnalysisWorkerService],
})
export class AiAnalysisWorkerModule {}
