BEGIN;

SELECT pg_advisory_xact_lock(1464288344, 1);

LOCK TABLE "payroll_run_employee_outcome",
  "payroll_run_employee_outcome_attempt",
  "payroll_run_employee_outcome_archive",
  "migrations_run"
IN ACCESS EXCLUSIVE MODE;

ALTER TABLE "payroll_run_employee_outcome"
  DROP CONSTRAINT IF EXISTS "ck_payroll_outcome_claim_generation";

ALTER TABLE "payroll_run_employee_outcome_attempt"
  DROP CONSTRAINT IF EXISTS "ck_payroll_outcome_attempt_claim_generation";

ALTER TABLE "payroll_run_employee_outcome_archive"
  DROP CONSTRAINT IF EXISTS "ck_payroll_outcome_archive_claim_generations";

DELETE FROM "migrations_run"
WHERE "filename" = '2026-12-21-add-payroll-claim-generation-checks.sql';

COMMIT;
