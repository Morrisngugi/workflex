-- Roll back only before any Phase 3A outcome history or generated-run state exists.
BEGIN;

SELECT pg_advisory_xact_lock(1464288344, 1);

LOCK TABLE "payroll_run",
  "payroll_run_employee_outcome",
  "payroll_run_employee_outcome_attempt",
  "payroll_run_employee_outcome_archive",
  "migrations_run"
IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "migrations_run"
    WHERE "filename" IN (
      '2026-12-21-add-payroll-claim-generation-checks.sql',
      '2026-12-21-add-payroll-archive-snapshot.sql'
    )
  ) THEN
    RAISE EXCEPTION 'Cannot roll back the original Phase 3A migration while later Phase 3A migrations remain applied; roll back the later migrations first';
  END IF;

  IF EXISTS (SELECT 1 FROM "payroll_run_employee_outcome")
     OR EXISTS (SELECT 1 FROM "payroll_run_employee_outcome_attempt")
     OR EXISTS (SELECT 1 FROM "payroll_run_employee_outcome_archive") THEN
    RAISE EXCEPTION 'Cannot roll back payroll outcomes after audit history has been recorded';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "payroll_run"
    WHERE "generationStatus" <> 'COMPLETE'
       OR "expectedEmployeeCount" <> 0
       OR "completedEmployeeCount" <> 0
       OR "failedEmployeeCount" <> 0
       OR "usesAttendance" = TRUE
       OR "generationStartedAt" IS NOT NULL
       OR "generationCompletedAt" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Cannot roll back while payroll runs use Phase 3A generation state';
  END IF;
END;
$$;

DROP TABLE "payroll_run_employee_outcome_archive";
DROP TABLE "payroll_run_employee_outcome_attempt";
DROP TABLE "payroll_run_employee_outcome";

ALTER TABLE "payroll_run"
  DROP CONSTRAINT IF EXISTS "ck_payroll_run_generation_status",
  DROP CONSTRAINT IF EXISTS "ck_payroll_run_generation_counts",
  DROP COLUMN "generationStatus",
  DROP COLUMN "expectedEmployeeCount",
  DROP COLUMN "completedEmployeeCount",
  DROP COLUMN "failedEmployeeCount",
  DROP COLUMN "usesAttendance",
  DROP COLUMN "generationStartedAt",
  DROP COLUMN "generationCompletedAt";

DELETE FROM "migrations_run"
WHERE "filename" = '2026-12-19-add-payroll-run-employee-outcomes.sql';

COMMIT;
