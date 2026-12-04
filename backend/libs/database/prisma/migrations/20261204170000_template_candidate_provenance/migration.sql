BEGIN;
ALTER TABLE "TemplateVersion" ADD COLUMN "candidate" JSONB;
ALTER TABLE "TemplateVersion" ADD CONSTRAINT "TemplateVersion_candidate_shape"
  CHECK ("candidate" IS NULL OR (jsonb_typeof("candidate") = 'object' AND "sourceType" = 'EMPTY_TEMPLATE'));
CREATE UNIQUE INDEX "TemplateVersion_candidate_manifest_key"
  ON "TemplateVersion" ("templateId", "manifestHash") WHERE "candidate" IS NOT NULL;
COMMIT;
