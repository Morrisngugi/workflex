ALTER TABLE "payroll_run_employee_outcome"
  ADD CONSTRAINT "ck_payroll_outcome_claim_generation"
  CHECK ("claimGeneration" >= 0);

ALTER TABLE "payroll_run_employee_outcome_attempt"
  ADD CONSTRAINT "ck_payroll_outcome_attempt_claim_generation"
  CHECK ("claimGeneration" >= 0);

ALTER TABLE "payroll_run_employee_outcome_archive"
  ADD CONSTRAINT "ck_payroll_outcome_archive_claim_generations"
  CHECK (
    jsonb_typeof("outcomeData"->'claimGeneration') = 'number'
    AND ("outcomeData"->>'claimGeneration')::numeric >= 0
    AND jsonb_array_length("attemptsData") =
      jsonb_array_length(
        jsonb_path_query_array(
          "attemptsData",
          '$[*] ? (@.claimGeneration.type() == "number" && @.claimGeneration >= 0)'
        )
      )
  );
