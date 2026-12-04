import { Module } from '@nestjs/common';
import { AiService } from './ai.service.js';
import { AiController } from './ai.controller.js';
import { AiDocumentAnalysisService } from './ai-document-analysis.service.js';
import {
  DocumentAiProvider,
  OllamaDocumentAiProvider,
} from '@documents/document-ai.provider.js';

@Module({
  controllers: [AiController],
  providers: [
    AiService,
    AiDocumentAnalysisService,
    { provide: DocumentAiProvider, useClass: OllamaDocumentAiProvider },
  ],
  exports: [AiDocumentAnalysisService],
})
export class AiModule {}
