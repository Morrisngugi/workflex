-- Payslip periods are stored as timestamps; compare their calendar dates so
-- different time-of-day values cannot create duplicate monthly payslips.
DO $$
DECLARE
  null_period_count integer;
  duplicate_row RECORD;
BEGIN
  SELECT count(*) INTO null_period_count
  FROM payslip
  WHERE "companyId" IS NULL
     OR "employeeId" IS NULL
     OR "payPeriodStart" IS NULL
     OR "payPeriodEnd" IS NULL;

  IF null_period_count > 0 THEN
    RAISE EXCEPTION
      'Cannot create uq_payslip_company_employee_period: % payslip rows have a null company, employee, or period value. Reconcile these historical records before retrying; no payslip rows were changed.',
      null_period_count;
  END IF;

  SELECT
    "companyId" AS company_id,
    "employeeId" AS employee_id,
    "payPeriodStart"::date AS period_start,
    "payPeriodEnd"::date AS period_end,
    array_agg(id ORDER BY id) AS payslip_ids,
    count(*) AS duplicate_count
  INTO duplicate_row
  FROM payslip
  GROUP BY
    "companyId",
    "employeeId",
    "payPeriodStart"::date,
    "payPeriodEnd"::date
  HAVING count(*) > 1
  ORDER BY min(id)
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION
      'Cannot create uq_payslip_company_employee_period: companyId %, employeeId %, period % through % has % duplicate payslips (IDs %). Reconcile these historical records before retrying; no payslip rows were changed.',
      duplicate_row.company_id,
      duplicate_row.employee_id,
      duplicate_row.period_start,
      duplicate_row.period_end,
      duplicate_row.duplicate_count,
      duplicate_row.payslip_ids;
  END IF;
END
$$;

CREATE UNIQUE INDEX "uq_payslip_company_employee_period"
  ON payslip (
    "companyId",
    "employeeId",
    ("payPeriodStart"::date),
    ("payPeriodEnd"::date)
  );
