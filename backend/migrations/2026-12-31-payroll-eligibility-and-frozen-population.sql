DO $preflight$
BEGIN
  IF to_regclass('"company"') IS NULL
     OR to_regclass('"user"') IS NULL
     OR to_regclass('"payroll_run"') IS NULL
     OR to_regclass('"payroll_item"') IS NULL
     OR to_regclass('"payslip"') IS NULL
     OR to_regclass('"payroll_run_employee_outcome"') IS NULL THEN
    RAISE EXCEPTION 'Payroll eligibility migration requires the existing company, user, payroll, payslip, and outcome tables';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "payroll_run_employee_outcome" outcome
    JOIN "payroll_run" run ON run.id = outcome."payrollRunId"
    LEFT JOIN "user" employee ON employee.id = outcome."employeeId"
    WHERE employee.id IS NULL OR employee."companyId" IS DISTINCT FROM run."companyId"
  ) THEN
    RAISE EXCEPTION 'Payroll eligibility migration blocked: existing payroll outcomes contain cross-company employee ownership';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "payroll_item" item
    JOIN "payroll_run" run ON run.id = item."payrollRunId"
    LEFT JOIN "user" employee ON employee.id = item."employeeId"
    WHERE item."companyId" IS DISTINCT FROM run."companyId"
       OR employee.id IS NULL
       OR employee."companyId" IS DISTINCT FROM run."companyId"
  ) THEN
    RAISE EXCEPTION 'Payroll eligibility migration blocked: existing payroll items contain cross-company employee ownership';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "payslip" payslip
    JOIN "payroll_run" run ON run.id = payslip."payrollRunId"
    LEFT JOIN "user" employee ON employee.id = payslip."employeeId"
    WHERE payslip."companyId" IS DISTINCT FROM run."companyId"
       OR employee.id IS NULL
       OR employee."companyId" IS DISTINCT FROM run."companyId"
  ) THEN
    RAISE EXCEPTION 'Payroll eligibility migration blocked: existing payslips contain cross-company employee ownership';
  END IF;
END;
$preflight$;

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = to_regclass('"user"')
      AND c.contype = 'u'
      AND c.conkey = ARRAY[
        (SELECT attnum FROM pg_attribute WHERE attrelid = to_regclass('"user"') AND attname = 'id'),
        (SELECT attnum FROM pg_attribute WHERE attrelid = to_regclass('"user"') AND attname = 'companyId')
      ]
  ) THEN
    ALTER TABLE "user" ADD CONSTRAINT "uq_user_id_company" UNIQUE ("id", "companyId");
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = to_regclass('"payroll_run"')
      AND c.contype = 'u'
      AND c.conkey = ARRAY[
        (SELECT attnum FROM pg_attribute WHERE attrelid = to_regclass('"payroll_run"') AND attname = 'id'),
        (SELECT attnum FROM pg_attribute WHERE attrelid = to_regclass('"payroll_run"') AND attname = 'companyId')
      ]
  ) THEN
    ALTER TABLE "payroll_run" ADD CONSTRAINT "uq_payroll_run_id_company" UNIQUE ("id", "companyId");
  END IF;
END;
$constraints$;

CREATE TABLE "employee_payroll_eligibility_history" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL REFERENCES "company"("id") ON DELETE RESTRICT,
  "employeeId" INTEGER NOT NULL,
  "version" INTEGER NOT NULL,
  "previousState" VARCHAR(12) NOT NULL,
  "newState" VARCHAR(12) NOT NULL,
  "effectiveAt" TIMESTAMP NOT NULL,
  "changedByUserId" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "idempotencyKey" VARCHAR(120) NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_eligibility_history_version"
    UNIQUE ("companyId", "employeeId", "version"),
  CONSTRAINT "uq_payroll_eligibility_history_idempotency"
    UNIQUE ("companyId", "employeeId", "idempotencyKey"),
  CONSTRAINT "uq_payroll_eligibility_history_snapshot"
    UNIQUE ("id", "companyId", "employeeId", "version"),
  CONSTRAINT "fk_payroll_eligibility_employee_company"
    FOREIGN KEY ("employeeId", "companyId")
    REFERENCES "user" ("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_eligibility_actor_company"
    FOREIGN KEY ("changedByUserId", "companyId")
    REFERENCES "user" ("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "ck_payroll_eligibility_history_states"
    CHECK ("previousState" IN ('UNSET', 'ELIGIBLE', 'INELIGIBLE')
      AND "newState" IN ('UNSET', 'ELIGIBLE', 'INELIGIBLE')),
  CONSTRAINT "ck_payroll_eligibility_history_version"
    CHECK ("version" > 0),
  CONSTRAINT "ck_payroll_eligibility_history_reason"
    CHECK (length(btrim("reason")) BETWEEN 1 AND 1000),
  CONSTRAINT "ck_payroll_eligibility_history_idempotency"
    CHECK (length(btrim("idempotencyKey")) BETWEEN 1 AND 120)
);

CREATE INDEX "idx_payroll_eligibility_history_employee_version"
  ON "employee_payroll_eligibility_history" ("companyId", "employeeId", "version" DESC);

CREATE TABLE "payroll_run_employee_population" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL REFERENCES "company"("id") ON DELETE RESTRICT,
  "payrollRunId" INTEGER NOT NULL,
  "employeeId" INTEGER NOT NULL,
  "eligibilityHistoryId" INTEGER NOT NULL,
  "eligibilityVersion" INTEGER NOT NULL,
  "frozenAt" TIMESTAMP NOT NULL,
  "reconciliationRequired" BOOLEAN NOT NULL DEFAULT FALSE,
  "reconciliationVersion" INTEGER NOT NULL DEFAULT 0,
  "reconciliationRequiredAt" TIMESTAMP NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_population_run_employee"
    UNIQUE ("payrollRunId", "employeeId"),
  CONSTRAINT "uq_payroll_population_snapshot_scope"
    UNIQUE ("payrollRunId", "companyId", "employeeId"),
  CONSTRAINT "fk_payroll_population_run_company"
    FOREIGN KEY ("payrollRunId", "companyId")
    REFERENCES "payroll_run" ("id", "companyId") ON DELETE CASCADE,
  CONSTRAINT "fk_payroll_population_employee_company"
    FOREIGN KEY ("employeeId", "companyId")
    REFERENCES "user" ("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_population_eligibility_snapshot"
    FOREIGN KEY ("eligibilityHistoryId", "companyId", "employeeId", "eligibilityVersion")
    REFERENCES "employee_payroll_eligibility_history" ("id", "companyId", "employeeId", "version")
    ON DELETE RESTRICT,
  CONSTRAINT "ck_payroll_population_eligibility_version"
    CHECK ("eligibilityVersion" > 0),
  CONSTRAINT "ck_payroll_population_reconciliation_version"
    CHECK ("reconciliationVersion" >= 0),
  CONSTRAINT "ck_payroll_population_reconciliation_timestamp"
    CHECK (NOT "reconciliationRequired" OR "reconciliationRequiredAt" IS NOT NULL)
);

CREATE INDEX "idx_payroll_population_company_run"
  ON "payroll_run_employee_population" ("companyId", "payrollRunId");
CREATE INDEX "idx_payroll_population_employee"
  ON "payroll_run_employee_population" ("companyId", "employeeId");

CREATE TABLE "payroll_run_employee_population_reconciliation" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL REFERENCES "company"("id") ON DELETE RESTRICT,
  "payrollRunId" INTEGER NOT NULL,
  "employeeId" INTEGER NOT NULL,
  "reconciliationVersion" INTEGER NOT NULL,
  "action" VARCHAR(40) NOT NULL,
  "actorUserId" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "idempotencyKey" VARCHAR(120) NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_population_reconciliation_version"
    UNIQUE ("companyId", "payrollRunId", "employeeId", "reconciliationVersion"),
  CONSTRAINT "uq_payroll_population_reconciliation_idempotency"
    UNIQUE ("companyId", "payrollRunId", "employeeId", "idempotencyKey"),
  CONSTRAINT "fk_payroll_population_reconciliation_employee_company"
    FOREIGN KEY ("employeeId", "companyId")
    REFERENCES "user" ("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_payroll_population_reconciliation_actor_company"
    FOREIGN KEY ("actorUserId", "companyId")
    REFERENCES "user" ("id", "companyId") ON DELETE RESTRICT,
  CONSTRAINT "ck_payroll_population_reconciliation_action"
    CHECK ("action" = 'CONFIRM_FROZEN_INCLUSION'),
  CONSTRAINT "ck_payroll_population_reconciliation_version_positive"
    CHECK ("reconciliationVersion" > 0),
  CONSTRAINT "ck_payroll_population_reconciliation_reason"
    CHECK (length(btrim("reason")) BETWEEN 1 AND 1000),
  CONSTRAINT "ck_payroll_population_reconciliation_idempotency"
    CHECK (length(btrim("idempotencyKey")) BETWEEN 1 AND 120)
);

CREATE INDEX "idx_payroll_population_reconciliation_run"
  ON "payroll_run_employee_population_reconciliation" ("companyId", "payrollRunId");

CREATE FUNCTION "reject_payroll_eligibility_audit_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $audit$
BEGIN
  RAISE EXCEPTION 'Payroll eligibility and reconciliation history is append-only'
    USING ERRCODE = '55000';
END;
$audit$;

CREATE TRIGGER "trg_payroll_eligibility_history_immutable"
  BEFORE UPDATE OR DELETE ON "employee_payroll_eligibility_history"
  FOR EACH ROW EXECUTE FUNCTION "reject_payroll_eligibility_audit_mutation"();

CREATE TRIGGER "trg_payroll_eligibility_history_no_truncate"
  BEFORE TRUNCATE ON "employee_payroll_eligibility_history"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_payroll_eligibility_audit_mutation"();

CREATE TRIGGER "trg_payroll_population_reconciliation_immutable"
  BEFORE UPDATE OR DELETE ON "payroll_run_employee_population_reconciliation"
  FOR EACH ROW EXECUTE FUNCTION "reject_payroll_eligibility_audit_mutation"();

CREATE TRIGGER "trg_payroll_population_reconciliation_no_truncate"
  BEFORE TRUNCATE ON "payroll_run_employee_population_reconciliation"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_payroll_eligibility_audit_mutation"();

CREATE FUNCTION "validate_payroll_population_snapshot"()
RETURNS trigger
LANGUAGE plpgsql
AS $population$
DECLARE
  employee_active BOOLEAN;
  run_company_id INTEGER;
BEGIN
  SELECT "companyId" INTO run_company_id
  FROM "payroll_run"
  WHERE id = NEW."payrollRunId"
  FOR UPDATE;
  IF run_company_id IS NULL OR run_company_id <> NEW."companyId" THEN
    RAISE EXCEPTION 'Payroll population run and company do not match';
  END IF;

  SELECT "isActive" INTO employee_active
  FROM "user"
  WHERE id = NEW."employeeId" AND "companyId" = NEW."companyId"
  FOR UPDATE;
  IF employee_active IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Only active company employees can enter a frozen payroll population';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM "employee_payroll_eligibility_history" selected
    WHERE selected.id = NEW."eligibilityHistoryId"
      AND selected."companyId" = NEW."companyId"
      AND selected."employeeId" = NEW."employeeId"
      AND selected.version = NEW."eligibilityVersion"
      AND selected."newState" = 'ELIGIBLE'
      AND selected."effectiveAt" <= NEW."frozenAt"
      AND NOT EXISTS (
        SELECT 1
        FROM "employee_payroll_eligibility_history" later
        WHERE later."companyId" = selected."companyId"
          AND later."employeeId" = selected."employeeId"
          AND later.version > selected.version
          AND later."effectiveAt" <= NEW."frozenAt"
      )
  ) THEN
    RAISE EXCEPTION 'Frozen payroll population must reference the effective eligible decision';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "payroll_run_employee_outcome"
    WHERE "payrollRunId" = NEW."payrollRunId"
  ) THEN
    RAISE EXCEPTION 'The frozen payroll population cannot be expanded after outcomes are created';
  END IF;
  RETURN NEW;
END;
$population$;

CREATE TRIGGER "trg_payroll_population_validate_insert"
  BEFORE INSERT ON "payroll_run_employee_population"
  FOR EACH ROW EXECUTE FUNCTION "validate_payroll_population_snapshot"();

CREATE FUNCTION "protect_payroll_population_identity"()
RETURNS trigger
LANGUAGE plpgsql
AS $population_identity$
BEGIN
  IF ROW(
    NEW."companyId",
    NEW."payrollRunId",
    NEW."employeeId",
    NEW."eligibilityHistoryId",
    NEW."eligibilityVersion",
    NEW."frozenAt"
  ) IS DISTINCT FROM ROW(
    OLD."companyId",
    OLD."payrollRunId",
    OLD."employeeId",
    OLD."eligibilityHistoryId",
    OLD."eligibilityVersion",
    OLD."frozenAt"
  ) THEN
    RAISE EXCEPTION 'Frozen payroll population identity cannot be changed';
  END IF;
  RETURN NEW;
END;
$population_identity$;

CREATE TRIGGER "trg_payroll_population_identity_immutable"
  BEFORE UPDATE ON "payroll_run_employee_population"
  FOR EACH ROW EXECUTE FUNCTION "protect_payroll_population_identity"();

CREATE FUNCTION "prevent_payroll_population_member_deletion"()
RETURNS trigger
LANGUAGE plpgsql
AS $population_delete$
BEGIN
  IF pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'Frozen payroll population members cannot be deleted independently';
  END IF;
  RETURN OLD;
END;
$population_delete$;

CREATE TRIGGER "trg_payroll_population_member_immutable"
  BEFORE DELETE ON "payroll_run_employee_population"
  FOR EACH ROW EXECUTE FUNCTION "prevent_payroll_population_member_deletion"();

CREATE FUNCTION "mark_payroll_population_reconciliation_required"()
RETURNS trigger
LANGUAGE plpgsql
AS $inactivation$
BEGIN
  IF OLD."isActive" IS TRUE AND NEW."isActive" IS FALSE THEN
    UPDATE "payroll_run_employee_population" population
    SET "reconciliationRequired" = TRUE,
        "reconciliationVersion" = population."reconciliationVersion" + 1,
        "reconciliationRequiredAt" = clock_timestamp()
    FROM "payroll_run" run
    WHERE population."employeeId" = NEW.id
      AND population."companyId" = NEW."companyId"
      AND run.id = population."payrollRunId"
      AND run."companyId" = population."companyId"
      AND run.status NOT IN ('PAID', 'REJECTED', 'CANCELLED')
      AND population."reconciliationRequired" = FALSE;
  END IF;
  RETURN NEW;
END;
$inactivation$;

CREATE TRIGGER "trg_user_payroll_population_inactivation"
  AFTER UPDATE OF "isActive" ON "user"
  FOR EACH ROW EXECUTE FUNCTION "mark_payroll_population_reconciliation_required"();

CREATE FUNCTION "require_population_reconciliation_audit"()
RETURNS trigger
LANGUAGE plpgsql
AS $reconciliation$
BEGIN
  IF OLD."reconciliationRequired" IS TRUE AND NEW."reconciliationRequired" IS FALSE
     AND NOT EXISTS (
       SELECT 1
       FROM "payroll_run_employee_population_reconciliation" event
       WHERE event."companyId" = NEW."companyId"
         AND event."payrollRunId" = NEW."payrollRunId"
         AND event."employeeId" = NEW."employeeId"
         AND event."reconciliationVersion" = NEW."reconciliationVersion"
         AND event.action = 'CONFIRM_FROZEN_INCLUSION'
     ) THEN
    RAISE EXCEPTION 'Payroll population reconciliation requires an immutable confirmation event';
  END IF;
  RETURN NEW;
END;
$reconciliation$;

CREATE TRIGGER "trg_payroll_population_reconciliation_audited"
  BEFORE UPDATE OF "reconciliationRequired" ON "payroll_run_employee_population"
  FOR EACH ROW EXECUTE FUNCTION "require_population_reconciliation_audit"();

CREATE FUNCTION "enforce_payroll_outcome_frozen_population"()
RETURNS trigger
LANGUAGE plpgsql
AS $outcome$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "payroll_run_employee_population"
    WHERE "payrollRunId" = NEW."payrollRunId"
  ) AND NOT EXISTS (
    SELECT 1
    FROM "payroll_run_employee_population"
    WHERE "payrollRunId" = NEW."payrollRunId"
      AND "employeeId" = NEW."employeeId"
  ) THEN
    RAISE EXCEPTION 'Payroll outcome employee is outside the frozen payroll population';
  END IF;
  RETURN NEW;
END;
$outcome$;

CREATE TRIGGER "trg_payroll_outcome_frozen_population"
  BEFORE INSERT OR UPDATE OF "payrollRunId", "employeeId" ON "payroll_run_employee_outcome"
  FOR EACH ROW EXECUTE FUNCTION "enforce_payroll_outcome_frozen_population"();
