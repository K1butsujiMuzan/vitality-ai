import { Module } from '@nestjs/common';
import { AiAnalysisWorkerController } from './ai-analysis-worker.controller.js';
import { AiAnalysisWorkerService } from './ai-analysis-worker.service.js';

@Module({
  imports: [],
  controllers: [AiAnalysisWorkerController],
  providers: [AiAnalysisWorkerService],
})
export class AiAnalysisWorkerModule {}
