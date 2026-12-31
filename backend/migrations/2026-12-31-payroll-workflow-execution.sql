DO $preflight$
BEGIN
  IF to_regclass('"payroll_run"') IS NULL
     OR to_regclass('"payroll_run_workflow_snapshot"') IS NULL
     OR to_regclass('"payroll_run_workflow_snapshot_stage"') IS NULL
     OR to_regclass('"payroll_run_workflow_snapshot_assignee"') IS NULL
     OR to_regclass('company_payroll_permission_grant') IS NULL THEN
    RAISE EXCEPTION 'Payroll workflow execution migration requires Phase 3 snapshots and Phase 1 payroll grants';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "payroll_run_workflow_snapshot" snapshot
    JOIN "payroll_run" run
      ON run.id = snapshot."payrollRunId" AND run."companyId" = snapshot."companyId"
    LEFT JOIN "user" actor ON actor.id = snapshot."capturedByUserId" AND actor."companyId" = snapshot."companyId"
    WHERE actor.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Payroll workflow execution migration blocked: snapshot capture actor is not a same-company user';
  END IF;
END;
$preflight$;

DO $snapshot_scope$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE connamespace = current_schema()::regnamespace
      AND conname = 'uq_payroll_run_workflow_snapshot_id_scope'
  ) THEN
    ALTER TABLE "payroll_run_workflow_snapshot"
      ADD CONSTRAINT "uq_payroll_run_workflow_snapshot_id_scope"
      UNIQUE ("id", "companyId", "payrollRunId");
  END IF;
END;
$snapshot_scope$;

CREATE TABLE "payroll_workflow_execution" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "snapshotId" INTEGER NOT NULL,
  "state" VARCHAR(20) NOT NULL,
  "currentStageOrder" INTEGER NULL,
  "cycleVersion" INTEGER NOT NULL DEFAULT 1,
  "stageVersion" INTEGER NOT NULL DEFAULT 1,
  "openedByUserId" INTEGER NOT NULL,
  "openedAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_workflow_execution_run" UNIQUE ("payrollRunId"),
  CONSTRAINT "uq_payroll_workflow_execution_scope" UNIQUE ("companyId", "payrollRunId"),
  CONSTRAINT "uq_payroll_workflow_execution_id_scope"
    UNIQUE ("id", "companyId", "payrollRunId"),
  CONSTRAINT "uq_payroll_workflow_execution_snapshot_scope"
    UNIQUE ("companyId", "payrollRunId", "snapshotId"),
  CONSTRAINT "ck_payroll_workflow_execution_state"
    CHECK ("state" IN ('PENDING', 'IN_PROGRESS', 'APPROVED', 'REJECTED', 'RETURNED')),
  CONSTRAINT "ck_payroll_workflow_execution_versions"
    CHECK ("cycleVersion" > 0 AND "stageVersion" > 0),
  CONSTRAINT "ck_payroll_workflow_execution_current_stage"
    CHECK (
      ("state" = 'PENDING' AND "currentStageOrder" IS NULL)
      OR ("state" IN ('IN_PROGRESS', 'RETURNED', 'APPROVED', 'REJECTED') AND "currentStageOrder" >= 1)
    ),
  CONSTRAINT "fk_payroll_workflow_execution_run"
    FOREIGN KEY ("payrollRunId", "companyId")
    REFERENCES "payroll_run"("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_execution_snapshot"
    FOREIGN KEY ("snapshotId", "companyId", "payrollRunId")
    REFERENCES "payroll_run_workflow_snapshot"("id", "companyId", "payrollRunId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_execution_opener"
    FOREIGN KEY ("openedByUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT
);

CREATE TABLE "payroll_workflow_execution_stage" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "executionId" INTEGER NOT NULL,
  "snapshotStageOrder" INTEGER NOT NULL,
  "cycleVersion" INTEGER NOT NULL,
  "stageVersion" INTEGER NOT NULL,
  "state" VARCHAR(20) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_workflow_execution_stage"
    UNIQUE ("executionId", "snapshotStageOrder", "cycleVersion"),
  CONSTRAINT "uq_payroll_workflow_execution_stage_scope"
    UNIQUE ("companyId", "payrollRunId", "executionId", "snapshotStageOrder", "cycleVersion"),
  CONSTRAINT "ck_payroll_workflow_execution_stage_state"
    CHECK ("state" IN ('PENDING', 'IN_PROGRESS', 'APPROVED', 'REJECTED', 'RETURNED')),
  CONSTRAINT "ck_payroll_workflow_execution_stage_versions"
    CHECK ("cycleVersion" > 0 AND "stageVersion" > 0 AND "version" > 0),
  CONSTRAINT "fk_payroll_workflow_execution_stage_execution"
    FOREIGN KEY ("executionId", "companyId", "payrollRunId")
    REFERENCES "payroll_workflow_execution"("id", "companyId", "payrollRunId") ON DELETE CASCADE,
  CONSTRAINT "fk_payroll_workflow_execution_stage_snapshot"
    FOREIGN KEY ("companyId", "payrollRunId", "snapshotStageOrder")
    REFERENCES "payroll_run_workflow_snapshot_stage"("companyId", "payrollRunId", "stageOrder") ON DELETE RESTRICT
);

CREATE TABLE "payroll_workflow_execution_decision" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "executionId" INTEGER NOT NULL,
  "snapshotStageOrder" INTEGER NOT NULL,
  "cycleVersion" INTEGER NOT NULL,
  "stageVersion" INTEGER NOT NULL,
  "actorUserId" INTEGER NOT NULL,
  "decision" VARCHAR(24) NOT NULL,
  "reason" TEXT NULL,
  "comment" TEXT NULL,
  "idempotencyKey" VARCHAR(180) NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_workflow_decision_idempotency"
    UNIQUE ("companyId", "payrollRunId", "idempotencyKey"),
  CONSTRAINT "uq_payroll_workflow_decision_actor_stage"
    UNIQUE ("executionId", "snapshotStageOrder", "cycleVersion", "actorUserId"),
  CONSTRAINT "ck_payroll_workflow_decision_action"
    CHECK ("decision" IN ('APPROVE', 'REJECT', 'RETURN_FOR_CORRECTION')),
  CONSTRAINT "ck_payroll_workflow_decision_reason"
    CHECK (
      ("decision" = 'APPROVE' AND ("reason" IS NULL OR length(btrim("reason")) BETWEEN 1 AND 2000))
      OR ("decision" IN ('REJECT', 'RETURN_FOR_CORRECTION') AND "reason" IS NOT NULL AND length(btrim("reason")) BETWEEN 1 AND 2000)
    ),
  CONSTRAINT "ck_payroll_workflow_decision_key"
    CHECK (length(btrim("idempotencyKey")) BETWEEN 1 AND 180),
  CONSTRAINT "fk_payroll_workflow_decision_execution"
    FOREIGN KEY ("executionId", "companyId", "payrollRunId")
    REFERENCES "payroll_workflow_execution"("id", "companyId", "payrollRunId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_decision_stage"
    FOREIGN KEY ("companyId", "payrollRunId", "executionId", "snapshotStageOrder", "cycleVersion")
    REFERENCES "payroll_workflow_execution_stage"("companyId", "payrollRunId", "executionId", "snapshotStageOrder", "cycleVersion") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_decision_actor"
    FOREIGN KEY ("actorUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT
);

CREATE TABLE "payroll_workflow_execution_reassignment" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "executionId" INTEGER NOT NULL,
  "snapshotStageOrder" INTEGER NOT NULL,
  "cycleVersion" INTEGER NOT NULL,
  "oldAssigneeUserId" INTEGER NOT NULL,
  "newAssigneeUserId" INTEGER NOT NULL,
  "actorUserId" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "idempotencyKey" VARCHAR(180) NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_workflow_reassignment_idempotency"
    UNIQUE ("companyId", "payrollRunId", "idempotencyKey"),
  CONSTRAINT "ck_payroll_workflow_reassignment_reason"
    CHECK (length(btrim("reason")) BETWEEN 1 AND 2000),
  CONSTRAINT "ck_payroll_workflow_reassignment_distinct"
    CHECK ("oldAssigneeUserId" <> "newAssigneeUserId"),
  CONSTRAINT "fk_payroll_workflow_reassignment_execution"
    FOREIGN KEY ("executionId", "companyId", "payrollRunId")
    REFERENCES "payroll_workflow_execution"("id", "companyId", "payrollRunId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_reassignment_stage"
    FOREIGN KEY ("companyId", "payrollRunId", "executionId", "snapshotStageOrder", "cycleVersion")
    REFERENCES "payroll_workflow_execution_stage"("companyId", "payrollRunId", "executionId", "snapshotStageOrder", "cycleVersion") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_reassignment_old"
    FOREIGN KEY ("oldAssigneeUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_reassignment_new"
    FOREIGN KEY ("newAssigneeUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_reassignment_actor"
    FOREIGN KEY ("actorUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT
);

CREATE TABLE "payroll_workflow_execution_correction" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "executionId" INTEGER NOT NULL,
  "fromCycleVersion" INTEGER NOT NULL,
  "toCycleVersion" INTEGER NOT NULL,
  "actorUserId" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "idempotencyKey" VARCHAR(180) NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_workflow_correction_idempotency"
    UNIQUE ("companyId", "payrollRunId", "idempotencyKey"),
  CONSTRAINT "ck_payroll_workflow_correction_versions"
    CHECK ("toCycleVersion" = "fromCycleVersion" + 1),
  CONSTRAINT "ck_payroll_workflow_correction_reason"
    CHECK (length(btrim("reason")) BETWEEN 1 AND 2000),
  CONSTRAINT "fk_payroll_workflow_correction_execution"
    FOREIGN KEY ("executionId", "companyId", "payrollRunId")
    REFERENCES "payroll_workflow_execution"("id", "companyId", "payrollRunId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_correction_actor"
    FOREIGN KEY ("actorUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT
);

CREATE TABLE "payroll_workflow_execution_audit" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "executionId" INTEGER NOT NULL,
  "actorUserId" INTEGER NULL,
  "action" VARCHAR(40) NOT NULL,
  "reason" TEXT NULL,
  "cycleVersion" INTEGER NOT NULL,
  "stageVersion" INTEGER NOT NULL,
  "stageOrder" INTEGER NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "ck_payroll_workflow_execution_audit_action"
    CHECK ("action" IN (
      'EXECUTION_STARTED','STAGE_ACTIVATED','APPROVAL_RECORDED','REJECTION_RECORDED',
      'RETURN_RECORDED','CORRECTION_SUBMITTED','REASSIGNED','STAGE_COMPLETED',
      'EXECUTION_APPROVED','EXECUTION_REJECTED','EXECUTION_RETURNED','TRANSITION_BLOCKED'
    )),
  CONSTRAINT "fk_payroll_workflow_execution_audit_execution"
    FOREIGN KEY ("executionId", "companyId", "payrollRunId")
    REFERENCES "payroll_workflow_execution"("id", "companyId", "payrollRunId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_workflow_execution_audit_actor"
    FOREIGN KEY ("actorUserId", "companyId")
    REFERENCES "user"("id", "companyId") ON DELETE RESTRICT
);

CREATE INDEX "idx_payroll_workflow_execution_company_run"
  ON "payroll_workflow_execution" ("companyId", "payrollRunId");
CREATE INDEX "idx_payroll_workflow_execution_stage_lookup"
  ON "payroll_workflow_execution_stage" ("companyId", "payrollRunId", "executionId", "snapshotStageOrder", "state");
CREATE INDEX "idx_payroll_workflow_execution_decision_lookup"
  ON "payroll_workflow_execution_decision" ("companyId", "payrollRunId", "executionId", "snapshotStageOrder", "cycleVersion");
CREATE INDEX "idx_payroll_workflow_execution_audit_lookup"
  ON "payroll_workflow_execution_audit" ("companyId", "payrollRunId", "executionId", "createdAt");

CREATE FUNCTION reject_payroll_workflow_execution_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Payroll workflow execution decisions, corrections, reassignment, and audit history are append-only'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER payroll_workflow_execution_decision_immutable
  BEFORE UPDATE OR DELETE ON "payroll_workflow_execution_decision"
  FOR EACH ROW EXECUTE FUNCTION reject_payroll_workflow_execution_mutation();
CREATE TRIGGER payroll_workflow_execution_decision_no_truncate
  BEFORE TRUNCATE ON "payroll_workflow_execution_decision"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_execution_mutation();
CREATE TRIGGER payroll_workflow_execution_reassignment_immutable
  BEFORE UPDATE OR DELETE ON "payroll_workflow_execution_reassignment"
  FOR EACH ROW EXECUTE FUNCTION reject_payroll_workflow_execution_mutation();
CREATE TRIGGER payroll_workflow_execution_reassignment_no_truncate
  BEFORE TRUNCATE ON "payroll_workflow_execution_reassignment"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_execution_mutation();
CREATE TRIGGER payroll_workflow_execution_correction_immutable
  BEFORE UPDATE OR DELETE ON "payroll_workflow_execution_correction"
  FOR EACH ROW EXECUTE FUNCTION reject_payroll_workflow_execution_mutation();
CREATE TRIGGER payroll_workflow_execution_correction_no_truncate
  BEFORE TRUNCATE ON "payroll_workflow_execution_correction"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_execution_mutation();
CREATE TRIGGER payroll_workflow_execution_audit_immutable
  BEFORE UPDATE OR DELETE ON "payroll_workflow_execution_audit"
  FOR EACH ROW EXECUTE FUNCTION reject_payroll_workflow_execution_mutation();
CREATE TRIGGER payroll_workflow_execution_audit_no_truncate
  BEFORE TRUNCATE ON "payroll_workflow_execution_audit"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_workflow_execution_mutation();
