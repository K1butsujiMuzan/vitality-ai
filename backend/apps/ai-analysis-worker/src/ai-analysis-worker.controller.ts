import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { AiAnalysisWorkerService } from './ai-analysis-worker.service.js';
import { PdfConversionService } from '@domain/assistant/docx.service.js';

@Controller()
export class AiAnalysisWorkerController {
  constructor(
    private readonly aiAnalysisWorkerService: AiAnalysisWorkerService,
    private readonly pdf: PdfConversionService,
  ) {}

  @Get('ready/render')
  async readiness() {
    if (!this.aiAnalysisWorkerService.isRenderReady())
      throw new ServiceUnavailableException('Render consumer unavailable');
    try {
      await this.pdf.checkAvailable();
    } catch {
      throw new ServiceUnavailableException('PDF converter unavailable');
    }
    return { ready: true };
  }
}
