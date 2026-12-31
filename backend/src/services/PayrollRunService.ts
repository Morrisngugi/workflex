import { getRepository, getConnection, EntityManager, In } from 'typeorm';
import { PayrollRun, PayrollRunStatus, PayrollGenerationStatus } from '../entity/PayrollRun';
import { PayrollItem, PayrollItemStatus } from '../entity/PayrollItem';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import {
  classifyDatabaseFailure,
  PayrollCalculationService,
  PAYROLL_CALCULATION_RULES_VERSION,
} from './PayrollCalculationService';
import { PayrollSetting } from '../entity/PayrollSetting';
import { PayrollDeductionService } from './PayrollDeductionService';
import { Decimal } from 'decimal.js';
import { Permission } from '../middleware/permissions';
import { resolvePayrollActor } from './payrollActor';
import {
  PayrollEmployeeFailureCategory,
  PayrollEmployeeOutcomeStatus,
  PayrollRunEmployeeOutcome,
} from '../entity/PayrollRunEmployeeOutcome';
import { PayrollRunEmployeeOutcomeAttempt } from '../entity/PayrollRunEmployeeOutcomeAttempt';
import { PayrollRunEmployeeOutcomeArchive } from '../entity/PayrollRunEmployeeOutcomeArchive';
import { payrollInputsHaveChanged, reconcilePayrollGeneration } from './payrollGenerationPolicy';
import { PayrollRunEmployeePopulation } from '../entity/PayrollRunEmployeePopulation';
import { PayrollEligibilityError, getPayrollPopulationReconciliations } from './payrollEligibility';
import { withPayrollPopulationLock } from './payrollPopulationLock';
import {
  captureActivePayrollWorkflowSnapshot,
  loadPayrollRunWorkflowSnapshot,
  PayrollRunWorkflowSnapshotView,
} from './PayrollWorkflowService';

export interface PayrollRunSummary {
  payrollRun: PayrollRun;
  items: PayrollItem[];
  outcomes: PayrollEmployeeOutcomeSummary[];
  population: PayrollPopulationSummary[];
  workflowSnapshot: PayrollRunWorkflowSnapshotView | null;
  totals: {
    employeeCount: number;
    totalBasicSalary: number;
    totalGross: number;
    totalNet: number;
    totalAllowances: number;
    totalDeductions: number;
    totalEmployerContributions: number;
  };
}

export interface PayrollPopulationSummary {
  employeeId: number;
  employee: { id: number; name?: string; employeeNumber?: string };
  eligibilityHistoryId: number;
  eligibilityVersion: number;
  frozenAt: Date;
  reconciliationRequired: boolean;
  reconciliationVersion: number;
  reconciliationRequiredAt?: Date | null;
}

export interface PayrollEmployeeOutcomeSummary {
  id: number;
  payrollRunId: number;
  employeeId: number;
  employee: { id: number; name?: string; employeeNumber?: string };
  status: PayrollEmployeeOutcomeStatus;
  payrollItemId?: number | null;
  failureCategory?: PayrollEmployeeFailureCategory | null;
  diagnosticCode?: string | null;
  diagnosticMessage?: string | null;
  retryCount: number;
  retryAllowed: boolean;
  lastAttemptAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface PayrollOutcomeClaim {
  outcome: PayrollRunEmployeeOutcome;
  recovered: boolean;
  attemptNumber?: number;
  claimGeneration?: number;
}

class StalePayrollOutcomeClaimError extends Error {
  constructor() {
    super('Payroll employee outcome claim is stale');
    this.name = 'StalePayrollOutcomeClaimError';
  }
}

export class PayrollRunService {
  private static readonly PROCESSING_RECOVERY_AFTER_MS = 15 * 60 * 1000;

  /**
   * Generate a new payroll run for the explicitly eligible active employees in a company
   * @param useAttendance - If false (default), assumes all employees worked all days. If true, uses actual attendance records.
   */
  static async generatePayrollRun(
    companyId: number,
    month: number,
    year: number,
    generatedById: number,
    useAttendance: boolean = false
  ): Promise<PayrollRunSummary> {
    const savedRun = await withPayrollPopulationLock(
      companyId,
      'REPEATABLE READ',
      async manager => {
      const payrollRunRepo = manager.getRepository(PayrollRun);
      const userRepo = manager.getRepository(User);
      const companyRepo = manager.getRepository(Company);

      await resolvePayrollActor(
        manager,
        generatedById,
        companyId,
        Permission.INITIATE_PAYROLL
      );

    // Validate inputs
    if (month < 1 || month > 12) {
      throw new Error('Invalid month. Must be between 1 and 12');
    }

    // Check if company exists
    const company = await companyRepo.findOne({
      where: { id: companyId },
      lock: { mode: 'pessimistic_read' },
    });
    if (!company) {
      throw new Error(`Company ${companyId} not found`);
    }
    if (!company.isActive || company.isDeleted) {
      throw new Error(`Company ${companyId} is inactive`);
    }

    // Check if generator user exists and belongs to company
    const generator = await userRepo.findOne({
      where: { id: generatedById, companyId },
    });
    if (!generator) {
      throw new Error(`Generator user ${generatedById} not found or not in company`);
    }

    // Calculate pay period dates (assume monthly payroll)
    const payPeriodStart = new Date(year, month - 1, 1);
    const payPeriodEnd = new Date(year, month, 0); // Last day of month

    // Check if payroll run already exists for this period
    const existingRun = await payrollRunRepo.findOne({
      where: {
        companyId,
        payrollMonth: month,
        payrollYear: year,
      },
    });

    if (existingRun) {
      throw new Error(
        `Payroll run already exists for ${month}/${year}. Please edit or delete the existing run.`
      );
    }

    // Create payroll run
    const payrollRun = new PayrollRun();
    payrollRun.companyId = companyId;
    payrollRun.payrollMonth = month;
    payrollRun.payrollYear = year;
    payrollRun.payPeriodStart = payPeriodStart;
    payrollRun.payPeriodEnd = payPeriodEnd;
    payrollRun.status = PayrollRunStatus.DRAFT;
    payrollRun.generatedById = generatedById;
    payrollRun.currency = 'KES';
    payrollRun.usesAttendance = useAttendance;
    payrollRun.generationStatus = PayrollGenerationStatus.GENERATING;

      const activeEmployees = await userRepo.find({
        where: { companyId, isActive: true },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
        loadEagerRelations: false,
      });
      const frozenAt = await manager.query('SELECT clock_timestamp() AS "frozenAt"')
        .then((rows: Array<{ frozenAt: Date | string }>) => new Date(rows[0].frozenAt));
      const activeEmployeeIds = activeEmployees.map((employee) => employee.id);
      const eligibleDecisions = activeEmployeeIds.length === 0
        ? []
        : await manager.query(`
            SELECT DISTINCT ON (history."employeeId")
              history.id AS "eligibilityHistoryId",
              history."employeeId" AS "employeeId",
              history.version AS "eligibilityVersion",
              history."newState" AS state
            FROM "employee_payroll_eligibility_history" history
            WHERE history."companyId" = $1
              AND history."employeeId" = ANY($2::integer[])
              AND history."effectiveAt" <= $3
            ORDER BY history."employeeId", history.version DESC
          `, [companyId, activeEmployeeIds, frozenAt]) as Array<{
            eligibilityHistoryId: number;
            employeeId: number;
            eligibilityVersion: number;
            state: string;
          }>;
      const decisionByEmployeeId = new Map(
        eligibleDecisions.map((decision) => [Number(decision.employeeId), decision])
      );
      const employees = activeEmployees.filter(
        (employee) => decisionByEmployeeId.get(employee.id)?.state === 'ELIGIBLE'
      );
      if (employees.length === 0) {
        throw new PayrollEligibilityError(
          'No active employees are explicitly eligible for payroll',
          409,
          'NO_ELIGIBLE_EMPLOYEES',
        );
      }

      payrollRun.expectedEmployeeCount = employees.length;
      payrollRun.generationStatus = PayrollGenerationStatus.GENERATING;
      payrollRun.generationStartedAt = new Date();
      const initializedRun = await payrollRunRepo.save(payrollRun);
      await captureActivePayrollWorkflowSnapshot(
        manager,
        companyId,
        initializedRun.id,
        generatedById,
      );
      const populationRepo = manager.getRepository(PayrollRunEmployeePopulation);
      const population = employees.map((employee) => {
        const decision = decisionByEmployeeId.get(employee.id);
        if (!decision) {
          throw new Error(`Eligible employee ${employee.id} has no eligibility decision`);
        }
        return populationRepo.create({
          companyId,
          payrollRunId: initializedRun.id,
          employeeId: employee.id,
          eligibilityHistoryId: Number(decision.eligibilityHistoryId),
          eligibilityVersion: Number(decision.eligibilityVersion),
          frozenAt,
          reconciliationRequired: false,
          reconciliationVersion: 0,
          reconciliationRequiredAt: null,
        });
      });
      await populationRepo.save(population);
      const settingsRepo = manager.getRepository(PayrollSetting);
      const settings = await settingsRepo.find({
        where: { companyId },
        order: { id: 'ASC' },
      });
      if (settings.length > 1) {
        throw new Error('Multiple payroll settings are configured for this company');
      }
      if (settings.length === 0) {
        const defaults = new PayrollSetting();
        defaults.companyId = companyId;
        await settingsRepo.save(defaults);
      }
      const sharedDeductionsFingerprint =
        await PayrollDeductionService.getInputFingerprint(companyId, manager);
      const outcomes = employees.map((employee) => {
        const outcome = new PayrollRunEmployeeOutcome();
        outcome.payrollRunId = initializedRun.id;
        outcome.employeeId = employee.id;
        outcome.status = PayrollEmployeeOutcomeStatus.PENDING;
        return outcome;
      });
      for (const outcome of outcomes) {
        outcome.initialInputFingerprint =
          await PayrollCalculationService.getPayrollInputFingerprint(
            outcome.employeeId,
            companyId,
            payPeriodStart,
            payPeriodEnd,
            useAttendance,
            manager,
            sharedDeductionsFingerprint
          );
      }
      await manager.getRepository(PayrollRunEmployeeOutcome).save(outcomes);
      if (population.length !== initializedRun.expectedEmployeeCount ||
          outcomes.length !== population.length) {
        throw new Error('Frozen payroll population does not match the initialized outcome set');
      }
      return initializedRun;
      },
    );

    try {
      const outcomes = await getRepository(PayrollRunEmployeeOutcome).find({
        where: { payrollRunId: savedRun.id },
        order: { id: 'ASC' },
      });
      for (const outcome of outcomes) {
        await this.processOutcome(outcome.id, generatedById, {
          resume: true,
          skipActiveProcessing: true,
        });
      }
      await this.refreshGenerationState(savedRun.id);
      return this.getPayrollRunWithItems(savedRun.id);
    } catch (error) {
      if (error instanceof StalePayrollOutcomeClaimError) throw error;
      if (error instanceof PayrollEligibilityError &&
          error.code === 'POPULATION_RECONCILIATION_REQUIRED') {
        await this.pauseForPopulationReconciliation(savedRun.id);
        return this.getPayrollRunWithItems(savedRun.id);
      }
      await getConnection().transaction(async (manager) => {
        const runRepo = manager.getRepository(PayrollRun);
        const run = await runRepo.findOne({ where: { id: savedRun.id }, lock: { mode: 'pessimistic_write' } });
        if (run) {
          run.generationStatus = PayrollGenerationStatus.FAILED;
          run.generationCompletedAt = new Date();
          await runRepo.save(run);
        }
      });
      throw error;
    }
  }

  static async resumePayrollRun(
    payrollRunId: number,
    actorId: number
  ): Promise<PayrollRunSummary> {
    const setup = await getConnection().transaction(async (manager) => {
      const runRepo = manager.getRepository(PayrollRun);
      const run = await runRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run) throw new Error(`Payroll run ${payrollRunId} not found`);
      await resolvePayrollActor(manager, actorId, run.companyId, Permission.INITIATE_PAYROLL);
      if (run.status !== PayrollRunStatus.DRAFT) {
        throw new Error('Only DRAFT payroll runs can be resumed');
      }

      const outcomes = await manager.getRepository(PayrollRunEmployeeOutcome).find({
        where: { payrollRunId },
        order: { id: 'ASC' },
      });
      if (run.expectedEmployeeCount <= 0 || outcomes.length !== run.expectedEmployeeCount) {
        throw new Error(
          'Payroll run employee outcomes do not match the expected employee count; manual reconciliation is required'
        );
      }
      const population = await manager.getRepository(PayrollRunEmployeePopulation).find({
        where: { payrollRunId },
        order: { employeeId: 'ASC' },
      });
      let reconciliationRequired = false;
      if (population.length > 0) {
        const populationEmployeeIds = population.map((member) => member.employeeId).sort((a, b) => a - b);
        const outcomeEmployeeIds = outcomes.map((outcome) => outcome.employeeId).sort((a, b) => a - b);
        if (population.length !== run.expectedEmployeeCount ||
            populationEmployeeIds.some((employeeId, index) => employeeId !== outcomeEmployeeIds[index])) {
          throw new Error(
            'Payroll run outcomes do not match the frozen employee population; manual reconciliation is required'
          );
        }
        reconciliationRequired = population.some((member) => member.reconciliationRequired);
      }

      const outcomeIds = outcomes.map((outcome) => outcome.id);
      const attempts = outcomeIds.length === 0
        ? []
        : await manager.getRepository(PayrollRunEmployeeOutcomeAttempt).find({
          where: { outcomeId: In(outcomeIds) },
          order: { outcomeId: 'ASC', attemptNumber: 'ASC' },
          lock: { mode: 'pessimistic_write' },
        });
      const items = await manager.getRepository(PayrollItem).find({
        where: { payrollRunId },
        order: { id: 'ASC' },
      });
      this.validateOutcomeAttemptHistory(outcomes, attempts, items);
      if (reconciliationRequired) {
        return { outcomeIds: [], unrecoverable: false, alreadyComplete: true, reconciliationRequired: true };
      }

      if (run.generationStatus === PayrollGenerationStatus.COMPLETE) {
        const reconciliation = reconcilePayrollGeneration(
          run.expectedEmployeeCount,
          run.id,
          run.companyId,
          outcomes,
          items
        );
        if (!reconciliation.complete ||
            run.completedEmployeeCount !== run.expectedEmployeeCount ||
            run.failedEmployeeCount !== 0 ||
            run.employeeCount !== run.expectedEmployeeCount) {
          throw new Error(
            'Completed payroll run has inconsistent outcomes or payroll items; manual reconciliation is required'
          );
        }
        return { outcomeIds: [], unrecoverable: false, alreadyComplete: true, reconciliationRequired: false };
      }

      run.generationStatus = PayrollGenerationStatus.GENERATING;
      run.generationCompletedAt = undefined;
      await runRepo.save(run);

      const recoverableFailures = [
        PayrollEmployeeFailureCategory.DATABASE_FAILURE,
        PayrollEmployeeFailureCategory.PROCESSING_INTERRUPTED,
      ];
      return {
        outcomeIds: outcomes
          .filter((outcome) =>
            outcome.status === PayrollEmployeeOutcomeStatus.PENDING ||
            outcome.status === PayrollEmployeeOutcomeStatus.PROCESSING ||
            (outcome.status === PayrollEmployeeOutcomeStatus.FAILED &&
              recoverableFailures.some((category) => outcome.failureCategory === category))
          )
          .map((outcome) => outcome.id),
        unrecoverable: false,
        alreadyComplete: false,
        reconciliationRequired: false,
      };
    });

    if (setup.reconciliationRequired) {
      throw new PayrollEligibilityError(
        'An inactive employee in the frozen payroll population requires explicit reconciliation',
        409,
        'POPULATION_RECONCILIATION_REQUIRED',
      );
    }
    if (setup.alreadyComplete) {
      return this.getPayrollRunWithItems(payrollRunId);
    }

    try {
      for (const outcomeId of setup.outcomeIds) {
        await this.processOutcome(outcomeId, actorId, {
          resume: true,
          skipActiveProcessing: true,
        });
      }
      await this.refreshGenerationState(payrollRunId);
      return this.getPayrollRunWithItems(payrollRunId);
    } catch (error) {
      if (error instanceof StalePayrollOutcomeClaimError) throw error;
      if (error instanceof PayrollEligibilityError &&
          error.code === 'POPULATION_RECONCILIATION_REQUIRED') {
        await this.pauseForPopulationReconciliation(payrollRunId);
        return this.getPayrollRunWithItems(payrollRunId);
      }
      await getConnection().transaction(async (manager) => {
        const runRepo = manager.getRepository(PayrollRun);
        const run = await runRepo.findOne({
          where: { id: payrollRunId },
          lock: { mode: 'pessimistic_write' },
        });
        if (run && run.status === PayrollRunStatus.DRAFT) {
          run.generationStatus = PayrollGenerationStatus.FAILED;
          run.generationCompletedAt = new Date();
          await runRepo.save(run);
        }
      });
      throw error;
    }
  }

  private static validateOutcomeAttemptHistory(
    outcomes: PayrollRunEmployeeOutcome[],
    attempts: PayrollRunEmployeeOutcomeAttempt[],
    items: PayrollItem[]
  ): void {
    const attemptsByOutcome = new Map<number, PayrollRunEmployeeOutcomeAttempt[]>();
    for (const attempt of attempts) {
      const current = attemptsByOutcome.get(attempt.outcomeId) || [];
      current.push(attempt);
      attemptsByOutcome.set(attempt.outcomeId, current);
    }

    const itemsByEmployee = new Map<number, PayrollItem[]>();
    for (const item of items) {
      const current = itemsByEmployee.get(item.employeeId) || [];
      current.push(item);
      itemsByEmployee.set(item.employeeId, current);
    }

    for (const outcome of outcomes) {
      const history = attemptsByOutcome.get(outcome.id) || [];
      if (outcome.retryCount < 0 || outcome.claimGeneration < 0) {
        throw new Error('Payroll employee outcome counters are invalid; manual reconciliation is required');
      }

      if (outcome.status === PayrollEmployeeOutcomeStatus.PENDING && history.length === 0) {
        if (outcome.retryCount !== 0 || outcome.claimGeneration !== 0 ||
            outcome.lastAttemptAt || outcome.payrollItemId ||
            (itemsByEmployee.get(outcome.employeeId) || []).length > 0) {
          throw new Error('Pending payroll employee outcome has inconsistent claim history; manual reconciliation is required');
        }
        continue;
      }

      if (history.length !== outcome.retryCount + 1) {
        if (outcome.status === PayrollEmployeeOutcomeStatus.PROCESSING &&
            history.length <= outcome.retryCount) {
          throw new Error('Processing outcome has no recorded attempt for its current claim; manual reconciliation is required');
        }
        throw new Error('Payroll employee outcome attempt count is inconsistent; manual reconciliation is required');
      }

      for (let index = 0; index < history.length; index += 1) {
        const attempt = history[index];
        const expectedAttemptNumber = index + 1;
        if (attempt.attemptNumber !== expectedAttemptNumber ||
            attempt.claimGeneration !== expectedAttemptNumber ||
            (index < history.length - 1 && attempt.status !== 'FAILED')) {
          throw new Error('Payroll employee outcome claim history is inconsistent; manual reconciliation is required');
        }
      }

      const currentAttempt = history[history.length - 1];
      const employeeItems = itemsByEmployee.get(outcome.employeeId) || [];
      if (outcome.claimGeneration !== currentAttempt.claimGeneration ||
          !outcome.lastAttemptAt) {
        throw new Error('Payroll employee outcome claim history is inconsistent; manual reconciliation is required');
      }

      if (outcome.status === PayrollEmployeeOutcomeStatus.PROCESSING) {
        if (currentAttempt.status !== 'PROCESSING' || outcome.payrollItemId) {
          throw new Error('Processing outcome claim history is inconsistent; manual reconciliation is required');
        }
      } else if (outcome.status === PayrollEmployeeOutcomeStatus.COMPLETED) {
        if (currentAttempt.status !== 'COMPLETED' ||
            !outcome.payrollItemId ||
            employeeItems.length !== 1 ||
            employeeItems[0].id !== outcome.payrollItemId) {
          throw new Error('Completed outcome claim history is inconsistent; manual reconciliation is required');
        }
      } else if (outcome.status === PayrollEmployeeOutcomeStatus.FAILED) {
        if (currentAttempt.status !== 'FAILED' ||
            outcome.payrollItemId ||
            employeeItems.length > 0) {
          throw new Error('Failed outcome claim history is inconsistent; manual reconciliation is required');
        }
      } else {
        throw new Error('Payroll employee outcome status has inconsistent claim history; manual reconciliation is required');
      }
    }
  }

  private static async processOutcome(
    outcomeId: number,
    actorId: number,
    options: {
      resume?: boolean;
      skipActiveProcessing?: boolean;
      expectedClaimGeneration?: number;
    } = {}
  ): Promise<PayrollRunEmployeeOutcome> {
    const claim = await this.claimOutcome(outcomeId, actorId, options);
    if (claim.recovered) return claim.outcome;
    return this.processClaimedOutcome(claim);
  }

  private static async claimOutcome(
    outcomeId: number,
    actorId: number,
    options: {
      resume?: boolean;
      skipActiveProcessing?: boolean;
      expectedClaimGeneration?: number;
    } = {}
  ): Promise<PayrollOutcomeClaim> {
    return getConnection().transaction(async (manager): Promise<PayrollOutcomeClaim> => {
      const outcomeRepo = manager.getRepository(PayrollRunEmployeeOutcome);
      const runRepo = manager.getRepository(PayrollRun);
      const candidate = await outcomeRepo.findOne({
        where: { id: outcomeId },
      });
      if (!candidate) throw new Error('Payroll employee outcome not found');
      const run = await runRepo.findOne({
        where: { id: candidate.payrollRunId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run) throw new Error('Payroll run not found');
      const outcome = await outcomeRepo.findOne({
        where: { id: outcomeId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!outcome || outcome.payrollRunId !== run.id) {
        throw new Error('Payroll employee outcome changed during claim acquisition');
      }
      if (options.expectedClaimGeneration !== undefined &&
          outcome.claimGeneration !== options.expectedClaimGeneration) {
        throw new Error('Payroll employee outcome changed before retry; refresh the run before retrying');
      }
      await resolvePayrollActor(manager, actorId, run.companyId, Permission.INITIATE_PAYROLL);
      if (run.status !== PayrollRunStatus.DRAFT) {
        throw new Error('Payroll employee outcomes can only be processed while the run is DRAFT');
      }
      if (outcome.status === PayrollEmployeeOutcomeStatus.COMPLETED) {
        if (options.resume) return { outcome, recovered: true };
        throw new Error('Payroll employee outcome is already completed');
      }
      if (outcome.status === PayrollEmployeeOutcomeStatus.PROCESSING) {
        if (!outcome.lastAttemptAt) {
          throw new Error('Processing outcome has no attempt timestamp; manual reconciliation is required');
        }
        if (Date.now() - outcome.lastAttemptAt.getTime() < this.PROCESSING_RECOVERY_AFTER_MS) {
          if (options.skipActiveProcessing) return { outcome, recovered: true };
          throw new Error('Payroll employee outcome is already processing');
        }
        const items = await manager.getRepository(PayrollItem).find({
          where: { payrollRunId: run.id, employeeId: outcome.employeeId },
        });
        const attemptRepo = manager.getRepository(PayrollRunEmployeeOutcomeAttempt);
        const attempt = await attemptRepo.findOne({
          where: { outcomeId: outcome.id, attemptNumber: outcome.retryCount + 1 },
        });
        if (attempt && (attempt.claimGeneration !== outcome.claimGeneration ||
            attempt.status !== 'PROCESSING')) {
          throw new Error('Processing outcome claim history is inconsistent; manual reconciliation is required');
        }
        if (items.length === 1 &&
            items[0].companyId === run.companyId &&
            items[0].payrollRunId === run.id &&
            items[0].employeeId === outcome.employeeId) {
          if (!attempt) {
            throw new Error('A payroll item exists without its processing attempt; manual reconciliation is required');
          }
          outcome.status = PayrollEmployeeOutcomeStatus.COMPLETED;
          outcome.payrollItemId = items[0].id;
          outcome.failureCategory = null;
          outcome.diagnosticCode = null;
          outcome.diagnosticMessage = null;
          attempt.status = 'COMPLETED';
          attempt.failureCategory = null;
          attempt.diagnosticCode = null;
          attempt.diagnosticMessage = null;
          attempt.completedAt = new Date();
          await attemptRepo.save(attempt);
          await outcomeRepo.save(outcome);
          return { outcome, recovered: true };
        }
        if (items.length > 0) {
          throw new Error('Multiple payroll items exist for this employee and run; manual reconciliation is required');
        }
        if (!attempt) {
          throw new Error('A processing outcome has no recorded attempt; manual reconciliation is required');
        }
        attempt.status = 'FAILED';
        attempt.failureCategory = PayrollEmployeeFailureCategory.PROCESSING_INTERRUPTED;
        attempt.diagnosticCode = 'PROCESSING_INTERRUPTED';
        attempt.diagnosticMessage = 'Processing stopped before a payroll item was saved.';
        attempt.completedAt = new Date();
        await attemptRepo.save(attempt);
        outcome.status = PayrollEmployeeOutcomeStatus.FAILED;
        outcome.failureCategory = PayrollEmployeeFailureCategory.PROCESSING_INTERRUPTED;
        outcome.diagnosticCode = 'PROCESSING_INTERRUPTED';
        outcome.diagnosticMessage = 'Processing stopped before a payroll item was saved. Inputs will be checked before retry.';
        await outcomeRepo.save(outcome);
        if (!outcome.initialInputFingerprint) {
          return { outcome, recovered: true };
        }
      }
      if (outcome.status === PayrollEmployeeOutcomeStatus.PENDING && !options.resume) {
        throw new Error('Pending payroll outcomes can only be processed by generation or resume');
      }
      if (!outcome.initialInputFingerprint) {
        throw new Error('This outcome has no initialization fingerprint and cannot be safely processed; manual reconciliation is required.');
      }
      if (outcome.failureCategory === PayrollEmployeeFailureCategory.STALE_INPUTS) {
        throw new Error('Payroll inputs changed; delete and regenerate this draft run instead of retrying.');
      }
      if (options.resume &&
          outcome.status === PayrollEmployeeOutcomeStatus.FAILED &&
          outcome.failureCategory !== PayrollEmployeeFailureCategory.DATABASE_FAILURE &&
          outcome.failureCategory !== PayrollEmployeeFailureCategory.PROCESSING_INTERRUPTED) {
        return { outcome, recovered: true };
      }

      const employee = await manager.getRepository(User).findOne({
        where: { id: outcome.employeeId, companyId: run.companyId },
        lock: { mode: 'pessimistic_read' },
        loadEagerRelations: false,
      });
      if (!employee) {
        throw new Error('Employee does not belong to this payroll run company');
      }
      const population = await manager.getRepository(PayrollRunEmployeePopulation).findOne({
        where: { payrollRunId: run.id, companyId: run.companyId, employeeId: outcome.employeeId },
        lock: { mode: 'pessimistic_write' },
      });
      if (population?.reconciliationRequired ||
          (!employee.isActive && population?.reconciliationVersion === 0)) {
        throw new PayrollEligibilityError(
          'An inactive employee in the frozen payroll population requires explicit reconciliation',
          409,
          'POPULATION_RECONCILIATION_REQUIRED',
        );
      }
      if (!employee.isActive && !population) {
        throw new Error('Employee does not belong to this payroll run company or is no longer active');
      }
      const existingItems = await manager.getRepository(PayrollItem).find({
        where: { payrollRunId: run.id, employeeId: outcome.employeeId },
      });
      if (existingItems.length !== 0) {
        throw new Error('A payroll item already exists for this employee; manual reconciliation is required');
      }

      const attemptRepo = manager.getRepository(PayrollRunEmployeeOutcomeAttempt);
      const attemptNumber = (await attemptRepo.count({ where: { outcomeId: outcome.id } })) + 1;
      const claimGeneration = outcome.claimGeneration + 1;
      const attempt = new PayrollRunEmployeeOutcomeAttempt();
      attempt.outcomeId = outcome.id;
      attempt.attemptNumber = attemptNumber;
      attempt.claimGeneration = claimGeneration;
      attempt.status = 'PROCESSING';
      attempt.completedAt = null;
      await attemptRepo.save(attempt);
      outcome.status = PayrollEmployeeOutcomeStatus.PROCESSING;
      outcome.payrollItemId = null;
      outcome.retryCount = Math.max(0, attemptNumber - 1);
      outcome.claimGeneration = claimGeneration;
      outcome.lastAttemptAt = new Date();
      outcome.failureCategory = null;
      outcome.diagnosticCode = null;
      outcome.diagnosticMessage = null;
      await outcomeRepo.save(outcome);
      run.generationStatus = PayrollGenerationStatus.GENERATING;
      run.generationCompletedAt = undefined;
      await runRepo.save(run);
      return { outcome, recovered: false, attemptNumber, claimGeneration };
    });
  }

  private static async processClaimedOutcome(
    claim: PayrollOutcomeClaim
  ): Promise<PayrollRunEmployeeOutcome> {
    if (claim.recovered) return claim.outcome;
    if (claim.attemptNumber === undefined || claim.claimGeneration === undefined) {
      throw new Error('Payroll outcome claim is missing its fencing generation');
    }
    const outcomeId = claim.outcome.id;
    let calculatedFingerprint: string | undefined;
    try {
      await getConnection().transaction('REPEATABLE READ', async (manager) => {
        const outcomeRepo = manager.getRepository(PayrollRunEmployeeOutcome);
        const attemptRepo = manager.getRepository(PayrollRunEmployeeOutcomeAttempt);
        const runRepo = manager.getRepository(PayrollRun);
        const candidate = await outcomeRepo.findOne({ where: { id: outcomeId } });
        if (!candidate) throw new StalePayrollOutcomeClaimError();
        const run = await runRepo.findOne({
          where: { id: candidate.payrollRunId },
          lock: { mode: 'pessimistic_read' },
        });
        const outcome = await outcomeRepo.findOne({
          where: { id: outcomeId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!run || !outcome ||
            outcome.payrollRunId !== run.id ||
            outcome.status !== PayrollEmployeeOutcomeStatus.PROCESSING ||
            outcome.claimGeneration !== claim.claimGeneration) {
          throw new StalePayrollOutcomeClaimError();
        }
            const employee = await manager.getRepository(User).findOne({
              where: { id: outcome.employeeId, companyId: run.companyId },
              lock: { mode: 'pessimistic_read' },
              loadEagerRelations: false,
            });
            if (!employee) throw new Error('Frozen payroll employee no longer belongs to the run company');
            const population = await manager.getRepository(PayrollRunEmployeePopulation).findOne({
              where: { payrollRunId: run.id, companyId: run.companyId, employeeId: outcome.employeeId },
              lock: { mode: 'pessimistic_write' },
            });
            if (population?.reconciliationRequired ||
                (!employee.isActive && population?.reconciliationVersion === 0)) {
              throw new PayrollEligibilityError(
                'An inactive employee in the frozen payroll population requires explicit reconciliation',
                409,
                'POPULATION_RECONCILIATION_REQUIRED',
              );
            }
        const attempt = await attemptRepo.findOne({
          where: { outcomeId: outcome.id, attemptNumber: claim.attemptNumber },
          lock: { mode: 'pessimistic_write' },
        });
        if (!attempt ||
            attempt.status !== 'PROCESSING' ||
            attempt.claimGeneration !== claim.claimGeneration) {
          throw new StalePayrollOutcomeClaimError();
        }

        const existingItems = await manager.getRepository(PayrollItem).find({
          where: { payrollRunId: run.id, employeeId: outcome.employeeId },
        });
        if (existingItems.length === 1 &&
            existingItems[0].companyId === run.companyId &&
            existingItems[0].payrollRunId === run.id &&
            existingItems[0].employeeId === outcome.employeeId) {
          outcome.payrollItemId = existingItems[0].id;
          outcome.status = PayrollEmployeeOutcomeStatus.COMPLETED;
          attempt.status = 'COMPLETED';
          attempt.completedAt = new Date();
          await outcomeRepo.save(outcome);
          await attemptRepo.save(attempt);
          return;
        }
        if (existingItems.length > 0) {
          throw new Error('Existing payroll items do not reconcile with this outcome; manual reconciliation is required');
        }

        const calculation = await PayrollCalculationService.calculateEmployeePayrollOutcome(
          outcome.employeeId,
          run.companyId,
          run.payPeriodStart,
          run.payPeriodEnd,
          run.usesAttendance,
          manager,
          outcome.initialInputFingerprint
        );
        if (calculation.status === 'COMPLETED') {
          calculatedFingerprint = calculation.inputFingerprint;
        } else {
          calculatedFingerprint = calculation.inputFingerprint;
        }

        let failureCategory: PayrollEmployeeFailureCategory | undefined;
        let diagnosticCode: string | undefined;
        let diagnosticMessage: string | undefined;
        if (payrollInputsHaveChanged(
          outcome.initialInputFingerprint,
          calculation.inputFingerprint
        )) {
          failureCategory = PayrollEmployeeFailureCategory.STALE_INPUTS;
          diagnosticCode = 'PAYROLL_INPUTS_CHANGED';
          diagnosticMessage = 'Payroll inputs changed since this run was generated. Delete and regenerate the draft run to reconcile it.';
        } else if (calculation.status === 'FAILED') {
          failureCategory = calculation.failureCategory as PayrollEmployeeFailureCategory;
          diagnosticCode = calculation.diagnosticCode;
          diagnosticMessage = calculation.diagnosticMessage;
        }

        if (failureCategory) {
          if (!outcome.initialInputFingerprint && calculation.inputFingerprint) {
            outcome.initialInputFingerprint = calculation.inputFingerprint;
          }
          outcome.status = PayrollEmployeeOutcomeStatus.FAILED;
          outcome.failureCategory = failureCategory;
          outcome.diagnosticCode = diagnosticCode;
          outcome.diagnosticMessage = diagnosticMessage;
          attempt.status = 'FAILED';
          attempt.failureCategory = failureCategory;
          attempt.diagnosticCode = diagnosticCode;
          attempt.diagnosticMessage = diagnosticMessage;
          attempt.inputFingerprint = calculation.inputFingerprint;
          attempt.completedAt = new Date();
          await attemptRepo.save(attempt);
          await outcomeRepo.save(outcome);
          return;
        }

        if (calculation.status !== 'COMPLETED') {
          throw new Error('Payroll calculation returned an unsupported outcome');
        }
        if (!outcome.initialInputFingerprint) {
          outcome.initialInputFingerprint = calculation.inputFingerprint;
        }
        const item = this.createPayrollItem(
          calculation.result,
          run.id,
          run.companyId
        );
        const savedItem = await manager.getRepository(PayrollItem).save(item);
        outcome.payrollItemId = savedItem.id;
        outcome.status = PayrollEmployeeOutcomeStatus.COMPLETED;
        outcome.failureCategory = null;
        outcome.diagnosticCode = null;
        outcome.diagnosticMessage = null;
        attempt.status = 'COMPLETED';
        attempt.inputFingerprint = calculation.inputFingerprint;
        attempt.completedAt = new Date();
        await outcomeRepo.save(outcome);
        await attemptRepo.save(attempt);
      });
    } catch (error) {
      if (error instanceof StalePayrollOutcomeClaimError) throw error;
      const recorded = await this.failClaimIfOwned(claim, error, calculatedFingerprint);
      if (!recorded) throw new StalePayrollOutcomeClaimError();
    }
    const updated = await getRepository(PayrollRunEmployeeOutcome).findOne({ where: { id: outcomeId } });
    if (!updated) throw new Error('Payroll employee outcome disappeared after processing');
    return updated;
  }

  private static async failClaimIfOwned(
    claim: PayrollOutcomeClaim,
    error: unknown,
    calculatedFingerprint?: string
  ): Promise<boolean> {
    if (claim.attemptNumber === undefined || claim.claimGeneration === undefined) return false;
    return getConnection().transaction(async (manager) => {
        const outcomeRepo = manager.getRepository(PayrollRunEmployeeOutcome);
        const runRepo = manager.getRepository(PayrollRun);
        const attemptRepo = manager.getRepository(PayrollRunEmployeeOutcomeAttempt);
        const candidate = await outcomeRepo.findOne({
          where: { id: claim.outcome.id },
        });
        if (!candidate) return false;
        const run = await runRepo.findOne({
          where: { id: candidate.payrollRunId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!run) return false;
        const outcome = await outcomeRepo.findOne({
          where: { id: claim.outcome.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!outcome ||
            outcome.payrollRunId !== run.id ||
            outcome.status !== PayrollEmployeeOutcomeStatus.PROCESSING ||
            outcome.claimGeneration !== claim.claimGeneration) return false;
        const attempt = await attemptRepo.findOne({
          where: { outcomeId: outcome.id, attemptNumber: claim.attemptNumber },
          lock: { mode: 'pessimistic_write' },
        });
        if (!attempt ||
            attempt.status !== 'PROCESSING' ||
            attempt.claimGeneration !== claim.claimGeneration) return false;
        const populationReconciliationRequired =
          error instanceof PayrollEligibilityError &&
          error.code === 'POPULATION_RECONCILIATION_REQUIRED';
        const disposition = classifyDatabaseFailure(error);
        const failureCategory = populationReconciliationRequired
          ? PayrollEmployeeFailureCategory.PROCESSING_INTERRUPTED
          : disposition === 'TRANSIENT'
            ? PayrollEmployeeFailureCategory.DATABASE_FAILURE
            : disposition === 'PERMANENT'
              ? PayrollEmployeeFailureCategory.DATABASE_PERMANENT_FAILURE
              : PayrollEmployeeFailureCategory.CALCULATION_FAILURE;
        outcome.status = PayrollEmployeeOutcomeStatus.FAILED;
        outcome.failureCategory = failureCategory;
        outcome.diagnosticCode = populationReconciliationRequired
          ? 'POPULATION_RECONCILIATION_REQUIRED'
          : disposition === 'TRANSIENT'
            ? 'PAYROLL_DATABASE_UNAVAILABLE'
            : disposition === 'PERMANENT'
              ? 'PAYROLL_DATABASE_OPERATION_FAILED'
              : 'PAYROLL_PROCESSING_FAILED';
        outcome.diagnosticMessage = populationReconciliationRequired
          ? 'The employee became inactive after payroll initialization. Resolve the frozen population issue before retrying.'
          : disposition === 'TRANSIENT'
            ? 'A temporary database availability issue prevented payroll processing. Retry after system health is restored.'
            : disposition === 'PERMANENT'
              ? 'A database operation prevented payroll processing. Administrator review is required before retrying.'
              : 'Payroll processing stopped unexpectedly. Review the run and employee inputs before retrying.';
        if (!outcome.initialInputFingerprint && calculatedFingerprint) {
          outcome.initialInputFingerprint = calculatedFingerprint;
        }
        await outcomeRepo.save(outcome);
        attempt.status = 'FAILED';
        attempt.failureCategory = outcome.failureCategory;
        attempt.diagnosticCode = outcome.diagnosticCode;
        attempt.diagnosticMessage = outcome.diagnosticMessage;
        attempt.inputFingerprint = calculatedFingerprint;
        attempt.completedAt = new Date();
        await attemptRepo.save(attempt);
        return true;
      });
  }

  private static createPayrollItem(
    calc: import('./PayrollCalculationService').PayrollCalculationResult,
    payrollRunId: number,
    companyId: number
  ): PayrollItem {
    const item = new PayrollItem();
    item.payrollRunId = payrollRunId;
    item.employeeId = calc.employeeId;
    item.companyId = companyId;
    item.employeeName = calc.employeeName;
    item.employeeNumber = calc.employeeNumber;
    item.position = calc.position;
    item.department = calc.department;
    item.bankName = calc.bankName;
    item.bankAccountNumber = calc.bankAccountNumber;
    item.bankAccountName = calc.bankAccountName;
    item.basicSalary = calc.basicSalary;
    item.grossSalary = calc.grossSalary;
    item.netSalary = calc.netSalary;
    item.totalAllowances = calc.totalAllowances;
    item.allowanceBreakdown = calc.allowanceBreakdown;
    item.totalDeductions = calc.totalDeductions;
    item.deductionBreakdown = calc.deductionBreakdown.map((deduction) => ({
      name: deduction.name,
      type: deduction.deductionType,
      amount: deduction.totalDeduction,
      employeeAmount: deduction.employeeDeduction,
      employerAmount: deduction.employerDeduction,
      appliedTo: deduction.appliedTo,
    }));
    item.employerContributions = calc.employerContributions;
    item.workingDaysInPeriod = calc.attendance.totalWorkingDays;
    item.daysPresent = calc.attendance.daysPresent;
    item.daysAbsent = calc.attendance.daysAbsent;
    item.unpaidLeaveDays = calc.attendance.unpaidLeaveDays;
    if (calc.prorated && calc.proratedSalary) item.proratedSalary = calc.proratedSalary;
    item.loanDeductions = calc.loanDeductions;
    item.advanceDeductions = calc.advanceDeductions;
    item.otherDeductions = calc.otherDeductions;
    item.status = PayrollItemStatus.PENDING;
    return item;
  }

  private static async refreshGenerationState(payrollRunId: number): Promise<void> {
    await getConnection().transaction(async (manager) => {
      const runRepo = manager.getRepository(PayrollRun);
      const run = await runRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run) throw new Error(`Payroll run ${payrollRunId} not found`);
      const outcomes = await manager.getRepository(PayrollRunEmployeeOutcome).find({
        where: { payrollRunId },
      });
      const items = await manager.getRepository(PayrollItem).find({ where: { payrollRunId } });
      await this.calculateTotals(payrollRunId, manager);
      const refreshedRun = await runRepo.findOne({ where: { id: payrollRunId } });
      if (!refreshedRun) throw new Error(`Payroll run ${payrollRunId} not found`);
      const reconciliation = reconcilePayrollGeneration(
        refreshedRun.expectedEmployeeCount,
        payrollRunId,
        run.companyId,
        outcomes,
        items
      );
      refreshedRun.completedEmployeeCount = reconciliation.completedEmployeeCount;
      refreshedRun.failedEmployeeCount = reconciliation.failedEmployeeCount;
      refreshedRun.generationStatus = reconciliation.generationStatus;
      if (reconciliation.complete) {
        refreshedRun.generationCompletedAt = new Date();
      } else {
        refreshedRun.generationCompletedAt =
          reconciliation.generationStatus === PayrollGenerationStatus.GENERATING
            ? undefined
            : new Date();
      }
      await runRepo.save(refreshedRun);
    });
  }

  private static async pauseForPopulationReconciliation(payrollRunId: number): Promise<void> {
    await this.refreshGenerationState(payrollRunId);
    await getConnection().transaction(async (manager) => {
      const runRepo = manager.getRepository(PayrollRun);
      const run = await runRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run || run.status !== PayrollRunStatus.DRAFT) return;
      const outcomes = await manager.getRepository(PayrollRunEmployeeOutcome).find({
        where: { payrollRunId },
      });
      const items = await manager.getRepository(PayrollItem).find({ where: { payrollRunId } });
      run.completedEmployeeCount = outcomes.filter(
        (outcome) => outcome.status === PayrollEmployeeOutcomeStatus.COMPLETED
      ).length;
      run.failedEmployeeCount = outcomes.filter(
        (outcome) => outcome.status === PayrollEmployeeOutcomeStatus.FAILED
      ).length;
      run.employeeCount = items.length;
      run.generationStatus = PayrollGenerationStatus.INCOMPLETE;
      run.generationCompletedAt = new Date();
      await runRepo.save(run);
    });
  }

  static async retryFailedEmployee(
    payrollRunId: number,
    outcomeId: number,
    actorId: number
  ): Promise<PayrollRunEmployeeOutcome> {
    const outcome = await getRepository(PayrollRunEmployeeOutcome).findOne({
      where: { id: outcomeId, payrollRunId },
    });
    if (!outcome) throw new Error('Payroll employee outcome not found in the specified run');
    if (outcome.status !== PayrollEmployeeOutcomeStatus.FAILED) {
      throw new Error('Only failed payroll employee outcomes can be retried');
    }
    if (outcome.failureCategory === PayrollEmployeeFailureCategory.DATABASE_PERMANENT_FAILURE) {
      throw new Error('Permanent database failures require administrator review and cannot be retried');
    }
    if (outcome.failureCategory === PayrollEmployeeFailureCategory.STALE_INPUTS) {
      throw new Error('Payroll inputs changed; delete and regenerate this draft run instead of retrying.');
    }
    const retried = await this.processOutcome(outcomeId, actorId, {
      expectedClaimGeneration: outcome.claimGeneration,
    });
    await this.refreshGenerationState(payrollRunId);
    return retried;
  }

  static async assertGenerationComplete(
    payrollRunId: number,
    manager?: EntityManager
  ): Promise<void> {
    const runRepo = manager ? manager.getRepository(PayrollRun) : getRepository(PayrollRun);
    const itemRepo = manager ? manager.getRepository(PayrollItem) : getRepository(PayrollItem);
    const outcomeRepo = manager
      ? manager.getRepository(PayrollRunEmployeeOutcome)
      : getRepository(PayrollRunEmployeeOutcome);
    const run = await runRepo.findOne({ where: { id: payrollRunId } });
    if (!run) throw new Error(`Payroll run ${payrollRunId} not found`);
    const outcomes = await outcomeRepo.find({ where: { payrollRunId } });
    const items = await itemRepo.find({ where: { payrollRunId } });
    const population = await (manager
      ? manager.getRepository(PayrollRunEmployeePopulation)
      : getRepository(PayrollRunEmployeePopulation)
    ).find({ where: { payrollRunId } });

    if (population.length > 0) {
      const populationEmployeeIds = population.map((member) => member.employeeId).sort((a, b) => a - b);
      const outcomeEmployeeIds = outcomes.map((outcome) => outcome.employeeId).sort((a, b) => a - b);
      if (population.length !== run.expectedEmployeeCount ||
          populationEmployeeIds.length !== outcomeEmployeeIds.length ||
          populationEmployeeIds.some((employeeId, index) => employeeId !== outcomeEmployeeIds[index])) {
        throw new Error('Frozen payroll population does not reconcile with payroll outcomes; approval is blocked');
      }
      if (population.some((member) => member.reconciliationRequired)) {
        throw new PayrollEligibilityError(
          'An inactive employee in the frozen payroll population requires explicit reconciliation',
          409,
          'POPULATION_RECONCILIATION_REQUIRED',
        );
      }
    }

    const historicalRun = run.expectedEmployeeCount === 0 && outcomes.length === 0;
    if (items.some((item) =>
      item.payrollRunId !== run.id || item.companyId !== run.companyId
    )) {
      throw new Error('Payroll item ownership does not reconcile with the payroll run');
    }

    if (historicalRun) {
      if (items.length !== run.employeeCount || items.length === 0) {
        throw new Error('Payroll generation is incomplete; approval is blocked');
      }
      const itemEmployeeIds = items.map((item) => item.employeeId);
      const uniqueEmployeeIds = new Set(itemEmployeeIds);
      if (uniqueEmployeeIds.size !== itemEmployeeIds.length) {
        throw new Error('Historical payroll item employee IDs are not distinct');
      }
      const historicalEmployees = itemEmployeeIds.length === 0
        ? []
        : await (manager
          ? manager.getRepository(User)
          : getRepository(User)
        ).find({
          where: { id: In(itemEmployeeIds) },
        });
      if (historicalEmployees.length !== itemEmployeeIds.length ||
          historicalEmployees.some((employee) => employee.companyId !== run.companyId)) {
        throw new Error('Historical payroll item employee ownership does not reconcile with the payroll run');
      }
    } else {
      const outcomeEmployeeIds = outcomes.map((outcome) => outcome.employeeId);
      const matchingEmployees = outcomeEmployeeIds.length === 0
        ? 0
        : await (manager
          ? manager.getRepository(User)
          : getRepository(User)
        ).count({
          where: { id: In(outcomeEmployeeIds), companyId: run.companyId },
        });
      if (matchingEmployees !== outcomes.length) {
        throw new Error('Payroll outcome employee ownership does not reconcile with the payroll run');
      }
      const reconciliation = reconcilePayrollGeneration(
        run.expectedEmployeeCount,
        payrollRunId,
        run.companyId,
        outcomes,
        items
      );
      const complete = run.generationStatus === PayrollGenerationStatus.COMPLETE &&
        run.completedEmployeeCount === run.expectedEmployeeCount &&
        run.failedEmployeeCount === 0 &&
        run.employeeCount === run.expectedEmployeeCount &&
        reconciliation.complete;
      if (!complete) throw new Error('Payroll generation is incomplete; approval is blocked');
    }

    const totals = items.reduce((sum, item) => ({
      basic: sum.basic.plus(item.basicSalary),
      gross: sum.gross.plus(item.grossSalary),
      net: sum.net.plus(item.netSalary),
      allowances: sum.allowances.plus(item.totalAllowances),
      deductions: sum.deductions.plus(item.totalDeductions),
      employerContributions: sum.employerContributions.plus(item.employerContributions),
    }), {
      basic: new Decimal(0),
      gross: new Decimal(0),
      net: new Decimal(0),
      allowances: new Decimal(0),
      deductions: new Decimal(0),
      employerContributions: new Decimal(0),
    });
    if (!totals.basic.eq(run.totalBasicSalary) ||
        !totals.gross.eq(run.totalGross) ||
        !totals.net.eq(run.totalNet) ||
        !totals.allowances.eq(run.totalAllowances) ||
        !totals.deductions.eq(run.totalDeductions) ||
        !totals.employerContributions.eq(run.totalEmployerContributions)) {
      throw new Error('Payroll totals do not reconcile with completed payroll items');
    }
  }

  /**
   * Recalculate totals for a payroll run based on its items
   */
  static async calculateTotals(payrollRunId: number, manager?: import('typeorm').EntityManager): Promise<void> {
    const payrollRunRepo = manager ? manager.getRepository(PayrollRun) : getRepository(PayrollRun);
    const payrollItemRepo = manager ? manager.getRepository(PayrollItem) : getRepository(PayrollItem);

    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    const items = await payrollItemRepo.find({ where: { payrollRunId } });

    let totalBasicSalary = new Decimal(0);
    let totalGross = new Decimal(0);
    let totalNet = new Decimal(0);
    let totalAllowances = new Decimal(0);
    let totalDeductions = new Decimal(0);
    let totalEmployerContributions = new Decimal(0);

    for (const item of items) {
      totalBasicSalary = totalBasicSalary.plus(item.basicSalary);
      totalGross = totalGross.plus(item.grossSalary);
      totalNet = totalNet.plus(item.netSalary);
      totalAllowances = totalAllowances.plus(item.totalAllowances);
      totalDeductions = totalDeductions.plus(item.totalDeductions);
      totalEmployerContributions = totalEmployerContributions.plus(item.employerContributions);
    }

    payrollRun.totalBasicSalary = Number(totalBasicSalary.toFixed(2));
    payrollRun.totalGross = Number(totalGross.toFixed(2));
    payrollRun.totalNet = Number(totalNet.toFixed(2));
    payrollRun.totalAllowances = Number(totalAllowances.toFixed(2));
    payrollRun.totalDeductions = Number(totalDeductions.toFixed(2));
    payrollRun.totalEmployerContributions = Number(totalEmployerContributions.toFixed(2));
    payrollRun.employeeCount = items.length;

    await payrollRunRepo.save(payrollRun);
  }

  /**
   * Submit payroll run for HR review
   */
  static async submitForReview(
    payrollRunId: number,
    submitterId: number
  ): Promise<PayrollRun> {
    return getConnection().transaction(async (manager) => {
      const payrollRunRepo = manager.getRepository(PayrollRun);
      const payrollRun = await payrollRunRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payrollRun) throw new Error(`Payroll run ${payrollRunId} not found`);
      if (payrollRun.status !== PayrollRunStatus.DRAFT) {
        throw new Error('Can only submit DRAFT payroll runs for review');
      }
      await this.assertGenerationComplete(payrollRunId, manager);
      const submitter = await manager.getRepository(User).findOne({
        where: { id: submitterId, companyId: payrollRun.companyId },
      });
      if (!submitter) throw new Error(`User ${submitterId} not found in company`);
      payrollRun.status = PayrollRunStatus.PENDING_HR_REVIEW;
      return payrollRunRepo.save(payrollRun);
    });
  }

  /**
   * Cancel a payroll run (only in DRAFT or PENDING states)
   */
  static async cancelPayrollRun(
    payrollRunId: number,
    cancelledById: number,
    reason?: string
  ): Promise<PayrollRun> {
    return getConnection().transaction(async manager => {
      const payrollRunRepo = manager.getRepository(PayrollRun);
      const payrollRun = await payrollRunRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!payrollRun) throw new Error(`Payroll run ${payrollRunId} not found`);
      await resolvePayrollActor(manager, cancelledById, payrollRun.companyId, Permission.INITIATE_PAYROLL);
      const cancellableStates = [
        PayrollRunStatus.DRAFT,
        PayrollRunStatus.PENDING_HR_REVIEW,
        PayrollRunStatus.PENDING_CEO_APPROVAL,
        PayrollRunStatus.PENDING_FINANCE_APPROVAL,
      ];
      if (!cancellableStates.includes(payrollRun.status)) {
        throw new Error(`Cannot cancel payroll run in ${payrollRun.status} status`);
      }
      payrollRun.status = PayrollRunStatus.CANCELLED;
      payrollRun.rejectionReason = reason || 'Cancelled by user';
      return await payrollRunRepo.save(payrollRun);
    });
  }

  /**
   * Lock payroll run to prevent edits (after approval)
   */
  static async lockPayrollRun(payrollRunId: number): Promise<PayrollRun> {
    const payrollRunRepo = getRepository(PayrollRun);

    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    // Lock if approved or beyond
    const lockedStates = [
      PayrollRunStatus.APPROVED,
      PayrollRunStatus.PROCESSING_PAYMENT,
      PayrollRunStatus.PAID,
    ];

    if (!lockedStates.includes(payrollRun.status)) {
      throw new Error(`Can only lock payroll runs that are APPROVED or beyond`);
    }

    // Mark all items as approved
    const payrollItemRepo = getRepository(PayrollItem);
    await payrollItemRepo.update(
      { payrollRunId },
      { status: PayrollItemStatus.APPROVED }
    );

    return payrollRun;
  }

  /**
   * Get payroll run with all items
   */
  static async getPayrollRunWithItems(payrollRunId: number): Promise<PayrollRunSummary> {
    const payrollRunRepo = getRepository(PayrollRun);
    const payrollItemRepo = getRepository(PayrollItem);
    const outcomeRepo = getRepository(PayrollRunEmployeeOutcome);

    const payrollRun = await payrollRunRepo.findOne({ 
      where: { id: payrollRunId },
      relations: ['generatedBy', 'approvedByCEO', 'approvedByFinance']
    });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    const items = await payrollItemRepo.find({
      where: { payrollRunId },
      order: { employeeName: 'ASC' },
    });
    const outcomes = await outcomeRepo.find({
      where: { payrollRunId },
      relations: ['employee'],
      order: { employeeId: 'ASC' },
    });
    const populationRows = await getRepository(PayrollRunEmployeePopulation).find({
      where: { payrollRunId },
      order: { employeeId: 'ASC' },
    });
    const workflowSnapshot = await loadPayrollRunWorkflowSnapshot(
      getConnection().manager,
      payrollRun.companyId,
      payrollRunId,
    );
    const populationEmployees = populationRows.length === 0
      ? []
      : await getRepository(User).find({
          where: {
            id: In(populationRows.map((member) => member.employeeId)),
            companyId: payrollRun.companyId,
          },
          loadEagerRelations: false,
        });
    const populationEmployeeById = new Map(
      populationEmployees.map((employee) => [employee.id, employee])
    );
    return {
      payrollRun,
      items,
      workflowSnapshot,
      outcomes: outcomes.map((outcome) => ({
        id: outcome.id,
        payrollRunId: outcome.payrollRunId,
        employeeId: outcome.employeeId,
        employee: {
          id: outcome.employee.id,
          name: outcome.employee.name,
          employeeNumber: outcome.employee.employeeNumber,
        },
        status: outcome.status,
        payrollItemId: outcome.payrollItemId,
        failureCategory: outcome.failureCategory,
        diagnosticCode: outcome.diagnosticCode,
        diagnosticMessage: outcome.diagnosticMessage,
        retryCount: outcome.retryCount,
        retryAllowed: outcome.status === PayrollEmployeeOutcomeStatus.FAILED &&
          Boolean(outcome.initialInputFingerprint) &&
          outcome.failureCategory !== PayrollEmployeeFailureCategory.STALE_INPUTS &&
          outcome.failureCategory !== PayrollEmployeeFailureCategory.DATABASE_PERMANENT_FAILURE &&
          payrollRun.status === PayrollRunStatus.DRAFT,
        lastAttemptAt: outcome.lastAttemptAt,
        createdAt: outcome.createdAt,
        updatedAt: outcome.updatedAt,
      })),
      population: populationRows.map((member) => {
        const employee = populationEmployeeById.get(member.employeeId);
        return {
          employeeId: member.employeeId,
          employee: {
            id: member.employeeId,
            name: employee?.name,
            employeeNumber: employee?.employeeNumber,
          },
          eligibilityHistoryId: member.eligibilityHistoryId,
          eligibilityVersion: member.eligibilityVersion,
          frozenAt: member.frozenAt,
          reconciliationRequired: member.reconciliationRequired,
          reconciliationVersion: member.reconciliationVersion,
          reconciliationRequiredAt: member.reconciliationRequiredAt,
        };
      }),
      totals: {
        employeeCount: Number(payrollRun.employeeCount),
        totalBasicSalary: Number(payrollRun.totalBasicSalary),
        totalGross: Number(payrollRun.totalGross),
        totalNet: Number(payrollRun.totalNet),
        totalAllowances: Number(payrollRun.totalAllowances),
        totalDeductions: Number(payrollRun.totalDeductions),
        totalEmployerContributions: Number(payrollRun.totalEmployerContributions),
      },
    };
  }

  /**
   * Update a single payroll item (only in DRAFT mode)
   */
  static async updatePayrollItem(
    payrollItemId: number,
    updates: Record<string, unknown>,
    payrollRunId?: number,
    actorId?: number
  ): Promise<PayrollItem> {
    return getConnection().transaction(async manager => {
      const payrollItemRepo = manager.getRepository(PayrollItem);
      const payrollRunRepo = manager.getRepository(PayrollRun);
      if (payrollRunId === undefined || actorId === undefined) {
        throw new Error('Payroll item update requires a verified run and actor');
      }
      const payrollRunForActor = await payrollRunRepo.findOne({
        where: { id: payrollRunId }
      });
      if (!payrollRunForActor) throw new Error(`Payroll run not found`);
      await resolvePayrollActor(
        manager,
        actorId,
        payrollRunForActor.companyId,
        Permission.INITIATE_PAYROLL
      );
      const item = await payrollItemRepo.findOne({
        where: { id: payrollItemId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!item) throw new Error(`Payroll item ${payrollItemId} not found`);
      if (payrollRunId !== undefined && item.payrollRunId !== payrollRunId) {
        throw new Error(`Payroll item ${payrollItemId} does not belong to payroll run ${payrollRunId}`);
      }
      const payrollRun = await payrollRunRepo.findOne({
        where: { id: item.payrollRunId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!payrollRun) throw new Error(`Payroll run not found`);
      if (payrollRun.status !== PayrollRunStatus.DRAFT) {
        throw new Error(`Cannot edit payroll items when run is not in DRAFT status`);
      }
      if (payrollRun.companyId !== item.companyId) {
        throw new Error(`Payroll item company does not match its payroll run`);
      }
      const allowedFields = ['employeeName','employeeNumber','position','department','bankName','bankAccountNumber','bankAccountName','notes'] as const;
      const forbiddenFields = ['id','companyId','payrollRunId','employeeId','processedById','basicSalary','grossSalary','netSalary','totalAllowances','allowanceBreakdown','totalDeductions','deductionBreakdown','employerContributions','workingDaysInPeriod','daysPresent','daysAbsent','unpaidLeaveDays','proratedSalary','loanDeductions','advanceDeductions','otherDeductions','otherDeductionsDescription','status','approvedBy','approvedById','approvedAt','paidAt','bankPaymentReference'];
      for (const field of forbiddenFields) {
        if (Object.prototype.hasOwnProperty.call(updates, field)) {
          throw new Error(`Payroll item field ${field} is not editable`);
        }
      }
      for (const field of allowedFields) {
        if (Object.prototype.hasOwnProperty.call(updates, field)) {
          (item as any)[field] = updates[field];
        }
      }
      const updatedItem = await payrollItemRepo.save(item);
      await this.calculateTotals(item.payrollRunId, manager);
      return updatedItem;
    });
  }

  /**
   * Delete a payroll run (only if in DRAFT)
   */
  static async deletePayrollRun(payrollRunId: number, actorId: number): Promise<void> {
    await getConnection().transaction(async manager => {
      const payrollRunRepo = manager.getRepository(PayrollRun);
      const payrollRun = await payrollRunRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!payrollRun) throw new Error(`Payroll run ${payrollRunId} not found`);
      await resolvePayrollActor(manager, actorId, payrollRun.companyId, Permission.INITIATE_PAYROLL);
      if (payrollRun.status !== PayrollRunStatus.DRAFT) {
        throw new Error(`Can only delete DRAFT payroll runs`);
      }
      const items = await manager.getRepository(PayrollItem).find({
        where: { payrollRunId },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const outcomes = await manager.getRepository(PayrollRunEmployeeOutcome).find({
        where: { payrollRunId },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const populationRows = await manager.getRepository(PayrollRunEmployeePopulation).find({
        where: { payrollRunId },
        order: { employeeId: 'ASC' },
      });
      const populationReconciliations = populationRows.length === 0
        ? []
        : await getPayrollPopulationReconciliations(
            manager,
            payrollRun.companyId,
            payrollRunId,
          );
      const reconciliationsByEmployee = new Map<number, typeof populationReconciliations>();
      for (const reconciliation of populationReconciliations) {
        const current = reconciliationsByEmployee.get(reconciliation.employeeId) || [];
        current.push(reconciliation);
        reconciliationsByEmployee.set(reconciliation.employeeId, current);
      }
      const populationByEmployee = new Map(
        populationRows.map((member) => [member.employeeId, member])
      );
      if (outcomes.length > 0) {
        const outcomeIds = outcomes.map((outcome) => outcome.id);
        const attemptRepo = manager.getRepository(PayrollRunEmployeeOutcomeAttempt);
        const attempts = await attemptRepo.find({
          where: { outcomeId: In(outcomeIds) },
          order: { outcomeId: 'ASC', attemptNumber: 'ASC' },
          lock: { mode: 'pessimistic_write' },
        });
        const now = new Date();
        const attemptsByOutcome = new Map<number, PayrollRunEmployeeOutcomeAttempt[]>();
        for (const attempt of attempts) {
          const current = attemptsByOutcome.get(attempt.outcomeId) || [];
          current.push(attempt);
          attemptsByOutcome.set(attempt.outcomeId, current);
        }
        for (const outcome of outcomes) {
          if (outcome.status !== PayrollEmployeeOutcomeStatus.PROCESSING) continue;
          const currentAttempts = attemptsByOutcome.get(outcome.id) || [];
          const currentAttempt = currentAttempts.find(
            (attempt) => attempt.attemptNumber === outcome.retryCount + 1
          );
          if (!currentAttempt || currentAttempt.status !== 'PROCESSING' ||
              currentAttempt.claimGeneration !== outcome.claimGeneration) {
            throw new Error('Processing outcome claim history is inconsistent; manual reconciliation is required');
          }
          outcome.status = PayrollEmployeeOutcomeStatus.FAILED;
          outcome.failureCategory = PayrollEmployeeFailureCategory.PROCESSING_INTERRUPTED;
          outcome.diagnosticCode = 'PROCESSING_INTERRUPTED';
          outcome.diagnosticMessage = 'Payroll run was deleted while employee processing was incomplete.';
          currentAttempt.status = 'FAILED';
          currentAttempt.failureCategory = PayrollEmployeeFailureCategory.PROCESSING_INTERRUPTED;
          currentAttempt.diagnosticCode = 'PROCESSING_INTERRUPTED';
          currentAttempt.diagnosticMessage = 'Payroll run was deleted while employee processing was incomplete.';
          currentAttempt.completedAt = now;
          await attemptRepo.save(currentAttempt);
          await manager.getRepository(PayrollRunEmployeeOutcome).save(outcome);
        }
        const archiveRepo = manager.getRepository(PayrollRunEmployeeOutcomeArchive);
        await archiveRepo.save(outcomes.map((outcome) => {
          const archive = new PayrollRunEmployeeOutcomeArchive();
          archive.sourceOutcomeId = outcome.id;
          archive.payrollRunId = payrollRun.id;
          archive.companyId = payrollRun.companyId;
          archive.employeeId = outcome.employeeId;
          archive.runData = {
            id: payrollRun.id,
            payrollRunId: payrollRun.id,
            companyId: payrollRun.companyId,
            payrollMonth: payrollRun.payrollMonth,
            payrollYear: payrollRun.payrollYear,
            payPeriodStart: payrollRun.payPeriodStart,
            payPeriodEnd: payrollRun.payPeriodEnd,
            status: payrollRun.status,
            generationStatus: payrollRun.generationStatus,
            expectedEmployeeCount: payrollRun.expectedEmployeeCount,
            completedEmployeeCount: payrollRun.completedEmployeeCount,
            failedEmployeeCount: payrollRun.failedEmployeeCount,
            employeeCount: payrollRun.employeeCount,
            usesAttendance: payrollRun.usesAttendance,
            generatedById: payrollRun.generatedById,
            generationStartedAt: payrollRun.generationStartedAt ?? null,
            generationCompletedAt: payrollRun.generationCompletedAt ?? null,
            totalBasicSalary: payrollRun.totalBasicSalary,
            totalGross: payrollRun.totalGross,
            totalNet: payrollRun.totalNet,
            totalAllowances: payrollRun.totalAllowances,
            totalDeductions: payrollRun.totalDeductions,
            totalEmployerContributions: payrollRun.totalEmployerContributions,
            currency: payrollRun.currency,
            createdAt: payrollRun.createdAt,
            updatedAt: payrollRun.updatedAt,
          };
          archive.itemData = items.map((item) => ({
            id: item.id,
            payrollRunId: item.payrollRunId,
            employeeId: item.employeeId,
            companyId: item.companyId,
            basicSalary: item.basicSalary,
            grossSalary: item.grossSalary,
            netSalary: item.netSalary,
            totalAllowances: item.totalAllowances,
            allowanceBreakdown: item.allowanceBreakdown ?? null,
            totalDeductions: item.totalDeductions,
            deductionBreakdown: item.deductionBreakdown ?? null,
            employerContributions: item.employerContributions,
            workingDaysInPeriod: item.workingDaysInPeriod,
            daysPresent: item.daysPresent,
            daysAbsent: item.daysAbsent,
            unpaidLeaveDays: item.unpaidLeaveDays,
            proratedSalary: item.proratedSalary ?? null,
            loanDeductions: item.loanDeductions,
            advanceDeductions: item.advanceDeductions,
            otherDeductions: item.otherDeductions,
            status: item.status,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
          }));
          archive.calculationRulesVersion = PAYROLL_CALCULATION_RULES_VERSION;
          archive.outcomeData = {
            id: outcome.id,
            payrollRunId: outcome.payrollRunId,
            employeeId: outcome.employeeId,
            status: outcome.status,
            payrollItemId: outcome.payrollItemId ?? null,
            failureCategory: outcome.failureCategory ?? null,
            diagnosticCode: outcome.diagnosticCode ?? null,
            diagnosticMessage: outcome.diagnosticMessage ?? null,
            retryCount: outcome.retryCount,
            claimGeneration: outcome.claimGeneration,
            lastAttemptAt: outcome.lastAttemptAt ?? null,
            initialInputFingerprint: outcome.initialInputFingerprint ?? null,
            populationSnapshot: populationByEmployee.has(outcome.employeeId)
              ? {
                  eligibilityHistoryId: populationByEmployee.get(outcome.employeeId)!.eligibilityHistoryId,
                  eligibilityVersion: populationByEmployee.get(outcome.employeeId)!.eligibilityVersion,
                  frozenAt: populationByEmployee.get(outcome.employeeId)!.frozenAt,
                  reconciliationRequired: populationByEmployee.get(outcome.employeeId)!.reconciliationRequired,
                  reconciliationVersion: populationByEmployee.get(outcome.employeeId)!.reconciliationVersion,
                  reconciliationRequiredAt: populationByEmployee.get(outcome.employeeId)!.reconciliationRequiredAt ?? null,
                  reconciliations: reconciliationsByEmployee.get(outcome.employeeId) || [],
                }
              : null,
            createdAt: outcome.createdAt,
            updatedAt: outcome.updatedAt,
          };
          archive.attemptsData = (attemptsByOutcome.get(outcome.id) || []).map((attempt) => ({
            id: attempt.id,
            outcomeId: attempt.outcomeId,
            attemptNumber: attempt.attemptNumber,
            claimGeneration: attempt.claimGeneration,
            status: attempt.status,
            failureCategory: attempt.failureCategory ?? null,
            diagnosticCode: attempt.diagnosticCode ?? null,
            diagnosticMessage: attempt.diagnosticMessage ?? null,
            inputFingerprint: attempt.inputFingerprint ?? null,
            startedAt: attempt.startedAt,
            completedAt: attempt.completedAt ?? null,
          }));
          return archive;
        }));
        await attemptRepo.delete({ outcomeId: In(outcomeIds) });
        await manager.getRepository(PayrollRunEmployeeOutcome).delete({ payrollRunId });
      }
      await payrollRunRepo.remove(payrollRun);
    });
  }
}
