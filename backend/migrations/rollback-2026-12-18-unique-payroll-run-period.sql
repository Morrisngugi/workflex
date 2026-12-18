-- Reversible rollback for the payroll period uniqueness constraint.
ALTER TABLE "payroll_run"
  DROP CONSTRAINT IF EXISTS "uq_payroll_run_company_period";
