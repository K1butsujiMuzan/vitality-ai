BEGIN;
CREATE TABLE "DocumentEditDialog" (
  "id" UUID PRIMARY KEY,
  "employeeId" UUID NOT NULL REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "documentId" UUID NOT NULL,
  "baseVersionId" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  FOREIGN KEY ("baseVersionId", "documentId") REFERENCES "DocumentVersion"("id", "documentId") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "DocumentEditDialog_employeeId_documentId_idx" ON "DocumentEditDialog" ("employeeId", "documentId");
CREATE TABLE "DocumentEditMessage" (
  "id" UUID PRIMARY KEY,
  "dialogId" UUID NOT NULL REFERENCES "DocumentEditDialog"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "requestKey" UUID NOT NULL,
  "text" TEXT NOT NULL,
  "response" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "rejectedAt" TIMESTAMPTZ(3),
  "confirmedAt" TIMESTAMPTZ(3),
  "generationId" TEXT REFERENCES "analysisTask"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CHECK (("confirmedAt" IS NULL) = ("generationId" IS NULL)),
  CHECK ("rejectedAt" IS NULL OR "confirmedAt" IS NULL)
);
CREATE UNIQUE INDEX "DocumentEditMessage_generationId_key" ON "DocumentEditMessage" ("generationId");
CREATE UNIQUE INDEX "DocumentEditMessage_dialogId_requestKey_key" ON "DocumentEditMessage" ("dialogId", "requestKey");
CREATE INDEX "DocumentEditMessage_dialogId_createdAt_idx" ON "DocumentEditMessage" ("dialogId", "createdAt");
CREATE UNIQUE INDEX "analysisTask_one_pending_document_revision"
  ON "analysisTask" ("documentVersionId")
  WHERE "kind" = 'TEMPLATE_RENDER' AND "dispatchGeneration" > 0
    AND "documentVersionId" IS NOT NULL AND "status" IN ('CREATED', 'SENT', 'PROCESSING');
COMMIT;
