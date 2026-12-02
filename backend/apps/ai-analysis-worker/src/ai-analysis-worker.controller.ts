import { Controller, Get } from '@nestjs/common';
import { AiAnalysisWorkerService } from './ai-analysis-worker.service.js';

@Controller()
export class AiAnalysisWorkerController {
  constructor(
    private readonly aiAnalysisWorkerService: AiAnalysisWorkerService,
  ) {}
}
