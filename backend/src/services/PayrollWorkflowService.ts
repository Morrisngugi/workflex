import { EntityManager, getConnection, In, IsNull } from 'typeorm';
import { Company } from '../entity/Company';
import {
  PayrollPermission,
  PayrollPermissionGrant,
} from '../entity/PayrollPermissionGrant';
import { PayrollRun } from '../entity/PayrollRun';
import { PayrollRunWorkflowSnapshot } from '../entity/PayrollRunWorkflowSnapshot';
import { PayrollRunWorkflowSnapshotAssignee } from '../entity/PayrollRunWorkflowSnapshotAssignee';
import { PayrollRunWorkflowSnapshotStage } from '../entity/PayrollRunWorkflowSnapshotStage';
import { PayrollWorkflow } from '../entity/PayrollWorkflow';
import {
  PayrollWorkflowDefinition,
  PayrollWorkflowLifecycleState,
} from '../entity/PayrollWorkflowDefinition';
import { PayrollWorkflowStageAssignee } from '../entity/PayrollWorkflowStageAssignee';
import {
  PayrollWorkflowApprovalPermission,
  PayrollWorkflowDecisionRule,
  PayrollWorkflowStage,
} from '../entity/PayrollWorkflowStage';
import { User } from '../entity/User';
import { requirePayrollPermission } from './payrollAuthorization';
import { withPayrollPopulationLock } from './payrollPopulationLock';

const APPROVAL_PERMISSIONS: PayrollWorkflowApprovalPermission[] = [
  PayrollPermission.PAYROLL_REVIEW,
  PayrollPermission.PAYROLL_APPROVE,
  PayrollPermission.PAYROLL_FINANCIAL_APPROVAL,
];

export class PayrollWorkflowError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code: string,
    readonly details?: string[],
  ) {
    super(message);
    this.name = 'PayrollWorkflowError';
  }
}

export interface PayrollWorkflowStageInput {
  name: string;
  decisionRule: PayrollWorkflowDecisionRule;
  quorumThreshold?: number | null;
  requiredPermission: PayrollWorkflowApprovalPermission;
  assigneeUserIds: number[];
}

export interface PayrollWorkflowDefinitionInput {
  name: string;
  description?: string | null;
  stages: PayrollWorkflowStageInput[];
}

export interface PayrollWorkflowAssigneeView {
  userId: number;
  displayName: string | null;
  employeeNumber: string | null;
}

export interface PayrollWorkflowStageView {
  id?: number;
  stageOrder: number;
  name: string;
  decisionRule: PayrollWorkflowDecisionRule;
  quorumThreshold: number | null;
  requiredPermission: PayrollWorkflowApprovalPermission;
  assignees: PayrollWorkflowAssigneeView[];
}

export interface PayrollWorkflowDefinitionView {
  id: number;
  companyId: number;
  workflowId: number;
  version: number;
  revision: number;
  name: string;
  description: string | null;
  state: PayrollWorkflowLifecycleState;
  createdByUserId: number;
  updatedByUserId: number;
  createdAt: Date;
  updatedAt: Date;
  activatedAt: Date | null;
  archivedAt: Date | null;
  stages: PayrollWorkflowStageView[];
}

export interface PayrollRunWorkflowSnapshotView {
  companyId: number;
  payrollRunId: number;
  workflowId: number;
  workflowDefinitionId: number;
  workflowVersion: number;
  workflowName: string;
  workflowDescription: string | null;
  capturedByUserId: number;
  capturedAt: Date;
  stages: PayrollWorkflowStageView[];
}

interface NormalizedStage extends PayrollWorkflowStageInput {
  stageOrder: number;
  quorumThreshold: number | null;
}

function assertPositiveId(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new PayrollWorkflowError(`A valid ${label} is required`, 400, 'INVALID_INPUT');
  }
}

function normalizeDefinitionInput(input: PayrollWorkflowDefinitionInput): {
  name: string;
  description: string | null;
  stages: NormalizedStage[];
} {
  if (!input || typeof input !== 'object') {
    throw new PayrollWorkflowError('Workflow definition body is required', 400, 'INVALID_INPUT');
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 120) {
    throw new PayrollWorkflowError('Workflow name must contain 1-120 characters', 400, 'INVALID_INPUT');
  }
  const description = input.description == null
    ? null
    : typeof input.description === 'string'
      ? input.description.trim() || null
      : undefined;
  if (description === undefined || (description && description.length > 4000)) {
    throw new PayrollWorkflowError('Workflow description must be at most 4000 characters', 400, 'INVALID_INPUT');
  }
  if (!Array.isArray(input.stages) || input.stages.length > 20) {
    throw new PayrollWorkflowError('Workflow stages must be an array of at most 20 stages', 400, 'INVALID_INPUT');
  }

  const stages = input.stages.map((stage, index): NormalizedStage => {
    if (!stage || typeof stage !== 'object') {
      throw new PayrollWorkflowError(`Stage ${index + 1} is invalid`, 400, 'INVALID_STAGE');
    }
    const stageName = typeof stage.name === 'string' ? stage.name.trim() : '';
    if (!stageName || stageName.length > 120) {
      throw new PayrollWorkflowError(`Stage ${index + 1} name must contain 1-120 characters`, 400, 'INVALID_STAGE');
    }
    if (!Object.values(PayrollWorkflowDecisionRule).includes(stage.decisionRule)) {
      throw new PayrollWorkflowError(`Stage ${index + 1} has an invalid decision rule`, 400, 'INVALID_STAGE');
    }
    if (!APPROVAL_PERMISSIONS.includes(stage.requiredPermission)) {
      throw new PayrollWorkflowError(`Stage ${index + 1} has an invalid approval permission`, 400, 'INVALID_STAGE');
    }
    if (!Array.isArray(stage.assigneeUserIds) ||
        stage.assigneeUserIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      throw new PayrollWorkflowError(`Stage ${index + 1} assignees must be valid user IDs`, 400, 'INVALID_STAGE');
    }
    if (new Set(stage.assigneeUserIds).size !== stage.assigneeUserIds.length) {
      throw new PayrollWorkflowError(`Stage ${index + 1} contains duplicate assignees`, 400, 'DUPLICATE_ASSIGNEE');
    }
    let quorumThreshold: number | null = null;
    if (stage.decisionRule === PayrollWorkflowDecisionRule.QUORUM) {
      if (!Number.isSafeInteger(stage.quorumThreshold) || (stage.quorumThreshold as number) <= 0) {
        throw new PayrollWorkflowError(`Stage ${index + 1} quorum must be a positive whole number`, 400, 'INVALID_QUORUM');
      }
      quorumThreshold = stage.quorumThreshold as number;
    } else if (stage.quorumThreshold != null) {
      throw new PayrollWorkflowError(
        `Stage ${index + 1} must not set a quorum threshold for ${stage.decisionRule}`,
        400,
        'INVALID_QUORUM',
      );
    }
    return {
      name: stageName,
      stageOrder: index + 1,
      decisionRule: stage.decisionRule,
      quorumThreshold,
      requiredPermission: stage.requiredPermission,
      assigneeUserIds: [...stage.assigneeUserIds],
    };
  });

  return { name, description, stages };
}

async function lockActiveCompanyForWorkflow(
  manager: EntityManager,
  actorUserId: number,
  companyId: number,
  lockMode: 'pessimistic_read' | 'pessimistic_write',
): Promise<void> {
  const company = await manager.getRepository(Company).findOne({
    where: { id: companyId },
    lock: { mode: lockMode },
  });
  if (!company) {
    throw new PayrollWorkflowError('Company not found', 404, 'COMPANY_NOT_FOUND');
  }
  if (!company.isActive || company.isDeleted) {
    throw new PayrollWorkflowError('Company is inactive', 403, 'COMPANY_INACTIVE');
  }
  await requirePayrollPermission(
    manager,
    actorUserId,
    companyId,
    PayrollPermission.MANAGE_PAYROLL_WORKFLOW,
  );
}

async function validateAssignees(
  manager: EntityManager,
  companyId: number,
  stages: NormalizedStage[],
): Promise<void> {
  const assignedUserIds = [...new Set(stages.flatMap((stage) => stage.assigneeUserIds))];
  if (assignedUserIds.length === 0) return;

  const users = await manager.getRepository(User).find({
    where: { id: In(assignedUserIds), companyId, isActive: true },
    lock: { mode: 'pessimistic_read' },
    loadEagerRelations: false,
  });
  const activeUserIds = new Set(users.map((user) => user.id));
  const grants = await manager.getRepository(PayrollPermissionGrant).find({
    where: {
      companyId,
      userId: In(assignedUserIds),
      permission: In(APPROVAL_PERMISSIONS),
      revokedAt: IsNull(),
    },
  });

  for (const stage of stages) {
    for (const userId of stage.assigneeUserIds) {
      if (!activeUserIds.has(userId)) {
        throw new PayrollWorkflowError(
          `Stage ${stage.stageOrder} assignee ${userId} is not an active member of this company`,
          422,
          'INVALID_ASSIGNEE_MEMBERSHIP',
        );
      }
      if (!grants.some((grant) =>
        grant.userId === userId && grant.permission === stage.requiredPermission
      )) {
        throw new PayrollWorkflowError(
          `Stage ${stage.stageOrder} assignee ${userId} lacks the explicit ${stage.requiredPermission} grant`,
          422,
          'ASSIGNEE_PERMISSION_REQUIRED',
        );
      }
    }
    if (stage.decisionRule === PayrollWorkflowDecisionRule.QUORUM &&
        stage.assigneeUserIds.length > 0 &&
        (stage.quorumThreshold as number) > stage.assigneeUserIds.length) {
      throw new PayrollWorkflowError(
        `Stage ${stage.stageOrder} quorum exceeds its configured assignee population`,
        422,
        'IMPOSSIBLE_QUORUM',
      );
    }
  }
}

async function loadDefinitionView(
  manager: EntityManager,
  definition: PayrollWorkflowDefinition,
): Promise<PayrollWorkflowDefinitionView> {
  const stages = await manager.getRepository(PayrollWorkflowStage).find({
    where: { companyId: definition.companyId, definitionId: definition.id },
    order: { stageOrder: 'ASC' },
  });
  const stageIds = stages.map((stage) => stage.id);
  const assignees = stageIds.length === 0
    ? []
    : await manager.getRepository(PayrollWorkflowStageAssignee)
      .createQueryBuilder('assignee')
      .innerJoin(User, 'member', 'member.id = assignee.userId AND member.companyId = assignee.companyId')
      .select([
        'assignee.stageId AS "stageId"',
        'assignee.userId AS "userId"',
        'member.name AS "displayName"',
        'member.employeeNumber AS "employeeNumber"',
      ])
      .where('assignee.companyId = :companyId', { companyId: definition.companyId })
      .andWhere('assignee.definitionId = :definitionId', { definitionId: definition.id })
      .andWhere('assignee.stageId IN (:...stageIds)', { stageIds })
      .orderBy('assignee.stageId', 'ASC')
      .addOrderBy('assignee.userId', 'ASC')
      .getRawMany() as Array<{
        stageId: number;
        userId: number;
        displayName: string | null;
        employeeNumber: string | null;
      }>;

  return {
    id: definition.id,
    companyId: definition.companyId,
    workflowId: definition.workflowId,
    version: definition.version,
    revision: definition.revision,
    name: definition.name,
    description: definition.description ?? null,
    state: definition.state,
    createdByUserId: definition.createdByUserId,
    updatedByUserId: definition.updatedByUserId,
    createdAt: definition.createdAt,
    updatedAt: definition.updatedAt,
    activatedAt: definition.activatedAt ?? null,
    archivedAt: definition.archivedAt ?? null,
    stages: stages.map((stage) => ({
      id: stage.id,
      stageOrder: stage.stageOrder,
      name: stage.name,
      decisionRule: stage.decisionRule,
      quorumThreshold: stage.quorumThreshold ?? null,
      requiredPermission: stage.requiredPermission,
      assignees: assignees
        .filter((assignee) => Number(assignee.stageId) === stage.id)
        .map((assignee) => ({
          userId: Number(assignee.userId),
          displayName: assignee.displayName,
          employeeNumber: assignee.employeeNumber,
        })),
    })),
  };
}

async function persistStages(
  manager: EntityManager,
  companyId: number,
  definitionId: number,
  stages: NormalizedStage[],
): Promise<void> {
  const stageRepo = manager.getRepository(PayrollWorkflowStage);
  const assigneeRepo = manager.getRepository(PayrollWorkflowStageAssignee);
  for (const input of stages) {
    const stage = await stageRepo.save(stageRepo.create({
      companyId,
      definitionId,
      stageOrder: input.stageOrder,
      name: input.name,
      decisionRule: input.decisionRule,
      quorumThreshold: input.quorumThreshold,
      requiredPermission: input.requiredPermission,
    }));
    if (input.assigneeUserIds.length > 0) {
      await assigneeRepo.save(input.assigneeUserIds.map((userId) =>
        assigneeRepo.create({
          companyId,
          definitionId,
          stageId: stage.id,
          userId,
        })
      ));
    }
  }
}

async function findDefinitionForCompany(
  manager: EntityManager,
  companyId: number,
  definitionId: number,
  lock = false,
): Promise<PayrollWorkflowDefinition> {
  const definition = await manager.getRepository(PayrollWorkflowDefinition).findOne({
    where: { id: definitionId, companyId },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!definition) {
    throw new PayrollWorkflowError('Payroll workflow definition not found for this company', 404, 'WORKFLOW_NOT_FOUND');
  }
  return definition;
}

function completeConfigurationError(): PayrollWorkflowError {
  return new PayrollWorkflowError(
    'Workflow activation requires at least one ordered stage, and each stage needs enough valid assigned approvers to satisfy its decision rule',
    422,
    'WORKFLOW_CONFIGURATION_INVALID',
  );
}

async function loadRunSnapshot(
  manager: EntityManager,
  companyId: number,
  payrollRunId: number,
): Promise<PayrollRunWorkflowSnapshotView | null> {
  const snapshot = await manager.getRepository(PayrollRunWorkflowSnapshot).findOne({
    where: { companyId, payrollRunId },
  });
  if (!snapshot) return null;
  const stages = await manager.getRepository(PayrollRunWorkflowSnapshotStage).find({
    where: { companyId, payrollRunId },
    order: { stageOrder: 'ASC' },
  });
  const assignees = await manager.getRepository(PayrollRunWorkflowSnapshotAssignee).find({
    where: { companyId, payrollRunId },
    order: { stageOrder: 'ASC', userId: 'ASC' },
  });
  return {
    companyId: snapshot.companyId,
    payrollRunId: snapshot.payrollRunId,
    workflowId: snapshot.workflowId,
    workflowDefinitionId: snapshot.workflowDefinitionId,
    workflowVersion: snapshot.workflowVersion,
    workflowName: snapshot.workflowName,
    workflowDescription: snapshot.workflowDescription ?? null,
    capturedByUserId: snapshot.capturedByUserId,
    capturedAt: snapshot.capturedAt,
    stages: stages.map((stage) => ({
      stageOrder: stage.stageOrder,
      name: stage.name,
      decisionRule: stage.decisionRule,
      quorumThreshold: stage.quorumThreshold ?? null,
      requiredPermission: stage.requiredPermission,
      assignees: assignees
        .filter((assignee) => assignee.stageOrder === stage.stageOrder)
        .map((assignee) => ({
          userId: assignee.userId,
          displayName: assignee.displayName ?? null,
          employeeNumber: assignee.employeeNumber ?? null,
        })),
    })),
  };
}

export async function listPayrollWorkflowDefinitions(
  actorUserId: number,
  companyId: number,
): Promise<PayrollWorkflowDefinitionView[]> {
  assertPositiveId(actorUserId, 'actor user ID');
  assertPositiveId(companyId, 'company ID');
  return withPayrollPopulationLock(companyId, 'READ COMMITTED', async (manager) => {
    await lockActiveCompanyForWorkflow(manager, actorUserId, companyId, 'pessimistic_read');
    const definitions = await manager.getRepository(PayrollWorkflowDefinition).find({
      where: { companyId },
      order: { workflowId: 'ASC', version: 'DESC' },
    });
    const activeCount = definitions.filter(
      (definition) => definition.state === PayrollWorkflowLifecycleState.ACTIVE
    ).length;
    if (activeCount > 1) {
      throw new PayrollWorkflowError(
        'Company has conflicting active payroll workflows; resolve the configuration before continuing',
        409,
        'AMBIGUOUS_ACTIVE_WORKFLOW',
      );
    }
    const views: PayrollWorkflowDefinitionView[] = [];
    for (const definition of definitions) {
      views.push(await loadDefinitionView(manager, definition));
    }
    return views;
  });
}

export async function listPayrollWorkflowAssigneeOptions(
  actorUserId: number,
  companyId: number,
): Promise<Array<{
  userId: number;
  displayName: string | null;
  employeeNumber: string | null;
  permissions: PayrollWorkflowApprovalPermission[];
}>> {
  assertPositiveId(actorUserId, 'actor user ID');
  assertPositiveId(companyId, 'company ID');
  return withPayrollPopulationLock(companyId, 'READ COMMITTED', async (manager) => {
    await lockActiveCompanyForWorkflow(manager, actorUserId, companyId, 'pessimistic_read');
    const grants = await manager.getRepository(PayrollPermissionGrant).find({
      where: {
        companyId,
        permission: In(APPROVAL_PERMISSIONS),
        revokedAt: IsNull(),
      },
      order: { userId: 'ASC' },
    });
    const userIds = [...new Set(grants.map((grant) => grant.userId))];
    if (userIds.length === 0) return [];
    const users = await manager.getRepository(User).find({
      where: { id: In(userIds), companyId, isActive: true },
      order: { name: 'ASC', id: 'ASC' },
      loadEagerRelations: false,
    });
    return users.map((user) => ({
      userId: user.id,
      displayName: user.name ?? null,
      employeeNumber: user.employeeNumber ?? null,
      permissions: [...new Set(
        grants.filter((grant) => grant.userId === user.id)
          .map((grant) => grant.permission as PayrollWorkflowApprovalPermission)
      )],
    }));
  });
}

export async function createPayrollWorkflowDefinition(
  actorUserId: number,
  companyId: number,
  input: PayrollWorkflowDefinitionInput,
): Promise<PayrollWorkflowDefinitionView> {
  assertPositiveId(actorUserId, 'actor user ID');
  assertPositiveId(companyId, 'company ID');
  const normalized = normalizeDefinitionInput(input);
  return withPayrollPopulationLock(companyId, 'READ COMMITTED', async (manager) => {
    await lockActiveCompanyForWorkflow(manager, actorUserId, companyId, 'pessimistic_write');
    await validateAssignees(manager, companyId, normalized.stages);
    const workflow = await manager.getRepository(PayrollWorkflow).save({
      companyId,
      createdByUserId: actorUserId,
    });
    const definition = await manager.getRepository(PayrollWorkflowDefinition).save({
      companyId,
      workflowId: workflow.id,
      version: 1,
      name: normalized.name,
      description: normalized.description,
      state: PayrollWorkflowLifecycleState.DRAFT,
      revision: 1,
      createdByUserId: actorUserId,
      updatedByUserId: actorUserId,
    });
    await persistStages(manager, companyId, definition.id, normalized.stages);
    return loadDefinitionView(manager, definition);
  });
}

export async function createPayrollWorkflowVersion(
  actorUserId: number,
  companyId: number,
  workflowId: number,
): Promise<PayrollWorkflowDefinitionView> {
  assertPositiveId(actorUserId, 'actor user ID');
  assertPositiveId(companyId, 'company ID');
  assertPositiveId(workflowId, 'workflow ID');
  return withPayrollPopulationLock(companyId, 'READ COMMITTED', async (manager) => {
    await lockActiveCompanyForWorkflow(manager, actorUserId, companyId, 'pessimistic_write');
    const workflow = await manager.getRepository(PayrollWorkflow).findOne({
      where: { id: workflowId, companyId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!workflow) {
      throw new PayrollWorkflowError('Payroll workflow identity not found for this company', 404, 'WORKFLOW_NOT_FOUND');
    }
    const definitionRepo = manager.getRepository(PayrollWorkflowDefinition);
    const draft = await definitionRepo.findOne({
      where: { workflowId, companyId, state: PayrollWorkflowLifecycleState.DRAFT },
    });
    if (draft) {
      throw new PayrollWorkflowError('This workflow already has an editable draft version', 409, 'DRAFT_VERSION_EXISTS');
    }
    const latest = await definitionRepo.findOne({
      where: { workflowId, companyId },
      order: { version: 'DESC' },
    });
    if (!latest) {
      throw new PayrollWorkflowError('Workflow identity has no definition version', 409, 'WORKFLOW_VERSION_MISSING');
    }
    const latestView = await loadDefinitionView(manager, latest);
    const nextVersion = latest.version + 1;
    const created = await definitionRepo.save(definitionRepo.create({
      companyId,
      workflowId,
      version: nextVersion,
      name: latest.name,
      description: latest.description ?? null,
      state: PayrollWorkflowLifecycleState.DRAFT,
      revision: 1,
      createdByUserId: actorUserId,
      updatedByUserId: actorUserId,
    }));
    const copiedStages: NormalizedStage[] = latestView.stages.map((stage) => ({
      stageOrder: stage.stageOrder,
      name: stage.name,
      decisionRule: stage.decisionRule,
      quorumThreshold: stage.quorumThreshold,
      requiredPermission: stage.requiredPermission,
      assigneeUserIds: stage.assignees.map((assignee) => assignee.userId),
    }));
    await persistStages(manager, companyId, created.id, copiedStages);
    return loadDefinitionView(manager, created);
  });
}

export async function updatePayrollWorkflowDraft(
  actorUserId: number,
  companyId: number,
  definitionId: number,
  expectedRevision: number,
  input: PayrollWorkflowDefinitionInput,
): Promise<PayrollWorkflowDefinitionView> {
  assertPositiveId(actorUserId, 'actor user ID');
  assertPositiveId(companyId, 'company ID');
  assertPositiveId(definitionId, 'workflow definition ID');
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision <= 0) {
    throw new PayrollWorkflowError('A valid expected draft revision is required', 400, 'INVALID_REVISION');
  }
  const normalized = normalizeDefinitionInput(input);
  return withPayrollPopulationLock(companyId, 'READ COMMITTED', async (manager) => {
    await lockActiveCompanyForWorkflow(manager, actorUserId, companyId, 'pessimistic_write');
    const definition = await findDefinitionForCompany(manager, companyId, definitionId, true);
    if (definition.state !== PayrollWorkflowLifecycleState.DRAFT) {
      throw new PayrollWorkflowError('Only DRAFT workflow versions can be edited; create a new version instead', 409, 'WORKFLOW_VERSION_IMMUTABLE');
    }
    if (definition.revision !== expectedRevision) {
      throw new PayrollWorkflowError('Workflow draft changed; reload it before saving', 409, 'STALE_DRAFT_REVISION');
    }
    await validateAssignees(manager, companyId, normalized.stages);
    const oldStages = await manager.getRepository(PayrollWorkflowStage).find({
      where: { companyId, definitionId },
    });
    if (oldStages.length > 0) {
      await manager.getRepository(PayrollWorkflowStageAssignee).delete({
        companyId,
        definitionId,
      });
      await manager.getRepository(PayrollWorkflowStage).delete({ companyId, definitionId });
    }
    await persistStages(manager, companyId, definitionId, normalized.stages);
    definition.name = normalized.name;
    definition.description = normalized.description;
    definition.updatedByUserId = actorUserId;
    definition.updatedAt = new Date();
    definition.revision += 1;
    await manager.getRepository(PayrollWorkflowDefinition).save(definition);
    return loadDefinitionView(manager, definition);
  });
}

async function validateDefinitionForActivation(
  manager: EntityManager,
  companyId: number,
  definitionId: number,
): Promise<void> {
  const stages = await manager.getRepository(PayrollWorkflowStage).find({
    where: { companyId, definitionId },
    order: { stageOrder: 'ASC' },
  });
  if (stages.length === 0) throw completeConfigurationError();
  for (let index = 0; index < stages.length; index += 1) {
    const stage = stages[index];
    if (stage.stageOrder !== index + 1) throw completeConfigurationError();
    const assignees = await manager.getRepository(PayrollWorkflowStageAssignee).find({
      where: { companyId, definitionId, stageId: stage.id },
    });
    if (assignees.length === 0 ||
        (stage.decisionRule === PayrollWorkflowDecisionRule.QUORUM &&
          (!stage.quorumThreshold || stage.quorumThreshold > assignees.length))) {
      throw completeConfigurationError();
    }
  }
  const normalized: NormalizedStage[] = [];
  for (const stage of stages) {
    const assignees = await manager.getRepository(PayrollWorkflowStageAssignee).find({
      where: { companyId, definitionId, stageId: stage.id },
    });
    normalized.push({
      stageOrder: stage.stageOrder,
      name: stage.name,
      decisionRule: stage.decisionRule,
      quorumThreshold: stage.quorumThreshold ?? null,
      requiredPermission: stage.requiredPermission,
      assigneeUserIds: assignees.map((assignee) => assignee.userId),
    });
  }
  await validateAssignees(manager, companyId, normalized);
}

export async function activatePayrollWorkflowDefinition(
  actorUserId: number,
  companyId: number,
  definitionId: number,
  expectedRevision: number,
): Promise<PayrollWorkflowDefinitionView> {
  assertPositiveId(actorUserId, 'actor user ID');
  assertPositiveId(companyId, 'company ID');
  assertPositiveId(definitionId, 'workflow definition ID');
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision <= 0) {
    throw new PayrollWorkflowError('A valid expected draft revision is required', 400, 'INVALID_REVISION');
  }
  return withPayrollPopulationLock(companyId, 'READ COMMITTED', async (manager) => {
    await lockActiveCompanyForWorkflow(manager, actorUserId, companyId, 'pessimistic_write');
    const definition = await findDefinitionForCompany(manager, companyId, definitionId, true);
    if (definition.state !== PayrollWorkflowLifecycleState.DRAFT) {
      throw new PayrollWorkflowError('Only DRAFT workflow versions can be activated', 409, 'WORKFLOW_NOT_DRAFT');
    }
    if (definition.revision !== expectedRevision) {
      throw new PayrollWorkflowError('Workflow draft changed; reload it before activation', 409, 'STALE_DRAFT_REVISION');
    }
    await validateDefinitionForActivation(manager, companyId, definitionId);

    const activeDefinitions = await manager.getRepository(PayrollWorkflowDefinition).find({
      where: { companyId, state: PayrollWorkflowLifecycleState.ACTIVE },
      lock: { mode: 'pessimistic_write' },
    });
    const conflicting = activeDefinitions.find(
      (active) => active.workflowId !== definition.workflowId
    );
    if (conflicting) {
      throw new PayrollWorkflowError(
        'Another workflow identity is active for this company; archive it before activating this workflow',
        409,
        'ACTIVE_WORKFLOW_EXISTS',
      );
    }
    const now = new Date();
    for (const active of activeDefinitions) {
      active.state = PayrollWorkflowLifecycleState.ARCHIVED;
      active.archivedAt = now;
      active.updatedAt = now;
      active.updatedByUserId = actorUserId;
      await manager.getRepository(PayrollWorkflowDefinition).save(active);
    }
    definition.state = PayrollWorkflowLifecycleState.ACTIVE;
    definition.activatedAt = now;
    definition.updatedAt = now;
    definition.updatedByUserId = actorUserId;
    await manager.getRepository(PayrollWorkflowDefinition).save(definition);
    return loadDefinitionView(manager, definition);
  });
}

export async function archivePayrollWorkflowDefinition(
  actorUserId: number,
  companyId: number,
  definitionId: number,
  expectedRevision: number,
): Promise<PayrollWorkflowDefinitionView> {
  assertPositiveId(actorUserId, 'actor user ID');
  assertPositiveId(companyId, 'company ID');
  assertPositiveId(definitionId, 'workflow definition ID');
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision <= 0) {
    throw new PayrollWorkflowError('A valid expected workflow revision is required', 400, 'INVALID_REVISION');
  }
  return getConnection().transaction(async (manager) => {
    await lockActiveCompanyForWorkflow(manager, actorUserId, companyId, 'pessimistic_write');
    const definition = await findDefinitionForCompany(manager, companyId, definitionId, true);
    if (definition.state === PayrollWorkflowLifecycleState.ARCHIVED) {
      return loadDefinitionView(manager, definition);
    }
    if (definition.revision !== expectedRevision) {
      throw new PayrollWorkflowError('Workflow definition changed; reload it before archiving', 409, 'STALE_DRAFT_REVISION');
    }
    const now = new Date();
    definition.state = PayrollWorkflowLifecycleState.ARCHIVED;
    definition.archivedAt = now;
    definition.updatedAt = now;
    definition.updatedByUserId = actorUserId;
    await manager.getRepository(PayrollWorkflowDefinition).save(definition);
    return loadDefinitionView(manager, definition);
  });
}

export async function captureActivePayrollWorkflowSnapshot(
  manager: EntityManager,
  companyId: number,
  payrollRunId: number,
  capturedByUserId: number,
): Promise<PayrollRunWorkflowSnapshotView> {
  const activeDefinitions = await manager.getRepository(PayrollWorkflowDefinition).find({
    where: { companyId, state: PayrollWorkflowLifecycleState.ACTIVE },
    order: { workflowId: 'ASC', version: 'ASC' },
  });
  if (activeDefinitions.length === 0) {
    throw new PayrollWorkflowError(
      'No active payroll workflow is configured. Create and activate a valid company workflow before initializing payroll.',
      409,
      'NO_ACTIVE_WORKFLOW',
    );
  }
  if (activeDefinitions.length !== 1) {
    throw new PayrollWorkflowError(
      'Multiple active payroll workflows conflict for this company. Resolve the configuration before initializing payroll.',
      409,
      'AMBIGUOUS_ACTIVE_WORKFLOW',
    );
  }
  const definition = activeDefinitions[0];
  const stages = await manager.getRepository(PayrollWorkflowStage).find({
    where: { companyId, definitionId: definition.id },
    order: { stageOrder: 'ASC' },
  });
  if (stages.length === 0) {
    throw new PayrollWorkflowError(
      'The active payroll workflow has no stages. Create and activate a valid workflow version before initializing payroll.',
      409,
      'WORKFLOW_CONFIGURATION_INVALID',
    );
  }
  const assignees = await manager.getRepository(PayrollWorkflowStageAssignee).find({
    where: { companyId, definitionId: definition.id },
    order: { stageId: 'ASC', userId: 'ASC' },
  });
  const userIds = [...new Set(assignees.map((assignee) => assignee.userId))];
  const users = userIds.length === 0
    ? []
    : await manager.getRepository(User).find({
      where: { id: In(userIds), companyId },
      loadEagerRelations: false,
    });
  const userById = new Map(users.map((user) => [user.id, user]));

  const snapshot = await manager.getRepository(PayrollRunWorkflowSnapshot).save({
    companyId,
    payrollRunId,
    workflowId: definition.workflowId,
    workflowDefinitionId: definition.id,
    workflowVersion: definition.version,
    workflowName: definition.name,
    workflowDescription: definition.description ?? null,
    capturedByUserId,
  });
  for (const stage of stages) {
    await manager.getRepository(PayrollRunWorkflowSnapshotStage).save({
      companyId,
      payrollRunId,
      stageOrder: stage.stageOrder,
      name: stage.name,
      decisionRule: stage.decisionRule,
      quorumThreshold: stage.quorumThreshold ?? null,
      requiredPermission: stage.requiredPermission,
    });
  }
  const stageOrderById = new Map(stages.map((stage) => [stage.id, stage.stageOrder]));
  const snapshotAssignees = assignees.map((assignee) => {
    const stageOrder = stageOrderById.get(assignee.stageId);
    if (stageOrder === undefined) {
      throw new PayrollWorkflowError(
        'Active workflow contains an assignee outside its stage configuration',
        409,
        'WORKFLOW_CONFIGURATION_INVALID',
      );
    }
    const user = userById.get(assignee.userId);
    return manager.getRepository(PayrollRunWorkflowSnapshotAssignee).create({
      companyId,
      payrollRunId,
      stageOrder,
      userId: assignee.userId,
      displayName: user?.name ?? null,
      employeeNumber: user?.employeeNumber ?? null,
    });
  });
  if (snapshotAssignees.length > 0) {
    await manager.getRepository(PayrollRunWorkflowSnapshotAssignee).save(snapshotAssignees);
  }
  return loadRunSnapshot(manager, companyId, snapshot.payrollRunId)
    .then((result) => {
      if (!result) throw new Error('Payroll workflow snapshot disappeared during run initialization');
      return result;
    });
}

export async function loadPayrollRunWorkflowSnapshot(
  manager: EntityManager,
  companyId: number,
  payrollRunId: number,
): Promise<PayrollRunWorkflowSnapshotView | null> {
  return loadRunSnapshot(manager, companyId, payrollRunId);
}

export async function getPayrollRunWorkflowSnapshot(
  actorUserId: number,
  payrollRunId: number,
): Promise<PayrollRunWorkflowSnapshotView> {
  assertPositiveId(actorUserId, 'actor user ID');
  assertPositiveId(payrollRunId, 'payroll run ID');
  return getConnection().transaction(async (manager) => {
    const run = await manager.getRepository(PayrollRun).findOne({
      where: { id: payrollRunId },
    });
    if (!run) {
      throw new PayrollWorkflowError('Payroll run not found', 404, 'PAYROLL_RUN_NOT_FOUND');
    }
    await requirePayrollPermission(
      manager,
      actorUserId,
      run.companyId,
      PayrollPermission.VIEW_PAYROLL,
    );
    const snapshot = await loadRunSnapshot(manager, run.companyId, payrollRunId);
    if (!snapshot) {
      throw new PayrollWorkflowError(
        'This historical payroll run has no workflow snapshot',
        404,
        'WORKFLOW_SNAPSHOT_NOT_FOUND',
      );
    }
    return snapshot;
  });
}
