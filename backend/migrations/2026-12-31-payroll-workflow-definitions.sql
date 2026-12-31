DO $preflight$
BEGIN
  IF to_regclass('"company"') IS NULL
     OR to_regclass('"user"') IS NULL
     OR to_regclass('"payroll_run"') IS NULL
     OR to_regclass('company_payroll_permission_grant') IS NULL THEN
    RAISE EXCEPTION 'Payroll workflow migration requires company, user, payroll run, and payroll permission grant tables';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = current_schema()::regnamespace
      AND conname = 'uq_user_id_company'
      AND contype = 'u'
  ) THEN
    RAISE EXCEPTION 'Payroll workflow migration requires the tenant-aware user identity constraint';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = current_schema()::regnamespace
      AND conname = 'uq_payroll_run_id_company'
      AND contype = 'u'
  ) THEN
    RAISE EXCEPTION 'Payroll workflow migration requires the tenant-aware payroll run constraint';
  END IF;
END;
$preflight$;

CREATE TABLE "payroll_workflow" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "createdByUserId" INTEGER NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_workflow_id_company" UNIQUE ("id", "companyId"),
  CONSTRAINT "fk_payroll_workflow_company"
    FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_creator"
    FOREIGN KEY ("createdByUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT
);

CREATE TABLE "payroll_workflow_definition" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "workflowId" INTEGER NOT NULL,
  "version" INTEGER NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" TEXT NULL,
  "state" VARCHAR(12) NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdByUserId" INTEGER NOT NULL,
  "updatedByUserId" INTEGER NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  "activatedAt" TIMESTAMP NULL,
  "archivedAt" TIMESTAMP NULL,
  CONSTRAINT "uq_payroll_workflow_definition_id_company"
    UNIQUE ("id", "companyId"),
  CONSTRAINT "uq_payroll_workflow_definition_version_scope"
    UNIQUE ("id", "companyId", "workflowId", "version"),
  CONSTRAINT "uq_payroll_workflow_definition_version"
    UNIQUE ("workflowId", "version"),
  CONSTRAINT "fk_payroll_workflow_definition_identity"
    FOREIGN KEY ("workflowId", "companyId")
    REFERENCES "payroll_workflow"("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_definition_company"
    FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_definition_creator"
    FOREIGN KEY ("createdByUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_definition_modifier"
    FOREIGN KEY ("updatedByUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "ck_payroll_workflow_definition_version"
    CHECK ("version" > 0),
  CONSTRAINT "ck_payroll_workflow_definition_revision"
    CHECK ("revision" > 0),
  CONSTRAINT "ck_payroll_workflow_definition_name"
    CHECK (length(btrim("name")) BETWEEN 1 AND 120),
  CONSTRAINT "ck_payroll_workflow_definition_description"
    CHECK ("description" IS NULL OR length("description") <= 4000),
  CONSTRAINT "ck_payroll_workflow_definition_state"
    CHECK ("state" IN ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  CONSTRAINT "ck_payroll_workflow_definition_lifecycle_timestamps"
    CHECK (
      ("state" = 'DRAFT' AND "activatedAt" IS NULL AND "archivedAt" IS NULL)
      OR ("state" = 'ACTIVE' AND "activatedAt" IS NOT NULL AND "archivedAt" IS NULL)
      OR ("state" = 'ARCHIVED' AND "archivedAt" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "uq_payroll_workflow_one_draft_per_identity"
  ON "payroll_workflow_definition" ("workflowId")
  WHERE "state" = 'DRAFT';
CREATE UNIQUE INDEX "uq_payroll_workflow_one_active_per_company"
  ON "payroll_workflow_definition" ("companyId")
  WHERE "state" = 'ACTIVE';
CREATE INDEX "idx_payroll_workflow_definition_company_state"
  ON "payroll_workflow_definition" ("companyId", "state", "workflowId", "version" DESC);

CREATE FUNCTION payroll_workflow_identity_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Payroll workflow identities cannot be changed or deleted'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER payroll_workflow_identity_immutable
  BEFORE UPDATE OR DELETE ON "payroll_workflow"
  FOR EACH ROW EXECUTE FUNCTION payroll_workflow_identity_immutable();

CREATE FUNCTION payroll_workflow_definition_version_monotonic()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
  workflow_company INTEGER;
  next_version INTEGER;
BEGIN
  SELECT "companyId" INTO workflow_company
  FROM "payroll_workflow"
  WHERE "id" = NEW."workflowId"
  FOR UPDATE;

  IF workflow_company IS DISTINCT FROM NEW."companyId" THEN
    RAISE EXCEPTION 'Payroll workflow version must belong to its identity company'
      USING ERRCODE = '23514';
  END IF;

  IF NEW."state" <> 'DRAFT'
     OR NEW."activatedAt" IS NOT NULL
     OR NEW."archivedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'Payroll workflow versions must be created as unactivated drafts'
      USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(MAX("version"), 0) + 1 INTO next_version
  FROM "payroll_workflow_definition"
  WHERE "workflowId" = NEW."workflowId";

  IF NEW."version" <> next_version THEN
    RAISE EXCEPTION 'Payroll workflow version must be the next monotonic version'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER payroll_workflow_definition_version_guard
  BEFORE INSERT ON "payroll_workflow_definition"
  FOR EACH ROW EXECUTE FUNCTION payroll_workflow_definition_version_monotonic();

CREATE TABLE "payroll_workflow_stage" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "definitionId" INTEGER NOT NULL,
  "stageOrder" INTEGER NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "decisionRule" VARCHAR(12) NOT NULL,
  "quorumThreshold" INTEGER NULL,
  "requiredPermission" VARCHAR(60) NOT NULL,
  CONSTRAINT "uq_payroll_workflow_stage_scope"
    UNIQUE ("companyId", "definitionId", "id"),
  CONSTRAINT "uq_payroll_workflow_stage_order"
    UNIQUE ("companyId", "definitionId", "stageOrder"),
  CONSTRAINT "fk_payroll_workflow_stage_definition"
    FOREIGN KEY ("definitionId", "companyId")
    REFERENCES "payroll_workflow_definition"("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "ck_payroll_workflow_stage_order"
    CHECK ("stageOrder" > 0),
  CONSTRAINT "ck_payroll_workflow_stage_name"
    CHECK (length(btrim("name")) BETWEEN 1 AND 120),
  CONSTRAINT "ck_payroll_workflow_stage_decision_rule"
    CHECK ("decisionRule" IN ('ANY', 'ALL', 'QUORUM')),
  CONSTRAINT "ck_payroll_workflow_stage_decision_threshold"
    CHECK (
      ("decisionRule" IN ('ANY', 'ALL') AND "quorumThreshold" IS NULL)
      OR ("decisionRule" = 'QUORUM' AND "quorumThreshold" > 0)
    ),
  CONSTRAINT "ck_payroll_workflow_stage_permission"
    CHECK ("requiredPermission" IN (
      'PAYROLL_REVIEW', 'PAYROLL_APPROVE', 'PAYROLL_FINANCIAL_APPROVAL'
    ))
);

CREATE TABLE "payroll_workflow_stage_assignee" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "definitionId" INTEGER NOT NULL,
  "stageId" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  "configuredAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_workflow_stage_assignee"
    UNIQUE ("companyId", "definitionId", "stageId", "userId"),
  CONSTRAINT "fk_payroll_workflow_assignee_stage"
    FOREIGN KEY ("companyId", "definitionId", "stageId")
    REFERENCES "payroll_workflow_stage"("companyId", "definitionId", "id")
    ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_assignee_user"
    FOREIGN KEY ("userId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT
);

CREATE INDEX "idx_payroll_workflow_assignee_lookup"
  ON "payroll_workflow_stage_assignee" ("companyId", "definitionId", "stageId");

CREATE TABLE "payroll_workflow_audit_event" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "workflowId" INTEGER NOT NULL,
  "definitionId" INTEGER NOT NULL,
  "version" INTEGER NOT NULL,
  "revision" INTEGER NOT NULL,
  "actorUserId" INTEGER NOT NULL,
  "eventType" VARCHAR(20) NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "fk_payroll_workflow_audit_definition"
    FOREIGN KEY ("definitionId", "companyId", "workflowId", "version")
    REFERENCES "payroll_workflow_definition"("id", "companyId", "workflowId", "version")
    ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_audit_actor"
    FOREIGN KEY ("actorUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "ck_payroll_workflow_audit_revision"
    CHECK ("revision" > 0),
  CONSTRAINT "ck_payroll_workflow_audit_event"
    CHECK ("eventType" IN ('CREATED', 'DRAFT_UPDATED', 'ACTIVATED', 'ARCHIVED'))
);

CREATE INDEX "idx_payroll_workflow_audit_definition"
  ON "payroll_workflow_audit_event" ("companyId", "workflowId", "version", "id");

CREATE TABLE "payroll_run_workflow_snapshot" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "workflowId" INTEGER NOT NULL,
  "workflowDefinitionId" INTEGER NOT NULL,
  "workflowVersion" INTEGER NOT NULL,
  "workflowName" VARCHAR(120) NOT NULL,
  "workflowDescription" TEXT NULL,
  "capturedByUserId" INTEGER NOT NULL,
  "capturedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_run_workflow_snapshot_run"
    UNIQUE ("payrollRunId"),
  CONSTRAINT "uq_payroll_run_workflow_snapshot_scope"
    UNIQUE ("companyId", "payrollRunId"),
  CONSTRAINT "fk_payroll_run_workflow_snapshot_run"
    FOREIGN KEY ("payrollRunId", "companyId")
    REFERENCES "payroll_run"("id", "companyId") ON DELETE CASCADE,
  CONSTRAINT "fk_payroll_run_workflow_snapshot_definition"
    FOREIGN KEY ("workflowDefinitionId", "companyId", "workflowId", "workflowVersion")
    REFERENCES "payroll_workflow_definition"("id", "companyId", "workflowId", "version")
    ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_run_workflow_snapshot_actor"
    FOREIGN KEY ("capturedByUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "ck_payroll_run_workflow_snapshot_name"
    CHECK (length(btrim("workflowName")) BETWEEN 1 AND 120),
  CONSTRAINT "ck_payroll_run_workflow_snapshot_version"
    CHECK ("workflowVersion" > 0)
);

CREATE TABLE "payroll_run_workflow_snapshot_stage" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "stageOrder" INTEGER NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "decisionRule" VARCHAR(12) NOT NULL,
  "quorumThreshold" INTEGER NULL,
  "requiredPermission" VARCHAR(60) NOT NULL,
  CONSTRAINT "uq_payroll_run_workflow_snapshot_stage_scope"
    UNIQUE ("companyId", "payrollRunId", "stageOrder"),
  CONSTRAINT "fk_payroll_run_workflow_snapshot_stage_parent"
    FOREIGN KEY ("companyId", "payrollRunId")
    REFERENCES "payroll_run_workflow_snapshot"("companyId", "payrollRunId")
    ON DELETE CASCADE,
  CONSTRAINT "ck_payroll_run_workflow_snapshot_stage_order"
    CHECK ("stageOrder" > 0),
  CONSTRAINT "ck_payroll_run_workflow_snapshot_stage_name"
    CHECK (length(btrim("name")) BETWEEN 1 AND 120),
  CONSTRAINT "ck_payroll_run_workflow_snapshot_stage_rule"
    CHECK ("decisionRule" IN ('ANY', 'ALL', 'QUORUM')),
  CONSTRAINT "ck_payroll_run_workflow_snapshot_stage_threshold"
    CHECK (
      ("decisionRule" IN ('ANY', 'ALL') AND "quorumThreshold" IS NULL)
      OR ("decisionRule" = 'QUORUM' AND "quorumThreshold" > 0)
    ),
  CONSTRAINT "ck_payroll_run_workflow_snapshot_stage_permission"
    CHECK ("requiredPermission" IN (
      'PAYROLL_REVIEW', 'PAYROLL_APPROVE', 'PAYROLL_FINANCIAL_APPROVAL'
    ))
);

CREATE TABLE "payroll_run_workflow_snapshot_assignee" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "stageOrder" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  "displayName" VARCHAR(120) NULL,
  "employeeNumber" VARCHAR(120) NULL,
  CONSTRAINT "uq_payroll_run_workflow_snapshot_assignee"
    UNIQUE ("companyId", "payrollRunId", "stageOrder", "userId"),
  CONSTRAINT "fk_payroll_run_workflow_snapshot_assignee_stage"
    FOREIGN KEY ("companyId", "payrollRunId", "stageOrder")
    REFERENCES "payroll_run_workflow_snapshot_stage"("companyId", "payrollRunId", "stageOrder")
    ON DELETE CASCADE,
  CONSTRAINT "fk_payroll_run_workflow_snapshot_assignee_user"
    FOREIGN KEY ("userId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT
);

CREATE FUNCTION payroll_workflow_validate_assignee_membership()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
  user_company INTEGER;
  user_active BOOLEAN;
BEGIN
  SELECT "companyId", "isActive"
    INTO user_company, user_active
  FROM "user"
  WHERE "id" = NEW."userId";

  IF user_company IS DISTINCT FROM NEW."companyId" OR user_active IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Payroll workflow assignees must be active members of the workflow company'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER payroll_workflow_assignee_membership_check
  BEFORE INSERT OR UPDATE ON "payroll_workflow_stage_assignee"
  FOR EACH ROW EXECUTE FUNCTION payroll_workflow_validate_assignee_membership();

CREATE FUNCTION payroll_workflow_require_draft_children()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
  old_state VARCHAR(12);
  new_state VARCHAR(12);
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT "state" INTO old_state
    FROM "payroll_workflow_definition"
    WHERE "id" = OLD."definitionId" AND "companyId" = OLD."companyId";
    IF old_state IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'Activated or archived payroll workflow stages and assignees are immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    SELECT "state" INTO new_state
    FROM "payroll_workflow_definition"
    WHERE "id" = NEW."definitionId" AND "companyId" = NEW."companyId";
    IF new_state IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'Activated or archived payroll workflow stages and assignees are immutable'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$function$;

CREATE TRIGGER payroll_workflow_stage_draft_only
  BEFORE INSERT OR UPDATE OR DELETE ON "payroll_workflow_stage"
  FOR EACH ROW EXECUTE FUNCTION payroll_workflow_require_draft_children();
CREATE TRIGGER payroll_workflow_stage_assignee_draft_only
  BEFORE INSERT OR UPDATE OR DELETE ON "payroll_workflow_stage_assignee"
  FOR EACH ROW EXECUTE FUNCTION payroll_workflow_require_draft_children();

CREATE FUNCTION payroll_workflow_validate_activation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD."state" = 'DRAFT' AND NEW."state" = 'ACTIVE' THEN
    IF NOT EXISTS (
      SELECT 1 FROM "payroll_workflow_stage"
      WHERE "companyId" = NEW."companyId" AND "definitionId" = NEW."id"
    ) THEN
      RAISE EXCEPTION 'A payroll workflow must have at least one stage before activation'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM (
        SELECT "stageOrder",
          row_number() OVER (ORDER BY "stageOrder") AS expected_order
        FROM "payroll_workflow_stage"
        WHERE "companyId" = NEW."companyId" AND "definitionId" = NEW."id"
      ) ordered
      WHERE ordered."stageOrder" <> ordered.expected_order
    ) THEN
      RAISE EXCEPTION 'Payroll workflow stage ordering must be contiguous and start at one'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM "payroll_workflow_stage" stage
      LEFT JOIN (
        SELECT "companyId", "definitionId", "stageId", count(*) AS assignee_count
        FROM "payroll_workflow_stage_assignee"
        WHERE "companyId" = NEW."companyId" AND "definitionId" = NEW."id"
        GROUP BY "companyId", "definitionId", "stageId"
      ) assignees
        ON assignees."companyId" = stage."companyId"
        AND assignees."definitionId" = stage."definitionId"
        AND assignees."stageId" = stage."id"
      WHERE stage."companyId" = NEW."companyId"
        AND stage."definitionId" = NEW."id"
        AND (
          COALESCE(assignees.assignee_count, 0) = 0
          OR (stage."decisionRule" = 'QUORUM'
            AND stage."quorumThreshold" > COALESCE(assignees.assignee_count, 0))
        )
    ) THEN
      RAISE EXCEPTION 'Every payroll workflow stage must have enough valid assignees to satisfy its decision rule'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM "payroll_workflow_stage" stage
      JOIN "payroll_workflow_stage_assignee" assignee
        ON assignee."companyId" = stage."companyId"
        AND assignee."definitionId" = stage."definitionId"
        AND assignee."stageId" = stage."id"
      LEFT JOIN "user" member
        ON member."id" = assignee."userId"
        AND member."companyId" = assignee."companyId"
        AND member."isActive" = TRUE
      WHERE stage."companyId" = NEW."companyId"
        AND stage."definitionId" = NEW."id"
        AND (
          member."id" IS NULL
          OR NOT EXISTS (
            SELECT 1
            FROM "company_payroll_permission_grant" grant_row
            WHERE grant_row."companyId" = stage."companyId"
              AND grant_row."userId" = assignee."userId"
              AND grant_row."permission" = stage."requiredPermission"
              AND grant_row."revokedAt" IS NULL
          )
        )
    ) THEN
      RAISE EXCEPTION 'Every payroll workflow assignee must be an active company member with the stage approval grant'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER a_payroll_workflow_validate_activation
  BEFORE UPDATE OF "state" ON "payroll_workflow_definition"
  FOR EACH ROW EXECUTE FUNCTION payroll_workflow_validate_activation();

CREATE FUNCTION payroll_workflow_definition_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Payroll workflow versions cannot be deleted; archive them instead'
      USING ERRCODE = '23514';
  END IF;

  IF OLD."state" = 'ARCHIVED' THEN
    RAISE EXCEPTION 'Archived payroll workflow versions are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD."workflowId" IS DISTINCT FROM NEW."workflowId"
     OR OLD."companyId" IS DISTINCT FROM NEW."companyId"
     OR OLD."version" IS DISTINCT FROM NEW."version"
     OR OLD."createdByUserId" IS DISTINCT FROM NEW."createdByUserId"
     OR OLD."createdAt" IS DISTINCT FROM NEW."createdAt" THEN
    RAISE EXCEPTION 'Payroll workflow identity, version, and creation metadata are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD."state" = 'ACTIVE' THEN
    IF NEW."state" <> 'ARCHIVED'
       OR OLD."name" IS DISTINCT FROM NEW."name"
       OR OLD."description" IS DISTINCT FROM NEW."description"
       OR OLD."revision" IS DISTINCT FROM NEW."revision"
       OR OLD."activatedAt" IS DISTINCT FROM NEW."activatedAt"
       OR NEW."archivedAt" IS NULL THEN
      RAISE EXCEPTION 'An active payroll workflow version is immutable; archive it and create a new version'
        USING ERRCODE = '23514';
    END IF;
  ELSIF OLD."state" = 'DRAFT' THEN
    IF NEW."state" = 'DRAFT' AND NEW."revision" <> OLD."revision" + 1 THEN
      RAISE EXCEPTION 'Payroll workflow draft revision must increase by exactly one'
        USING ERRCODE = '23514';
    END IF;
    IF NEW."state" IN ('ACTIVE', 'ARCHIVED') AND NEW."revision" <> OLD."revision" THEN
      RAISE EXCEPTION 'Lifecycle changes cannot alter the payroll workflow draft revision'
        USING ERRCODE = '23514';
    END IF;
    IF NEW."state" NOT IN ('DRAFT', 'ACTIVE', 'ARCHIVED') THEN
      RAISE EXCEPTION 'Invalid payroll workflow lifecycle transition'
        USING ERRCODE = '23514';
    END IF;
    IF NEW."state" = 'ACTIVE'
       AND (NEW."activatedAt" IS NULL OR NEW."archivedAt" IS NOT NULL) THEN
      RAISE EXCEPTION 'Activation must record its timestamp and clear archival state'
        USING ERRCODE = '23514';
    END IF;
    IF NEW."state" = 'ARCHIVED'
       AND (NEW."activatedAt" IS NOT NULL OR NEW."archivedAt" IS NULL) THEN
      RAISE EXCEPTION 'A draft may only be archived without an activation timestamp'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER z_payroll_workflow_definition_immutable
  BEFORE UPDATE OR DELETE ON "payroll_workflow_definition"
  FOR EACH ROW EXECUTE FUNCTION payroll_workflow_definition_immutability();

CREATE FUNCTION payroll_workflow_write_audit_event()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
  event_type VARCHAR(20);
BEGIN
  IF TG_OP = 'INSERT' THEN
    event_type := 'CREATED';
  ELSIF OLD."state" = 'DRAFT' AND NEW."state" = 'DRAFT' THEN
    event_type := 'DRAFT_UPDATED';
  ELSIF OLD."state" <> 'ARCHIVED' AND NEW."state" = 'ACTIVE' THEN
    event_type := 'ACTIVATED';
  ELSIF OLD."state" <> 'ARCHIVED' AND NEW."state" = 'ARCHIVED' THEN
    event_type := 'ARCHIVED';
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO "payroll_workflow_audit_event" (
    "companyId", "workflowId", "definitionId", "version",
    "revision", "actorUserId", "eventType"
  ) VALUES (
    NEW."companyId", NEW."workflowId", NEW."id", NEW."version",
    NEW."revision", NEW."updatedByUserId", event_type
  );
  RETURN NEW;
END;
$function$;

CREATE TRIGGER payroll_workflow_definition_audit
  AFTER INSERT OR UPDATE ON "payroll_workflow_definition"
  FOR EACH ROW EXECUTE FUNCTION payroll_workflow_write_audit_event();

CREATE FUNCTION payroll_workflow_audit_append_only()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Payroll workflow audit events are append-only'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER payroll_workflow_audit_immutable
  BEFORE UPDATE OR DELETE ON "payroll_workflow_audit_event"
  FOR EACH ROW EXECUTE FUNCTION payroll_workflow_audit_append_only();

CREATE FUNCTION reject_payroll_workflow_truncate()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Payroll workflow definitions, audit events, and snapshots cannot be truncated'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER payroll_workflow_identity_no_truncate
  BEFORE TRUNCATE ON "payroll_workflow"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_truncate();
CREATE TRIGGER payroll_workflow_definition_no_truncate
  BEFORE TRUNCATE ON "payroll_workflow_definition"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_truncate();
CREATE TRIGGER payroll_workflow_stage_no_truncate
  BEFORE TRUNCATE ON "payroll_workflow_stage"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_truncate();
CREATE TRIGGER payroll_workflow_assignee_no_truncate
  BEFORE TRUNCATE ON "payroll_workflow_stage_assignee"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_truncate();
CREATE TRIGGER payroll_workflow_audit_no_truncate
  BEFORE TRUNCATE ON "payroll_workflow_audit_event"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_truncate();
CREATE TRIGGER payroll_run_workflow_snapshot_no_truncate
  BEFORE TRUNCATE ON "payroll_run_workflow_snapshot"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_truncate();
CREATE TRIGGER payroll_run_workflow_snapshot_stage_no_truncate
  BEFORE TRUNCATE ON "payroll_run_workflow_snapshot_stage"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_truncate();
CREATE TRIGGER payroll_run_workflow_snapshot_assignee_no_truncate
  BEFORE TRUNCATE ON "payroll_run_workflow_snapshot_assignee"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_truncate();

CREATE FUNCTION payroll_run_workflow_snapshot_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
  generation_status VARCHAR(20);
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT "generationStatus" INTO generation_status
    FROM "payroll_run"
    WHERE "id" = NEW."payrollRunId" AND "companyId" = NEW."companyId";
    IF generation_status IS DISTINCT FROM 'GENERATING' THEN
      RAISE EXCEPTION 'Workflow snapshots may only be created during payroll run initialization'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Payroll run workflow snapshots are immutable and cannot be independently deleted'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER payroll_run_workflow_snapshot_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON "payroll_run_workflow_snapshot"
  FOR EACH ROW EXECUTE FUNCTION payroll_run_workflow_snapshot_immutable();

CREATE FUNCTION payroll_run_workflow_snapshot_children_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
  generation_status VARCHAR(20);
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT run."generationStatus" INTO generation_status
    FROM "payroll_run" run
    WHERE run."id" = NEW."payrollRunId" AND run."companyId" = NEW."companyId";
    IF generation_status IS DISTINCT FROM 'GENERATING' THEN
      RAISE EXCEPTION 'Workflow snapshot stages and assignees may only be created during payroll run initialization'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Payroll run workflow snapshot stages and assignees are immutable'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER payroll_run_workflow_snapshot_stage_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON "payroll_run_workflow_snapshot_stage"
  FOR EACH ROW EXECUTE FUNCTION payroll_run_workflow_snapshot_children_immutable();
CREATE TRIGGER payroll_run_workflow_snapshot_assignee_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON "payroll_run_workflow_snapshot_assignee"
  FOR EACH ROW EXECUTE FUNCTION payroll_run_workflow_snapshot_children_immutable();
