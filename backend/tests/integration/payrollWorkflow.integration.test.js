const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Pool } = require('pg');
const { createConnection, getConnection, In, IsNull } = require('typeorm');

const { Company } = require('../../dist/entity/Company');
const { User } = require('../../dist/entity/User');
const { EmployeeSalaryStructure } = require('../../dist/entity/EmployeeSalaryStructure');
const { PayrollEmployeeEligibilityHistory, PayrollEligibilityState } = require('../../dist/entity/PayrollEmployeeEligibilityHistory');
const { PayrollPermissionGrant, PayrollPermission } = require('../../dist/entity/PayrollPermissionGrant');
const { PayrollRun } = require('../../dist/entity/PayrollRun');
const { PayrollRunEmployeePopulation } = require('../../dist/entity/PayrollRunEmployeePopulation');
const { PayrollRunWorkflowSnapshot } = require('../../dist/entity/PayrollRunWorkflowSnapshot');
const { PayrollRunWorkflowSnapshotStage } = require('../../dist/entity/PayrollRunWorkflowSnapshotStage');
const { PayrollWorkflowAuditEvent } = require('../../dist/entity/PayrollWorkflowAuditEvent');
const { PayrollWorkflowDefinition, PayrollWorkflowLifecycleState } = require('../../dist/entity/PayrollWorkflowDefinition');
const { PayrollWorkflowStage, PayrollWorkflowDecisionRule } = require('../../dist/entity/PayrollWorkflowStage');
const { PayrollWorkflowStageAssignee } = require('../../dist/entity/PayrollWorkflowStageAssignee');
const { runMigrations } = require('../../dist/scripts/runMigrations');
const {
  activatePayrollWorkflowDefinition,
  archivePayrollWorkflowDefinition,
  createPayrollWorkflowDefinition,
  createPayrollWorkflowVersion,
  getPayrollRunWorkflowSnapshot,
  listPayrollWorkflowDefinitions,
  PayrollWorkflowError,
  updatePayrollWorkflowDraft,
} = require('../../dist/services/PayrollWorkflowService');
const {
  grantPayrollPermission,
  revokePayrollPermission,
} = require('../../dist/services/payrollAuthorization');
const { PayrollRunService } = require('../../dist/services/PayrollRunService');

const host = process.env.PAYROLL_WORKFLOW_TEST_PGHOST;
const port = Number(process.env.PAYROLL_WORKFLOW_TEST_PGPORT);
const database = process.env.PAYROLL_WORKFLOW_TEST_PGDATABASE;
const user = process.env.PAYROLL_WORKFLOW_TEST_PGUSER;
const password = process.env.PAYROLL_WORKFLOW_TEST_PGPASSWORD;
const safeDatabaseConfigured =
  ['127.0.0.1', '::1', 'localhost'].includes(host) &&
  Number.isInteger(port) &&
  /^workflex_payroll_workflow_test$/.test(database || '') &&
  Boolean(user && password) &&
  process.env.NODE_ENV !== 'production' &&
  process.env.PAYROLL_TEST_ALLOW_SCHEMA_RESET === 'YES';

let connection;
let sequence = 0;

const connectionOptions = {
  type: 'postgres',
  host,
  port,
  database,
  username: user,
  password,
  ssl: false,
  retryAttempts: 1,
  retryDelay: 0,
};

async function applyMigrationFiles(filenames) {
  const migrationsDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'workflex-payroll-workflow-migrations-')
  );
  try {
    for (const filename of filenames) {
      await fs.copyFile(
        path.resolve(__dirname, '../../migrations', filename),
        path.join(migrationsDirectory, filename)
      );
    }
    await runMigrations({
      migrationsDirectory,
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
    await fs.rm(migrationsDirectory, { recursive: true, force: true });
  }
}

test.before(async () => {
  if (!safeDatabaseConfigured) return;
  const resetPool = new Pool({ host, port, database, user, password, ssl: false });
  try {
    await resetPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  } finally {
    await resetPool.end();
  }
  const baseline = await createConnection({
    ...connectionOptions,
    synchronize: true,
    dropSchema: false,
    entities: ['dist/entity/**/*.js'],
  });
  await baseline.query(
    'ALTER TABLE "user" ADD CONSTRAINT "uq_user_id_company" UNIQUE ("id", "companyId")'
  );
  await baseline.close();

  await applyMigrationFiles([
    '2026-12-31-payroll-authorization-foundation.sql',
    '2026-12-31-payroll-eligibility-and-frozen-population.sql',
    '2026-12-31-payroll-workflow-definitions.sql',
  ]);
  connection = await createConnection({
    ...connectionOptions,
    synchronize: false,
    entities: ['dist/entity/**/*.js'],
  });
});

test.after(async () => {
  if (connection) await connection.close();
});

async function createTenant(name) {
  const company = await getConnection().getRepository(Company).save({
    name: `${name} ${++sequence}`,
    isActive: true,
    isDeleted: false,
  });
  const manager = await createUser(company.id, 'hr_manager', `${name}-manager`);
  const provisioner = await createUser(company.id, 'hr_manager', `${name}-provisioner`);
  const reviewerOne = await createUser(company.id, 'employee', `${name}-reviewer-one`);
  const reviewerTwo = await createUser(company.id, 'employee', `${name}-reviewer-two`);

  await seedDirectGrant(company.id, provisioner.id, PayrollPermission.MANAGE_PAYROLL_AUTHORIZATION);
  for (const permission of [
    PayrollPermission.MANAGE_PAYROLL_WORKFLOW,
    PayrollPermission.VIEW_PAYROLL,
  ]) {
    await grantPayrollPermission(
      provisioner.id,
      company.id,
      manager.id,
      permission,
      'Workflow integration test setup',
      `${sequence}-${manager.id}-${permission}`,
    );
  }
  await grantPayrollPermission(
    provisioner.id,
    company.id,
    reviewerOne.id,
    PayrollPermission.PAYROLL_REVIEW,
    'Workflow integration test setup',
    `${sequence}-${reviewerOne.id}-review`,
  );
  await grantPayrollPermission(
    provisioner.id,
    company.id,
    reviewerTwo.id,
    PayrollPermission.PAYROLL_REVIEW,
    'Workflow integration test setup',
    `${sequence}-${reviewerTwo.id}-review`,
  );
  await grantPayrollPermission(
    provisioner.id,
    company.id,
    reviewerTwo.id,
    PayrollPermission.PAYROLL_FINANCIAL_APPROVAL,
    'Workflow integration test setup',
    `${sequence}-${reviewerTwo.id}-financial-approval`,
  );
  return { company, manager, provisioner, reviewerOne, reviewerTwo };
}

async function createUser(companyId, role, label) {
  return getConnection().getRepository(User).save({
    name: `${label} ${sequence}`,
    email: `workflow-${label}-${Date.now()}-${sequence}@example.test`,
    password: 'workflow-test-hash',
    role,
    companyId,
    isActive: true,
    isTemporaryPassword: false,
    requirePasswordChange: false,
    forcePasswordChange: false,
  });
}

async function seedDirectGrant(companyId, userId, permission) {
  const grantRepo = getConnection().getRepository(PayrollPermissionGrant);
  const existing = await grantRepo.findOne({
    where: { companyId, userId, permission, revokedAt: IsNull() },
  });
  if (existing) return existing;
  return grantRepo.save(grantRepo.create({
    companyId,
    userId,
    permission,
    grantedByUserId: userId,
    idempotencyKey: `workflow-test-${companyId}-${userId}-${permission}`,
    grantReason: 'Workflow integration test setup',
    version: 1,
  }));
}

function stage(name, decisionRule, assigneeUserIds, quorumThreshold = null, requiredPermission = PayrollPermission.PAYROLL_REVIEW) {
  return { name, decisionRule, assigneeUserIds, quorumThreshold, requiredPermission };
}

async function createAndActivate(tenant, name, stages) {
  const definition = await createPayrollWorkflowDefinition(
    tenant.manager.id,
    tenant.company.id,
    { name, description: `${name} configuration`, stages },
  );
  return activatePayrollWorkflowDefinition(
    tenant.manager.id,
    tenant.company.id,
    definition.id,
    definition.revision,
  );
}

async function seedEligiblePayrollEmployee(company, actor, employee = actor) {
  await getConnection().getRepository(EmployeeSalaryStructure).save({
    companyId: company.id,
    employeeId: employee.id,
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
    employeeId: employee.id,
    version: 1,
    previousState: PayrollEligibilityState.UNSET,
    newState: PayrollEligibilityState.ELIGIBLE,
    effectiveAt: new Date('2020-01-01T00:00:00.000Z'),
    changedByUserId: actor.id,
    reason: 'Payroll workflow integration fixture',
    idempotencyKey: `workflow-eligibility-${company.id}-${employee.id}`,
  });
}

test('PostgreSQL payroll workflow definitions, authorization, versioning, and frozen snapshots', {
  skip: !safeDatabaseConfigured,
}, async (t) => {
  await t.test('company isolation and explicit active membership are enforced', async () => {
    const tenantA = await createTenant('Workflow tenant A');
    const tenantB = await createTenant('Workflow tenant B');
    const active = await createAndActivate(tenantA, 'Tenant A payroll', [
      stage('Review', PayrollWorkflowDecisionRule.ANY, [tenantA.reviewerOne.id]),
    ]);

    assert.equal((await listPayrollWorkflowDefinitions(
      tenantB.manager.id,
      tenantB.company.id,
    )).length, 0);
    await assert.rejects(
      updatePayrollWorkflowDraft(
        tenantA.manager.id,
        tenantB.company.id,
        active.id,
        active.revision,
        { name: 'Cross-company edit', stages: [] },
      ),
      (error) => error.code === 'COMPANY_MEMBERSHIP_REQUIRED',
    );
    const identityInsert = await getConnection().query(
      'INSERT INTO "payroll_workflow" ("companyId", "createdByUserId") VALUES ($1, $2) RETURNING "id"',
      [tenantA.company.id, tenantA.manager.id],
    );
    await assert.rejects(
      getConnection().query(
        `INSERT INTO "payroll_workflow_definition"
          ("companyId", "workflowId", "version", "name", "state", "createdByUserId", "updatedByUserId", "activatedAt")
         VALUES ($1, $2, 1, 'Direct active insert', 'ACTIVE', $3, $3, now())`,
        [tenantA.company.id, identityInsert[0].id, tenantA.manager.id],
      ),
      (error) => error.code === '23514',
    );
    await assert.rejects(
      getConnection().query(
        'INSERT INTO "payroll_workflow" ("companyId", "createdByUserId") VALUES ($1, $2)',
        [tenantA.company.id, tenantB.manager.id],
      ),
      (error) => error.code === '23503',
    );

    const duplicate = await getConnection().getRepository(PayrollWorkflowStageAssignee)
      .createQueryBuilder()
      .insert()
      .values({
        companyId: tenantA.company.id,
        definitionId: active.id,
        stageId: active.stages[0].id,
        userId: tenantB.reviewerOne.id,
      })
      .execute()
      .then(() => null, (error) => error);
    assert.equal(duplicate.code, '23514');
    assert.equal((await listPayrollWorkflowDefinitions(
      tenantA.manager.id,
      tenantA.company.id,
    )).length, 1);
  });

  await t.test('drafts support editing and all three decision rules', async () => {
    const tenant = await createTenant('Workflow rule tenant');
    const inputStages = [
      stage('Any reviewer', PayrollWorkflowDecisionRule.ANY, [tenant.reviewerOne.id]),
      stage('Every approver', PayrollWorkflowDecisionRule.ALL, [
        tenant.reviewerOne.id,
        tenant.reviewerTwo.id,
      ]),
      stage('Two-person quorum', PayrollWorkflowDecisionRule.QUORUM, [
        tenant.reviewerOne.id,
        tenant.reviewerTwo.id,
      ], 2),
    ];
    const draft = await createPayrollWorkflowDefinition(tenant.manager.id, tenant.company.id, {
      name: 'Initial workflow',
      stages: inputStages,
    });
    assert.equal(draft.state, 'DRAFT');
    assert.equal(draft.version, 1);
    assert.equal(draft.revision, 1);
    assert.deepEqual(draft.stages.map((item) => item.decisionRule), ['ANY', 'ALL', 'QUORUM']);
    assert.deepEqual(draft.stages.map((item) => item.stageOrder), [1, 2, 3]);

    const updated = await updatePayrollWorkflowDraft(
      tenant.manager.id,
      tenant.company.id,
      draft.id,
      draft.revision,
      { name: 'Reviewed workflow', description: 'Updated draft', stages: inputStages },
    );
    assert.equal(updated.name, 'Reviewed workflow');
    assert.equal(updated.revision, 2);
    assert.equal(updated.updatedByUserId, tenant.manager.id);
    const activated = await activatePayrollWorkflowDefinition(
      tenant.manager.id,
      tenant.company.id,
      updated.id,
      updated.revision,
    );
    assert.equal(activated.state, 'ACTIVE');
    assert.ok(activated.activatedAt);
  });

  await t.test('empty configuration, duplicate assignees, and impossible quorum are rejected', async () => {
    const tenant = await createTenant('Workflow validation tenant');
    const blank = await createPayrollWorkflowDefinition(tenant.manager.id, tenant.company.id, {
      name: 'Incomplete draft',
      stages: [],
    });
    await assert.rejects(
      activatePayrollWorkflowDefinition(tenant.manager.id, tenant.company.id, blank.id, blank.revision),
      (error) => error instanceof PayrollWorkflowError &&
        error.code === 'WORKFLOW_CONFIGURATION_INVALID',
    );
    await assert.rejects(
      createPayrollWorkflowDefinition(tenant.manager.id, tenant.company.id, {
        name: 'Duplicate assignee draft',
        stages: [stage('Review', PayrollWorkflowDecisionRule.ANY, [
          tenant.reviewerOne.id,
          tenant.reviewerOne.id,
        ])],
      }),
      (error) => error.code === 'DUPLICATE_ASSIGNEE',
    );
    await assert.rejects(
      createPayrollWorkflowDefinition(tenant.manager.id, tenant.company.id, {
        name: 'Impossible quorum draft',
        stages: [stage('Quorum', PayrollWorkflowDecisionRule.QUORUM, [
          tenant.reviewerOne.id,
        ], 2)],
      }),
      (error) => error.code === 'IMPOSSIBLE_QUORUM',
    );

    const valid = await updatePayrollWorkflowDraft(
      tenant.manager.id,
      tenant.company.id,
      blank.id,
      blank.revision,
      {
        name: 'Completed draft',
        stages: [stage('Review', PayrollWorkflowDecisionRule.ANY, [tenant.reviewerOne.id])],
      },
    );
    assert.equal((await activatePayrollWorkflowDefinition(
      tenant.manager.id,
      tenant.company.id,
      valid.id,
      valid.revision,
    )).state, 'ACTIVE');
  });

  await t.test('inactive, cross-company, and ungranted users cannot be configured as assignees', async () => {
    const tenant = await createTenant('Workflow assignee tenant');
    const foreign = await createTenant('Foreign workflow assignee tenant');
    const unauthorized = await createUser(tenant.company.id, 'employee', 'unauthorized');
    const inactive = await createUser(tenant.company.id, 'employee', 'inactive');
    await grantPayrollPermission(
      tenant.provisioner.id,
      tenant.company.id,
      inactive.id,
      PayrollPermission.PAYROLL_REVIEW,
      'Test grant before inactivation',
      `inactive-assignee-${inactive.id}`,
    );
    inactive.isActive = false;
    await getConnection().getRepository(User).save(inactive);

    for (const [candidate, expectedCode] of [
      [foreign.reviewerOne.id, 'INVALID_ASSIGNEE_MEMBERSHIP'],
      [unauthorized.id, 'ASSIGNEE_PERMISSION_REQUIRED'],
      [inactive.id, 'INVALID_ASSIGNEE_MEMBERSHIP'],
    ]) {
      await assert.rejects(
        createPayrollWorkflowDefinition(tenant.manager.id, tenant.company.id, {
          name: `Invalid assignee ${candidate}`,
          stages: [stage('Review', PayrollWorkflowDecisionRule.ANY, [candidate])],
        }),
        (error) => error instanceof PayrollWorkflowError && error.code === expectedCode,
      );
    }
    await assert.rejects(
      createPayrollWorkflowDefinition(tenant.manager.id, tenant.company.id, {
        name: 'Wrong approval authority',
        stages: [stage(
          'Financial approval',
          PayrollWorkflowDecisionRule.ANY,
          [tenant.reviewerOne.id],
          null,
          PayrollPermission.PAYROLL_FINANCIAL_APPROVAL,
        )],
      }),
      (error) => error instanceof PayrollWorkflowError &&
        error.code === 'ASSIGNEE_PERMISSION_REQUIRED',
    );

    const staleGrantDraft = await createPayrollWorkflowDefinition(
      tenant.manager.id,
      tenant.company.id,
      {
        name: 'Grant revocation draft',
        stages: [stage('Review', PayrollWorkflowDecisionRule.ANY, [tenant.reviewerOne.id])],
      },
    );
    const reviewerGrant = await getConnection().getRepository(PayrollPermissionGrant).findOne({
      where: {
        companyId: tenant.company.id,
        userId: tenant.reviewerOne.id,
        permission: PayrollPermission.PAYROLL_REVIEW,
        revokedAt: IsNull(),
      },
    });
    await revokePayrollPermission(
      tenant.provisioner.id,
      tenant.company.id,
      reviewerGrant.id,
      reviewerGrant.version,
      'Remove approval authority before activation',
      `revoke-review-${reviewerGrant.id}`,
    );
    await assert.rejects(
      activatePayrollWorkflowDefinition(
        tenant.manager.id,
        tenant.company.id,
        staleGrantDraft.id,
        staleGrantDraft.revision,
      ),
      (error) => error.code === 'ASSIGNEE_PERMISSION_REQUIRED',
    );
  });

  await t.test('active definitions are immutable and new versions activate atomically', async () => {
    const tenant = await createTenant('Workflow version tenant');
    const first = await createAndActivate(tenant, 'Versioned workflow', [
      stage('Initial review', PayrollWorkflowDecisionRule.ANY, [tenant.reviewerOne.id]),
    ]);
    await assert.rejects(
      updatePayrollWorkflowDraft(
        tenant.manager.id,
        tenant.company.id,
        first.id,
        first.revision,
        { name: 'Mutated active workflow', stages: [] },
      ),
      (error) => error.code === 'WORKFLOW_VERSION_IMMUTABLE',
    );
    await assert.rejects(
      getConnection().getRepository(PayrollWorkflowStage).update(
        first.stages[0].id,
        { name: 'Direct SQL mutation' },
      ),
      (error) => error.code === '23514',
    );
    await assert.rejects(
      getConnection().query('TRUNCATE TABLE "payroll_workflow_stage_assignee"'),
      (error) => error.code === '23514',
    );

    const secondDraft = await createPayrollWorkflowVersion(
      tenant.manager.id,
      tenant.company.id,
      first.workflowId,
    );
    assert.equal(secondDraft.version, 2);
    const edited = await updatePayrollWorkflowDraft(
      tenant.manager.id,
      tenant.company.id,
      secondDraft.id,
      secondDraft.revision,
      {
        name: 'Versioned workflow v2',
        description: 'Updated version',
        stages: [stage('Final review', PayrollWorkflowDecisionRule.ALL, [
          tenant.reviewerOne.id,
          tenant.reviewerTwo.id,
        ])],
      },
    );
    const second = await activatePayrollWorkflowDefinition(
      tenant.manager.id,
      tenant.company.id,
      edited.id,
      edited.revision,
    );
    assert.equal(second.version, 2);
    assert.equal(second.state, 'ACTIVE');
    assert.equal((await getConnection().getRepository(PayrollWorkflowDefinition)
      .findOne({ where: { id: first.id } })).state, 'ARCHIVED');
    const allDefinitions = await listPayrollWorkflowDefinitions(
      tenant.manager.id,
      tenant.company.id,
    );
    assert.equal(allDefinitions.filter((definition) => definition.state === 'ACTIVE').length, 1);
    assert.deepEqual(
      (await getConnection().getRepository(PayrollWorkflowAuditEvent).find({
        where: { workflowId: first.workflowId },
        order: { id: 'ASC' },
      })).map((event) => event.eventType),
      ['CREATED', 'ACTIVATED', 'CREATED', 'DRAFT_UPDATED', 'ARCHIVED', 'ACTIVATED'],
    );
  });

  await t.test('workflow-management grant revocation takes effect immediately', async () => {
    const tenant = await createTenant('Workflow revoke tenant');
    const draft = await createPayrollWorkflowDefinition(tenant.manager.id, tenant.company.id, {
      name: 'Revocation test',
      stages: [],
    });
    const grant = await getConnection().getRepository(PayrollPermissionGrant).findOne({
      where: {
        companyId: tenant.company.id,
        userId: tenant.manager.id,
        permission: PayrollPermission.MANAGE_PAYROLL_WORKFLOW,
        revokedAt: IsNull(),
      },
    });
    await revokePayrollPermission(
      tenant.provisioner.id,
      tenant.company.id,
      grant.id,
      grant.version,
      'Remove workflow management access',
      `revoke-workflow-manager-${grant.id}`,
    );
    await assert.rejects(
      listPayrollWorkflowDefinitions(tenant.manager.id, tenant.company.id),
      (error) => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );
    await assert.rejects(
      updatePayrollWorkflowDraft(
        tenant.manager.id,
        tenant.company.id,
        draft.id,
        draft.revision,
        { name: 'Denied update', stages: [] },
      ),
      (error) => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );
  });

  await t.test('a company has one active workflow and payroll initialization rejects no workflow', async () => {
    const tenant = await createTenant('Workflow selection tenant');
    const first = await createAndActivate(tenant, 'Selected workflow', [
      stage('Review', PayrollWorkflowDecisionRule.ANY, [tenant.reviewerOne.id]),
    ]);
    const second = await createPayrollWorkflowDefinition(tenant.manager.id, tenant.company.id, {
      name: 'Conflicting identity',
      stages: [stage('Review', PayrollWorkflowDecisionRule.ANY, [tenant.reviewerTwo.id])],
    });
    await assert.rejects(
      activatePayrollWorkflowDefinition(
        tenant.manager.id,
        tenant.company.id,
        second.id,
        second.revision,
      ),
      (error) => error.code === 'ACTIVE_WORKFLOW_EXISTS',
    );
    assert.equal((await listPayrollWorkflowDefinitions(
      tenant.manager.id,
      tenant.company.id,
    )).filter((definition) => definition.state === 'ACTIVE').length, 1);
    assert.equal(first.state, 'ACTIVE');

    const noWorkflowTenant = await createTenant('No active workflow tenant');
    await seedEligiblePayrollEmployee(noWorkflowTenant.company, noWorkflowTenant.manager);
    await assert.rejects(
      PayrollRunService.generatePayrollRun(
        noWorkflowTenant.company.id,
        1,
        2070 + sequence,
        noWorkflowTenant.manager.id,
      ),
      (error) => error.code === 'NO_ACTIVE_WORKFLOW',
    );
    assert.equal(await getConnection().getRepository(PayrollRun).count({
      where: { companyId: noWorkflowTenant.company.id },
    }), 0);
  });

  await t.test('run initialization freezes workflow version, ordered rules, assignees, and eligibility population', async () => {
    const tenant = await createTenant('Workflow snapshot tenant');
    const first = await createAndActivate(tenant, 'Snapshot source', [
      stage('Initial review', PayrollWorkflowDecisionRule.ANY, [tenant.reviewerOne.id]),
      stage('Finance review', PayrollWorkflowDecisionRule.ANY, [
        tenant.reviewerTwo.id,
      ], null, PayrollPermission.PAYROLL_FINANCIAL_APPROVAL),
    ]);
    await seedEligiblePayrollEmployee(tenant.company, tenant.manager);
    const generated = await PayrollRunService.generatePayrollRun(
      tenant.company.id,
      1,
      2075 + sequence,
      tenant.manager.id,
    );
    assert.equal(generated.workflowSnapshot.workflowDefinitionId, first.id);
    assert.equal(generated.workflowSnapshot.workflowVersion, 1);
    assert.deepEqual(
      generated.workflowSnapshot.stages.map((item) => [
        item.stageOrder,
        item.name,
        item.decisionRule,
        item.quorumThreshold,
        item.requiredPermission,
        item.assignees.map((assignee) => assignee.userId),
      ]),
      [
        [1, 'Initial review', 'ANY', null, 'PAYROLL_REVIEW', [tenant.reviewerOne.id]],
        [2, 'Finance review', 'ANY', null, 'PAYROLL_FINANCIAL_APPROVAL', [tenant.reviewerTwo.id]],
      ],
    );
    assert.equal(generated.population.length, 1);
    assert.equal(generated.population[0].eligibilityVersion, 1);

    const secondDraft = await createPayrollWorkflowVersion(
      tenant.manager.id,
      tenant.company.id,
      first.workflowId,
    );
    const edited = await updatePayrollWorkflowDraft(
      tenant.manager.id,
      tenant.company.id,
      secondDraft.id,
      secondDraft.revision,
      {
        name: 'Snapshot source v2',
        stages: [stage('Changed review', PayrollWorkflowDecisionRule.ALL, [
          tenant.reviewerOne.id,
          tenant.reviewerTwo.id,
        ])],
      },
    );
    const second = await activatePayrollWorkflowDefinition(
      tenant.manager.id,
      tenant.company.id,
      edited.id,
      edited.revision,
    );
    const snapshotAfterActivation = await getPayrollRunWorkflowSnapshot(
      tenant.manager.id,
      generated.payrollRun.id,
    );
    assert.equal(snapshotAfterActivation.workflowDefinitionId, first.id);
    assert.equal(snapshotAfterActivation.workflowVersion, 1);
    assert.deepEqual(
      snapshotAfterActivation.stages.map((item) => [item.name, item.decisionRule]),
      [['Initial review', 'ANY'], ['Finance review', 'ANY']],
    );
    assert.equal((await getConnection().getRepository(PayrollWorkflowDefinition)
      .findOne({ where: { id: second.id } })).state, 'ACTIVE');

    await assert.rejects(
      getConnection().getRepository(PayrollRunWorkflowSnapshot).update(
        { payrollRunId: generated.payrollRun.id },
        { workflowName: 'Tampered snapshot' },
      ),
      (error) => error.code === '23514',
    );
    await assert.rejects(
      getConnection().getRepository(PayrollRunWorkflowSnapshotStage).delete({
        companyId: tenant.company.id,
        payrollRunId: generated.payrollRun.id,
      }),
      (error) => error.code === '23514',
    );

    const beforeResumePopulation = await getConnection().getRepository(PayrollRunEmployeePopulation)
      .find({ where: { payrollRunId: generated.payrollRun.id }, order: { employeeId: 'ASC' } });
    const resumed = await PayrollRunService.resumePayrollRun(
      generated.payrollRun.id,
      tenant.manager.id,
    );
    assert.equal(resumed.workflowSnapshot.workflowDefinitionId, first.id);
    assert.deepEqual(
      (await getConnection().getRepository(PayrollRunEmployeePopulation)
        .find({ where: { payrollRunId: generated.payrollRun.id }, order: { employeeId: 'ASC' } }))
        .map((member) => [member.employeeId, member.eligibilityHistoryId, member.eligibilityVersion]),
      beforeResumePopulation.map((member) => [
        member.employeeId,
        member.eligibilityHistoryId,
        member.eligibilityVersion,
      ]),
    );
    await archivePayrollWorkflowDefinition(
      tenant.manager.id,
      tenant.company.id,
      second.id,
      second.revision,
    );
    assert.equal(
      (await getPayrollRunWorkflowSnapshot(tenant.manager.id, generated.payrollRun.id))
        .workflowDefinitionId,
      first.id,
    );
  });

  await t.test('concurrent version creation serializes and initialization snapshots one complete active version', async () => {
    const tenant = await createTenant('Workflow concurrency tenant');
    const first = await createAndActivate(tenant, 'Concurrent source', [
      stage('Old review', PayrollWorkflowDecisionRule.ANY, [tenant.reviewerOne.id]),
    ]);
    const createdVersions = await Promise.allSettled([
      createPayrollWorkflowVersion(tenant.manager.id, tenant.company.id, first.workflowId),
      createPayrollWorkflowVersion(tenant.manager.id, tenant.company.id, first.workflowId),
    ]);
    assert.equal(createdVersions.filter((item) => item.status === 'fulfilled').length, 1);
    assert.equal(createdVersions.filter((item) => item.status === 'rejected').length, 1);
    const draft = createdVersions.find((item) => item.status === 'fulfilled').value;
    const edited = await updatePayrollWorkflowDraft(
      tenant.manager.id,
      tenant.company.id,
      draft.id,
      draft.revision,
      {
        name: 'Concurrent source v2',
        stages: [stage('New review', PayrollWorkflowDecisionRule.ALL, [
          tenant.reviewerOne.id,
          tenant.reviewerTwo.id,
        ])],
      },
    );
    await seedEligiblePayrollEmployee(tenant.company, tenant.manager);
    const period = 2080 + sequence;
    const [activation, generated] = await Promise.all([
      activatePayrollWorkflowDefinition(
        tenant.manager.id,
        tenant.company.id,
        edited.id,
        edited.revision,
      ),
      PayrollRunService.generatePayrollRun(
        tenant.company.id,
        1,
        period,
        tenant.manager.id,
      ),
    ]);
    const snapshot = generated.workflowSnapshot;
    assert.ok(
      (snapshot.workflowDefinitionId === first.id &&
        snapshot.stages[0].name === 'Old review' &&
        snapshot.stages[0].decisionRule === 'ANY') ||
      (snapshot.workflowDefinitionId === activation.id &&
        snapshot.stages[0].name === 'New review' &&
        snapshot.stages[0].decisionRule === 'ALL'),
      'run initialization must snapshot one whole serialized workflow version',
    );
    assert.equal(await getConnection().getRepository(PayrollRunWorkflowSnapshot)
      .count({ where: { payrollRunId: generated.payrollRun.id } }), 1);
  });

  await t.test('workflow audit history is append-only and archived versions remain readable', async () => {
    const tenant = await createTenant('Workflow audit tenant');
    const active = await createAndActivate(tenant, 'Audited workflow', [
      stage('Review', PayrollWorkflowDecisionRule.ANY, [tenant.reviewerOne.id]),
    ]);
    const auditRepo = getConnection().getRepository(PayrollWorkflowAuditEvent);
    const event = await auditRepo.findOne({
      where: { definitionId: active.id },
      order: { id: 'DESC' },
    });
    assert.equal(event.eventType, 'ACTIVATED');
    assert.equal(event.actorUserId, tenant.manager.id);
    await assert.rejects(
      auditRepo.update(event.id, { eventType: 'ARCHIVED' }),
      (error) => error.code === '23514',
    );
    await assert.rejects(
      auditRepo.delete(event.id),
      (error) => error.code === '23514',
    );
    await assert.rejects(
      getConnection().query('TRUNCATE TABLE "payroll_workflow_audit_event"'),
      (error) => error.code === '23514',
    );
    const archived = await archivePayrollWorkflowDefinition(
      tenant.manager.id,
      tenant.company.id,
      active.id,
      active.revision,
    );
    assert.equal(archived.state, PayrollWorkflowLifecycleState.ARCHIVED);
    assert.equal((await listPayrollWorkflowDefinitions(
      tenant.manager.id,
      tenant.company.id,
    )).some((item) => item.id === active.id), true);
  });
});
