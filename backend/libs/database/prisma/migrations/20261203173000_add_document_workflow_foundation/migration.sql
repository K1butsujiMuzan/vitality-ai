BEGIN;

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('INACTIVE', 'ACTIVE');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED', 'DELETED');

-- CreateEnum
CREATE TYPE "DocumentVersionStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'REWORK_REQUIRED', 'WITHDRAWN', 'REGISTERED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "DocumentAccessClass" AS ENUM ('DEPARTMENT', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "StoredObjectStatus" AS ENUM ('PENDING', 'VERIFIED', 'ATTACHED', 'DELETING', 'DELETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "StoredObjectOwnerKind" AS ENUM ('DOCUMENT_FILE', 'TEMPLATE_VERSION');

-- CreateEnum
CREATE TYPE "DocumentRelationStatus" AS ENUM ('CANDIDATE', 'CONFIRMED', 'REVOKED');

-- CreateEnum
CREATE TYPE "TemplateVersionStatus" AS ENUM ('DRAFT', 'APPROVED', 'RETIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PLANNED', 'RUNNING', 'BLOCKED', 'APPROVED', 'RETURNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ApprovalStepStatus" AS ENUM ('PENDING', 'ACTIVE', 'APPROVED', 'RETURNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ApprovalActionKind" AS ENUM ('APPROVED', 'RETURNED', 'REASSIGNED', 'CANCELLED', 'BLOCKED', 'RESUMED');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TaskAssignmentStatus" AS ENUM ('ACTIVE', 'ENDED');

-- AlterTable
ALTER TABLE "analysisTask" ADD COLUMN     "dispatchGeneration" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "documentVersionId" UUID,
ADD COLUMN     "inputRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "kind" TEXT,
ADD COLUMN     "nextRunAt" TIMESTAMPTZ(3),
ADD COLUMN     "requestKey" TEXT,
ADD COLUMN     "requesterEmployeeId" UUID,
ADD COLUMN     "templateVersionId" UUID;

-- CreateTable
CREATE TABLE "Department" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "parentId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Position" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Position_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" UUID NOT NULL,
    "userId" TEXT,
    "personnelCode" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "departmentId" UUID NOT NULL,
    "positionId" UUID NOT NULL,
    "status" "EmployeeStatus" NOT NULL DEFAULT 'INACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "roleId" UUID NOT NULL,
    "permissionCode" TEXT NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("roleId","permissionCode")
);

-- CreateTable
CREATE TABLE "RoleAssignment" (
    "id" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "departmentId" UUID,
    "validFrom" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "RoleAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentGrant" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "grantedById" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "validUntil" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "DocumentGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "ownerEmployeeId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "accessClass" "DocumentAccessClass" NOT NULL DEFAULT 'RESTRICTED',
    "registrySeries" TEXT,
    "number" TEXT,
    "registeredOn" DATE,
    "effectiveVersionId" UUID,
    "workingVersionId" UUID,
    "lockVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentVersion" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "predecessorId" UUID,
    "templateVersionId" UUID,
    "revision" INTEGER NOT NULL,
    "status" "DocumentVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "sealedAt" TIMESTAMPTZ(3),
    "manifestHash" TEXT,
    "jurisdiction" TEXT,
    "officialSourceUrl" TEXT,
    "officialEditionKey" TEXT,
    "validFrom" DATE,
    "validUntil" DATE,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DocumentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoredObject" (
    "id" UUID NOT NULL,
    "objectKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "providerVersionId" TEXT,
    "sha256" TEXT,
    "expectedBytes" BIGINT NOT NULL,
    "verifiedBytes" BIGINT,
    "status" "StoredObjectStatus" NOT NULL DEFAULT 'PENDING',
    "ownerKind" "StoredObjectOwnerKind",
    "createdById" UUID,
    "uploadExpiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "StoredObject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentFile" (
    "id" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "objectId" UUID NOT NULL,
    "objectKind" "StoredObjectOwnerKind" NOT NULL DEFAULT 'DOCUMENT_FILE',
    "role" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,

    CONSTRAINT "DocumentFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentRelation" (
    "id" UUID NOT NULL,
    "sourceVersionId" UUID NOT NULL,
    "targetVersionId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "status" "DocumentRelationStatus" NOT NULL DEFAULT 'CANDIDATE',
    "evidenceLocator" JSONB,

    CONSTRAINT "DocumentRelation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentTemplate" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "departmentId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "DocumentTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TemplateVersion" (
    "id" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "objectId" UUID NOT NULL,
    "objectKind" "StoredObjectOwnerKind" NOT NULL DEFAULT 'TEMPLATE_VERSION',
    "createdById" UUID NOT NULL,
    "approvedById" UUID,
    "revokedById" UUID,
    "revision" INTEGER NOT NULL,
    "status" "TemplateVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "revocationReason" TEXT,
    "manifestHash" TEXT NOT NULL,

    CONSTRAINT "TemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TemplateField" (
    "id" UUID NOT NULL,
    "templateVersionId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL,
    "validationRules" JSONB NOT NULL,
    "defaultValue" JSONB,
    "ordinal" INTEGER NOT NULL,

    CONSTRAINT "TemplateField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Approval" (
    "id" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "initiatedById" UUID NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PLANNED',
    "runNumber" INTEGER NOT NULL,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Approval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalStep" (
    "id" UUID NOT NULL,
    "approvalId" UUID NOT NULL,
    "assigneeId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "ApprovalStepStatus" NOT NULL DEFAULT 'PENDING',
    "dueAt" TIMESTAMPTZ(3),

    CONSTRAINT "ApprovalStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalAction" (
    "id" UUID NOT NULL,
    "stepId" UUID NOT NULL,
    "actorId" UUID,
    "previousAssigneeId" UUID,
    "newAssigneeId" UUID,
    "kind" "ApprovalActionKind" NOT NULL,
    "comment" TEXT,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestId" UUID NOT NULL,

    CONSTRAINT "ApprovalAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" UUID NOT NULL,
    "sourceVersionId" UUID,
    "createdById" UUID NOT NULL,
    "reviewerEmployeeId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'OPEN',
    "dueAt" TIMESTAMPTZ(3),
    "lockVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskAssignment" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "status" "TaskAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "assignedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TaskAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalysisInputVersion" (
    "taskId" TEXT NOT NULL,
    "versionId" UUID NOT NULL,
    "purpose" TEXT NOT NULL,

    CONSTRAINT "AnalysisInputVersion_pkey" PRIMARY KEY ("taskId","versionId","purpose")
);

-- CreateTable
CREATE TABLE "TemplateRenderSnapshot" (
    "taskId" TEXT NOT NULL,
    "templateVersionId" UUID NOT NULL,
    "inputRevision" INTEGER NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "valuesWithProvenance" JSONB NOT NULL,
    "snapshotSha256" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TemplateRenderSnapshot_pkey" PRIMARY KEY ("taskId")
);

-- CreateTable
CREATE TABLE "AiResult" (
    "id" UUID NOT NULL,
    "taskId" TEXT NOT NULL,
    "producedVersionId" UUID,
    "schemaVersion" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Extraction" (
    "id" UUID NOT NULL,
    "fileId" UUID NOT NULL,
    "pipelineVersion" TEXT NOT NULL,
    "sourceSha256" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Extraction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtractionChunk" (
    "id" UUID NOT NULL,
    "extractionId" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "page" INTEGER,
    "startOffset" INTEGER NOT NULL,
    "endOffset" INTEGER NOT NULL,
    "locator" JSONB NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "ExtractionChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiSource" (
    "id" UUID NOT NULL,
    "resultId" UUID NOT NULL,
    "chunkId" UUID NOT NULL,
    "startOffset" INTEGER NOT NULL,
    "endOffset" INTEGER NOT NULL,
    "quoteText" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,

    CONSTRAINT "AiSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorEmployeeId" UUID,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceKey" TEXT NOT NULL,
    "correlationId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "metadata" JSONB NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" UUID NOT NULL,
    "eventType" TEXT NOT NULL,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "dedupKey" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMPTZ(3),
    "lockedUntil" TIMESTAMPTZ(3),
    "publishAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockToken" UUID,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Department_code_key" ON "Department"("code");

-- CreateIndex
CREATE INDEX "Department_parentId_idx" ON "Department"("parentId");

-- CreateIndex
CREATE UNIQUE INDEX "Position_code_key" ON "Position"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_userId_key" ON "Employee"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_personnelCode_key" ON "Employee"("personnelCode");

-- CreateIndex
CREATE INDEX "Employee_departmentId_status_idx" ON "Employee"("departmentId", "status");

-- CreateIndex
CREATE INDEX "Employee_positionId_idx" ON "Employee"("positionId");

-- CreateIndex
CREATE UNIQUE INDEX "Role_code_key" ON "Role"("code");

-- CreateIndex
CREATE INDEX "RolePermission_permissionCode_idx" ON "RolePermission"("permissionCode");

-- CreateIndex
CREATE INDEX "RoleAssignment_employeeId_revokedAt_idx" ON "RoleAssignment"("employeeId", "revokedAt");

-- CreateIndex
CREATE INDEX "RoleAssignment_departmentId_idx" ON "RoleAssignment"("departmentId");

-- CreateIndex
CREATE INDEX "DocumentGrant_employeeId_documentId_idx" ON "DocumentGrant"("employeeId", "documentId");

-- CreateIndex
CREATE INDEX "Document_departmentId_status_updatedAt_idx" ON "Document"("departmentId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "Document_ownerEmployeeId_idx" ON "Document"("ownerEmployeeId");

-- CreateIndex
CREATE INDEX "Document_registrySeries_number_registeredOn_idx" ON "Document"("registrySeries", "number", "registeredOn");

-- CreateIndex
CREATE INDEX "DocumentVersion_documentId_status_idx" ON "DocumentVersion"("documentId", "status");

-- CreateIndex
CREATE INDEX "DocumentVersion_predecessorId_documentId_idx" ON "DocumentVersion"("predecessorId", "documentId");

-- CreateIndex
CREATE INDEX "DocumentVersion_templateVersionId_idx" ON "DocumentVersion"("templateVersionId");

-- CreateIndex
CREATE INDEX "DocumentVersion_jurisdiction_validFrom_idx" ON "DocumentVersion"("jurisdiction", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_id_documentId_key" ON "DocumentVersion"("id", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_documentId_revision_key" ON "DocumentVersion"("documentId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "StoredObject_objectKey_key" ON "StoredObject"("objectKey");

-- CreateIndex
CREATE INDEX "StoredObject_status_uploadExpiresAt_idx" ON "StoredObject"("status", "uploadExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "StoredObject_id_ownerKind_key" ON "StoredObject"("id", "ownerKind");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentFile_objectId_key" ON "DocumentFile"("objectId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentFile_versionId_role_ordinal_key" ON "DocumentFile"("versionId", "role", "ordinal");

-- CreateIndex
CREATE INDEX "DocumentRelation_targetVersionId_kind_idx" ON "DocumentRelation"("targetVersionId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentRelation_sourceVersionId_targetVersionId_kind_key" ON "DocumentRelation"("sourceVersionId", "targetVersionId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentTemplate_code_key" ON "DocumentTemplate"("code");

-- CreateIndex
CREATE INDEX "DocumentTemplate_kind_active_idx" ON "DocumentTemplate"("kind", "active");

-- CreateIndex
CREATE UNIQUE INDEX "TemplateVersion_objectId_key" ON "TemplateVersion"("objectId");

-- CreateIndex
CREATE INDEX "TemplateVersion_templateId_status_idx" ON "TemplateVersion"("templateId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TemplateVersion_templateId_revision_key" ON "TemplateVersion"("templateId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "TemplateField_templateVersionId_key_key" ON "TemplateField"("templateVersionId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "TemplateField_templateVersionId_ordinal_key" ON "TemplateField"("templateVersionId", "ordinal");

-- CreateIndex
CREATE INDEX "Approval_status_startedAt_idx" ON "Approval"("status", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Approval_versionId_runNumber_key" ON "Approval"("versionId", "runNumber");

-- CreateIndex
CREATE INDEX "ApprovalStep_assigneeId_status_dueAt_idx" ON "ApprovalStep"("assigneeId", "status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalStep_approvalId_sequence_key" ON "ApprovalStep"("approvalId", "sequence");

-- CreateIndex
CREATE INDEX "ApprovalAction_stepId_occurredAt_idx" ON "ApprovalAction"("stepId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalAction_stepId_requestId_key" ON "ApprovalAction"("stepId", "requestId");

-- CreateIndex
CREATE INDEX "Task_sourceVersionId_idx" ON "Task"("sourceVersionId");

-- CreateIndex
CREATE INDEX "Task_status_dueAt_idx" ON "Task"("status", "dueAt");

-- CreateIndex
CREATE INDEX "Task_reviewerEmployeeId_status_idx" ON "Task"("reviewerEmployeeId", "status");

-- CreateIndex
CREATE INDEX "TaskAssignment_employeeId_status_idx" ON "TaskAssignment"("employeeId", "status");

-- CreateIndex
CREATE INDEX "AnalysisInputVersion_versionId_taskId_idx" ON "AnalysisInputVersion"("versionId", "taskId");

-- CreateIndex
CREATE INDEX "TemplateRenderSnapshot_templateVersionId_idx" ON "TemplateRenderSnapshot"("templateVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "AiResult_taskId_key" ON "AiResult"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX "AiResult_producedVersionId_key" ON "AiResult"("producedVersionId");

-- CreateIndex
CREATE INDEX "Extraction_fileId_status_idx" ON "Extraction"("fileId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Extraction_fileId_sourceSha256_pipelineVersion_key" ON "Extraction"("fileId", "sourceSha256", "pipelineVersion");

-- CreateIndex
CREATE UNIQUE INDEX "ExtractionChunk_extractionId_ordinal_key" ON "ExtractionChunk"("extractionId", "ordinal");

-- CreateIndex
CREATE INDEX "AiSource_chunkId_idx" ON "AiSource"("chunkId");

-- CreateIndex
CREATE UNIQUE INDEX "AiSource_resultId_chunkId_startOffset_endOffset_purpose_key" ON "AiSource"("resultId", "chunkId", "startOffset", "endOffset", "purpose");

-- CreateIndex
CREATE INDEX "AuditLog_resourceType_resourceKey_occurredAt_idx" ON "AuditLog"("resourceType", "resourceKey", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorEmployeeId_occurredAt_idx" ON "AuditLog"("actorEmployeeId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_dedupKey_key" ON "OutboxEvent"("dedupKey");

-- CreateIndex
CREATE INDEX "OutboxEvent_aggregateType_aggregateId_idx" ON "OutboxEvent"("aggregateType", "aggregateId");

-- CreateIndex
CREATE INDEX "analysisTask_status_nextRunAt_idx" ON "analysisTask"("status", "nextRunAt");

-- CreateIndex
CREATE INDEX "analysisTask_documentVersionId_idx" ON "analysisTask"("documentVersionId");

-- CreateIndex
CREATE INDEX "analysisTask_templateVersionId_idx" ON "analysisTask"("templateVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "analysisTask_requesterEmployeeId_kind_requestKey_key" ON "analysisTask"("requesterEmployeeId", "kind", "requestKey");

-- AddForeignKey
ALTER TABLE "analysisTask" ADD CONSTRAINT "analysisTask_requesterEmployeeId_fkey" FOREIGN KEY ("requesterEmployeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "analysisTask" ADD CONSTRAINT "analysisTask_documentVersionId_fkey" FOREIGN KEY ("documentVersionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "analysisTask" ADD CONSTRAINT "analysisTask_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "TemplateVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "Position"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentGrant" ADD CONSTRAINT "DocumentGrant_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentGrant" ADD CONSTRAINT "DocumentGrant_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentGrant" ADD CONSTRAINT "DocumentGrant_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_ownerEmployeeId_fkey" FOREIGN KEY ("ownerEmployeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_effectiveVersionId_id_fkey" FOREIGN KEY ("effectiveVersionId", "id") REFERENCES "DocumentVersion"("id", "documentId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_workingVersionId_id_fkey" FOREIGN KEY ("workingVersionId", "id") REFERENCES "DocumentVersion"("id", "documentId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_predecessorId_documentId_fkey" FOREIGN KEY ("predecessorId", "documentId") REFERENCES "DocumentVersion"("id", "documentId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "TemplateVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StoredObject" ADD CONSTRAINT "StoredObject_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentFile" ADD CONSTRAINT "DocumentFile_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentFile" ADD CONSTRAINT "DocumentFile_objectId_objectKind_fkey" FOREIGN KEY ("objectId", "objectKind") REFERENCES "StoredObject"("id", "ownerKind") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentRelation" ADD CONSTRAINT "DocumentRelation_sourceVersionId_fkey" FOREIGN KEY ("sourceVersionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentRelation" ADD CONSTRAINT "DocumentRelation_targetVersionId_fkey" FOREIGN KEY ("targetVersionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentRelation" ADD CONSTRAINT "DocumentRelation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "DocumentTemplate" ADD CONSTRAINT "DocumentTemplate_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "DocumentTemplate"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_objectId_objectKind_fkey" FOREIGN KEY ("objectId", "objectKind") REFERENCES "StoredObject"("id", "ownerKind") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TemplateField" ADD CONSTRAINT "TemplateField_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "TemplateVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Approval" ADD CONSTRAINT "Approval_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Approval" ADD CONSTRAINT "Approval_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "Approval"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApprovalAction" ADD CONSTRAINT "ApprovalAction_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "ApprovalStep"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApprovalAction" ADD CONSTRAINT "ApprovalAction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApprovalAction" ADD CONSTRAINT "ApprovalAction_previousAssigneeId_fkey" FOREIGN KEY ("previousAssigneeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ApprovalAction" ADD CONSTRAINT "ApprovalAction_newAssigneeId_fkey" FOREIGN KEY ("newAssigneeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_sourceVersionId_fkey" FOREIGN KEY ("sourceVersionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_reviewerEmployeeId_fkey" FOREIGN KEY ("reviewerEmployeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TaskAssignment" ADD CONSTRAINT "TaskAssignment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TaskAssignment" ADD CONSTRAINT "TaskAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AnalysisInputVersion" ADD CONSTRAINT "AnalysisInputVersion_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "analysisTask"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AnalysisInputVersion" ADD CONSTRAINT "AnalysisInputVersion_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TemplateRenderSnapshot" ADD CONSTRAINT "TemplateRenderSnapshot_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "analysisTask"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "TemplateRenderSnapshot" ADD CONSTRAINT "TemplateRenderSnapshot_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "TemplateVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AiResult" ADD CONSTRAINT "AiResult_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "analysisTask"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AiResult" ADD CONSTRAINT "AiResult_producedVersionId_fkey" FOREIGN KEY ("producedVersionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Extraction" ADD CONSTRAINT "Extraction_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "DocumentFile"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "ExtractionChunk" ADD CONSTRAINT "ExtractionChunk_extractionId_fkey" FOREIGN KEY ("extractionId") REFERENCES "Extraction"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AiSource" ADD CONSTRAINT "AiSource_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "AiResult"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AiSource" ADD CONSTRAINT "AiSource_chunkId_fkey" FOREIGN KEY ("chunkId") REFERENCES "ExtractionChunk"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorEmployeeId_fkey" FOREIGN KEY ("actorEmployeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Business invariants Prisma cannot express in its schema.
ALTER TABLE "Department" ADD CONSTRAINT "Department_no_self_parent"
  CHECK ("parentId" IS DISTINCT FROM "id");
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_active_requires_user"
  CHECK ("status" <> 'ACTIVE' OR "userId" IS NOT NULL);
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_valid_period"
  CHECK ("validUntil" IS NULL OR "validUntil" > "validFrom");

CREATE UNIQUE INDEX "RoleAssignment_global_open_key"
  ON "RoleAssignment" ("employeeId", "roleId")
  WHERE "departmentId" IS NULL AND "revokedAt" IS NULL;
CREATE UNIQUE INDEX "RoleAssignment_department_open_key"
  ON "RoleAssignment" ("employeeId", "roleId", "departmentId")
  WHERE "departmentId" IS NOT NULL AND "revokedAt" IS NULL;
CREATE UNIQUE INDEX "DocumentGrant_open_key"
  ON "DocumentGrant" ("documentId", "employeeId", "action") WHERE "revokedAt" IS NULL;

ALTER TABLE "Document" ADD CONSTRAINT "Document_distinct_version_pointers"
  CHECK ("effectiveVersionId" IS NULL OR "workingVersionId" IS NULL OR "effectiveVersionId" <> "workingVersionId"),
  ADD CONSTRAINT "Document_lifecycle_shape"
  CHECK (
    ("status" <> 'ACTIVE' OR ("effectiveVersionId" IS NOT NULL AND
       NULLIF(btrim("registrySeries"), '') IS NOT NULL AND
       NULLIF(btrim("number"), '') IS NOT NULL AND "registeredOn" IS NOT NULL)) AND
    ("status" <> 'DRAFT' OR "effectiveVersionId" IS NULL) AND
    ("status" NOT IN ('ARCHIVED', 'DELETED') OR "workingVersionId" IS NULL) AND
    ("status" <> 'DELETED' OR "effectiveVersionId" IS NULL)
  );

-- Series selection remains a deployment policy. Treat a series as a registry namespace.
CREATE UNIQUE INDEX "Document_registry_identity_key"
  ON "Document" ("registrySeries", (EXTRACT(YEAR FROM "registeredOn")), "number")
  WHERE "registeredOn" IS NOT NULL AND "registrySeries" IS NOT NULL AND "number" IS NOT NULL;

ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_valid_revision"
  CHECK ("revision" > 0 AND "predecessorId" IS DISTINCT FROM "id"),
  ADD CONSTRAINT "DocumentVersion_valid_edition_period"
  CHECK ("validUntil" IS NULL OR "validFrom" IS NULL OR "validUntil" >= "validFrom"),
  ADD CONSTRAINT "DocumentVersion_seal_shape"
  CHECK ("status" NOT IN ('IN_REVIEW', 'APPROVED', 'REGISTERED', 'SUPERSEDED', 'REWORK_REQUIRED')
    OR ("sealedAt" IS NOT NULL AND "manifestHash" IS NOT NULL AND "manifestHash" ~ '^[0-9a-f]{64}$'));

CREATE UNIQUE INDEX "DocumentVersion_one_working_key" ON "DocumentVersion" ("documentId")
  WHERE "status" IN ('DRAFT', 'IN_REVIEW', 'APPROVED');
CREATE UNIQUE INDEX "DocumentVersion_one_registered_key" ON "DocumentVersion" ("documentId")
  WHERE "status" = 'REGISTERED';

CREATE FUNCTION "check_document_version_identity"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW."id", NEW."documentId", NEW."revision", NEW."predecessorId")
       IS DISTINCT FROM ROW(OLD."id", OLD."documentId", OLD."revision", OLD."predecessorId") THEN
      RAISE EXCEPTION 'Document revision identity is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD."sealedAt" IS NOT NULL AND
       (to_jsonb(NEW) - ARRAY['status','updatedAt']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','updatedAt']) THEN
      RAISE EXCEPTION 'Sealed document contents are immutable' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW."predecessorId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "DocumentVersion" WHERE "id" = NEW."predecessorId"
      AND "documentId" = NEW."documentId" AND "revision" < NEW."revision"
  ) THEN
    RAISE EXCEPTION 'Predecessor must be an earlier version of this document' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "DocumentVersion_identity"
  BEFORE INSERT OR UPDATE ON "DocumentVersion" FOR EACH ROW EXECUTE FUNCTION "check_document_version_identity"();

CREATE FUNCTION "check_document_pointers"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target_id uuid;
DECLARE target "Document"%ROWTYPE;
DECLARE working_id uuid;
DECLARE effective_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'Document' THEN target_id := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN target_id := OLD."documentId";
  ELSE target_id := NEW."documentId";
  END IF;
  SELECT * INTO target FROM "Document" WHERE "id" = target_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT "id" INTO working_id FROM "DocumentVersion" WHERE "documentId" = target_id
    AND "status" IN ('DRAFT', 'IN_REVIEW', 'APPROVED');
  SELECT "id" INTO effective_id FROM "DocumentVersion" WHERE "documentId" = target_id
    AND "status" = 'REGISTERED';
  IF working_id IS DISTINCT FROM target."workingVersionId" OR
     effective_id IS DISTINCT FROM target."effectiveVersionId" THEN
    RAISE EXCEPTION 'Document pointers must match working and registered versions' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "Document_version_pointers"
  AFTER INSERT OR UPDATE ON "Document" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "check_document_pointers"();
CREATE CONSTRAINT TRIGGER "DocumentVersion_document_pointers"
  AFTER INSERT OR UPDATE OR DELETE ON "DocumentVersion" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "check_document_pointers"();

ALTER TABLE "DocumentRelation" ADD CONSTRAINT "DocumentRelation_distinct_versions"
  CHECK ("sourceVersionId" <> "targetVersionId");

ALTER TABLE "StoredObject" ADD CONSTRAINT "StoredObject_verified_shape"
  CHECK ("expectedBytes" > 0 AND ("status" NOT IN ('VERIFIED', 'ATTACHED') OR
    ("verifiedBytes" IS NOT NULL AND "verifiedBytes" = "expectedBytes" AND
     "sha256" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$'))),
  ADD CONSTRAINT "StoredObject_owner_shape"
  CHECK (("status" = 'ATTACHED') = ("ownerKind" IS NOT NULL));
ALTER TABLE "DocumentFile" ADD CONSTRAINT "DocumentFile_owner_kind"
  CHECK ("objectKind" = 'DOCUMENT_FILE' AND "ordinal" >= 0);
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_owner_kind"
  CHECK ("objectKind" = 'TEMPLATE_VERSION' AND "revision" > 0),
  ADD CONSTRAINT "TemplateVersion_approval_shape"
  CHECK ("status" <> 'APPROVED' OR ("approvedById" IS NOT NULL AND "approvedAt" IS NOT NULL));

CREATE UNIQUE INDEX "DocumentFile_one_main_key" ON "DocumentFile" ("versionId") WHERE "role" = 'MAIN';

CREATE FUNCTION "check_stored_object_owner"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE object_ids uuid[];
DECLARE object_id uuid;
DECLARE object_status "StoredObjectStatus";
DECLARE owner_count bigint;
BEGIN
  IF TG_TABLE_NAME = 'StoredObject' THEN
    object_ids := ARRAY[NEW."id"];
  ELSIF TG_OP = 'INSERT' THEN
    object_ids := ARRAY[NEW."objectId"];
  ELSIF TG_OP = 'DELETE' THEN
    object_ids := ARRAY[OLD."objectId"];
  ELSE
    object_ids := ARRAY[OLD."objectId", NEW."objectId"];
  END IF;
  FOREACH object_id IN ARRAY object_ids LOOP
    SELECT "status" INTO object_status FROM "StoredObject" WHERE "id" = object_id FOR UPDATE;
    IF NOT FOUND THEN CONTINUE; END IF;
    SELECT
      (SELECT count(*) FROM "DocumentFile" WHERE "objectId" = object_id) +
      (SELECT count(*) FROM "TemplateVersion" WHERE "objectId" = object_id)
      INTO owner_count;
    IF (object_status = 'ATTACHED' AND owner_count <> 1)
      OR (object_status <> 'ATTACHED' AND owner_count <> 0) THEN
      RAISE EXCEPTION 'Stored object has an invalid number of owners' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "StoredObject_owner_exists"
  AFTER INSERT OR UPDATE ON "StoredObject" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "check_stored_object_owner"();
CREATE CONSTRAINT TRIGGER "DocumentFile_object_owner_exists"
  AFTER INSERT OR UPDATE OR DELETE ON "DocumentFile" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "check_stored_object_owner"();
CREATE CONSTRAINT TRIGGER "TemplateVersion_object_owner_exists"
  AFTER INSERT OR UPDATE OR DELETE ON "TemplateVersion" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "check_stored_object_owner"();

CREATE FUNCTION "check_writable_document_version"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE version_id uuid;
DECLARE sealed_at timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN version_id := NEW."versionId"; ELSE version_id := OLD."versionId"; END IF;
  SELECT "sealedAt" INTO sealed_at FROM "DocumentVersion" WHERE "id" = version_id FOR UPDATE;
  IF sealed_at IS NOT NULL OR (TG_OP = 'UPDATE' AND NEW."versionId" <> OLD."versionId") THEN
    RAISE EXCEPTION 'Sealed version files or reassignment cannot be modified' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "DocumentFile_unsealed_version"
  BEFORE INSERT OR UPDATE OR DELETE ON "DocumentFile" FOR EACH ROW
  EXECUTE FUNCTION "check_writable_document_version"();

CREATE UNIQUE INDEX "TemplateVersion_one_approved_key" ON "TemplateVersion" ("templateId") WHERE "status" = 'APPROVED';
CREATE UNIQUE INDEX "Approval_one_unfinished_key" ON "Approval" ("versionId")
  WHERE "status" IN ('PLANNED', 'RUNNING', 'BLOCKED');
CREATE UNIQUE INDEX "ApprovalStep_one_active_key" ON "ApprovalStep" ("approvalId") WHERE "status" = 'ACTIVE';
ALTER TABLE "ApprovalAction" ADD CONSTRAINT "ApprovalAction_reassignment_shape"
  CHECK ("kind" <> 'REASSIGNED' OR ("actorId" IS NOT NULL AND "previousAssigneeId" IS NOT NULL
    AND "newAssigneeId" IS NOT NULL AND "previousAssigneeId" <> "newAssigneeId" AND
    NULLIF(btrim("comment"), '') IS NOT NULL));
CREATE UNIQUE INDEX "TaskAssignment_open_key" ON "TaskAssignment" ("taskId", "employeeId", "role") WHERE "status" = 'ACTIVE';
ALTER TABLE "TaskAssignment" ADD CONSTRAINT "TaskAssignment_ended_shape"
  CHECK (("status" = 'ENDED') = ("endedAt" IS NOT NULL) AND ("endedAt" IS NULL OR "endedAt" >= "assignedAt"));

ALTER TABLE "TemplateRenderSnapshot" ADD CONSTRAINT "TemplateRenderSnapshot_hash_and_revision"
  CHECK ("schemaVersion" > 0 AND "inputRevision" >= 0 AND "snapshotSha256" ~ '^[0-9a-f]{64}$'
    AND jsonb_typeof("valuesWithProvenance") = 'object');
ALTER TABLE "ExtractionChunk" ADD CONSTRAINT "ExtractionChunk_valid_offsets"
  CHECK ("startOffset" >= 0 AND "endOffset" > "startOffset" AND ("page" IS NULL OR "page" > 0));
ALTER TABLE "AiSource" ADD CONSTRAINT "AiSource_valid_offsets"
  CHECK ("startOffset" >= 0 AND "endOffset" > "startOffset");

CREATE FUNCTION "reject_immutable_update"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% records are immutable', TG_TABLE_NAME USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER "TemplateRenderSnapshot_immutable"
  BEFORE UPDATE OR DELETE ON "TemplateRenderSnapshot" FOR EACH ROW EXECUTE FUNCTION "reject_immutable_update"();
CREATE TRIGGER "ApprovalAction_append_only"
  BEFORE UPDATE OR DELETE ON "ApprovalAction" FOR EACH ROW EXECUTE FUNCTION "reject_immutable_update"();
CREATE TRIGGER "AuditLog_append_only"
  BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION "reject_immutable_update"();

CREATE FUNCTION "check_render_snapshot_task"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'analysisTask' THEN
    IF EXISTS (
      SELECT 1 FROM "TemplateRenderSnapshot" s WHERE s."taskId" = OLD."id" AND
      (NEW."templateVersionId" IS DISTINCT FROM s."templateVersionId" OR NEW."inputRevision" <> s."inputRevision"
       OR NEW."kind" IS DISTINCT FROM 'TEMPLATE_RENDER')
    ) THEN
      RAISE EXCEPTION 'Frozen render inputs cannot change' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM "analysisTask" t WHERE t."id" = NEW."taskId" AND t."kind" = 'TEMPLATE_RENDER'
        AND t."templateVersionId" = NEW."templateVersionId" AND t."inputRevision" = NEW."inputRevision"
      FOR UPDATE
    ) THEN
      RAISE EXCEPTION 'Snapshot must match the render task and input revision' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "TemplateRenderSnapshot_task_inputs" BEFORE INSERT ON "TemplateRenderSnapshot"
  FOR EACH ROW EXECUTE FUNCTION "check_render_snapshot_task"();
CREATE TRIGGER "AnalysisTask_freeze_render_inputs" BEFORE UPDATE OF "templateVersionId", "inputRevision", "kind" ON "analysisTask"
  FOR EACH ROW EXECUTE FUNCTION "check_render_snapshot_task"();

CREATE INDEX "OutboxEvent_ready_idx" ON "OutboxEvent" ("availableAt") WHERE "publishedAt" IS NULL;

COMMIT;
