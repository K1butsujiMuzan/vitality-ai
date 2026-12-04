BEGIN;
CREATE TYPE "TemplateSourceType" AS ENUM ('UNVERIFIED', 'EMPTY_TEMPLATE', 'FILLED_EXAMPLE', 'REFERENCE');
ALTER TYPE "TemplateVersionStatus" ADD VALUE 'IN_REVIEW' AFTER 'DRAFT';
ALTER TABLE "DocumentTemplate" ADD COLUMN "description" TEXT;
ALTER TABLE "TemplateVersion"
  ADD COLUMN "sourceType" "TemplateSourceType" NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN "validFrom" TIMESTAMPTZ(3),
  ADD COLUMN "validUntil" TIMESTAMPTZ(3),
  ADD CONSTRAINT "TemplateVersion_valid_period" CHECK ("validFrom" IS NULL OR "validUntil" IS NULL OR "validFrom" < "validUntil");

CREATE OR REPLACE FUNCTION "keep_approved_template_content"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mutable text[] := ARRAY['status','revokedAt','revokedById','revocationReason'];
BEGIN
  IF OLD."status"::text = 'IN_REVIEW' AND NEW."status" = 'APPROVED'
     AND NEW."approvedAt" IS NOT NULL AND NEW."approvedById" IS NOT NULL THEN
    mutable := mutable || ARRAY['approvedAt','approvedById'];
  END IF;
  IF (OLD."approvedAt" IS NOT NULL OR OLD."status" <> 'DRAFT') AND
     (to_jsonb(NEW) - mutable) IS DISTINCT FROM (to_jsonb(OLD) - mutable) THEN
    RAISE EXCEPTION 'Reviewed template content is immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD."status" <> 'DRAFT' AND NEW."status" = 'DRAFT' THEN
    RAISE EXCEPTION 'Archived or approved template cannot become a draft' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
COMMIT;
