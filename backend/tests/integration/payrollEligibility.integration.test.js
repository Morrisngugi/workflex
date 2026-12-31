const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Pool } = require('pg');
const { createConnection, getConnection } = require('typeorm');

const { Company } = require('../../dist/entity/Company');
const { User } = require('../../dist/entity/User');
const { EmployeeSalaryStructure } = require('../../dist/entity/EmployeeSalaryStructure');
const { PayrollRun } = require('../../dist/entity/PayrollRun');
const { PayrollRunEmployeeOutcome } = require('../../dist/entity/PayrollRunEmployeeOutcome');
const { PayrollEmployeeEligibilityHistory, PayrollEligibilityState } = require('../../dist/entity/PayrollEmployeeEligibilityHistory');
const { PayrollRunEmployeePopulation } = require('../../dist/entity/PayrollRunEmployeePopulation');
const { PayrollRunEmployeePopulationReconciliation } = require('../../dist/entity/PayrollRunEmployeePopulationReconciliation');
const { PayrollPermissionGrant, PayrollPermission } = require('../../dist/entity/PayrollPermissionGrant');
const { PayrollWorkflowDecisionRule } = require('../../dist/entity/PayrollWorkflowStage');
const {
  bootstrapCompanyPayrollAuthority,
  grantPayrollPermission,
  revokePayrollPermission,
} = require('../../dist/services/payrollAuthorization');
const {
  changePayrollEligibility,
  previewEligiblePayrollPopulation,
  reconcileInactivePayrollPopulation,
  PayrollEligibilityError,
} = require('../../dist/services/payrollEligibility');
const { PayrollRunService } = require('../../dist/services/PayrollRunService');
const {
  activatePayrollWorkflowDefinition,
  createPayrollWorkflowDefinition,
} = require('../../dist/services/PayrollWorkflowService');
const { runMigrations } = require('../../dist/scripts/runMigrations');

const host = process.env.PAYROLL_ELIGIBILITY_TEST_PGHOST;
const port = Number(process.env.PAYROLL_ELIGIBILITY_TEST_PGPORT);
const database = process.env.PAYROLL_ELIGIBILITY_TEST_PGDATABASE;
const user = process.env.PAYROLL_ELIGIBILITY_TEST_PGUSER;
const password = process.env.PAYROLL_ELIGIBILITY_TEST_PGPASSWORD;
const safeDatabaseConfigured =
  ['127.0.0.1', '::1', 'localhost'].includes(host) &&
  Number.isInteger(port) &&
  /^workflex_payroll_eligibility_test$/.test(database || '') &&
  Boolean(user && password) &&
  process.env.NODE_ENV !== 'production' &&
  process.env.PAYROLL_TEST_ALLOW_SCHEMA_RESET === 'YES';

let connection;
let historicalRunId;
let historicalOutcomeId;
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

async function applyMigrations(directory) {
  for (const filename of [
    '2026-12-31-payroll-authorization-foundation.sql',
    '2026-12-31-payroll-eligibility-and-frozen-population.sql',
    '2026-12-31-payroll-workflow-definitions.sql',
  ]) {
    await fs.copyFile(
      path.resolve(__dirname, '../../migrations', filename),
      path.join(directory, filename),
    );
  }
  await runMigrations({
    migrationsDirectory: directory,
    connectionOptions,
  });
}

test.before(async () => {
  if (!safeDatabaseConfigured) return;
  const resetPool = new Pool({
    host,
    port,
    database,
    user,
    password,
    ssl: false,
  });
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
  try {
    await baseline.query('DROP TABLE IF EXISTS "company_payroll_authorization_audit_event" CASCADE');
    await baseline.query('DROP TABLE IF EXISTS "company_payroll_permission_grant" CASCADE');
    await baseline.query('DROP TABLE IF EXISTS "company_payroll_authority_bootstrap" CASCADE');
    await baseline.query(
      'ALTER TABLE "user" ADD CONSTRAINT "uq_user_id_company" UNIQUE ("id", "companyId")'
    );

    const company = await baseline.getRepository(Company).save({
      name: 'Pre-eligibility historical company',
      isActive: true,
      isDeleted: false,
    });
    const actor = await baseline.getRepository(User).save({
      name: 'Historical payroll actor',
      email: `historical-${Date.now()}@example.test`,
      password: 'integration-test-hash',
      role: 'hr_manager',
      companyId: company.id,
      isActive: true,
    });
    const historicalRun = await baseline.getRepository(PayrollRun).save({
      companyId: company.id,
      payrollMonth: 12,
      payrollYear: 2040,
      payPeriodStart: new Date('2040-12-01T00:00:00.000Z'),
      payPeriodEnd: new Date('2040-12-31T00:00:00.000Z'),
      generatedById: actor.id,
      expectedEmployeeCount: 1,
      completedEmployeeCount: 0,
      employeeCount: 0,
      generationStatus: 'INCOMPLETE',
    });
    historicalRunId = historicalRun.id;
    const historicalOutcome = await baseline.getRepository(PayrollRunEmployeeOutcome).save({
      payrollRunId: historicalRun.id,
      employeeId: actor.id,
      status: 'PENDING',
    });
    historicalOutcomeId = historicalOutcome.id;
  } finally {
    await baseline.close();
  }

  const migrationsDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'workflex-payroll-eligibility-migrations-')
  );
  try {
    await applyMigrations(migrationsDirectory);
  } finally {
    await fs.rm(migrationsDirectory, { recursive: true, force: true });
  }
  connection = await createConnection({
    ...connectionOptions,
    synchronize: false,
    entities: ['dist/entity/**/*.js'],
  });
});

test.after(async () => {
  if (connection) await connection.close();
});

async function createCompany(name) {
  return getConnection().getRepository(Company).save({
    name: `${name} ${++sequence}`,
    isActive: true,
    isDeleted: false,
  });
}

async function createUser(companyId, role = 'employee') {
  return getConnection().getRepository(User).save({
    name: `Eligibility test user ${sequence}`,
    email: `eligibility-${Date.now()}-${++sequence}@example.test`,
    password: 'integration-test-hash',
    role,
    companyId,
    isActive: true,
  });
}

async function addSalary(companyId, employeeId) {
  await getConnection().getRepository(EmployeeSalaryStructure).save({
    companyId,
    employeeId,
    basicSalary: 50000,
    grossSalary: 50000,
    netSalary: 50000,
    salaryType: 'GROSS',
    totalAllowances: 0,
    totalDeductions: 0,
    isActive: true,
    effectiveFrom: new Date('2020-01-01T00:00:00.000Z'),
  });
}

test('PostgreSQL payroll eligibility migration, tenant isolation, frozen population, and reconciliation', {
  skip: !safeDatabaseConfigured,
}, async (t) => {
  const historicalRun = await getConnection().getRepository(PayrollRun).findOne({
    where: { id: historicalRunId },
  });
  assert.equal(historicalRun.expectedEmployeeCount, 1);
  assert.equal(
    await getConnection().getRepository(PayrollRunEmployeeOutcome).count({
      where: { id: historicalOutcomeId, payrollRunId: historicalRunId },
    }),
    1,
  );
  assert.equal(
    await getConnection().getRepository(PayrollRunEmployeePopulation).count({
      where: { payrollRunId: historicalRunId },
    }),
    0,
    'historical runs must not be retroactively populated',
  );

  const company = await createCompany('Eligibility tenant');
  const otherCompany = await createCompany('Other tenant');
  const platformAdmin = await createUser(null, 'system_admin');
  const payrollAdmin = await createUser(company.id, 'hr_manager');
  const titleOnlyAdmin = await createUser(company.id, 'hr_manager');
  const otherCompanyUser = await createUser(otherCompany.id);
  const bootstrap = await bootstrapCompanyPayrollAuthority(
    platformAdmin.id,
    company.id,
    payrollAdmin.id,
    'eligibility-test-provisioning-reference',
    'eligibility-test-bootstrap',
  );
  assert.deepEqual(
    bootstrap.grants.map((grant) => grant.permission).sort(),
    [
      PayrollPermission.MANAGE_PAYROLL_AUTHORIZATION,
      PayrollPermission.MANAGE_PAYROLL_ELIGIBILITY,
      PayrollPermission.MANAGE_PAYROLL_WORKFLOW,
    ].sort(),
  );
  assert.equal(
    bootstrap.grants.some((grant) => [
      PayrollPermission.PAYROLL_APPROVE,
      PayrollPermission.PAYROLL_FINANCIAL_APPROVAL,
      PayrollPermission.PAYMENT_PROCESS,
      PayrollPermission.PAYMENT_CONFIRM,
    ].includes(grant.permission)),
    false,
  );
  await getConnection().getRepository(PayrollPermissionGrant).save({
    companyId: company.id,
    userId: payrollAdmin.id,
    permission: PayrollPermission.PAYROLL_REVIEW,
    grantedByUserId: platformAdmin.id,
    idempotencyKey: 'eligibility-workflow-review-grant',
    grantReason: 'Eligibility integration workflow fixture',
    version: 1,
  });
  const workflow = await createPayrollWorkflowDefinition(payrollAdmin.id, company.id, {
    name: 'Eligibility integration workflow',
    stages: [{
      name: 'Payroll review',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
      requiredPermission: PayrollPermission.PAYROLL_REVIEW,
      assigneeUserIds: [payrollAdmin.id],
    }],
  });
  await activatePayrollWorkflowDefinition(
    payrollAdmin.id,
    company.id,
    workflow.id,
    workflow.revision,
  );

  const eligible = await createUser(company.id);
  const ineligible = await createUser(company.id);
  const unset = await createUser(company.id);
  await addSalary(company.id, eligible.id);
  await addSalary(company.id, ineligible.id);
  await addSalary(company.id, unset.id);

  await t.test('job title alone does not grant eligibility authority', async () => {
    await assert.rejects(
      changePayrollEligibility(
        titleOnlyAdmin.id,
        company.id,
        eligible.id,
        PayrollEligibilityState.ELIGIBLE,
        0,
        'Title is not an authorization grant',
        'title-only-attempt',
      ),
      (error) => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );
  });

  const eligibleChange = await changePayrollEligibility(
    payrollAdmin.id,
    company.id,
    eligible.id,
    PayrollEligibilityState.ELIGIBLE,
    0,
    'Authorized payroll inclusion',
    'eligible-employee-initial',
  );
  const eligibilityReplay = await changePayrollEligibility(
    payrollAdmin.id,
    company.id,
    eligible.id,
    PayrollEligibilityState.ELIGIBLE,
    0,
    'Authorized payroll inclusion',
    'eligible-employee-initial',
  );
  assert.equal(eligibilityReplay.created, false);
  assert.equal(eligibilityReplay.history.id, eligibleChange.history.id);
  await assert.rejects(
    changePayrollEligibility(
      payrollAdmin.id,
      company.id,
      eligible.id,
      PayrollEligibilityState.INELIGIBLE,
      0,
      'Stale or conflicting request',
      'eligible-employee-initial',
    ),
    (error) => error.code === 'IDEMPOTENCY_CONFLICT',
  );
  await assert.rejects(
    changePayrollEligibility(
      payrollAdmin.id,
      company.id,
      eligible.id,
      PayrollEligibilityState.INELIGIBLE,
      0,
      'Stale version request',
      'stale-eligibility-version',
    ),
    (error) => error.code === 'STALE_ELIGIBILITY_VERSION',
  );
  await changePayrollEligibility(
    payrollAdmin.id,
    company.id,
    ineligible.id,
    PayrollEligibilityState.INELIGIBLE,
    0,
    'Not part of this payroll',
    'ineligible-employee-initial',
  );

  await t.test('UNSET and INELIGIBLE are excluded and ELIGIBLE is frozen with its decision version', async () => {
    const preview = await previewEligiblePayrollPopulation(payrollAdmin.id, company.id);
    assert.deepEqual(preview.employees.map((employee) => employee.employeeId), [eligible.id]);
    assert.equal(preview.employeeCount, 1);
    assert.equal(Object.prototype.hasOwnProperty.call(preview.employees[0], 'grossSalary'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(preview.employees[0], 'bankAccountNumber'), false);

    const generated = await PayrollRunService.generatePayrollRun(
      company.id,
      1,
      2041,
      payrollAdmin.id,
      false,
    );
    const population = generated.population;
    assert.deepEqual(population.map((member) => member.employeeId), [eligible.id]);
    assert.equal(generated.payrollRun.expectedEmployeeCount, population.length);
    assert.deepEqual(
      generated.outcomes.map((outcome) => outcome.employeeId),
      population.map((member) => member.employeeId),
    );
    assert.equal(population[0].eligibilityHistoryId, eligibleChange.history.id);
    assert.equal(population[0].eligibilityVersion, 1);
  });

  const initialRun = await getConnection().getRepository(PayrollRun).findOne({
    where: { companyId: company.id, payrollMonth: 1, payrollYear: 2041 },
  });
  const populationRepo = getConnection().getRepository(PayrollRunEmployeePopulation);
  const initialPopulation = await populationRepo.find({ where: { payrollRunId: initialRun.id } });
  const initialOutcomeIds = (await getConnection().query(
    'SELECT id, "employeeId" FROM "payroll_run_employee_outcome" WHERE "payrollRunId" = $1 ORDER BY id',
    [initialRun.id],
  ));
  await t.test('no eligible employees creates no payroll run', async () => {
    const emptyCompany = await createCompany('No eligible employee tenant');
    const initializer = await createUser(emptyCompany.id, 'hr_manager');
    await createUser(emptyCompany.id, 'employee');
    await assert.rejects(
      PayrollRunService.generatePayrollRun(emptyCompany.id, 1, 2041, initializer.id, false),
      (error) => error.code === 'NO_ELIGIBLE_EMPLOYEES',
    );
    assert.equal(
      await getConnection().getRepository(PayrollRun).count({
        where: { companyId: emptyCompany.id },
      }),
      0,
    );
  });

  const laterEligible = await createUser(company.id);
  await addSalary(company.id, laterEligible.id);
  await changePayrollEligibility(
    payrollAdmin.id,
    company.id,
    laterEligible.id,
    PayrollEligibilityState.ELIGIBLE,
    0,
    'Eligible only after first run initialization',
    'eligible-after-run',
  );
  assert.deepEqual(
    (await populationRepo.find({ where: { payrollRunId: initialRun.id } })).map((member) => member.employeeId),
    initialPopulation.map((member) => member.employeeId),
  );

  const ineligibleChange = await changePayrollEligibility(
    payrollAdmin.id,
    company.id,
    eligible.id,
    PayrollEligibilityState.INELIGIBLE,
    1,
    'Eligibility changed after run initialization',
    'eligible-to-ineligible-after-run',
  );
  assert.equal(ineligibleChange.history.previousState, PayrollEligibilityState.ELIGIBLE);
  assert.deepEqual(
    (await populationRepo.find({ where: { payrollRunId: initialRun.id } })).map((member) => member.employeeId),
    initialPopulation.map((member) => member.employeeId),
  );
  assert.deepEqual(
    await getConnection().query(
      'SELECT id, "employeeId" FROM "payroll_run_employee_outcome" WHERE "payrollRunId" = $1 ORDER BY id',
      [initialRun.id],
    ),
    initialOutcomeIds,
  );

  await t.test('tenant-aware constraints and append-only eligibility history are enforced by PostgreSQL', async () => {
    await assert.rejects(
      getConnection().query(
        'DELETE FROM "payroll_run_employee_population" WHERE "payrollRunId" = $1',
        [initialRun.id],
      ),
      (error) => error.code === 'P0001',
    );
    await assert.rejects(
      getConnection().query(
        `INSERT INTO "employee_payroll_eligibility_history"
          ("companyId", "employeeId", version, "previousState", "newState", "effectiveAt",
           "changedByUserId", reason, "idempotencyKey")
         VALUES ($1, $2, 1, 'UNSET', 'ELIGIBLE', now(), $3, 'cross-company', 'cross-company-key')`,
        [otherCompany.id, eligible.id, payrollAdmin.id],
      ),
      (error) => error.code === '23503',
    );
    await assert.rejects(
      getConnection().query(
        'UPDATE "employee_payroll_eligibility_history" SET reason = $1 WHERE id = $2',
        ['rewritten', eligibleChange.history.id],
      ),
      (error) => error.code === '55000',
    );
    await assert.rejects(
      getConnection().query(
        'DELETE FROM "employee_payroll_eligibility_history" WHERE id = $1',
        [eligibleChange.history.id],
      ),
      (error) => error.code === '55000',
    );
  });

  await t.test('cross-company, inactive-user, and inactive-company authorization is denied', async () => {
    await assert.rejects(
      changePayrollEligibility(
        payrollAdmin.id,
        company.id,
        otherCompanyUser.id,
        PayrollEligibilityState.ELIGIBLE,
        0,
        'Cross-company assignment',
        'cross-company-user',
      ),
      (error) => error.code === 'EMPLOYEE_NOT_FOUND',
    );
    await assert.rejects(
      changePayrollEligibility(
        otherCompanyUser.id,
        company.id,
        unset.id,
        PayrollEligibilityState.ELIGIBLE,
        0,
        'Foreign actor',
        'foreign-actor',
      ),
      (error) => error.code === 'COMPANY_MEMBERSHIP_REQUIRED',
    );
    payrollAdmin.isActive = false;
    await getConnection().getRepository(User).save(payrollAdmin);
    await assert.rejects(
      previewEligiblePayrollPopulation(payrollAdmin.id, company.id),
      (error) => error.code === 'COMPANY_MEMBERSHIP_REQUIRED',
    );
    payrollAdmin.isActive = true;
    await getConnection().getRepository(User).save(payrollAdmin);

    const inactiveTarget = await createUser(company.id);
    inactiveTarget.isActive = false;
    await getConnection().getRepository(User).save(inactiveTarget);
    await assert.rejects(
      changePayrollEligibility(
        payrollAdmin.id,
        company.id,
        inactiveTarget.id,
        PayrollEligibilityState.ELIGIBLE,
        0,
        'Inactive target',
        'inactive-target',
      ),
      (error) => error.code === 'EMPLOYEE_INACTIVE',
    );

    company.isActive = false;
    await getConnection().getRepository(Company).save(company);
    await assert.rejects(
      previewEligiblePayrollPopulation(payrollAdmin.id, company.id),
      (error) => error.code === 'COMPANY_INACTIVE',
    );
    company.isActive = true;
    await getConnection().getRepository(Company).save(company);
  });

  await t.test('concurrent eligibility change and run initialization preserve a consistent frozen set', async () => {
    const racingEmployee = await createUser(company.id);
    await addSalary(company.id, racingEmployee.id);
    const [changeResult, runResult] = await Promise.all([
      changePayrollEligibility(
        payrollAdmin.id,
        company.id,
        racingEmployee.id,
        PayrollEligibilityState.ELIGIBLE,
        0,
        'Concurrent initialization test',
        'concurrent-eligibility-change',
      ),
      PayrollRunService.generatePayrollRun(company.id, 2, 2041, payrollAdmin.id, false),
    ]);
    assert.equal(changeResult.history.newState, PayrollEligibilityState.ELIGIBLE);
    const member = runResult.population.find((item) => item.employeeId === racingEmployee.id);
    const outcome = runResult.outcomes.find((item) => item.employeeId === racingEmployee.id);
    assert.equal(Boolean(member), Boolean(outcome));
    const effectiveAtRelation = await getConnection().query(`
      SELECT history."effectiveAt" <= (
        SELECT min("frozenAt")
        FROM "payroll_run_employee_population"
        WHERE "payrollRunId" = $1
      ) AS effective_at_or_before_cutoff
      FROM "employee_payroll_eligibility_history" history
      WHERE history.id = $2
    `, [runResult.payrollRun.id, changeResult.history.id]);
    if (member) {
      assert.equal(member.eligibilityHistoryId, changeResult.history.id);
      assert.equal(member.eligibilityVersion, changeResult.history.version);
      assert.equal(effectiveAtRelation[0].effective_at_or_before_cutoff, true);
    } else {
      assert.equal(effectiveAtRelation[0].effective_at_or_before_cutoff, false);
    }
    assert.equal(runResult.payrollRun.expectedEmployeeCount, runResult.population.length);
    assert.equal(runResult.outcomes.length, runResult.population.length);
  });

  await t.test('inactivation requires audited reconciliation and retains the frozen outcome and item', async () => {
    const before = await PayrollRunService.getPayrollRunWithItems(initialRun.id);
    const frozenEmployee = before.population.find((member) => member.employeeId === eligible.id);
    assert.ok(frozenEmployee);
    const beforeItemIds = before.items.map((item) => item.id);
    const beforeOutcomeIds = before.outcomes.map((outcome) => outcome.id);

    eligible.isActive = false;
    await getConnection().getRepository(User).save(eligible);
    const pending = await PayrollRunService.getPayrollRunWithItems(initialRun.id);
    const pendingMember = pending.population.find((member) => member.employeeId === eligible.id);
    assert.equal(pendingMember.reconciliationRequired, true);
    assert.equal(pendingMember.reconciliationVersion, 1);
    await assert.rejects(
      PayrollRunService.resumePayrollRun(initialRun.id, payrollAdmin.id),
      (error) => error instanceof PayrollEligibilityError &&
        error.code === 'POPULATION_RECONCILIATION_REQUIRED',
    );

    const reconciliation = await reconcileInactivePayrollPopulation(
      payrollAdmin.id,
      initialRun.id,
      eligible.id,
      pendingMember.reconciliationVersion,
      'Confirming frozen inclusion without deleting the employee outcome',
      'confirm-inactive-frozen-inclusion',
    );
    assert.equal(reconciliation.created, true);
    const resolved = await PayrollRunService.getPayrollRunWithItems(initialRun.id);
    assert.equal(resolved.population.length, 1);
    assert.equal(resolved.population[0].employeeId, eligible.id);
    assert.equal(resolved.population[0].reconciliationRequired, false);
    assert.deepEqual(resolved.items.map((item) => item.id), beforeItemIds);
    assert.deepEqual(resolved.outcomes.map((outcome) => outcome.id), beforeOutcomeIds);
    assert.equal(
      await getConnection().getRepository(PayrollRunEmployeePopulationReconciliation).count({
        where: { payrollRunId: initialRun.id, employeeId: eligible.id },
      }),
      1,
    );
    await assert.rejects(
      getConnection().query(
        'UPDATE "payroll_run_employee_population_reconciliation" SET reason = $1 WHERE id = $2',
        ['rewritten', reconciliation.reconciliation.id],
      ),
      (error) => error.code === '55000',
    );
    await assert.rejects(
      getConnection().query(
        'DELETE FROM "payroll_run_employee_population_reconciliation" WHERE id = $1',
        [reconciliation.reconciliation.id],
      ),
      (error) => error.code === '55000',
    );
  });

  await t.test('permission revocation is immediate for an existing actor identity', async () => {
    const manager = await createUser(company.id, 'hr_manager');
    await grantPayrollPermission(
      payrollAdmin.id,
      company.id,
      manager.id,
      PayrollPermission.MANAGE_PAYROLL_AUTHORIZATION,
      'Test revocation authority',
      'grant-revocation-manager',
    );
    const targetGrant = await getConnection().getRepository(PayrollPermissionGrant).findOne({
      where: {
        companyId: company.id,
        userId: payrollAdmin.id,
        permission: PayrollPermission.MANAGE_PAYROLL_ELIGIBILITY,
      },
    });
    await revokePayrollPermission(
      manager.id,
      company.id,
      targetGrant.id,
      targetGrant.version,
      'Remove test eligibility access',
      'revoke-payroll-eligibility-admin',
    );
    await assert.rejects(
      changePayrollEligibility(
        payrollAdmin.id,
        company.id,
        unset.id,
        PayrollEligibilityState.ELIGIBLE,
        0,
        'Revoked access should be immediate',
        'revoked-access-attempt',
      ),
      (error) => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );
  });
});
