import { Module } from '@nestjs/common';
import { PrismaModule } from '@database/prisma.module.js';
import { ObjectStorageModule } from '@documents/object-storage.module.js';
import { DomainFoundationModule } from '../domain-foundation.module.js';
import { DraftGenerationService } from './draft-generation.service.js';
import { DocxFillingService, PdfConversionService } from './docx.service.js';

@Module({
  imports: [PrismaModule, ObjectStorageModule, DomainFoundationModule],
  providers: [DraftGenerationService, DocxFillingService, PdfConversionService],
  exports: [DraftGenerationService, DocxFillingService, PdfConversionService],
})
export class DraftGenerationModule {}
