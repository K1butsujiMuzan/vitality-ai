BEGIN;

CREATE FUNCTION "keep_verified_object_content"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."verifiedBytes" IS NOT NULL AND OLD."sha256" IS NOT NULL AND
     ROW(NEW."objectKey", NEW."providerVersionId", NEW."expectedBytes", NEW."verifiedBytes", NEW."sha256", NEW."mediaType")
       IS DISTINCT FROM
     ROW(OLD."objectKey", OLD."providerVersionId", OLD."expectedBytes", OLD."verifiedBytes", OLD."sha256", OLD."mediaType") THEN
    RAISE EXCEPTION 'Verified object content identity is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StoredObject_content_identity"
  BEFORE UPDATE ON "StoredObject" FOR EACH ROW EXECUTE FUNCTION "keep_verified_object_content"();

CREATE FUNCTION "keep_approved_template_content"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD."approvedAt" IS NOT NULL OR OLD."status" <> 'DRAFT') AND
     (to_jsonb(NEW) - ARRAY['status','revokedAt','revokedById','revocationReason']) IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['status','revokedAt','revokedById','revocationReason']) THEN
    RAISE EXCEPTION 'Approved template content is immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD."status" <> 'DRAFT' AND NEW."status" = 'DRAFT' THEN
    RAISE EXCEPTION 'Archived or approved template cannot become a draft' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "TemplateVersion_keep_approved_content"
  BEFORE UPDATE ON "TemplateVersion" FOR EACH ROW EXECUTE FUNCTION "keep_approved_template_content"();

CREATE FUNCTION "check_editable_template_fields"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE version_id uuid;
DECLARE state "TemplateVersionStatus";
BEGIN
  IF TG_OP = 'INSERT' THEN version_id := NEW."templateVersionId"; ELSE version_id := OLD."templateVersionId"; END IF;
  SELECT "status" INTO state FROM "TemplateVersion" WHERE "id" = version_id FOR UPDATE;
  IF state <> 'DRAFT' OR (TG_OP = 'UPDATE' AND NEW."templateVersionId" <> OLD."templateVersionId") THEN
    RAISE EXCEPTION 'Template field belongs to an immutable version' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "TemplateField_editable_owner"
  BEFORE INSERT OR UPDATE OR DELETE ON "TemplateField"
  FOR EACH ROW EXECUTE FUNCTION "check_editable_template_fields"();

CREATE FUNCTION "keep_frozen_render_sources"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE task_ids text[];
DECLARE task_id text;
BEGIN
  IF TG_OP = 'INSERT' THEN task_ids := ARRAY[NEW."taskId"];
  ELSIF TG_OP = 'DELETE' THEN task_ids := ARRAY[OLD."taskId"];
  ELSE task_ids := ARRAY[OLD."taskId", NEW."taskId"];
  END IF;
  FOR task_id IN SELECT DISTINCT id FROM unnest(task_ids) AS input(id) ORDER BY id LOOP
    PERFORM 1 FROM "analysisTask" WHERE "id" = task_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM "TemplateRenderSnapshot" WHERE "taskId" = task_id) THEN
      RAISE EXCEPTION 'Frozen render inputs cannot change' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "AnalysisInputVersion_frozen_render"
  BEFORE INSERT OR UPDATE OR DELETE ON "AnalysisInputVersion"
  FOR EACH ROW EXECUTE FUNCTION "keep_frozen_render_sources"();

CREATE TRIGGER "ExtractionChunk_immutable_evidence"
  BEFORE UPDATE ON "ExtractionChunk" FOR EACH ROW EXECUTE FUNCTION "reject_immutable_update"();
CREATE TRIGGER "AiResult_immutable_evidence"
  BEFORE UPDATE ON "AiResult" FOR EACH ROW EXECUTE FUNCTION "reject_immutable_update"();
CREATE TRIGGER "AiSource_immutable_evidence"
  BEFORE UPDATE ON "AiSource" FOR EACH ROW EXECUTE FUNCTION "reject_immutable_update"();

COMMIT;
