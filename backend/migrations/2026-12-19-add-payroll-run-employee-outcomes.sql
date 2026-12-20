ALTER TABLE "payroll_run"
  ADD COLUMN "generationStatus" VARCHAR(20) NOT NULL DEFAULT 'COMPLETE',
  ADD COLUMN "expectedEmployeeCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "completedEmployeeCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "failedEmployeeCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "usesAttendance" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "generationStartedAt" TIMESTAMP NULL,
  ADD COLUMN "generationCompletedAt" TIMESTAMP NULL,
  ADD CONSTRAINT "ck_payroll_run_generation_status"
    CHECK ("generationStatus" IN ('GENERATING', 'INCOMPLETE', 'COMPLETE', 'FAILED')),
  ADD CONSTRAINT "ck_payroll_run_generation_counts"
    CHECK ("expectedEmployeeCount" >= 0 AND "completedEmployeeCount" >= 0 AND "failedEmployeeCount" >= 0
      AND "completedEmployeeCount" + "failedEmployeeCount" <= "expectedEmployeeCount");

CREATE TABLE "payroll_run_employee_outcome" (
  "id" SERIAL PRIMARY KEY,
  "payrollRunId" INTEGER NOT NULL REFERENCES "payroll_run"("id") ON DELETE RESTRICT,
  "employeeId" INTEGER NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "payrollItemId" INTEGER NULL REFERENCES "payroll_item"("id") ON DELETE RESTRICT,
  "failureCategory" VARCHAR(40) NULL,
  "diagnosticCode" VARCHAR(60) NULL,
  "diagnosticMessage" VARCHAR(240) NULL,
  "retryCount" INTEGER NOT NULL DEFAULT 0,
  "claimGeneration" INTEGER NOT NULL DEFAULT 0,
  "lastAttemptAt" TIMESTAMP NULL,
  "initialInputFingerprint" VARCHAR(64) NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_outcome_run_employee" UNIQUE ("payrollRunId", "employeeId"),
  CONSTRAINT "uq_payroll_outcome_payroll_item" UNIQUE ("payrollItemId"),
  CONSTRAINT "ck_payroll_outcome_status"
    CHECK ("status" IN ('PENDING', 'PROCESSING', 'FAILED', 'COMPLETED')),
  CONSTRAINT "ck_payroll_outcome_item_matches_status"
    CHECK (("status" = 'COMPLETED' AND "payrollItemId" IS NOT NULL) OR ("status" <> 'COMPLETED' AND "payrollItemId" IS NULL)),
  CONSTRAINT "ck_payroll_outcome_failure_category"
    CHECK ("failureCategory" IS NULL OR "failureCategory" IN
      ('MISSING_EMPLOYEE', 'MISSING_SALARY', 'AMBIGUOUS_SALARY', 'INVALID_CALCULATION',
       'DATABASE_FAILURE', 'DATABASE_PERMANENT_FAILURE', 'CALCULATION_FAILURE', 'STALE_INPUTS', 'PROCESSING_INTERRUPTED')),
  CONSTRAINT "ck_payroll_outcome_failure_details"
    CHECK (("status" = 'FAILED' AND "failureCategory" IS NOT NULL AND "diagnosticCode" IS NOT NULL AND "diagnosticMessage" IS NOT NULL)
      OR ("status" <> 'FAILED' AND "failureCategory" IS NULL AND "diagnosticCode" IS NULL AND "diagnosticMessage" IS NULL))
);

CREATE INDEX "IDX_payroll_outcome_run_status"
  ON "payroll_run_employee_outcome" ("payrollRunId", "status");
CREATE INDEX "IDX_payroll_outcome_employee"
  ON "payroll_run_employee_outcome" ("employeeId");

CREATE TABLE "payroll_run_employee_outcome_attempt" (
  "id" SERIAL PRIMARY KEY,
  "outcomeId" INTEGER NOT NULL REFERENCES "payroll_run_employee_outcome"("id") ON DELETE RESTRICT,
  "attemptNumber" INTEGER NOT NULL,
  "claimGeneration" INTEGER NOT NULL,
  "status" VARCHAR(20) NOT NULL,
  "failureCategory" VARCHAR(40) NULL,
  "diagnosticCode" VARCHAR(60) NULL,
  "diagnosticMessage" VARCHAR(240) NULL,
  "inputFingerprint" VARCHAR(64) NULL,
  "startedAt" TIMESTAMP NOT NULL DEFAULT now(),
  "completedAt" TIMESTAMP NULL,
  CONSTRAINT "uq_payroll_outcome_attempt_number" UNIQUE ("outcomeId", "attemptNumber"),
  CONSTRAINT "ck_payroll_outcome_attempt_status"
    CHECK ("status" IN ('PROCESSING', 'FAILED', 'COMPLETED')),
  CONSTRAINT "ck_payroll_outcome_attempt_completion"
    CHECK (("status" = 'PROCESSING' AND "completedAt" IS NULL)
      OR ("status" IN ('FAILED', 'COMPLETED') AND "completedAt" IS NOT NULL)),
  CONSTRAINT "ck_payroll_outcome_attempt_failure_category"
    CHECK ("failureCategory" IS NULL OR "failureCategory" IN
      ('MISSING_EMPLOYEE', 'MISSING_SALARY', 'AMBIGUOUS_SALARY', 'INVALID_CALCULATION',
       'DATABASE_FAILURE', 'DATABASE_PERMANENT_FAILURE', 'CALCULATION_FAILURE', 'STALE_INPUTS', 'PROCESSING_INTERRUPTED')),
  CONSTRAINT "ck_payroll_outcome_attempt_failure_details"
    CHECK (("status" = 'FAILED' AND "failureCategory" IS NOT NULL
        AND "diagnosticCode" IS NOT NULL AND "diagnosticMessage" IS NOT NULL)
      OR ("status" IN ('PROCESSING', 'COMPLETED') AND "failureCategory" IS NULL
        AND "diagnosticCode" IS NULL AND "diagnosticMessage" IS NULL))
);

CREATE TABLE "payroll_run_employee_outcome_archive" (
  "id" SERIAL PRIMARY KEY,
  "sourceOutcomeId" INTEGER NOT NULL,
  "payrollRunId" INTEGER NOT NULL,
  "companyId" INTEGER NOT NULL,
  "employeeId" INTEGER NOT NULL,
  "outcomeData" JSONB NOT NULL,
  "attemptsData" JSONB NOT NULL,
  "archivedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_payroll_outcome_archive_source" UNIQUE ("sourceOutcomeId"),
  CONSTRAINT "ck_payroll_outcome_archive_json_shapes"
    CHECK (jsonb_typeof("outcomeData") = 'object' AND jsonb_typeof("attemptsData") = 'array')
);

CREATE INDEX "IDX_payroll_outcome_archive_company_run"
  ON "payroll_run_employee_outcome_archive" ("companyId", "payrollRunId");

-- Rollback is guarded by rollback-2026-12-19-add-payroll-run-employee-outcomes.sql.
-- Once outcome or attempt history exists, retain this schema and roll application changes forward.
