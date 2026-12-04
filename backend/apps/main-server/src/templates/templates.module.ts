import { Module } from '@nestjs/common';
import { PrismaModule } from '@database/prisma.module.js';
import { DraftGenerationModule } from '@domain/assistant/draft-generation.module.js';
import { DraftGenerationController } from './draft-generation.controller.js';
import { ObjectStorageModule } from '@documents/object-storage.module.js';
import { EmployeeSessionModule } from '../auth/employee-session.module.js';
import { TemplatesController } from './templates.controller.js';

@Module({
  imports: [
    PrismaModule,
    EmployeeSessionModule,
    ObjectStorageModule,
    DraftGenerationModule,
  ],
  controllers: [TemplatesController, DraftGenerationController],
})
export class TemplatesModule {}
