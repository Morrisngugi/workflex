import { EntityManager, getConnection } from 'typeorm';
import { Company } from '../entity/Company';
import { User } from '../entity/User';
import { PayrollRun, PayrollGenerationStatus, PayrollRunStatus } from '../entity/PayrollRun';
import { PayrollRunWorkflowSnapshot } from '../entity/PayrollRunWorkflowSnapshot';
import { PayrollRunWorkflowSnapshotStage } from '../entity/PayrollRunWorkflowSnapshotStage';
import { PayrollRunWorkflowSnapshotAssignee } from '../entity/PayrollRunWorkflowSnapshotAssignee';
import { PayrollPermission } from '../entity/PayrollPermissionGrant';
import { PayrollWorkflowExecution, PayrollWorkflowExecutionState } from '../entity/PayrollWorkflowExecution';
import { PayrollWorkflowExecutionStage, PayrollWorkflowExecutionStageState } from '../entity/PayrollWorkflowExecutionStage';
import { PayrollWorkflowExecutionDecision, PayrollWorkflowDecisionType } from '../entity/PayrollWorkflowExecutionDecision';
import { PayrollWorkflowExecutionReassignment } from '../entity/PayrollWorkflowExecutionReassignment';
import { PayrollWorkflowExecutionCorrection } from '../entity/PayrollWorkflowExecutionCorrection';
import { PayrollWorkflowExecutionAudit } from '../entity/PayrollWorkflowExecutionAudit';
import { requirePayrollPermission, PayrollAuthorizationError } from './payrollAuthorization';
import { withPayrollPopulationLock } from './payrollPopulationLock';

export class PayrollWorkflowExecutionError extends Error {
  constructor(message: string, readonly statusCode: number, readonly code: string) {
    super(message);
    this.name = 'PayrollWorkflowExecutionError';
  }
}

function positive(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new PayrollWorkflowExecutionError(`A valid ${label} is required`, 400, 'INVALID_INPUT');
  }
}

function idempotency(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 180) {
    throw new PayrollWorkflowExecutionError('A valid Idempotency-Key header is required', 400, 'INVALID_INPUT');
  }
  return value.trim();
}

function reason(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 2000) {
    throw new PayrollWorkflowExecutionError('A meaningful reason of 1-2000 characters is required', 400, 'INVALID_REASON');
  }
  return value.trim();
}

async function addAudit(
  manager: EntityManager,
  companyId: number,
  payrollRunId: number,
  executionId: number,
  actorUserId: number | null,
  action: string,
  cycleVersion: number,
  stageVersion: number,
  stageOrder: number | null,
  auditReason?: string,
): Promise<void> {
  await manager.getRepository(PayrollWorkflowExecutionAudit).save({
    companyId,
    payrollRunId,
    executionId,
    actorUserId,
    action,
    reason: auditReason ?? null,
    cycleVersion,
    stageVersion,
    stageOrder,
  });
}

async function lockRun(manager: EntityManager, payrollRunId: number): Promise<PayrollRun> {
  const run = await manager.getRepository(PayrollRun).findOne({
    where: { id: payrollRunId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!run) throw new PayrollWorkflowExecutionError('Payroll run not found', 404, 'PAYROLL_RUN_NOT_FOUND');
  const company = await manager.getRepository(Company).findOne({
    where: { id: run.companyId },
    lock: { mode: 'pessimistic_read' },
  });
  if (!company || !company.isActive || company.isDeleted) {
    throw new PayrollWorkflowExecutionError('Company is inactive', 403, 'COMPANY_INACTIVE');
  }
  return run;
}

async function effectiveAssignees(
  manager: EntityManager,
  companyId: number,
  payrollRunId: number,
  stageOrder: number,
): Promise<number[]> {
  const originals = await manager.getRepository(PayrollRunWorkflowSnapshotAssignee).find({
    where: { companyId, payrollRunId, stageOrder },
  });
  const effective = new Set(originals.map((row) => row.userId));
  const reassignments = await manager.getRepository(PayrollWorkflowExecutionReassignment).find({
    where: { companyId, payrollRunId, snapshotStageOrder: stageOrder },
    order: { id: 'ASC' },
  });
  for (const reassignment of reassignments) {
    effective.delete(reassignment.oldAssigneeUserId);
    effective.add(reassignment.newAssigneeUserId);
  }
  return [...effective].sort((a, b) => a - b);
}

export interface PayrollWorkflowExecutionView {
  id: number;
  companyId: number;
  payrollRunId: number;
  snapshotId: number;
  state: PayrollWorkflowExecutionState;
  currentStageOrder: number | null;
  cycleVersion: number;
  stageVersion: number;
  openedByUserId: number;
  openedAt: Date;
  updatedAt: Date;
  stages: Array<{
    stageOrder: number;
    name: string;
    decisionRule: string;
    quorumThreshold: number | null;
    requiredPermission: string;
    state: PayrollWorkflowExecutionStageState;
    cycleVersion: number;
    stageVersion: number;
    version: number;
    effectiveAssignees: number[];
  }>;
  decisions: PayrollWorkflowExecutionDecision[];
  reassignments: PayrollWorkflowExecutionReassignment[];
  corrections: PayrollWorkflowExecutionCorrection[];
  audit: PayrollWorkflowExecutionAudit[];
}

async function executionView(
  manager: EntityManager,
  companyId: number,
  payrollRunId: number,
): Promise<PayrollWorkflowExecutionView> {
  const execution = await manager.getRepository(PayrollWorkflowExecution).findOne({
    where: { companyId, payrollRunId },
  });
  if (!execution) {
    throw new PayrollWorkflowExecutionError('Payroll workflow execution has not started', 404, 'WORKFLOW_EXECUTION_NOT_FOUND');
  }
  const snapshotStages = await manager.getRepository(PayrollRunWorkflowSnapshotStage).find({
    where: { companyId, payrollRunId },
    order: { stageOrder: 'ASC' },
  });
  const executionStages = await manager.getRepository(PayrollWorkflowExecutionStage).find({
    where: { companyId, payrollRunId, executionId: execution.id, cycleVersion: execution.cycleVersion },
    order: { snapshotStageOrder: 'ASC' },
  });
  const stageByOrder = new Map(executionStages.map((stage) => [stage.snapshotStageOrder, stage]));
  const stages = [];
  for (const snapshotStage of snapshotStages) {
    const stage = stageByOrder.get(snapshotStage.stageOrder);
    if (!stage) {
      throw new PayrollWorkflowExecutionError('Execution history is missing a snapshot stage', 409, 'CORRUPT_EXECUTION_HISTORY');
    }
    stages.push({
      stageOrder: snapshotStage.stageOrder,
      name: snapshotStage.name,
      decisionRule: snapshotStage.decisionRule,
      quorumThreshold: snapshotStage.quorumThreshold ?? null,
      requiredPermission: snapshotStage.requiredPermission,
      state: stage.state,
      cycleVersion: stage.cycleVersion,
      stageVersion: stage.stageVersion,
      version: stage.version,
      effectiveAssignees: await effectiveAssignees(manager, companyId, payrollRunId, snapshotStage.stageOrder),
    });
  }
  return {
    id: execution.id,
    companyId,
    payrollRunId,
    snapshotId: execution.snapshotId,
    state: execution.state,
    currentStageOrder: execution.currentStageOrder,
    cycleVersion: execution.cycleVersion,
    stageVersion: execution.stageVersion,
    openedByUserId: execution.openedByUserId,
    openedAt: execution.openedAt,
    updatedAt: execution.updatedAt,
    stages,
    decisions: await manager.getRepository(PayrollWorkflowExecutionDecision).find({
      where: { companyId, payrollRunId, executionId: execution.id },
      order: { id: 'ASC' },
    }),
    reassignments: await manager.getRepository(PayrollWorkflowExecutionReassignment).find({
      where: { companyId, payrollRunId, executionId: execution.id },
      order: { id: 'ASC' },
    }),
    corrections: await manager.getRepository(PayrollWorkflowExecutionCorrection).find({
      where: { companyId, payrollRunId, executionId: execution.id },
      order: { id: 'ASC' },
    }),
    audit: await manager.getRepository(PayrollWorkflowExecutionAudit).find({
      where: { companyId, payrollRunId, executionId: execution.id },
      order: { id: 'ASC' },
    }),
  };
}

export async function startPayrollWorkflowExecution(
  actorUserId: number,
  payrollRunId: number,
  idempotencyKey: string,
): Promise<PayrollWorkflowExecutionView> {
  positive(actorUserId, 'actor user ID');
  positive(payrollRunId, 'payroll run ID');
  idempotency(idempotencyKey);
  const initial = await getConnection().getRepository(PayrollRun).findOne({
    where: { id: payrollRunId },
    select: ['id', 'companyId'],
  });
  if (!initial) throw new PayrollWorkflowExecutionError('Payroll run not found', 404, 'PAYROLL_RUN_NOT_FOUND');
  return withPayrollPopulationLock(initial.companyId, 'SERIALIZABLE', async (manager) => {
    const run = await lockRun(manager, payrollRunId);
    if (run.generationStatus !== PayrollGenerationStatus.COMPLETE) {
      throw new PayrollWorkflowExecutionError('Payroll run generation must be complete', 409, 'PAYROLL_GENERATION_INCOMPLETE');
    }
    if (run.status !== PayrollRunStatus.DRAFT) {
      throw new PayrollWorkflowExecutionError('Payroll workflow can only start from DRAFT status', 409, 'INVALID_RUN_STATE');
    }
    const existing = await manager.getRepository(PayrollWorkflowExecution).findOne({
      where: { companyId: run.companyId, payrollRunId },
      lock: { mode: 'pessimistic_write' },
    });
    if (existing) return executionView(manager, run.companyId, payrollRunId);

    const actor = await manager.getRepository(User).findOne({
      where: { id: actorUserId, companyId: run.companyId, isActive: true },
      lock: { mode: 'pessimistic_read' },
      loadEagerRelations: false,
    });
    if (!actor) throw new PayrollWorkflowExecutionError('User is not an active company member', 403, 'COMPANY_MEMBERSHIP_REQUIRED');
    if (actorUserId !== run.generatedById) {
      await requirePayrollPermission(manager, actorUserId, run.companyId, PayrollPermission.PAYROLL_PREPARE);
    }
    const snapshot = await manager.getRepository(PayrollRunWorkflowSnapshot).findOne({
      where: { companyId: run.companyId, payrollRunId },
      lock: { mode: 'pessimistic_read' },
    });
    if (!snapshot) throw new PayrollWorkflowExecutionError('Payroll run has no immutable workflow snapshot', 409, 'WORKFLOW_SNAPSHOT_NOT_FOUND');
    const snapshotStages = await manager.getRepository(PayrollRunWorkflowSnapshotStage).find({
      where: { companyId: run.companyId, payrollRunId },
      order: { stageOrder: 'ASC' },
      lock: { mode: 'pessimistic_read' },
    });
    if (!snapshotStages.length) {
      throw new PayrollWorkflowExecutionError('The snapshot contains no workflow stages', 409, 'CORRUPT_WORKFLOW_SNAPSHOT');
    }
    snapshotStages.forEach((stage, index) => {
      if (stage.stageOrder !== index + 1) {
        throw new PayrollWorkflowExecutionError('The snapshot stage ordering is corrupt', 409, 'CORRUPT_WORKFLOW_SNAPSHOT');
      }
    });
    const execution = await manager.getRepository(PayrollWorkflowExecution).save({
      companyId: run.companyId,
      payrollRunId,
      snapshotId: snapshot.id,
      state: PayrollWorkflowExecutionState.IN_PROGRESS,
      currentStageOrder: 1,
      cycleVersion: 1,
      stageVersion: 1,
      openedByUserId: actorUserId,
      updatedAt: new Date(),
    });
    for (const stage of snapshotStages) {
      await manager.getRepository(PayrollWorkflowExecutionStage).save({
        companyId: run.companyId,
        payrollRunId,
        executionId: execution.id,
        snapshotStageOrder: stage.stageOrder,
        cycleVersion: 1,
        stageVersion: 1,
        state: stage.stageOrder === 1
          ? PayrollWorkflowExecutionStageState.IN_PROGRESS
          : PayrollWorkflowExecutionStageState.PENDING,
        version: 1,
        updatedAt: new Date(),
      });
    }
    run.status = PayrollRunStatus.PENDING_HR_REVIEW;
    await manager.getRepository(PayrollRun).save(run);
    await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
      'EXECUTION_STARTED', 1, 1, 1);
    await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
      'STAGE_ACTIVATED', 1, 1, 1);
    return executionView(manager, run.companyId, payrollRunId);
  });
}

export async function getPayrollWorkflowExecution(
  actorUserId: number,
  payrollRunId: number,
): Promise<PayrollWorkflowExecutionView> {
  positive(actorUserId, 'actor user ID');
  positive(payrollRunId, 'payroll run ID');
  const initial = await getConnection().getRepository(PayrollRun).findOne({
    where: { id: payrollRunId },
    select: ['id', 'companyId'],
  });
  if (!initial) throw new PayrollWorkflowExecutionError('Payroll run not found', 404, 'PAYROLL_RUN_NOT_FOUND');
  return withPayrollPopulationLock(initial.companyId, 'READ COMMITTED', async (manager) => {
    await requirePayrollPermission(manager, actorUserId, initial.companyId, PayrollPermission.VIEW_PAYROLL);
    return executionView(manager, initial.companyId, payrollRunId);
  });
}

export async function submitPayrollWorkflowDecision(
  actorUserId: number,
  payrollRunId: number,
  decision: PayrollWorkflowDecisionType,
  reasonValue: string | null,
  comment: string | null,
  expectedStageVersion: number,
  idempotencyKey: string,
): Promise<PayrollWorkflowExecutionView> {
  positive(actorUserId, 'actor user ID');
  positive(payrollRunId, 'payroll run ID');
  const key = idempotency(idempotencyKey);
  let normalizedReason: string | null = null;
  if (decision === PayrollWorkflowDecisionType.REJECT ||
      decision === PayrollWorkflowDecisionType.RETURN_FOR_CORRECTION) {
    normalizedReason = reason(reasonValue);
  } else if (reasonValue != null) {
    normalizedReason = reason(reasonValue);
  }
  if (comment != null && comment.length > 2000) {
    throw new PayrollWorkflowExecutionError('Comment must be at most 2000 characters', 400, 'INVALID_COMMENT');
  }
  if (!Number.isSafeInteger(expectedStageVersion) || expectedStageVersion < 0) {
    throw new PayrollWorkflowExecutionError('A valid stage version is required', 400, 'STALE_STAGE_VERSION');
  }
  const initial = await getConnection().getRepository(PayrollRun).findOne({
    where: { id: payrollRunId },
    select: ['id', 'companyId'],
  });
  if (!initial) throw new PayrollWorkflowExecutionError('Payroll run not found', 404, 'PAYROLL_RUN_NOT_FOUND');
  return withPayrollPopulationLock(initial.companyId, 'SERIALIZABLE', async (manager) => {
    const run = await lockRun(manager, payrollRunId);
    const execution = await manager.getRepository(PayrollWorkflowExecution).findOne({
      where: { companyId: run.companyId, payrollRunId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!execution) {
      throw new PayrollWorkflowExecutionError('Payroll workflow execution has not started', 409, 'WORKFLOW_EXECUTION_NOT_FOUND');
    }
    if (execution.state !== PayrollWorkflowExecutionState.IN_PROGRESS || !execution.currentStageOrder) {
      const existingKey = await manager.getRepository(PayrollWorkflowExecutionDecision).findOne({
        where: { companyId: run.companyId, payrollRunId, idempotencyKey: key },
      });
      if (existingKey) {
        if (existingKey.actorUserId === actorUserId &&
            existingKey.decision === decision &&
            (existingKey.reason ?? null) === normalizedReason) {
          return executionView(manager, run.companyId, payrollRunId);
        }
        throw new PayrollWorkflowExecutionError(
          'Idempotency key was already used for a different decision',
          409,
          'IDEMPOTENCY_CONFLICT',
        );
      }
      throw new PayrollWorkflowExecutionError(
        `Workflow execution is ${execution.state}; no active decision stage is available`,
        409,
        'INVALID_EXECUTION_STATE',
      );
    }
    if (expectedStageVersion > 0 && expectedStageVersion !== execution.stageVersion) {
      throw new PayrollWorkflowExecutionError('The submitted stage version is stale', 409, 'STALE_STAGE_VERSION');
    }

    const existingKey = await manager.getRepository(PayrollWorkflowExecutionDecision).findOne({
      where: { companyId: run.companyId, payrollRunId, idempotencyKey: key },
    });
    if (existingKey) {
      if (existingKey.actorUserId !== actorUserId ||
          existingKey.snapshotStageOrder !== execution.currentStageOrder ||
          existingKey.cycleVersion !== execution.cycleVersion ||
          existingKey.stageVersion !== execution.stageVersion ||
          existingKey.decision !== decision ||
          (existingKey.reason ?? null) !== normalizedReason) {
        throw new PayrollWorkflowExecutionError(
          'Idempotency key was already used for a different decision',
          409,
          'IDEMPOTENCY_CONFLICT',
        );
      }
      return executionView(manager, run.companyId, payrollRunId);
    }

    const snapshotStage = await manager.getRepository(PayrollRunWorkflowSnapshotStage).findOne({
      where: {
        companyId: run.companyId,
        payrollRunId,
        stageOrder: execution.currentStageOrder,
      },
      lock: { mode: 'pessimistic_read' },
    });
    if (!snapshotStage) {
      throw new PayrollWorkflowExecutionError('Active stage is missing from the snapshot', 409, 'CORRUPT_WORKFLOW_SNAPSHOT');
    }
    const stage = await manager.getRepository(PayrollWorkflowExecutionStage).findOne({
      where: {
        companyId: run.companyId,
        payrollRunId,
        executionId: execution.id,
        snapshotStageOrder: execution.currentStageOrder,
        cycleVersion: execution.cycleVersion,
      },
      lock: { mode: 'pessimistic_write' },
    });
    if (!stage || stage.state !== PayrollWorkflowExecutionStageState.IN_PROGRESS ||
        stage.stageVersion !== execution.stageVersion) {
      throw new PayrollWorkflowExecutionError('Active stage is inconsistent or already completed', 409, 'CORRUPT_EXECUTION_HISTORY');
    }

    if (actorUserId === run.generatedById) {
      throw new PayrollWorkflowExecutionError(
        'The payroll preparer cannot approve or reject their own run',
        403,
        'SELF_APPROVAL_DENIED',
      );
    }
    await requirePayrollPermission(
      manager,
      actorUserId,
      run.companyId,
      snapshotStage.requiredPermission as PayrollPermission,
    );
    const effective = await effectiveAssignees(
      manager,
      run.companyId,
      payrollRunId,
      execution.currentStageOrder,
    );
    if (!effective.includes(actorUserId)) {
      throw new PayrollWorkflowExecutionError(
        'Actor is not assigned to the current snapshot stage',
        403,
        'NOT_ASSIGNED_TO_STAGE',
      );
    }
    const actorDecision = await manager.getRepository(PayrollWorkflowExecutionDecision).findOne({
      where: {
        executionId: execution.id,
        snapshotStageOrder: execution.currentStageOrder,
        cycleVersion: execution.cycleVersion,
        actorUserId,
      },
    });
    if (actorDecision) {
      throw new PayrollWorkflowExecutionError(
        'This actor already submitted a duplicate or contradictory stage decision',
        409,
        'CONTRADICTORY_DECISION',
      );
    }

    const now = new Date();
    await manager.getRepository(PayrollWorkflowExecutionDecision).save({
      companyId: run.companyId,
      payrollRunId,
      executionId: execution.id,
      snapshotStageOrder: execution.currentStageOrder,
      cycleVersion: execution.cycleVersion,
      stageVersion: execution.stageVersion,
      actorUserId,
      decision,
      reason: normalizedReason,
      comment,
      idempotencyKey: key,
    });

    if (decision === PayrollWorkflowDecisionType.REJECT) {
      stage.state = PayrollWorkflowExecutionStageState.REJECTED;
      stage.version += 1;
      stage.updatedAt = now;
      await manager.getRepository(PayrollWorkflowExecutionStage).save(stage);
      execution.state = PayrollWorkflowExecutionState.REJECTED;
      execution.updatedAt = now;
      await manager.getRepository(PayrollWorkflowExecution).save(execution);
      run.status = PayrollRunStatus.REJECTED;
      run.rejectionReason = normalizedReason ?? undefined;
      await manager.getRepository(PayrollRun).save(run);
      await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
        'REJECTION_RECORDED', execution.cycleVersion, execution.stageVersion,
        execution.currentStageOrder, normalizedReason ?? undefined);
      await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
        'EXECUTION_REJECTED', execution.cycleVersion, execution.stageVersion,
        execution.currentStageOrder, normalizedReason ?? undefined);
      return executionView(manager, run.companyId, payrollRunId);
    }

    if (decision === PayrollWorkflowDecisionType.RETURN_FOR_CORRECTION) {
      stage.state = PayrollWorkflowExecutionStageState.RETURNED;
      stage.version += 1;
      stage.updatedAt = now;
      await manager.getRepository(PayrollWorkflowExecutionStage).save(stage);
      execution.state = PayrollWorkflowExecutionState.RETURNED;
      execution.updatedAt = now;
      await manager.getRepository(PayrollWorkflowExecution).save(execution);
      run.status = PayrollRunStatus.DRAFT;
      await manager.getRepository(PayrollRun).save(run);
      await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
        'RETURN_RECORDED', execution.cycleVersion, execution.stageVersion,
        execution.currentStageOrder, normalizedReason ?? undefined);
      await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
        'EXECUTION_RETURNED', execution.cycleVersion, execution.stageVersion,
        execution.currentStageOrder, normalizedReason ?? undefined);
      return executionView(manager, run.companyId, payrollRunId);
    }

    await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
      'APPROVAL_RECORDED', execution.cycleVersion, execution.stageVersion,
      execution.currentStageOrder);
    const approvals = await manager.getRepository(PayrollWorkflowExecutionDecision).find({
      where: {
        executionId: execution.id,
        snapshotStageOrder: execution.currentStageOrder,
        cycleVersion: execution.cycleVersion,
        decision: PayrollWorkflowDecisionType.APPROVE,
      },
    });
    const approving = new Set(approvals.map((approval) => approval.actorUserId));
    let complete = false;
    if (snapshotStage.decisionRule === 'ANY') complete = approving.size >= 1;
    else if (snapshotStage.decisionRule === 'ALL') complete = effective.every((id) => approving.has(id));
    else if (snapshotStage.decisionRule === 'QUORUM') {
      complete = (snapshotStage.quorumThreshold ?? 0) > 0 &&
        approving.size >= (snapshotStage.quorumThreshold ?? 0);
    } else {
      throw new PayrollWorkflowExecutionError('Snapshot contains an invalid decision rule', 409, 'CORRUPT_WORKFLOW_SNAPSHOT');
    }
    if (!complete) return executionView(manager, run.companyId, payrollRunId);

    stage.state = PayrollWorkflowExecutionStageState.APPROVED;
    stage.version += 1;
    stage.updatedAt = now;
    await manager.getRepository(PayrollWorkflowExecutionStage).save(stage);
    await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
      'STAGE_COMPLETED', execution.cycleVersion, execution.stageVersion,
      execution.currentStageOrder);

    const stageCount = await manager.getRepository(PayrollRunWorkflowSnapshotStage).count({
      where: { companyId: run.companyId, payrollRunId },
    });
    if (execution.currentStageOrder >= stageCount) {
      execution.state = PayrollWorkflowExecutionState.APPROVED;
      execution.updatedAt = now;
      await manager.getRepository(PayrollWorkflowExecution).save(execution);
      run.status = PayrollRunStatus.APPROVED;
      await manager.getRepository(PayrollRun).save(run);
      await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
        'EXECUTION_APPROVED', execution.cycleVersion, execution.stageVersion,
        execution.currentStageOrder);
      return executionView(manager, run.companyId, payrollRunId);
    }

    const nextOrder = execution.currentStageOrder + 1;
    const nextStage = await manager.getRepository(PayrollWorkflowExecutionStage).findOne({
      where: {
        companyId: run.companyId,
        payrollRunId,
        executionId: execution.id,
        snapshotStageOrder: nextOrder,
        cycleVersion: execution.cycleVersion,
      },
      lock: { mode: 'pessimistic_write' },
    });
    if (!nextStage || nextStage.state !== PayrollWorkflowExecutionStageState.PENDING) {
      throw new PayrollWorkflowExecutionError(
        'Cannot advance because the next snapshot stage is unresolved',
        409,
        'CORRUPT_EXECUTION_HISTORY',
      );
    }
    nextStage.state = PayrollWorkflowExecutionStageState.IN_PROGRESS;
    nextStage.stageVersion += 1;
    nextStage.version += 1;
    nextStage.updatedAt = now;
    await manager.getRepository(PayrollWorkflowExecutionStage).save(nextStage);
    execution.currentStageOrder = nextOrder;
    execution.stageVersion = nextStage.stageVersion;
    execution.updatedAt = now;
    await manager.getRepository(PayrollWorkflowExecution).save(execution);
    await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
      'STAGE_ACTIVATED', execution.cycleVersion, execution.stageVersion, nextOrder);
    return executionView(manager, run.companyId, payrollRunId);
  });
}

export async function submitPayrollWorkflowCorrection(
  actorUserId: number,
  payrollRunId: number,
  reasonValue: string,
  idempotencyKey: string,
): Promise<PayrollWorkflowExecutionView> {
  positive(actorUserId, 'actor user ID');
  positive(payrollRunId, 'payroll run ID');
  const normalizedReason = reason(reasonValue);
  const key = idempotency(idempotencyKey);
  const initial = await getConnection().getRepository(PayrollRun).findOne({
    where: { id: payrollRunId },
    select: ['id', 'companyId'],
  });
  if (!initial) throw new PayrollWorkflowExecutionError('Payroll run not found', 404, 'PAYROLL_RUN_NOT_FOUND');
  return withPayrollPopulationLock(initial.companyId, 'SERIALIZABLE', async (manager) => {
    const run = await lockRun(manager, payrollRunId);
    const execution = await manager.getRepository(PayrollWorkflowExecution).findOne({
      where: { companyId: run.companyId, payrollRunId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!execution || execution.state !== PayrollWorkflowExecutionState.RETURNED) {
      throw new PayrollWorkflowExecutionError(
        'Corrections can only be submitted while execution is RETURNED',
        409,
        'INVALID_EXECUTION_STATE',
      );
    }
    const existing = await manager.getRepository(PayrollWorkflowExecutionCorrection).findOne({
      where: { companyId: run.companyId, payrollRunId, idempotencyKey: key },
    });
    if (existing) {
      if (existing.actorUserId !== actorUserId || existing.reason !== normalizedReason) {
        throw new PayrollWorkflowExecutionError(
          'Idempotency key was already used for a different correction',
          409,
          'IDEMPOTENCY_CONFLICT',
        );
      }
      return executionView(manager, run.companyId, payrollRunId);
    }
    const actor = await manager.getRepository(User).findOne({
      where: { id: actorUserId, companyId: run.companyId, isActive: true },
      lock: { mode: 'pessimistic_read' },
      loadEagerRelations: false,
    });
    if (!actor) {
      throw new PayrollWorkflowExecutionError('User is not an active company member', 403, 'COMPANY_MEMBERSHIP_REQUIRED');
    }
    if (actorUserId !== run.generatedById) {
      await requirePayrollPermission(manager, actorUserId, run.companyId, PayrollPermission.PAYROLL_PREPARE);
    }

    const fromCycle = execution.cycleVersion;
    const toCycle = fromCycle + 1;
    await manager.getRepository(PayrollWorkflowExecutionCorrection).save({
      companyId: run.companyId,
      payrollRunId,
      executionId: execution.id,
      fromCycleVersion: fromCycle,
      toCycleVersion: toCycle,
      actorUserId,
      reason: normalizedReason,
      idempotencyKey: key,
    });
    const snapshotStages = await manager.getRepository(PayrollRunWorkflowSnapshotStage).find({
      where: { companyId: run.companyId, payrollRunId },
      order: { stageOrder: 'ASC' },
    });
    const now = new Date();
    for (const snapshotStage of snapshotStages) {
      await manager.getRepository(PayrollWorkflowExecutionStage).save({
        companyId: run.companyId,
        payrollRunId,
        executionId: execution.id,
        snapshotStageOrder: snapshotStage.stageOrder,
        cycleVersion: toCycle,
        stageVersion: 1,
        state: snapshotStage.stageOrder === 1
          ? PayrollWorkflowExecutionStageState.IN_PROGRESS
          : PayrollWorkflowExecutionStageState.PENDING,
        version: 1,
        updatedAt: now,
      });
    }
    execution.state = PayrollWorkflowExecutionState.IN_PROGRESS;
    execution.currentStageOrder = 1;
    execution.cycleVersion = toCycle;
    execution.stageVersion = 1;
    execution.updatedAt = now;
    await manager.getRepository(PayrollWorkflowExecution).save(execution);
    run.status = PayrollRunStatus.PENDING_HR_REVIEW;
    await manager.getRepository(PayrollRun).save(run);
    await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
      'CORRECTION_SUBMITTED', toCycle, 1, 1, normalizedReason);
    await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
      'STAGE_ACTIVATED', toCycle, 1, 1);
    return executionView(manager, run.companyId, payrollRunId);
  });
}

export async function reassignPayrollWorkflowStage(
  actorUserId: number,
  payrollRunId: number,
  stageOrder: number,
  oldAssigneeUserId: number,
  newAssigneeUserId: number,
  reasonValue: string,
  expectedStageVersion: number,
  idempotencyKey: string,
): Promise<PayrollWorkflowExecutionView> {
  positive(actorUserId, 'actor user ID');
  positive(payrollRunId, 'payroll run ID');
  positive(stageOrder, 'stage order');
  positive(oldAssigneeUserId, 'old assignee user ID');
  positive(newAssigneeUserId, 'new assignee user ID');
  const normalizedReason = reason(reasonValue);
  const key = idempotency(idempotencyKey);
  if (!Number.isSafeInteger(expectedStageVersion) || expectedStageVersion <= 0) {
    throw new PayrollWorkflowExecutionError(
      'A valid expected stage version is required',
      400,
      'STALE_STAGE_VERSION',
    );
  }
  const initial = await getConnection().getRepository(PayrollRun).findOne({
    where: { id: payrollRunId },
    select: ['id', 'companyId'],
  });
  if (!initial) throw new PayrollWorkflowExecutionError('Payroll run not found', 404, 'PAYROLL_RUN_NOT_FOUND');
  return withPayrollPopulationLock(initial.companyId, 'SERIALIZABLE', async (manager) => {
    const run = await lockRun(manager, payrollRunId);
    const execution = await manager.getRepository(PayrollWorkflowExecution).findOne({
      where: { companyId: run.companyId, payrollRunId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!execution ||
        execution.state === PayrollWorkflowExecutionState.APPROVED ||
        execution.state === PayrollWorkflowExecutionState.REJECTED) {
      throw new PayrollWorkflowExecutionError(
        'Reassignment is not allowed outside an active or returned workflow',
        409,
        'INVALID_EXECUTION_STATE',
      );
    }
    if (execution.stageVersion !== expectedStageVersion) {
      throw new PayrollWorkflowExecutionError(
        'The submitted stage version is stale; reload workflow execution',
        409,
        'STALE_STAGE_VERSION',
      );
    }
    await requirePayrollPermission(
      manager,
      actorUserId,
      run.companyId,
      PayrollPermission.MANAGE_PAYROLL_WORKFLOW,
    );
    const existing = await manager.getRepository(PayrollWorkflowExecutionReassignment).findOne({
      where: { companyId: run.companyId, payrollRunId, idempotencyKey: key },
    });
    if (existing) {
      if (existing.snapshotStageOrder !== stageOrder ||
          existing.oldAssigneeUserId !== oldAssigneeUserId ||
          existing.newAssigneeUserId !== newAssigneeUserId ||
          existing.actorUserId !== actorUserId ||
          existing.reason !== normalizedReason) {
        throw new PayrollWorkflowExecutionError(
          'Idempotency key was already used for a different reassignment',
          409,
          'IDEMPOTENCY_CONFLICT',
        );
      }
      return executionView(manager, run.companyId, payrollRunId);
    }
    const snapshotStage = await manager.getRepository(PayrollRunWorkflowSnapshotStage).findOne({
      where: { companyId: run.companyId, payrollRunId, stageOrder },
    });
    if (!snapshotStage) {
      throw new PayrollWorkflowExecutionError('Snapshot stage not found', 404, 'SNAPSHOT_STAGE_NOT_FOUND');
    }
    const effective = await effectiveAssignees(manager, run.companyId, payrollRunId, stageOrder);
    if (!effective.includes(oldAssigneeUserId)) {
      throw new PayrollWorkflowExecutionError(
        'Old assignee is not currently assigned to this stage',
        409,
        'OLD_ASSIGNEE_NOT_ASSIGNED',
      );
    }
    if (newAssigneeUserId === run.generatedById) {
      throw new PayrollWorkflowExecutionError(
        'The payroll preparer cannot be assigned as an approver',
        403,
        'SELF_APPROVAL_DENIED',
      );
    }
    await requirePayrollPermission(
      manager,
      newAssigneeUserId,
      run.companyId,
      snapshotStage.requiredPermission as PayrollPermission,
    );
    await manager.getRepository(PayrollWorkflowExecutionReassignment).save({
      companyId: run.companyId,
      payrollRunId,
      executionId: execution.id,
      snapshotStageOrder: stageOrder,
      cycleVersion: execution.cycleVersion,
      oldAssigneeUserId,
      newAssigneeUserId,
      actorUserId,
      reason: normalizedReason,
      idempotencyKey: key,
    });
    await addAudit(manager, run.companyId, payrollRunId, execution.id, actorUserId,
      'REASSIGNED', execution.cycleVersion, execution.stageVersion,
      stageOrder, normalizedReason);
    return executionView(manager, run.companyId, payrollRunId);
  });
}
