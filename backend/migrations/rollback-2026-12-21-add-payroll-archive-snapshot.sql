BEGIN;

SELECT pg_advisory_xact_lock(1464288344, 1);

LOCK TABLE "payroll_run_employee_outcome_archive",
  "migrations_run"
IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "payroll_run_employee_outcome_archive"
    WHERE "runData" IS NOT NULL
       OR "itemData" IS NOT NULL
       OR "calculationRulesVersion" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Cannot roll back archive snapshot migration after snapshot history has been recorded';
  END IF;
END;
$$;

ALTER TABLE "payroll_run_employee_outcome_archive"
  DROP CONSTRAINT IF EXISTS "ck_payroll_outcome_archive_snapshot_shapes",
  DROP COLUMN "runData",
  DROP COLUMN "itemData",
  DROP COLUMN "calculationRulesVersion";

DELETE FROM "migrations_run"
WHERE "filename" = '2026-12-21-add-payroll-archive-snapshot.sql';

COMMIT;
