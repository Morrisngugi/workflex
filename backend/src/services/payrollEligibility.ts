import { EntityManager, getConnection } from 'typeorm';
import { Company } from '../entity/Company';
import { PayrollEmployeeEligibilityHistory, PayrollEligibilityState } from '../entity/PayrollEmployeeEligibilityHistory';
import { PayrollPermission } from '../entity/PayrollPermissionGrant';
import { PayrollRun } from '../entity/PayrollRun';
import { PayrollRunEmployeePopulation } from '../entity/PayrollRunEmployeePopulation';
import { PayrollRunEmployeePopulationReconciliation } from '../entity/PayrollRunEmployeePopulationReconciliation';
import { User } from '../entity/User';
import { PayrollAuthorizationError, requirePayrollPermission } from './payrollAuthorization';
import { resolvePayrollActor } from './payrollActor';
import { Permission } from '../middleware/permissions';
import { withPayrollPopulationLock } from './payrollPopulationLock';

export class PayrollEligibilityError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'PayrollEligibilityError';
  }
}

export interface PayrollEligibilityEmployee {
  employeeId: number;
  name: string | null;
  employeeNumber: string | null;
  isActive: boolean;
  state: PayrollEligibilityState;
  version: number;
  effectiveAt: Date | null;
}

export interface FrozenPayrollEmployee {
  employeeId: number;
  name: string | null;
  employeeNumber: string | null;
  eligibilityHistoryId: number;
  eligibilityVersion: number;
  frozenAt: Date;
}

function assertPositiveId(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new PayrollEligibilityError(`Invalid ${label}`, 400, 'INVALID_INPUT');
  }
}

function validateIdempotencyKey(value: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 120) {
    throw new PayrollEligibilityError('A valid Idempotency-Key header is required', 400, 'INVALID_INPUT');
  }
  return value.trim();
}

function validateReason(value: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > 1000) {
    throw new PayrollEligibilityError('A reason between 1 and 1000 characters is required', 400, 'INVALID_INPUT');
  }
  return value.trim();
}

function isEligibilityState(value: unknown): value is PayrollEligibilityState {
  return typeof value === 'string' &&
    Object.values(PayrollEligibilityState).includes(value as PayrollEligibilityState);
}

async function lockActiveCompany(manager: EntityManager, companyId: number): Promise<Company> {
  const company = await manager.getRepository(Company).findOne({
    where: { id: companyId },
    lock: { mode: 'pessimistic_read' },
  });
  if (!company) throw new PayrollEligibilityError('Company not found', 404, 'COMPANY_NOT_FOUND');
  if (!company.isActive || company.isDeleted) {
    throw new PayrollEligibilityError('Company is inactive', 403, 'COMPANY_INACTIVE');
  }
  return company;
}

async function authorizePreview(manager: EntityManager, actorId: number, companyId: number): Promise<void> {
  for (const permission of [
    PayrollPermission.PAYROLL_PREPARE,
    PayrollPermission.MANAGE_PAYROLL_ELIGIBILITY,
  ]) {
    try {
      await requirePayrollPermission(manager, actorId, companyId, permission);
      return;
    } catch (error) {
      if (!(error instanceof PayrollAuthorizationError) ||
          error.code !== 'PAYROLL_PERMISSION_REQUIRED') {
        throw error;
      }
    }
  }
  await resolvePayrollActor(manager, actorId, companyId, Permission.INITIATE_PAYROLL);
}

export async function listPayrollEligibility(
  actorId: number,
  companyId: number,
): Promise<PayrollEligibilityEmployee[]> {
  assertPositiveId(actorId, 'actor ID');
  assertPositiveId(companyId, 'company ID');
  return getConnection().transaction(async (manager) => {
    await lockActiveCompany(manager, companyId);
    await requirePayrollPermission(
      manager,
      actorId,
      companyId,
      PayrollPermission.MANAGE_PAYROLL_ELIGIBILITY,
    );
    const rows = await manager.query(`
      SELECT
        employee.id AS "employeeId",
        employee.name AS name,
        employee."employeeNumber" AS "employeeNumber",
        employee."isActive" AS "isActive",
        COALESCE(latest."newState", 'UNSET') AS state,
        COALESCE(latest.version, 0) AS version,
        latest."effectiveAt" AS "effectiveAt"
      FROM "user" employee
      LEFT JOIN LATERAL (
        SELECT history."newState", history.version, history."effectiveAt"
        FROM "employee_payroll_eligibility_history" history
        WHERE history."companyId" = employee."companyId"
          AND history."employeeId" = employee.id
        ORDER BY history.version DESC
        LIMIT 1
      ) latest ON TRUE
      WHERE employee."companyId" = $1
      ORDER BY employee.name NULLS LAST, employee.id
    `, [companyId]) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      employeeId: Number(row.employeeId),
      name: row.name === null ? null : String(row.name),
      employeeNumber: row.employeeNumber === null ? null : String(row.employeeNumber),
      isActive: Boolean(row.isActive),
      state: row.state as PayrollEligibilityState,
      version: Number(row.version),
      effectiveAt: row.effectiveAt ? new Date(String(row.effectiveAt)) : null,
    }));
  });
}

export async function getPayrollEligibilityHistory(
  actorId: number,
  companyId: number,
  employeeId: number,
): Promise<PayrollEmployeeEligibilityHistory[]> {
  assertPositiveId(actorId, 'actor ID');
  assertPositiveId(companyId, 'company ID');
  assertPositiveId(employeeId, 'employee ID');
  return getConnection().transaction(async (manager) => {
    await lockActiveCompany(manager, companyId);
    await requirePayrollPermission(
      manager,
      actorId,
      companyId,
      PayrollPermission.MANAGE_PAYROLL_ELIGIBILITY,
    );
    const employee = await manager.getRepository(User).findOne({
      where: { id: employeeId, companyId },
      loadEagerRelations: false,
    });
    if (!employee) {
      throw new PayrollEligibilityError('Employee does not belong to this company', 404, 'EMPLOYEE_NOT_FOUND');
    }
    return manager.getRepository(PayrollEmployeeEligibilityHistory).find({
      where: { companyId, employeeId },
      order: { version: 'ASC' },
    });
  });
}

export async function changePayrollEligibility(
  actorId: number,
  companyId: number,
  employeeId: number,
  state: PayrollEligibilityState,
  expectedVersion: number,
  reason: string,
  idempotencyKey: string,
): Promise<{ history: PayrollEmployeeEligibilityHistory; created: boolean }> {
  assertPositiveId(actorId, 'actor ID');
  assertPositiveId(companyId, 'company ID');
  assertPositiveId(employeeId, 'employee ID');
  if (!isEligibilityState(state) || !Number.isInteger(expectedVersion) || expectedVersion < 0) {
    throw new PayrollEligibilityError('A valid state and non-negative expected version are required', 400, 'INVALID_INPUT');
  }
  const normalizedReason = validateReason(reason);
  const normalizedKey = validateIdempotencyKey(idempotencyKey);

  return withPayrollPopulationLock(companyId, 'READ COMMITTED', async (manager) => {
    await manager.getRepository(Company).findOne({
      where: { id: companyId, isActive: true, isDeleted: false },
      lock: { mode: 'pessimistic_write' },
    }).then((company) => {
      if (!company) throw new PayrollEligibilityError('Company not found or inactive', 403, 'COMPANY_INACTIVE');
    });
    await requirePayrollPermission(
      manager,
      actorId,
      companyId,
      PayrollPermission.MANAGE_PAYROLL_ELIGIBILITY,
    );
    const employee = await manager.getRepository(User).findOne({
      where: { id: employeeId, companyId },
      lock: { mode: 'pessimistic_write' },
      loadEagerRelations: false,
    });
    if (!employee) {
      throw new PayrollEligibilityError('Employee does not belong to this company', 404, 'EMPLOYEE_NOT_FOUND');
    }
    if (!employee.isActive) {
      throw new PayrollEligibilityError('Eligibility can only be changed for active employees', 409, 'EMPLOYEE_INACTIVE');
    }

    const historyRepo = manager.getRepository(PayrollEmployeeEligibilityHistory);
    const existingKeyedHistory = await historyRepo.findOne({
      where: { companyId, employeeId, idempotencyKey: normalizedKey },
    });
    if (existingKeyedHistory) {
      if (existingKeyedHistory.changedByUserId !== actorId ||
          existingKeyedHistory.newState !== state ||
          existingKeyedHistory.reason !== normalizedReason ||
          existingKeyedHistory.version !== expectedVersion + 1) {
        throw new PayrollEligibilityError('Idempotency key was already used for a different eligibility change', 409, 'IDEMPOTENCY_CONFLICT');
      }
      return { history: existingKeyedHistory, created: false };
    }

    const previous = await historyRepo.findOne({
      where: { companyId, employeeId },
      order: { version: 'DESC' },
    });
    const currentVersion = previous?.version ?? 0;
    const currentState = previous?.newState ?? PayrollEligibilityState.UNSET;
    if (expectedVersion !== currentVersion) {
      throw new PayrollEligibilityError('Eligibility version is stale; refresh before retrying', 409, 'STALE_ELIGIBILITY_VERSION');
    }
    if (state === currentState) {
      throw new PayrollEligibilityError('Employee already has this eligibility state', 409, 'ELIGIBILITY_STATE_UNCHANGED');
    }
    const effectiveAt = await manager.query('SELECT clock_timestamp() AS "effectiveAt"')
      .then((rows: Array<{ effectiveAt: Date | string }>) => new Date(rows[0].effectiveAt));
    const history = historyRepo.create({
      companyId,
      employeeId,
      version: currentVersion + 1,
      previousState: currentState,
      newState: state,
      effectiveAt,
      changedByUserId: actorId,
      reason: normalizedReason,
      idempotencyKey: normalizedKey,
    });
    return { history: await historyRepo.save(history), created: true };
  });
}

export async function previewEligiblePayrollPopulation(
  actorId: number,
  companyId: number,
): Promise<{ companyId: number; cutoff: Date; employeeCount: number; employees: FrozenPayrollEmployee[] }> {
  assertPositiveId(actorId, 'actor ID');
  assertPositiveId(companyId, 'company ID');
  return getConnection().transaction(async (manager) => {
    await lockActiveCompany(manager, companyId);
    await authorizePreview(manager, actorId, companyId);
    const cutoff = await manager.query('SELECT clock_timestamp() AS cutoff')
      .then((rows: Array<{ cutoff: Date | string }>) => new Date(rows[0].cutoff));
    const rows = await manager.query(`
      SELECT
        employee.id AS "employeeId",
        employee.name AS name,
        employee."employeeNumber" AS "employeeNumber",
        history.id AS "eligibilityHistoryId",
        history.version AS "eligibilityVersion"
      FROM "user" employee
      JOIN LATERAL (
        SELECT history.id, history.version, history."newState"
        FROM "employee_payroll_eligibility_history" history
        WHERE history."companyId" = employee."companyId"
          AND history."employeeId" = employee.id
          AND history."effectiveAt" <= $2
        ORDER BY history.version DESC
        LIMIT 1
      ) history ON history."newState" = 'ELIGIBLE'
      WHERE employee."companyId" = $1
        AND employee."isActive" = TRUE
      ORDER BY employee.name NULLS LAST, employee.id
    `, [companyId, cutoff]) as Array<Record<string, unknown>>;
    const employees = rows.map((row) => ({
      employeeId: Number(row.employeeId),
      name: row.name === null ? null : String(row.name),
      employeeNumber: row.employeeNumber === null ? null : String(row.employeeNumber),
      eligibilityHistoryId: Number(row.eligibilityHistoryId),
      eligibilityVersion: Number(row.eligibilityVersion),
      frozenAt: cutoff,
    }));
    return { companyId, cutoff, employeeCount: employees.length, employees };
  });
}

export async function reconcileInactivePayrollPopulation(
  actorId: number,
  payrollRunId: number,
  employeeId: number,
  expectedVersion: number,
  reason: string,
  idempotencyKey: string,
): Promise<{ reconciliation: PayrollRunEmployeePopulationReconciliation; created: boolean }> {
  assertPositiveId(actorId, 'actor ID');
  assertPositiveId(payrollRunId, 'payroll run ID');
  assertPositiveId(employeeId, 'employee ID');
  if (!Number.isInteger(expectedVersion) || expectedVersion <= 0) {
    throw new PayrollEligibilityError('A positive reconciliation version is required', 400, 'INVALID_INPUT');
  }
  const normalizedReason = validateReason(reason);
  const normalizedKey = validateIdempotencyKey(idempotencyKey);

  return getConnection().transaction(async (manager) => {
    const run = await manager.getRepository(PayrollRun).findOne({
      where: { id: payrollRunId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!run) throw new PayrollEligibilityError('Payroll run not found', 404, 'PAYROLL_RUN_NOT_FOUND');
    await requirePayrollPermission(
      manager,
      actorId,
      run.companyId,
      PayrollPermission.MANAGE_PAYROLL_ELIGIBILITY,
    );
    if (['PAID', 'REJECTED', 'CANCELLED'].includes(run.status)) {
      throw new PayrollEligibilityError('A terminal payroll run cannot be reconciled', 409, 'PAYROLL_RUN_TERMINAL');
    }
    const populationRepo = manager.getRepository(PayrollRunEmployeePopulation);
    const population = await populationRepo.findOne({
      where: { payrollRunId, companyId: run.companyId, employeeId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!population) {
      throw new PayrollEligibilityError('Employee is not part of this frozen payroll population', 404, 'POPULATION_MEMBER_NOT_FOUND');
    }
    const reconciliationRepo = manager.getRepository(PayrollRunEmployeePopulationReconciliation);
    const existingKeyed = await reconciliationRepo.findOne({
      where: { companyId: run.companyId, payrollRunId, employeeId, idempotencyKey: normalizedKey },
    });
    if (existingKeyed) {
      if (existingKeyed.actorUserId !== actorId ||
          existingKeyed.reconciliationVersion !== expectedVersion ||
          existingKeyed.reason !== normalizedReason) {
        throw new PayrollEligibilityError('Idempotency key was already used for a different reconciliation', 409, 'IDEMPOTENCY_CONFLICT');
      }
      return { reconciliation: existingKeyed, created: false };
    }
    if (!population.reconciliationRequired) {
      throw new PayrollEligibilityError('No unresolved employee inactivation requires reconciliation', 409, 'RECONCILIATION_NOT_REQUIRED');
    }
    if (population.reconciliationVersion !== expectedVersion) {
      throw new PayrollEligibilityError('Reconciliation version is stale; refresh the payroll run', 409, 'STALE_RECONCILIATION_VERSION');
    }
    const reconciliation = reconciliationRepo.create({
      companyId: run.companyId,
      payrollRunId,
      employeeId,
      reconciliationVersion: expectedVersion,
      action: 'CONFIRM_FROZEN_INCLUSION',
      actorUserId: actorId,
      reason: normalizedReason,
      idempotencyKey: normalizedKey,
    });
    const saved = await reconciliationRepo.save(reconciliation);
    population.reconciliationRequired = false;
    await populationRepo.save(population);
    return { reconciliation: saved, created: true };
  });
}

export async function getPayrollPopulationReconciliations(
  manager: EntityManager,
  companyId: number,
  payrollRunId: number,
  employeeId?: number,
): Promise<PayrollRunEmployeePopulationReconciliation[]> {
  const where: {
    companyId: number;
    payrollRunId: number;
    employeeId?: number;
  } = { companyId, payrollRunId };
  if (employeeId !== undefined) where.employeeId = employeeId;
  return manager.getRepository(PayrollRunEmployeePopulationReconciliation).find({
    where,
    order: { employeeId: 'ASC', reconciliationVersion: 'ASC' },
  });
}
