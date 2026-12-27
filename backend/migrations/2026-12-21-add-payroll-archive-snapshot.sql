ALTER TABLE "payroll_run_employee_outcome_archive"
  ADD COLUMN "runData" JSONB NULL,
  ADD COLUMN "itemData" JSONB NULL,
  ADD COLUMN "calculationRulesVersion" VARCHAR(64) NULL,
  ADD CONSTRAINT "ck_payroll_outcome_archive_snapshot_shapes"
    CHECK (
      ("runData" IS NULL OR jsonb_typeof("runData") = 'object')
      AND ("itemData" IS NULL OR jsonb_typeof("itemData") = 'array')
    );
