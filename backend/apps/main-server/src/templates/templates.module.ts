import { Module } from '@nestjs/common';
import { PrismaModule } from '@database/prisma.module.js';
import { DraftGenerationModule } from '@domain/assistant/draft-generation.module.js';
import { DraftGenerationController } from './draft-generation.controller.js';
import { ObjectStorageModule } from '@documents/object-storage.module.js';
import { EmployeeSessionModule } from '../auth/employee-session.module.js';
import { TemplatesController } from './templates.controller.js';
import { DocumentEditController } from './document-edit.controller.js';
import { DocumentEditService } from '@domain/assistant/document-edit.service.js';
import {
  DocumentAiProvider,
  OllamaDocumentAiProvider,
} from '@documents/document-ai.provider.js';

@Module({
  imports: [
    PrismaModule,
    EmployeeSessionModule,
    ObjectStorageModule,
    DraftGenerationModule,
  ],
  controllers: [
    TemplatesController,
    DraftGenerationController,
    DocumentEditController,
  ],
  providers: [
    DocumentEditService,
    { provide: DocumentAiProvider, useClass: OllamaDocumentAiProvider },
  ],
})
export class TemplatesModule {}
