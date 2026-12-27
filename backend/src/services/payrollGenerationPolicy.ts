import { PayrollGenerationStatus } from '../entity/PayrollRun';
import { PayrollEmployeeOutcomeStatus } from '../entity/PayrollRunEmployeeOutcome';

export interface PayrollOutcomeRecord {
  employeeId: number;
  status: PayrollEmployeeOutcomeStatus;
  payrollItemId?: number | null;
}

export interface PayrollItemRecord {
  id: number;
  payrollRunId: number;
  employeeId: number;
  companyId: number;
}

export interface PayrollGenerationReconciliation {
  generationStatus: PayrollGenerationStatus;
  completedEmployeeCount: number;
  failedEmployeeCount: number;
  complete: boolean;
}

export function reconcilePayrollGeneration(
  expectedEmployeeCount: number,
  payrollRunId: number,
  companyId: number,
  outcomes: PayrollOutcomeRecord[],
  items: PayrollItemRecord[]
): PayrollGenerationReconciliation {
  const completed = outcomes.filter((outcome) =>
    outcome.status === PayrollEmployeeOutcomeStatus.COMPLETED
  );
  const failed = outcomes.filter((outcome) =>
    outcome.status === PayrollEmployeeOutcomeStatus.FAILED
  );
  const hasPending = outcomes.some((outcome) =>
    outcome.status === PayrollEmployeeOutcomeStatus.PENDING ||
    outcome.status === PayrollEmployeeOutcomeStatus.PROCESSING
  );
  const linksMatch = completed.every((outcome) =>
    outcome.payrollItemId !== undefined &&
    items.some((item) =>
      item.id === outcome.payrollItemId &&
      item.payrollRunId === payrollRunId &&
      item.employeeId === outcome.employeeId &&
      item.companyId === companyId
    )
  );
  const complete = !hasPending &&
    expectedEmployeeCount > 0 &&
    outcomes.length === expectedEmployeeCount &&
    completed.length === expectedEmployeeCount &&
    failed.length === 0 &&
    items.length === expectedEmployeeCount &&
    linksMatch;
  return {
    generationStatus: hasPending
      ? PayrollGenerationStatus.GENERATING
      : complete
        ? PayrollGenerationStatus.COMPLETE
        : PayrollGenerationStatus.INCOMPLETE,
    completedEmployeeCount: completed.length,
    failedEmployeeCount: failed.length,
    complete,
  };
}

export function payrollInputsHaveChanged(
  initialFingerprint: string | undefined,
  currentFingerprint: string | undefined
): boolean {
  return Boolean(initialFingerprint && currentFingerprint && initialFingerprint !== currentFingerprint);
}
