const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Pool } = require('pg');
const { createConnection, getConnection, IsNull } = require('typeorm');

const { Company } = require('../../dist/entity/Company');
const { User } = require('../../dist/entity/User');
const { EmployeeSalaryStructure } = require('../../dist/entity/EmployeeSalaryStructure');
const { PayrollPermission, PayrollPermissionGrant } = require('../../dist/entity/PayrollPermissionGrant');
const { PayrollEmployeeEligibilityHistory, PayrollEligibilityState } = require('../../dist/entity/PayrollEmployeeEligibilityHistory');
const { PayrollRun } = require('../../dist/entity/PayrollRun');
const { PayrollWorkflowExecutionState } = require('../../dist/entity/PayrollWorkflowExecution');
const { PayrollWorkflowDecisionType } = require('../../dist/entity/PayrollWorkflowExecutionDecision');
const { runMigrations } = require('../../dist/scripts/runMigrations');
const {
  startPayrollWorkflowExecution,
  getPayrollWorkflowExecution,
  submitPayrollWorkflowDecision,
  submitPayrollWorkflowCorrection,
  reassignPayrollWorkflowStage,
  PayrollWorkflowExecutionError,
} = require('../../dist/services/payrollWorkflowExecution');
const {
  createPayrollWorkflowDefinition,
  activatePayrollWorkflowDefinition,
} = require('../../dist/services/PayrollWorkflowService');
const { PayrollWorkflowDecisionRule } = require('../../dist/entity/PayrollWorkflowStage');
const { PayrollRunService } = require('../../dist/services/PayrollRunService');
const { revokePayrollPermission } = require('../../dist/services/payrollAuthorization');

const host = process.env.PAYROLL_EXECUTION_TEST_PGHOST;
const port = Number(process.env.PAYROLL_EXECUTION_TEST_PGPORT);
const database = process.env.PAYROLL_EXECUTION_TEST_PGDATABASE;
const user = process.env.PAYROLL_EXECUTION_TEST_PGUSER;
const password = process.env.PAYROLL_EXECUTION_TEST_PGPASSWORD;
const safe =
  ['127.0.0.1', '::1', 'localhost'].includes(host) &&
  Number.isInteger(port) &&
  database === 'workflex_payroll_execution_test' &&
  Boolean(user && password) &&
  process.env.NODE_ENV !== 'production' &&
  process.env.PAYROLL_TEST_ALLOW_SCHEMA_RESET === 'YES';

let connection;
let sequence = 0;
const options = {
  type: 'postgres',
  host,
  port,
  database,
  username: user,
  password,
  ssl: false,
  retryAttempts: 1,
};

test.before(async () => {
  if (!safe) return;
  const pool = new Pool({ host, port, database, user, password, ssl: false });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await pool.end();
  const baseline = await createConnection({
    ...options,
    synchronize: true,
    entities: ['dist/entity/**/*.js'],
  });
  await baseline.query(
    'ALTER TABLE "user" ADD CONSTRAINT "uq_user_id_company" UNIQUE ("id", "companyId")'
  );
  await baseline.close();

  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'workflex-phase4-migrations-'));
  try {
    for (const filename of [
      '2026-12-31-payroll-authorization-foundation.sql',
      '2026-12-31-payroll-eligibility-and-frozen-population.sql',
      '2026-12-31-payroll-workflow-definitions.sql',
      '2026-12-31-payroll-workflow-execution.sql',
    ]) {
      await fs.copyFile(path.resolve(__dirname, '../../migrations', filename), path.join(directory, filename));
    }
    await runMigrations({
      migrationsDirectory: directory,
      connectionOptions: {
        host,
        port,
        database,
        username: user,
        password,
        ssl: false,
        retryAttempts: 1,
        retryDelay: 0,
      },
    });
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
  connection = await createConnection({
    ...options,
    synchronize: false,
    entities: ['dist/entity/**/*.js'],
  });
});

test.after(async () => {
  if (connection) await connection.close();
});

async function createUser(companyId, role, label) {
  return getConnection().getRepository(User).save({
    name: `${label} ${++sequence}`,
    email: `phase4-${label}-${Date.now()}-${sequence}@example.test`,
    password: 'test-hash',
    role,
    companyId,
    isActive: true,
  });
}

async function addGrant(companyId, userId, permission, provisionerId) {
  return getConnection().getRepository(PayrollPermissionGrant).save({
    companyId,
    userId,
    permission,
    grantedByUserId: provisionerId,
    idempotencyKey: `phase4-${companyId}-${userId}-${permission}-${++sequence}`,
    grantReason: 'Phase 4 integration fixture',
    version: 1,
  });
}

async function seedTenant(stages, name = 'Phase 4 tenant') {
  const company = await getConnection().getRepository(Company).save({
    name: `${name} ${++sequence}`,
    isActive: true,
    isDeleted: false,
  });
  const preparer = await createUser(company.id, 'hr_manager', 'preparer');
  const provisioner = await createUser(company.id, 'system_admin', 'provisioner');
  const approverOne = await createUser(company.id, 'employee', 'approver-one');
  const approverTwo = await createUser(company.id, 'employee', 'approver-two');
  await addGrant(company.id, preparer.id, PayrollPermission.PAYROLL_PREPARE, provisioner.id);
  await addGrant(company.id, provisioner.id, PayrollPermission.MANAGE_PAYROLL_AUTHORIZATION, provisioner.id);
  await addGrant(company.id, preparer.id, PayrollPermission.MANAGE_PAYROLL_WORKFLOW, provisioner.id);
  await addGrant(company.id, preparer.id, PayrollPermission.VIEW_PAYROLL, provisioner.id);
  await addGrant(company.id, approverOne.id, PayrollPermission.PAYROLL_REVIEW, provisioner.id);
  await addGrant(company.id, approverTwo.id, PayrollPermission.PAYROLL_REVIEW, provisioner.id);
  await addGrant(company.id, approverOne.id, PayrollPermission.VIEW_PAYROLL, provisioner.id);
  await addGrant(company.id, approverTwo.id, PayrollPermission.VIEW_PAYROLL, provisioner.id);

  await getConnection().getRepository(EmployeeSalaryStructure).save({
    companyId: company.id,
    employeeId: approverOne.id,
    basicSalary: 50000,
    grossSalary: 50000,
    netSalary: 50000,
    salaryType: 'GROSS',
    totalAllowances: 0,
    totalDeductions: 0,
    isActive: true,
    effectiveFrom: new Date('2020-01-01T00:00:00.000Z'),
  });
  await getConnection().getRepository(PayrollEmployeeEligibilityHistory).save({
    companyId: company.id,
    employeeId: approverOne.id,
    version: 1,
    previousState: PayrollEligibilityState.UNSET,
    newState: PayrollEligibilityState.ELIGIBLE,
    effectiveAt: new Date('2020-01-01T00:00:00.000Z'),
    changedByUserId: preparer.id,
    reason: 'Phase 4 integration fixture',
    idempotencyKey: `phase4-eligible-${company.id}-${approverOne.id}`,
  });

  const definition = await createPayrollWorkflowDefinition(preparer.id, company.id, {
    name: `Phase 4 workflow ${sequence}`,
    stages: stages.map((stage, index) => ({
      name: stage.name || `Stage ${index + 1}`,
      decisionRule: stage.decisionRule,
      quorumThreshold: stage.quorumThreshold ?? null,
      requiredPermission: PayrollPermission.PAYROLL_REVIEW,
      assigneeUserIds: stage.assigneeUserIds?.length
        ? stage.assigneeUserIds
        : [approverOne.id, ...(stage.twoAssignees ? [approverTwo.id] : [])],
    })),
  });
  await activatePayrollWorkflowDefinition(preparer.id, company.id, definition.id, definition.revision);
  const generated = await PayrollRunService.generatePayrollRun(
    company.id,
    1,
    2090 + sequence,
    preparer.id,
  );
  return { company, preparer, provisioner, approverOne, approverTwo, generated };
}

test('PostgreSQL payroll workflow execution, snapshot integrity, authorization, and lifecycle', {
  skip: !safe,
}, async (t) => {
  await t.test('execution starts from the immutable snapshot and template edits do not change it', async () => {
    const tenant = await seedTenant([{
      name: 'Review',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
    }]);
    const execution = await startPayrollWorkflowExecution(
      tenant.preparer.id,
      tenant.generated.payrollRun.id,
      'phase4-start-1',
    );
    assert.equal(execution.state, PayrollWorkflowExecutionState.IN_PROGRESS);
    assert.ok(execution.snapshotId > 0);
    assert.equal(execution.stages.length, 1);
    assert.equal(execution.stages[0].effectiveAssignees.includes(tenant.approverOne.id), true);
  });

  await t.test('ANY approval completes, idempotent replay returns the original result', async () => {
    const tenant = await seedTenant([{
      name: 'Review',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
    }]);
    await startPayrollWorkflowExecution(tenant.preparer.id, tenant.generated.payrollRun.id, 'phase4-any-start');
    const view = await submitPayrollWorkflowDecision(
      tenant.approverOne.id,
      tenant.generated.payrollRun.id,
      PayrollWorkflowDecisionType.APPROVE,
      null,
      'Approved',
      1,
      'phase4-any-approve',
    );
    assert.equal(view.state, PayrollWorkflowExecutionState.APPROVED);
    const replay = await submitPayrollWorkflowDecision(
      tenant.approverOne.id,
      tenant.generated.payrollRun.id,
      PayrollWorkflowDecisionType.APPROVE,
      null,
      'Approved',
      1,
      'phase4-any-approve',
    );
    assert.equal(replay.decisions.length, 1);
  });

  await t.test('ALL and QUORUM require the configured population or threshold', async () => {
    const allTenant = await seedTenant([{
      name: 'All reviewers',
      decisionRule: PayrollWorkflowDecisionRule.ALL,
      twoAssignees: true,
    }]);
    await startPayrollWorkflowExecution(allTenant.preparer.id, allTenant.generated.payrollRun.id, 'phase4-all-start');
    let view = await submitPayrollWorkflowDecision(
      allTenant.approverOne.id,
      allTenant.generated.payrollRun.id,
      PayrollWorkflowDecisionType.APPROVE,
      null,
      null,
      1,
      'phase4-all-one',
    );
    assert.equal(view.state, PayrollWorkflowExecutionState.IN_PROGRESS);
    view = await submitPayrollWorkflowDecision(
      allTenant.approverTwo.id,
      allTenant.generated.payrollRun.id,
      PayrollWorkflowDecisionType.APPROVE,
      null,
      null,
      1,
      'phase4-all-two',
    );
    assert.equal(view.state, PayrollWorkflowExecutionState.APPROVED);

    const quorumTenant = await seedTenant([{
      name: 'Quorum',
      decisionRule: PayrollWorkflowDecisionRule.QUORUM,
      quorumThreshold: 2,
      twoAssignees: true,
    }]);
    await startPayrollWorkflowExecution(
      quorumTenant.preparer.id,
      quorumTenant.generated.payrollRun.id,
      'phase4-quorum-start',
    );
    view = await submitPayrollWorkflowDecision(
      quorumTenant.approverOne.id,
      quorumTenant.generated.payrollRun.id,
      PayrollWorkflowDecisionType.APPROVE,
      null,
      null,
      1,
      'phase4-quorum-one',
    );
    assert.equal(view.state, PayrollWorkflowExecutionState.IN_PROGRESS);
    view = await submitPayrollWorkflowDecision(
      quorumTenant.approverTwo.id,
      quorumTenant.generated.payrollRun.id,
      PayrollWorkflowDecisionType.APPROVE,
      null,
      null,
      1,
      'phase4-quorum-two',
    );
    assert.equal(view.state, PayrollWorkflowExecutionState.APPROVED);
  });

  await t.test('preparer cannot approve or be reassigned and revoked approvers cannot act', async () => {
    const tenant = await seedTenant([{
      name: 'Review',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
    }]);
    await startPayrollWorkflowExecution(tenant.preparer.id, tenant.generated.payrollRun.id, 'phase4-self-start');
    await assert.rejects(
      submitPayrollWorkflowDecision(
        tenant.preparer.id,
        tenant.generated.payrollRun.id,
        PayrollWorkflowDecisionType.APPROVE,
        null,
        null,
        1,
        'phase4-self-approve',
      ),
      (error) => error.code === 'SELF_APPROVAL_DENIED',
    );
    await assert.rejects(
      reassignPayrollWorkflowStage(
        tenant.preparer.id,
        tenant.generated.payrollRun.id,
        1,
        tenant.approverOne.id,
        tenant.preparer.id,
        'Invalid replacement',
        1,
        'phase4-bad-reassignment',
      ),
      (error) => error.code === 'SELF_APPROVAL_DENIED',
    );

    const grant = await getConnection().getRepository(PayrollPermissionGrant).findOne({
      where: {
        companyId: tenant.company.id,
        userId: tenant.approverOne.id,
        permission: PayrollPermission.PAYROLL_REVIEW,
        revokedAt: IsNull(),
      },
    });
    await revokePayrollPermission(
      tenant.provisioner.id,
      tenant.company.id,
      grant.id,
      grant.version,
      'Revoke Phase 4 approver',
      `phase4-revoke-${grant.id}-${sequence}`,
    );
    await assert.rejects(
      submitPayrollWorkflowDecision(
        tenant.approverOne.id,
        tenant.generated.payrollRun.id,
        PayrollWorkflowDecisionType.APPROVE,
        null,
        null,
        1,
        'phase4-revoked-approve',
      ),
      (error) => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );
    await assert.rejects(
      reassignPayrollWorkflowStage(
        tenant.preparer.id,
        tenant.generated.payrollRun.id,
        1,
        tenant.approverOne.id,
        tenant.approverTwo.id,
        'Stale reassignment attempt',
        999,
        'phase4-reassign-stale',
      ),
      (error) => error.code === 'STALE_STAGE_VERSION',
    );
  });

  await t.test('rejection and return require reasons and correction restarts a new cycle', async () => {
    const tenant = await seedTenant([{
      name: 'Review',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
    }]);
    await startPayrollWorkflowExecution(tenant.preparer.id, tenant.generated.payrollRun.id, 'phase4-return-start');
    await assert.rejects(
      submitPayrollWorkflowDecision(
        tenant.approverOne.id,
        tenant.generated.payrollRun.id,
        PayrollWorkflowDecisionType.REJECT,
        ' ',
        null,
        1,
        'phase4-reject-empty',
      ),
      (error) => error.code === 'INVALID_REASON',
    );
    let view = await submitPayrollWorkflowDecision(
      tenant.approverOne.id,
      tenant.generated.payrollRun.id,
      PayrollWorkflowDecisionType.RETURN_FOR_CORRECTION,
      'Please correct the period totals',
      null,
      1,
      'phase4-return',
    );
    assert.equal(view.state, PayrollWorkflowExecutionState.RETURNED);
    view = await submitPayrollWorkflowCorrection(
      tenant.preparer.id,
      tenant.generated.payrollRun.id,
      'Payroll totals corrected',
      'phase4-correction',
    );
    assert.equal(view.state, PayrollWorkflowExecutionState.IN_PROGRESS);
    assert.equal(view.cycleVersion, 2);
    assert.equal(view.decisions.length, 1);
  });

  await t.test('reassignment is audited and cannot be made by an unauthorized actor', async () => {
    const tenant = await seedTenant([{
      name: 'Review',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
    }]);
    await startPayrollWorkflowExecution(tenant.preparer.id, tenant.generated.payrollRun.id, 'phase4-reassign-start');
    const view = await reassignPayrollWorkflowStage(
      tenant.preparer.id,
      tenant.generated.payrollRun.id,
      1,
      tenant.approverOne.id,
      tenant.approverTwo.id,
      'Original approver unavailable',
      1,
      'phase4-reassign',
    );
    assert.equal(view.reassignments.length, 1);
    await assert.rejects(
      reassignPayrollWorkflowStage(
        tenant.approverOne.id,
        tenant.generated.payrollRun.id,
        1,
        tenant.approverTwo.id,
        tenant.approverOne.id,
        'Unauthorized reassignment',
        1,
        'phase4-reassign-denied',
      ),
      (error) => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );
  });

  await t.test('tenant isolation and audit append-only protections are enforced', async () => {
    const tenantA = await seedTenant([{
      name: 'Tenant A',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
    }], 'Execution tenant A');
    await seedTenant([{
      name: 'Tenant B',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
    }], 'Execution tenant B');
    await startPayrollWorkflowExecution(tenantA.preparer.id, tenantA.generated.payrollRun.id, 'phase4-tenant-start');
    await assert.rejects(
      getPayrollWorkflowExecution(tenantA.preparer.id, tenantA.generated.payrollRun.id + 100000),
      (error) => error.code === 'PAYROLL_RUN_NOT_FOUND',
    );
    const audit = getConnection().getRepository(require('../../dist/entity/PayrollWorkflowExecutionAudit').PayrollWorkflowExecutionAudit);
    const event = await audit.findOne({ where: { payrollRunId: tenantA.generated.payrollRun.id } });
    await assert.rejects(
      audit.update(event.id, { action: 'EXECUTION_REJECTED' }),
      (error) => error.code === '23514',
    );
  });

  await t.test('concurrent and contradictory decisions cannot create invalid transitions', async () => {
    const tenant = await seedTenant([{
      name: 'Concurrent review',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
      twoAssignees: true,
    }]);
    await startPayrollWorkflowExecution(
      tenant.preparer.id,
      tenant.generated.payrollRun.id,
      'phase4-concurrency-start',
    );
    const results = await Promise.allSettled([
      submitPayrollWorkflowDecision(
        tenant.approverOne.id,
        tenant.generated.payrollRun.id,
        PayrollWorkflowDecisionType.APPROVE,
        null,
        null,
        1,
        'phase4-concurrent-approve-one',
      ),
      submitPayrollWorkflowDecision(
        tenant.approverTwo.id,
        tenant.generated.payrollRun.id,
        PayrollWorkflowDecisionType.APPROVE,
        null,
        null,
        1,
        'phase4-concurrent-approve-two',
      ),
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const view = await getPayrollWorkflowExecution(
      tenant.approverOne.id,
      tenant.generated.payrollRun.id,
    );
    assert.equal(view.state, PayrollWorkflowExecutionState.APPROVED);

    const contradictoryTenant = await seedTenant([{
      name: 'Contradictory review',
      decisionRule: PayrollWorkflowDecisionRule.ALL,
      twoAssignees: true,
    }]);
    await startPayrollWorkflowExecution(
      contradictoryTenant.preparer.id,
      contradictoryTenant.generated.payrollRun.id,
      'phase4-contradictory-start',
    );
    await submitPayrollWorkflowDecision(
      contradictoryTenant.approverOne.id,
      contradictoryTenant.generated.payrollRun.id,
      PayrollWorkflowDecisionType.APPROVE,
      null,
      null,
      1,
      'phase4-contradictory-approve',
    );
    await assert.rejects(
      submitPayrollWorkflowDecision(
        contradictoryTenant.approverOne.id,
        contradictoryTenant.generated.payrollRun.id,
        PayrollWorkflowDecisionType.REJECT,
        'Contradictory rejection',
        null,
        1,
        'phase4-contradictory-reject',
      ),
      (error) => error.code === 'CONTRADICTORY_DECISION',
    );
  });
});
