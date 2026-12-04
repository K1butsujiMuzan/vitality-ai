import { Module } from '@nestjs/common';
import { PrismaModule } from '@database/prisma.module.js';
import { AuthorizationService } from './access/authorization.service.js';
import { PeopleService } from './access/people.service.js';
import { AuditService } from './audit/audit.service.js';
import { DocumentLifecycleService } from './documents/document-lifecycle.service.js';
import { StoredObjectsService } from './documents/stored-objects.service.js';
import { TemplateVersionsService } from './documents/template-versions.service.js';
import { ApprovalsService } from './workflow/approvals.service.js';
import { TasksService } from './workflow/tasks.service.js';
import { TemplateSnapshotsService } from './ai/template-snapshots.service.js';
import { AiResultsService } from './ai/ai-results.service.js';
import { DocumentRelationsService } from './documents/document-relations.service.js';

@Module({
  imports: [PrismaModule],
  providers: [AuthorizationService, AuditService, PeopleService],
  exports: [AuthorizationService, AuditService, PeopleService],
})
class DomainAccessModule {}

@Module({
  imports: [PrismaModule, DomainAccessModule],
  providers: [
    StoredObjectsService,
    DocumentLifecycleService,
    TemplateVersionsService,
    DocumentRelationsService,
  ],
  exports: [
    StoredObjectsService,
    DocumentLifecycleService,
    TemplateVersionsService,
    DocumentRelationsService,
  ],
})
class DomainDocumentsModule {}

@Module({
  imports: [PrismaModule, DomainAccessModule],
  providers: [ApprovalsService, TasksService],
  exports: [ApprovalsService, TasksService],
})
class DomainWorkflowModule {}

@Module({
  imports: [PrismaModule, DomainAccessModule],
  providers: [TemplateSnapshotsService, AiResultsService],
  exports: [TemplateSnapshotsService, AiResultsService],
})
class DomainAiModule {}

@Module({
  imports: [
    DomainAccessModule,
    DomainDocumentsModule,
    DomainWorkflowModule,
    DomainAiModule,
  ],
  exports: [
    DomainAccessModule,
    DomainDocumentsModule,
    DomainWorkflowModule,
    DomainAiModule,
  ],
})
export class DomainFoundationModule {}
