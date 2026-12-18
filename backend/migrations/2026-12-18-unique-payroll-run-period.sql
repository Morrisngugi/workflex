-- Protect company payroll periods from duplicate runs.
-- This is intentionally not a data cleanup migration.
DO $$
DECLARE duplicate_count integer;
BEGIN
  SELECT count(*) INTO duplicate_count
  FROM (
    SELECT "companyId", "payrollMonth", "payrollYear"
    FROM "payroll_run"
    GROUP BY "companyId", "payrollMonth", "payrollYear"
    HAVING count(*) > 1
  ) duplicates;

  IF duplicate_count > 0 THEN
    RAISE EXCEPTION 'Payroll run uniqueness preflight failed: % duplicate company-period groups exist', duplicate_count;
  END IF;
END
$$;

ALTER TABLE "payroll_run"
  DROP CONSTRAINT IF EXISTS "uq_payroll_run_company_period";

ALTER TABLE "payroll_run"
  ADD CONSTRAINT "uq_payroll_run_company_period"
  UNIQUE ("companyId", "payrollMonth", "payrollYear");
