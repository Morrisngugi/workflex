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
const { PayrollRun } = require('../../dist/entity/PayrollRun');
const { PayrollItem } = require('../../dist/entity/PayrollItem');
const { PayrollSetting } = require('../../dist/entity/PayrollSetting');
const { PayrollRunEmployeeOutcome } = require('../../dist/entity/PayrollRunEmployeeOutcome');
const { PayrollRunEmployeeOutcomeAttempt } = require('../../dist/entity/PayrollRunEmployeeOutcomeAttempt');
const { PayrollRunEmployeeOutcomeArchive } = require('../../dist/entity/PayrollRunEmployeeOutcomeArchive');
const { PayrollEmployeeEligibilityHistory, PayrollEligibilityState } = require('../../dist/entity/PayrollEmployeeEligibilityHistory');
const { PayrollRunEmployeePopulation } = require('../../dist/entity/PayrollRunEmployeePopulation');
const { PayrollRunEmployeePopulationReconciliation } = require('../../dist/entity/PayrollRunEmployeePopulationReconciliation');
const { PayrollPermissionGrant, PayrollPermission } = require('../../dist/entity/PayrollPermissionGrant');
const { PayrollWorkflowDecisionRule } = require('../../dist/entity/PayrollWorkflowStage');
const { runMigrations } = require('../../dist/scripts/runMigrations');
const { PayrollApprovalService } = require('../../dist/services/PayrollApprovalService');
const {
  PayrollCalculationService,
  PAYROLL_CALCULATION_RULES_VERSION
} = require('../../dist/services/PayrollCalculationService');
const { PayrollRunService } = require('../../dist/services/PayrollRunService');
const {
  activatePayrollWorkflowDefinition,
  createPayrollWorkflowDefinition,
} = require('../../dist/services/PayrollWorkflowService');
const adminRouter = require('../../dist/routes/admin').default;

const host = process.env.PAYROLL_OUTCOMES_TEST_PGHOST;
const port = Number(process.env.PAYROLL_OUTCOMES_TEST_PGPORT);
const database = process.env.PAYROLL_OUTCOMES_TEST_PGDATABASE;
const user = process.env.PAYROLL_OUTCOMES_TEST_PGUSER;
const migrationBacked = process.env.PAYROLL_OUTCOMES_TEST_MIGRATION_BACKED === 'YES';
const safeDatabaseConfigured =
  ['127.0.0.1', '::1', 'localhost'].includes(host) &&
  Number.isInteger(port) &&
  /^workflex_payroll_outcomes_test(?:_[a-z0-9_]+)?$/.test(database || '') &&
  Boolean(user) &&
  process.env.PAYROLL_TEST_ALLOW_SCHEMA_RESET === 'YES';

let connection;
let sequence = 0;

async function initializeMigrationBackedDatabase() {
  const pool = new Pool({
    host,
    port,
    database,
    user,
    password: process.env.PAYROLL_OUTCOMES_TEST_PGPASSWORD,
    ssl: false
  });
  const migrationsDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'workflex-payroll-migration-backed-')
  );
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    const baseline = await fs.readFile(
      path.join(__dirname, 'payrollPrePhase3aBaseline.sql'),
      'utf8'
    );
    await pool.query(baseline);
    const migrationFiles = [
      '2026-12-19-add-payroll-run-employee-outcomes.sql',
      '2026-12-21-add-payroll-claim-generation-checks.sql',
      '2026-12-21-add-payroll-archive-snapshot.sql',
      '2026-12-31-payroll-eligibility-and-frozen-population.sql'
    ];
    for (const filename of migrationFiles) {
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
        password: process.env.PAYROLL_OUTCOMES_TEST_PGPASSWORD,
        ssl: false,
        retryAttempts: 1,
        retryDelay: 0
      }
    });
    for (const filename of [
      '2026-12-31-payroll-authorization-foundation.sql',
      '2026-12-31-payroll-eligibility-and-frozen-population.sql',
      '2026-12-31-payroll-workflow-definitions.sql',
    ]) {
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
        password: process.env.PAYROLL_OUTCOMES_TEST_PGPASSWORD,
        ssl: false,
        retryAttempts: 1,
        retryDelay: 0
      }
    });
  } finally {
    await pool.end();
    await fs.rm(migrationsDirectory, { recursive: true, force: true });
  }
}

async function applyEligibilityMigration() {
  const migrationsDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'workflex-payroll-eligibility-test-')
  );
  try {
    const filename = '2026-12-31-payroll-eligibility-and-frozen-population.sql';
    await fs.copyFile(
      path.resolve(__dirname, '../../migrations', filename),
      path.join(migrationsDirectory, filename)
    );
    await runMigrations({
      migrationsDirectory,
      connectionOptions: {
        host,
        port,
        database,
        username: user,
        password: process.env.PAYROLL_OUTCOMES_TEST_PGPASSWORD,
        ssl: false,
        retryAttempts: 1,
        retryDelay: 0
      }
    });
  } finally {
    await fs.rm(migrationsDirectory, { recursive: true, force: true });
  }
  await applyWorkflowMigrations();
}

async function applyWorkflowMigrations() {
  const migrationsDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'workflex-payroll-workflow-test-')
  );
  try {
    for (const filename of [
      '2026-12-31-payroll-authorization-foundation.sql',
      '2026-12-31-payroll-eligibility-and-frozen-population.sql',
      '2026-12-31-payroll-workflow-definitions.sql',
    ]) {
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
        password: process.env.PAYROLL_OUTCOMES_TEST_PGPASSWORD,
        ssl: false,
        retryAttempts: 1,
        retryDelay: 0
      }
    });
  } finally {
    await fs.rm(migrationsDirectory, { recursive: true, force: true });
  }
}

test.before(async () => {
  if (!safeDatabaseConfigured) return;
  if (migrationBacked) {
    await initializeMigrationBackedDatabase();
  } else {
    const resetPool = new Pool({
      host,
      port,
      database,
      user,
      password: process.env.PAYROLL_OUTCOMES_TEST_PGPASSWORD,
      ssl: false,
    });
    try {
      await resetPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    } finally {
      await resetPool.end();
    }
    const bootstrapConnection = await createConnection({
      type: 'postgres',
      host,
      port,
      database,
      username: user,
      password: process.env.PAYROLL_OUTCOMES_TEST_PGPASSWORD,
      ssl: false,
      synchronize: true,
      dropSchema: true,
      entities: ['dist/entity/**/*.js'],
    });
    await bootstrapConnection.close();
    await applyEligibilityMigration();
  }
  connection = await createConnection({
    type: 'postgres',
    host,
    port,
    database,
    username: user,
    password: process.env.PAYROLL_OUTCOMES_TEST_PGPASSWORD,
    ssl: false,
    synchronize: false,
    dropSchema: false,
    entities: ['dist/entity/**/*.js'],
  });
});

test.after(async () => {
  if (connection) await connection.close();
});

async function createScenario({
  employeeCount = 1,
  missingSalaryCount = 0,
  useAttendance = false,
  ambiguousSalary = false,
  beforeGeneration,
} = {}) {
  const companyRepo = getConnection().getRepository(Company);
  const userRepo = getConnection().getRepository(User);
  const salaryRepo = getConnection().getRepository(EmployeeSalaryStructure);
  const company = await companyRepo.save(companyRepo.create({
    name: `Outcome test company ${++sequence}`,
    isActive: true,
  }));
  const employees = [];
  for (let index = 0; index < employeeCount; index += 1) {
    employees.push(await userRepo.save(userRepo.create({
      name: `Payroll test employee ${sequence}-${index}`,
      email: `payroll-outcome-${sequence}-${index}@example.test`,
      password: 'integration-test-hash',
      role: index === 0 ? 'hr_manager' : 'employee',
      companyId: company.id,
      isActive: true,
      isTemporaryPassword: false,
      requirePasswordChange: false,
      forcePasswordChange: false,
      grossSalary: null,
    })));
  }
  const missingStart = employeeCount - missingSalaryCount;
  for (const employee of employees.slice(0, missingStart)) {
    await salaryRepo.save(salaryRepo.create({
      employeeId: employee.id,
      companyId: company.id,
      basicSalary: 50000,
      grossSalary: 50000,
      netSalary: 50000,
      salaryType: 'GROSS',
      totalAllowances: 0,
      totalDeductions: 0,
      isActive: true,
      effectiveFrom: new Date('2020-01-01'),
    }));
  }
  await seedEligibleEmployees(company, employees[0], employees);
  await seedActivePayrollWorkflow(company, employees[0]);
  if (ambiguousSalary) {
    for (const amount of [50000, 60000]) {
      await salaryRepo.save(salaryRepo.create({
        employeeId: employees[employeeCount - 1].id,
        companyId: company.id,
        basicSalary: amount,
        grossSalary: amount,
        netSalary: amount,
        salaryType: 'GROSS',
        totalAllowances: 0,
        totalDeductions: 0,
        isActive: true,
        effectiveFrom: new Date('2030-01-01'),
      }));
    }
  }
  if (beforeGeneration) await beforeGeneration({ company, employees });
  const period = 2035 + sequence;
  const result = await PayrollRunService.generatePayrollRun(
    company.id, 1, period, employees[0].id, useAttendance
  );
  return { company, employees, actor: employees[0], run: result.payrollRun, result };
}

async function seedActivePayrollWorkflow(company, actor) {
  const grantRepo = getConnection().getRepository(PayrollPermissionGrant);
  for (const permission of [
    PayrollPermission.MANAGE_PAYROLL_WORKFLOW,
    PayrollPermission.PAYROLL_REVIEW,
  ]) {
    const active = await grantRepo.findOne({
      where: { companyId: company.id, userId: actor.id, permission, revokedAt: IsNull() },
    });
    if (!active) {
      await grantRepo.save(grantRepo.create({
        companyId: company.id,
        userId: actor.id,
        permission,
        grantedByUserId: actor.id,
        idempotencyKey: `outcome-workflow-${sequence}-${permission}`,
        grantReason: 'Payroll outcome integration workflow fixture',
        version: 1,
      }));
    }
  }
  const definition = await createPayrollWorkflowDefinition(actor.id, company.id, {
    name: `Outcome test workflow ${sequence}`,
    stages: [{
      name: 'Payroll review',
      decisionRule: PayrollWorkflowDecisionRule.ANY,
      requiredPermission: PayrollPermission.PAYROLL_REVIEW,
      assigneeUserIds: [actor.id],
    }],
  });
  await activatePayrollWorkflowDefinition(
    actor.id,
    company.id,
    definition.id,
    definition.revision,
  );
}

async function seedEligibleEmployees(company, actor, employees) {
  const historyRepo = getConnection().getRepository(PayrollEmployeeEligibilityHistory);
  await historyRepo.save(employees.map((employee, index) =>
    historyRepo.create({
      companyId: company.id,
      employeeId: employee.id,
      version: 1,
      previousState: PayrollEligibilityState.UNSET,
      newState: PayrollEligibilityState.ELIGIBLE,
      effectiveAt: new Date('2020-01-01T00:00:00.000Z'),
      changedByUserId: actor.id,
      reason: 'Payroll outcome integration fixture',
      idempotencyKey: `outcome-fixture-${sequence}-${index}`,
    })
  ));
}

async function createLegacyRunScenario({ employeeCount = 0 } = {}) {
  const company = await getConnection().getRepository(Company).save({
    name: `Legacy payroll company ${++sequence}`,
    isActive: true,
  });
  const actor = await getConnection().getRepository(User).save({
    name: 'Legacy payroll actor',
    email: `legacy-payroll-${sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'hr_manager',
    companyId: company.id,
    isActive: true,
  });
  const year = 1900 + sequence;
  const run = await getConnection().getRepository(PayrollRun).save({
    companyId: company.id,
    payrollMonth: 12,
    payrollYear: year,
    payPeriodStart: new Date(`${year}-12-01T00:00:00.000Z`),
    payPeriodEnd: new Date(`${year}-12-31T00:00:00.000Z`),
    generatedById: actor.id,
    expectedEmployeeCount: 0,
    completedEmployeeCount: 0,
    failedEmployeeCount: 0,
    employeeCount,
    generationStatus: 'COMPLETE',
  });
  return { company, actor, run };
}

async function createLegacyPayrollItem(run, employee) {
  return getConnection().getRepository(PayrollItem).save({
    payrollRunId: run.id,
    employeeId: employee.id,
    companyId: run.companyId,
    employeeName: employee.name,
    basicSalary: 0,
    grossSalary: 0,
    netSalary: 0,
    totalAllowances: 0,
    totalDeductions: 0,
    employerContributions: 0,
    workingDaysInPeriod: 0,
    daysPresent: 0,
    daysAbsent: 0,
    unpaidLeaveDays: 0,
    loanDeductions: 0,
    advanceDeductions: 0,
    otherDeductions: 0,
    status: 'PENDING',
  });
}

async function resetOneOutcomeToPending(scenario) {
  const outcome = scenario.result.outcomes[0];
  const itemId = outcome.payrollItemId;
  await getConnection().getRepository(PayrollRunEmployeeOutcome).update(outcome.id, {
    status: 'PENDING',
    payrollItemId: null,
    failureCategory: null,
    diagnosticCode: null,
    diagnosticMessage: null,
    retryCount: 0,
    claimGeneration: 0,
    lastAttemptAt: null,
  });
  await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt)
    .delete({ outcomeId: outcome.id });
  await getConnection().getRepository(PayrollItem).delete(itemId);
  await getConnection().getRepository(PayrollRun).update(scenario.run.id, {
    generationStatus: 'FAILED',
    completedEmployeeCount: 0,
    failedEmployeeCount: 0,
    employeeCount: scenario.result.items.length - 1,
  });
  return outcome;
}

function integrationTest(name, body) {
  test(name, { skip: !safeDatabaseConfigured }, body);
}

async function invokePermanentCompanyDelete(companyId, userId) {
  const layer = adminRouter.stack.find((candidate) =>
    candidate.route &&
    candidate.route.path === '/companies/:companyId/permanent' &&
    candidate.route.methods.delete
  );
  assert.ok(layer, 'permanent company deletion route is registered');
  const handler = layer.route.stack[layer.route.stack.length - 1].handle;
  const response = {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await handler({
    params: { companyId: String(companyId) },
    user: { id: userId },
  }, response);
  return response;
}

integrationTest('100 employees with one missing salary remain explicitly incomplete', async () => {
  const { run, result } = await createScenario({ employeeCount: 100, missingSalaryCount: 1 });
  assert.equal(run.expectedEmployeeCount, 100);
  assert.equal(run.completedEmployeeCount, 99);
  assert.equal(run.failedEmployeeCount, 1);
  assert.equal(run.generationStatus, 'INCOMPLETE');
  assert.equal(result.items.length, 99);
  assert.equal(result.outcomes.length, 100);
});

integrationTest('inactive companies cannot initialize payroll runs', async () => {
  const { company, actor } = await createScenario();
  await getConnection().getRepository(Company).update(company.id, {
    isActive: false,
    isDeleted: true,
  });

  await assert.rejects(
    PayrollRunService.generatePayrollRun(company.id, 2, 2040, actor.id),
    /Company .* is inactive/
  );
});

integrationTest('multiple employee calculation failures are individually recorded', async () => {
  const { run, result } = await createScenario({ employeeCount: 4, missingSalaryCount: 2 });
  assert.equal(run.expectedEmployeeCount, 4);
  assert.equal(run.completedEmployeeCount, 2);
  assert.equal(run.failedEmployeeCount, 2);
  assert.equal(result.outcomes.filter((outcome) => outcome.status === 'FAILED').length, 2);
  assert.ok(result.outcomes.filter((outcome) => outcome.status === 'FAILED')
    .every((outcome) => outcome.diagnosticCode === 'SALARY_NOT_CONFIGURED'));
});

integrationTest('attendance-disabled and attendance-enabled runs retain existing missing-attendance behavior', async () => {
  const withoutAttendance = await createScenario({ useAttendance: false });
  const withAttendance = await createScenario({ useAttendance: true });
  assert.ok(withoutAttendance.result.items[0].daysPresent > 0);
  assert.equal(withAttendance.result.items[0].daysPresent, 0);
  assert.equal(withAttendance.run.generationStatus, 'COMPLETE');
});

integrationTest('ambiguous salary structures produce a controlled employee failure', async () => {
  const scenario = await createScenario({ missingSalaryCount: 1, ambiguousSalary: true });
  assert.equal(scenario.run.generationStatus, 'INCOMPLETE');
  const outcome = await getConnection().getRepository(PayrollRunEmployeeOutcome)
    .findOne({ where: { payrollRunId: scenario.run.id, employeeId: scenario.employees[0].id } });
  assert.equal(outcome.failureCategory, 'AMBIGUOUS_SALARY');
});

integrationTest('outcome initialization failure rolls back the payroll run', async () => {
  await getConnection().query(`
    CREATE FUNCTION fail_payroll_outcome_insert() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'injected test failure'; END;
    $$ LANGUAGE plpgsql
  `);
  await getConnection().query(`
    CREATE TRIGGER fail_payroll_outcome_insert
    BEFORE INSERT ON payroll_run_employee_outcome
    FOR EACH ROW EXECUTE FUNCTION fail_payroll_outcome_insert()
  `);
  try {
    const companyRepo = getConnection().getRepository(Company);
    const userRepo = getConnection().getRepository(User);
    const company = await companyRepo.save(companyRepo.create({ name: `Init failure ${++sequence}`, isActive: true }));
    const actor = await userRepo.save(userRepo.create({
      name: 'Payroll init actor',
      email: `init-failure-${sequence}@example.test`,
      password: 'integration-test-hash',
      role: 'hr_manager',
      companyId: company.id,
      isActive: true,
    }));
    await seedEligibleEmployees(company, actor, [actor]);
    await seedActivePayrollWorkflow(company, actor);
    await assert.rejects(
      PayrollRunService.generatePayrollRun(company.id, 1, 2040 + sequence, actor.id),
      /injected test failure/
    );
    assert.equal(await getConnection().getRepository(PayrollRun).count({ where: { companyId: company.id } }), 0);
  } finally {
    await getConnection().query('DROP TRIGGER fail_payroll_outcome_insert ON payroll_run_employee_outcome');
    await getConnection().query('DROP FUNCTION fail_payroll_outcome_insert()');
  }
});

integrationTest('concurrent payroll generation requests create only one run for the period', async () => {
  const companyRepo = getConnection().getRepository(Company);
  const userRepo = getConnection().getRepository(User);
  const salaryRepo = getConnection().getRepository(EmployeeSalaryStructure);
  const company = await companyRepo.save(companyRepo.create({
    name: `Concurrent generation ${++sequence}`,
    isActive: true,
  }));
  const actor = await userRepo.save(userRepo.create({
    name: 'Concurrent generation actor',
    email: `concurrent-generation-${sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'hr_manager',
    companyId: company.id,
    isActive: true,
  }));
  await seedEligibleEmployees(company, actor, [actor]);
  await seedActivePayrollWorkflow(company, actor);
  await salaryRepo.save(salaryRepo.create({
    employeeId: actor.id,
    companyId: company.id,
    basicSalary: 50000,
    grossSalary: 50000,
    netSalary: 50000,
    salaryType: 'GROSS',
    totalAllowances: 0,
    totalDeductions: 0,
    isActive: true,
    effectiveFrom: new Date('2020-01-01'),
  }));
  const year = 2045 + sequence;
  const results = await Promise.allSettled([
    PayrollRunService.generatePayrollRun(company.id, 2, year, actor.id),
    PayrollRunService.generatePayrollRun(company.id, 2, year, actor.id),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(await getConnection().getRepository(PayrollRun)
    .count({ where: { companyId: company.id, payrollMonth: 2, payrollYear: year } }), 1);
});

integrationTest('payroll-item persistence failure leaves no item and can be retried with unchanged inputs', async () => {
  await getConnection().query(`
    CREATE FUNCTION fail_payroll_item_insert() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION USING ERRCODE = '08006', MESSAGE = 'injected test failure'; END;
    $$ LANGUAGE plpgsql
  `);
  await getConnection().query(`
    CREATE TRIGGER fail_payroll_item_insert
    BEFORE INSERT ON payroll_item
    FOR EACH ROW EXECUTE FUNCTION fail_payroll_item_insert()
  `);
  let scenario;
  try {
    scenario = await createScenario();
  } finally {
    await getConnection().query('DROP TRIGGER fail_payroll_item_insert ON payroll_item');
    await getConnection().query('DROP FUNCTION fail_payroll_item_insert()');
  }
  assert.equal(scenario.run.generationStatus, 'INCOMPLETE');
  assert.equal(scenario.result.items.length, 0);
  const failed = scenario.result.outcomes.find((outcome) => outcome.status === 'FAILED');
  assert.equal(failed.failureCategory, 'DATABASE_FAILURE');
  const retried = await PayrollRunService.retryFailedEmployee(scenario.run.id, failed.id, scenario.actor.id);
  assert.equal(retried.status, 'COMPLETED');
  assert.ok(retried.payrollItemId);
});

integrationTest('completed outcome and payroll item are persisted as one checked relationship', async () => {
  const { run, result } = await createScenario();
  const outcome = result.outcomes[0];
  assert.equal(outcome.status, 'COMPLETED');
  assert.equal(outcome.payrollItemId, result.items[0].id);
  await assert.rejects(
    getConnection().getRepository(PayrollRunEmployeeOutcome).update(
      { id: outcome.id },
      { status: 'FAILED' }
    )
  );
  assert.equal(await getConnection().getRepository(PayrollItem)
    .count({ where: { payrollRunId: run.id } }), 1);
});

integrationTest('concurrent retries cannot claim an actively processing outcome twice', async () => {
  const scenario = await createScenario({ missingSalaryCount: 1 });
  const outcome = scenario.result.outcomes[0];
  const original = PayrollCalculationService.calculateEmployeePayrollOutcome;
  PayrollCalculationService.calculateEmployeePayrollOutcome = async (...args) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return original.apply(PayrollCalculationService, args);
  };
  try {
    const first = PayrollRunService.retryFailedEmployee(scenario.run.id, outcome.id, scenario.actor.id);
    await new Promise((resolve) => setTimeout(resolve, 30));
    await assert.rejects(
      PayrollRunService.retryFailedEmployee(scenario.run.id, outcome.id, scenario.actor.id),
      /Only failed|changed before retry|already processing/
    );
    await first;
  } finally {
    PayrollCalculationService.calculateEmployeePayrollOutcome = original;
  }
});

integrationTest('retrying a completed employee is rejected without creating another payroll item', async () => {
  const { run, result, actor } = await createScenario();
  await assert.rejects(
    PayrollRunService.retryFailedEmployee(run.id, result.outcomes[0].id, actor.id),
    /Only failed/
  );
  assert.equal(await getConnection().getRepository(PayrollItem)
    .count({ where: { payrollRunId: run.id } }), 1);
});

integrationTest('deleting a draft run archives outcome and attempt history before removing active records', async () => {
  const scenario = await createScenario();
  const outcome = scenario.result.outcomes[0];
  await PayrollRunService.deletePayrollRun(scenario.run.id, scenario.actor.id);
  assert.equal(
    await getConnection().getRepository(PayrollRun).count({ where: { id: scenario.run.id } }),
    0
  );
  assert.equal(
    await getConnection().getRepository(PayrollRunEmployeeOutcome)
      .count({ where: { payrollRunId: scenario.run.id } }),
    0
  );
  assert.equal(
    await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt)
      .count({ where: { outcomeId: outcome.id } }),
    0
  );
  const archived = await getConnection().getRepository(PayrollRunEmployeeOutcomeArchive)
    .findOne({ where: { sourceOutcomeId: outcome.id } });
  assert.equal(archived.companyId, scenario.company.id);
  assert.equal(archived.payrollRunId, scenario.run.id);
  assert.equal(archived.outcomeData.payrollItemId, outcome.payrollItemId);
  assert.equal(archived.attemptsData.length, 1);
  assert.equal(archived.runData.payrollRunId, scenario.run.id);
  assert.equal(archived.runData.companyId, scenario.company.id);
  assert.equal(archived.runData.usesAttendance, false);
  assert.equal(archived.calculationRulesVersion, PAYROLL_CALCULATION_RULES_VERSION);
  assert.equal(archived.itemData.length, 1);
  assert.equal(archived.itemData[0].employeeId, outcome.employeeId);
  assert.equal(archived.itemData[0].grossSalary, '50000.00');
  assert.equal(archived.itemData[0].bankAccountNumber, undefined);
});

integrationTest('deleting a draft with an active claim archives it as interrupted', async () => {
  const scenario = await createScenario();
  const outcome = await resetOneOutcomeToPending(scenario);
  const claim = await PayrollRunService.claimOutcome(outcome.id, scenario.actor.id, {
    resume: true,
    skipActiveProcessing: true,
  });
  assert.equal(claim.recovered, false);

  await PayrollRunService.deletePayrollRun(scenario.run.id, scenario.actor.id);

  const archived = await getConnection().getRepository(PayrollRunEmployeeOutcomeArchive)
    .findOne({ where: { sourceOutcomeId: outcome.id } });
  assert.equal(archived.outcomeData.status, 'FAILED');
  assert.equal(archived.outcomeData.failureCategory, 'PROCESSING_INTERRUPTED');
  assert.equal(archived.attemptsData[0].status, 'FAILED');
  assert.equal(archived.attemptsData[0].failureCategory, 'PROCESSING_INTERRUPTED');
});

integrationTest('permanent company deletion is blocked by archived draft outcome history', async () => {
  const scenario = await createScenario();
  await PayrollRunService.deletePayrollRun(scenario.run.id, scenario.actor.id);
  const systemAdmin = await getConnection().getRepository(User).save({
    name: 'Payroll audit retention admin',
    email: `payroll-audit-admin-${sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'system_admin',
    companyId: scenario.company.id,
    isActive: true,
  });
  const response = await invokePermanentCompanyDelete(scenario.company.id, systemAdmin.id);
  assert.equal(response.statusCode, 409);
  assert.match(response.body.message, /audit history must be retained/);
  assert.ok(await getConnection().getRepository(Company)
    .findOne({ where: { id: scenario.company.id } }));
});

integrationTest('payroll initialization waits for a company deletion-strength lock', async () => {
  const companyRepo = getConnection().getRepository(Company);
  const userRepo = getConnection().getRepository(User);
  const salaryRepo = getConnection().getRepository(EmployeeSalaryStructure);
  const company = await companyRepo.save(companyRepo.create({
    name: `Company lock ${++sequence}`,
    isActive: true,
  }));
  const actor = await userRepo.save(userRepo.create({
    name: 'Company lock actor',
    email: `company-lock-${sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'hr_manager',
    companyId: company.id,
    isActive: true,
  }));
  await seedEligibleEmployees(company, actor, [actor]);
  await seedActivePayrollWorkflow(company, actor);
  await salaryRepo.save(salaryRepo.create({
    employeeId: actor.id,
    companyId: company.id,
    basicSalary: 50000,
    grossSalary: 50000,
    netSalary: 50000,
    salaryType: 'GROSS',
    totalAllowances: 0,
    totalDeductions: 0,
    isActive: true,
    effectiveFrom: new Date('2020-01-01'),
  }));

  let releaseLock;
  let announceLock;
  const lockAcquired = new Promise((resolve) => { announceLock = resolve; });
  const blocker = getConnection().transaction(async (manager) => {
    await manager.getRepository(Company).findOne({
      where: { id: company.id },
      lock: { mode: 'pessimistic_write' },
    });
    announceLock();
    await new Promise((resolve) => { releaseLock = resolve; });
  });
  await lockAcquired;

  const generation = PayrollRunService.generatePayrollRun(
    company.id, 3, 2050 + sequence, actor.id
  );
  try {
    let blockedBackendPid;
    for (let attempt = 0; attempt < 80 && !blockedBackendPid; attempt += 1) {
      const waiting = await getConnection().query(`
        SELECT pid
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND wait_event_type = 'Lock'
          AND query ILIKE '%Company%'
      `);
      if (waiting.length > 0) blockedBackendPid = waiting[0].pid;
      else await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.ok(blockedBackendPid, 'payroll initialization waits on the company row lock');
  } finally {
    releaseLock();
    await blocker;
  }
  const result = await generation;
  assert.equal(result.payrollRun.companyId, company.id);
});

integrationTest('retry with unchanged failed inputs records a new failed attempt safely', async () => {
  const { run, result, actor } = await createScenario({ missingSalaryCount: 1 });
  const outcome = result.outcomes[0];
  const retry = await PayrollRunService.retryFailedEmployee(run.id, outcome.id, actor.id);
  assert.equal(retry.status, 'FAILED');
  assert.equal(retry.retryCount, 1);
  assert.equal(await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt)
    .count({ where: { outcomeId: outcome.id } }), 2);
});

integrationTest('permanent database failures cannot be retried through the direct service', async () => {
  const { run, result, actor } = await createScenario({ missingSalaryCount: 1 });
  const outcome = result.outcomes[0];
  await getConnection().getRepository(PayrollRunEmployeeOutcome).update(outcome.id, {
    status: 'FAILED',
    failureCategory: 'DATABASE_PERMANENT_FAILURE',
    diagnosticCode: 'PAYROLL_DATABASE_OPERATION_FAILED',
    diagnosticMessage: 'Permanent database failure',
  });
  await assert.rejects(
    PayrollRunService.retryFailedEmployee(run.id, outcome.id, actor.id),
    /Permanent database failures require administrator review/
  );
});

integrationTest('retry after salary inputs change is blocked as stale', async () => {
  const { company, employees, run, result, actor } = await createScenario({ missingSalaryCount: 1 });
  const outcome = result.outcomes[0];
  const salaryRepo = getConnection().getRepository(EmployeeSalaryStructure);
  await salaryRepo.save(salaryRepo.create({
    employeeId: employees[0].id,
    companyId: company.id,
    basicSalary: 50000,
    grossSalary: 50000,
    netSalary: 50000,
    salaryType: 'GROSS',
    totalAllowances: 0,
    totalDeductions: 0,
    isActive: true,
    effectiveFrom: new Date('2020-01-01'),
  }));
  const retry = await PayrollRunService.retryFailedEmployee(run.id, outcome.id, actor.id);
  assert.equal(retry.status, 'FAILED');
  assert.equal(retry.failureCategory, 'STALE_INPUTS');
  assert.equal(await getConnection().getRepository(PayrollItem)
    .count({ where: { payrollRunId: run.id } }), 0);
});

integrationTest('a failed run resumes pending outcomes without recalculating completed employees or duplicating items', async () => {
  const scenario = await createScenario({ employeeCount: 2 });
  const pending = await resetOneOutcomeToPending(scenario);
  const completed = scenario.result.outcomes[1];
  const completedAttemptCount = await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt)
    .count({ where: { outcomeId: completed.id } });

  const resumed = await PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id);
  const refreshedCompleted = resumed.outcomes.find((outcome) => outcome.id === completed.id);
  const refreshedPending = resumed.outcomes.find((outcome) => outcome.id === pending.id);

  assert.equal(resumed.payrollRun.generationStatus, 'COMPLETE');
  assert.equal(resumed.payrollRun.completedEmployeeCount, 2);
  assert.equal(resumed.items.length, 2);
  assert.equal(refreshedPending.status, 'COMPLETED');
  assert.equal(refreshedCompleted.payrollItemId, completed.payrollItemId);
  assert.equal(await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt)
    .count({ where: { outcomeId: completed.id } }), completedAttemptCount);
  assert.equal(await getConnection().getRepository(PayrollItem)
    .count({ where: { payrollRunId: scenario.run.id, employeeId: pending.employeeId } }), 1);
});

integrationTest('stale processing outcomes are safely reclaimed and retain interrupted attempt history', async () => {
  const scenario = await createScenario({ employeeCount: 2 });
  const outcome = scenario.result.outcomes[0];
  const priorItemId = outcome.payrollItemId;
  const outcomeRepo = getConnection().getRepository(PayrollRunEmployeeOutcome);
  const attemptRepo = getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt);

  await outcomeRepo.update(outcome.id, {
    status: 'PROCESSING',
    payrollItemId: null,
    lastAttemptAt: new Date(Date.now() - 16 * 60 * 1000),
    failureCategory: null,
    diagnosticCode: null,
    diagnosticMessage: null,
  });
  await attemptRepo.update(
    { outcomeId: outcome.id, attemptNumber: 1 },
    { status: 'PROCESSING', completedAt: null, failureCategory: null, diagnosticCode: null, diagnosticMessage: null }
  );
  await getConnection().getRepository(PayrollItem).delete(priorItemId);
  await getConnection().getRepository(PayrollRun).update(scenario.run.id, {
    generationStatus: 'FAILED',
    completedEmployeeCount: 1,
    employeeCount: 1,
  });

  const resumed = await PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id);
  const attempts = await attemptRepo.find({
    where: { outcomeId: outcome.id },
    order: { attemptNumber: 'ASC' },
  });
  assert.equal(resumed.payrollRun.generationStatus, 'COMPLETE');
  assert.equal(resumed.items.filter((item) => item.employeeId === outcome.employeeId).length, 1);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].failureCategory, 'PROCESSING_INTERRUPTED');
  assert.equal(attempts[1].status, 'COMPLETED');
});

integrationTest('completed attempts are not overwritten by stale processing recovery', async () => {
  const scenario = await createScenario();
  const outcome = scenario.result.outcomes[0];
  const attemptRepo = getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt);
  await getConnection().getRepository(PayrollRunEmployeeOutcome).update(outcome.id, {
    status: 'PROCESSING',
    payrollItemId: null,
    lastAttemptAt: new Date(Date.now() - 16 * 60 * 1000),
    failureCategory: null,
    diagnosticCode: null,
    diagnosticMessage: null,
  });
  await attemptRepo.update(
    { outcomeId: outcome.id, attemptNumber: 1 },
    { status: 'COMPLETED', completedAt: new Date(), failureCategory: null, diagnosticCode: null, diagnosticMessage: null }
  );
  await assert.rejects(
    PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id),
    /claim history is inconsistent/
  );
  const attempt = await attemptRepo.findOne({
    where: { outcomeId: outcome.id, attemptNumber: 1 },
  });
  assert.equal(attempt.status, 'COMPLETED');
});

integrationTest('a consistent completed run resumes as a no-op without changing frozen records', async () => {
  const scenario = await createScenario();
  const attemptRepo = getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt);
  const populationRepo = getConnection().getRepository(PayrollRunEmployeePopulation);
  const reconciliationRepo = getConnection().getRepository(PayrollRunEmployeePopulationReconciliation);
  const attemptsBefore = await attemptRepo.find({
    where: { outcomeId: In(scenario.result.outcomes.map((outcome) => outcome.id)) },
    order: { outcomeId: 'ASC', attemptNumber: 'ASC' },
  });
  const populationBefore = await populationRepo.find({
    where: { payrollRunId: scenario.run.id },
    order: { employeeId: 'ASC' },
  });
  const reconciliationsBefore = await reconciliationRepo.find({
    where: { payrollRunId: scenario.run.id },
    order: { employeeId: 'ASC', reconciliationVersion: 'ASC' },
  });
  const itemIdsBefore = scenario.result.items.map((item) => item.id);
  const originalCalculate = PayrollCalculationService.calculateEmployeePayrollOutcome;
  let calculationCount = 0;
  PayrollCalculationService.calculateEmployeePayrollOutcome = async () => {
    calculationCount += 1;
    throw new Error('A consistent completed run must not recalculate payroll');
  };
  let resumed;
  try {
    resumed = await PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id);
  } finally {
    PayrollCalculationService.calculateEmployeePayrollOutcome = originalCalculate;
  }

  assert.equal(calculationCount, 0);
  assert.equal(resumed.payrollRun.generationStatus, 'COMPLETE');
  assert.deepEqual(resumed.items.map((item) => item.id), itemIdsBefore);
  assert.deepEqual(
    (await attemptRepo.find({
      where: { outcomeId: In(scenario.result.outcomes.map((outcome) => outcome.id)) },
      order: { outcomeId: 'ASC', attemptNumber: 'ASC' },
    })).map((attempt) => [attempt.id, attempt.outcomeId, attempt.attemptNumber, attempt.claimGeneration, attempt.status]),
    attemptsBefore.map((attempt) => [attempt.id, attempt.outcomeId, attempt.attemptNumber, attempt.claimGeneration, attempt.status])
  );
  assert.deepEqual(
    (await populationRepo.find({
      where: { payrollRunId: scenario.run.id },
      order: { employeeId: 'ASC' },
    })).map((member) => [
      member.employeeId,
      member.eligibilityHistoryId,
      member.eligibilityVersion,
      member.reconciliationRequired,
      member.reconciliationVersion,
    ]),
    populationBefore.map((member) => [
      member.employeeId,
      member.eligibilityHistoryId,
      member.eligibilityVersion,
      member.reconciliationRequired,
      member.reconciliationVersion,
    ])
  );
  assert.deepEqual(
    await reconciliationRepo.find({
      where: { payrollRunId: scenario.run.id },
      order: { employeeId: 'ASC', reconciliationVersion: 'ASC' },
    }),
    reconciliationsBefore
  );
});

integrationTest('a corrupt completed run is rejected without rewriting outcome or frozen history', async () => {
  const scenario = await createScenario();
  const outcome = scenario.result.outcomes[0];
  const attemptRepo = getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt);
  const populationRepo = getConnection().getRepository(PayrollRunEmployeePopulation);
  const reconciliationRepo = getConnection().getRepository(PayrollRunEmployeePopulationReconciliation);
  const attempt = await attemptRepo.findOne({
    where: { outcomeId: outcome.id, attemptNumber: 1 },
  });
  await attemptRepo.update(attempt.id, {
    status: 'FAILED',
    completedAt: new Date(),
    failureCategory: 'CALCULATION_FAILURE',
    diagnosticCode: 'PAYROLL_CALCULATION_FAILED',
    diagnosticMessage: 'Corrupt completed attempt fixture',
  });
  const frozenPopulationBefore = await populationRepo.find({
    where: { payrollRunId: scenario.run.id },
    order: { employeeId: 'ASC' },
  });
  const reconciliationsBefore = await reconciliationRepo.find({
    where: { payrollRunId: scenario.run.id },
    order: { employeeId: 'ASC', reconciliationVersion: 'ASC' },
  });

  await assert.rejects(
    PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id),
    /claim history is inconsistent/
  );

  const unchangedAttempt = await attemptRepo.findOne({ where: { id: attempt.id } });
  assert.equal(unchangedAttempt.status, 'FAILED');
  assert.equal(unchangedAttempt.diagnosticMessage, 'Corrupt completed attempt fixture');
  assert.equal((await getConnection().getRepository(PayrollRun)
    .findOne({ where: { id: scenario.run.id } })).generationStatus, 'COMPLETE');
  assert.deepEqual(
    (await populationRepo.find({
      where: { payrollRunId: scenario.run.id },
      order: { employeeId: 'ASC' },
    })).map((member) => [
      member.employeeId,
      member.eligibilityHistoryId,
      member.eligibilityVersion,
      member.reconciliationRequired,
      member.reconciliationVersion,
    ]),
    frozenPopulationBefore.map((member) => [
      member.employeeId,
      member.eligibilityHistoryId,
      member.eligibilityVersion,
      member.reconciliationRequired,
      member.reconciliationVersion,
    ])
  );
  assert.deepEqual(
    await reconciliationRepo.find({
      where: { payrollRunId: scenario.run.id },
      order: { employeeId: 'ASC', reconciliationVersion: 'ASC' },
    }),
    reconciliationsBefore
  );
});

integrationTest('failed attempts are not overwritten by stale processing recovery', async () => {
  const scenario = await createScenario();
  const outcome = scenario.result.outcomes[0];
  const attemptRepo = getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt);
  await getConnection().getRepository(PayrollRunEmployeeOutcome).update(outcome.id, {
    status: 'PROCESSING',
    payrollItemId: null,
    lastAttemptAt: new Date(Date.now() - 16 * 60 * 1000),
    failureCategory: null,
    diagnosticCode: null,
    diagnosticMessage: null,
  });
  await attemptRepo.update(
    { outcomeId: outcome.id, attemptNumber: 1 },
    {
      status: 'FAILED',
      completedAt: new Date(),
      failureCategory: 'CALCULATION_FAILURE',
      diagnosticCode: 'PAYROLL_CALCULATION_FAILED',
      diagnosticMessage: 'Existing failed attempt',
    }
  );
  await assert.rejects(
    PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id),
    /claim history is inconsistent/
  );
  const attempt = await attemptRepo.findOne({
    where: { outcomeId: outcome.id, attemptNumber: 1 },
  });
  assert.equal(attempt.status, 'FAILED');
  assert.equal(attempt.diagnosticMessage, 'Existing failed attempt');
});

integrationTest('superseded attempt generations are not reclaimed', async () => {
  const scenario = await createScenario();
  const outcome = scenario.result.outcomes[0];
  const attemptRepo = getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt);
  await getConnection().getRepository(PayrollRunEmployeeOutcome).update(outcome.id, {
    status: 'PROCESSING',
    payrollItemId: null,
    claimGeneration: 2,
    lastAttemptAt: new Date(Date.now() - 16 * 60 * 1000),
    failureCategory: null,
    diagnosticCode: null,
    diagnosticMessage: null,
  });
  await attemptRepo.update(
    { outcomeId: outcome.id, attemptNumber: 1 },
    { claimGeneration: 1, status: 'PROCESSING', completedAt: null }
  );
  await assert.rejects(
    PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id),
    /claim history is inconsistent/
  );
  const attempt = await attemptRepo.findOne({
    where: { outcomeId: outcome.id, attemptNumber: 1 },
  });
  assert.equal(attempt.claimGeneration, 1);
  assert.equal(attempt.status, 'PROCESSING');
});

integrationTest('inconsistent outcome attempt counts are rejected without rewriting history', async () => {
  const scenario = await createScenario();
  const outcome = scenario.result.outcomes[0];
  await getConnection().getRepository(PayrollRunEmployeeOutcome).update(outcome.id, {
    status: 'PROCESSING',
    payrollItemId: null,
    retryCount: 2,
    lastAttemptAt: new Date(Date.now() - 16 * 60 * 1000),
    failureCategory: null,
    diagnosticCode: null,
    diagnosticMessage: null,
  });
  await assert.rejects(
    PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id),
    /no recorded attempt/
  );
  const attempts = await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt)
    .find({ where: { outcomeId: outcome.id }, order: { attemptNumber: 'ASC' } });
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].attemptNumber, 1);
});

integrationTest('a stale processing outcome with an existing item is reconciled without recalculation or duplication', async () => {
  const scenario = await createScenario();
  const outcome = scenario.result.outcomes[0];
  const existingItemId = outcome.payrollItemId;
  await getConnection().getRepository(PayrollRunEmployeeOutcome).update(outcome.id, {
    status: 'PROCESSING',
    payrollItemId: null,
    lastAttemptAt: new Date(Date.now() - 16 * 60 * 1000),
    failureCategory: null,
    diagnosticCode: null,
    diagnosticMessage: null,
  });
  await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt).update(
    { outcomeId: outcome.id, attemptNumber: 1 },
    { status: 'PROCESSING', completedAt: null, failureCategory: null, diagnosticCode: null, diagnosticMessage: null }
  );
  await getConnection().getRepository(PayrollRun).update(scenario.run.id, {
    generationStatus: 'FAILED',
    completedEmployeeCount: 0,
  });
  const original = PayrollCalculationService.calculateEmployeePayrollOutcome;
  let calculations = 0;
  PayrollCalculationService.calculateEmployeePayrollOutcome = async () => {
    calculations += 1;
    throw new Error('Recovery must not recalculate an existing item');
  };
  try {
    const resumed = await PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id);
    assert.equal(resumed.payrollRun.generationStatus, 'COMPLETE');
  } finally {
    PayrollCalculationService.calculateEmployeePayrollOutcome = original;
  }
  assert.equal(calculations, 0);
  assert.equal(await getConnection().getRepository(PayrollItem)
    .count({ where: { payrollRunId: scenario.run.id, employeeId: outcome.employeeId } }), 1);
  assert.equal((await getConnection().getRepository(PayrollRunEmployeeOutcome)
    .findOne({ where: { id: outcome.id } })).payrollItemId, existingItemId);
});

integrationTest('concurrent resume requests claim a pending outcome only once', async () => {
  const scenario = await createScenario();
  const pending = await resetOneOutcomeToPending(scenario);
  const original = PayrollCalculationService.calculateEmployeePayrollOutcome;
  PayrollCalculationService.calculateEmployeePayrollOutcome = async (...args) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return original.apply(PayrollCalculationService, args);
  };
  try {
    await Promise.all([
      PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id),
      PayrollRunService.resumePayrollRun(scenario.run.id, scenario.actor.id),
    ]);
  } finally {
    PayrollCalculationService.calculateEmployeePayrollOutcome = original;
  }
  assert.equal(await getConnection().getRepository(PayrollItem)
    .count({ where: { payrollRunId: scenario.run.id, employeeId: pending.employeeId } }), 1);
  assert.equal(await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt)
    .count({ where: { outcomeId: pending.id } }), 1);
  assert.equal((await getConnection().getRepository(PayrollRun)
    .findOne({ where: { id: scenario.run.id } })).generationStatus, 'COMPLETE');
});

integrationTest('simultaneous outcome claims create one attempt and one current fencing generation', async () => {
  const scenario = await createScenario();
  const pending = await resetOneOutcomeToPending(scenario);
  const claims = await Promise.all([
    PayrollRunService.claimOutcome(pending.id, scenario.actor.id, {
      resume: true,
      skipActiveProcessing: true,
    }),
    PayrollRunService.claimOutcome(pending.id, scenario.actor.id, {
      resume: true,
      skipActiveProcessing: true,
    }),
  ]);
  const activeClaims = claims.filter((claim) => !claim.recovered);
  assert.equal(activeClaims.length, 1);
  assert.equal(await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt)
    .count({ where: { outcomeId: pending.id } }), 1);
  const persisted = await getConnection().getRepository(PayrollRunEmployeeOutcome)
    .findOne({ where: { id: pending.id } });
  assert.equal(persisted.claimGeneration, activeClaims[0].claimGeneration);
  await PayrollRunService.processClaimedOutcome(activeClaims[0]);
  await PayrollRunService.refreshGenerationState(scenario.run.id);
  assert.equal((await getConnection().getRepository(PayrollRunEmployeeOutcome)
    .findOne({ where: { id: pending.id } })).status, 'COMPLETED');
});

integrationTest('a reclaimed claim fences stale worker completion and failure writes', async () => {
  const scenario = await createScenario();
  const pending = await resetOneOutcomeToPending(scenario);
  const claimA = await PayrollRunService.claimOutcome(pending.id, scenario.actor.id, {
    resume: true,
    skipActiveProcessing: true,
  });
  assert.equal(claimA.recovered, false);

  await getConnection().getRepository(PayrollRunEmployeeOutcome).update(pending.id, {
    lastAttemptAt: new Date(Date.now() - 16 * 60 * 1000),
  });
  const claimB = await PayrollRunService.claimOutcome(pending.id, scenario.actor.id, {
    resume: true,
    skipActiveProcessing: true,
  });
  assert.equal(claimB.recovered, false);
  assert.ok(claimB.claimGeneration > claimA.claimGeneration);
  await PayrollRunService.processClaimedOutcome(claimB);
  await PayrollRunService.refreshGenerationState(scenario.run.id);

  await assert.rejects(
    PayrollRunService.processClaimedOutcome(claimA),
    /claim is stale/
  );
  assert.equal(await PayrollRunService.failClaimIfOwned(
    claimA,
    Object.assign(new Error('stale worker error'), { name: 'QueryFailedError', driverError: { code: '08006' } })
  ), false);

  const outcome = await getConnection().getRepository(PayrollRunEmployeeOutcome)
    .findOne({ where: { id: pending.id } });
  const attempts = await getConnection().getRepository(PayrollRunEmployeeOutcomeAttempt)
    .find({ where: { outcomeId: pending.id }, order: { attemptNumber: 'ASC' } });
  assert.equal(outcome.status, 'COMPLETED');
  assert.equal(outcome.claimGeneration, claimB.claimGeneration);
  assert.equal(attempts[0].failureCategory, 'PROCESSING_INTERRUPTED');
  assert.equal(attempts[1].status, 'COMPLETED');
  assert.equal(await getConnection().getRepository(PayrollItem)
    .count({ where: { payrollRunId: scenario.run.id, employeeId: pending.employeeId } }), 1);
  assert.equal((await getConnection().getRepository(PayrollRun)
    .findOne({ where: { id: scenario.run.id } })).generationStatus, 'COMPLETE');
});

integrationTest('period boundaries change the employee input fingerprint', async () => {
  const { company, employees, run } = await createScenario();
  const januaryFingerprint = await PayrollCalculationService.getPayrollInputFingerprint(
    employees[0].id, company.id, run.payPeriodStart, run.payPeriodEnd, false
  );
  const februaryEnd = new Date(run.payPeriodEnd);
  februaryEnd.setDate(februaryEnd.getDate() - 1);
  const changedPeriodFingerprint = await PayrollCalculationService.getPayrollInputFingerprint(
    employees[0].id, company.id, run.payPeriodStart, februaryEnd, false
  );
  assert.notEqual(januaryFingerprint, changedPeriodFingerprint);
});

integrationTest('duplicate company payroll settings abort run initialization instead of selecting arbitrarily', async () => {
  const settingRepo = getConnection().getRepository(PayrollSetting);
  let company;
  await assert.rejects(
    createScenario({
      beforeGeneration: async (scenario) => {
        company = scenario.company;
        await settingRepo.save(settingRepo.create({ companyId: company.id }));
        await settingRepo.save(settingRepo.create({ companyId: company.id }));
      },
    }),
    /Multiple payroll settings/
  );
  assert.equal(await getConnection().getRepository(PayrollRun)
    .count({ where: { companyId: company.id } }), 0);
});

integrationTest('incomplete run submission is blocked through the submission service', async () => {
  const { run, actor } = await createScenario({ missingSalaryCount: 1 });
  await assert.rejects(
    PayrollRunService.submitForReview(run.id, actor.id),
    /generation is incomplete/
  );
});

integrationTest('direct CEO submission rejects incomplete runs', async () => {
  const { run, actor } = await createScenario({ missingSalaryCount: 1 });
  await assert.rejects(
    PayrollApprovalService.submitForCEOApproval(run.id, actor.id),
    /generation is incomplete/
  );
});

integrationTest('payment transitions reject incomplete runs when invoked directly', async () => {
  const scenario = await createScenario({ missingSalaryCount: 1 });
  const financeManager = await getConnection().getRepository(User).save({
    name: 'Test Finance Manager',
    email: `finance-${sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'finance_manager',
    companyId: scenario.company.id,
    isActive: true,
  });
  const runRepo = getConnection().getRepository(PayrollRun);
  await runRepo.update(scenario.run.id, { status: 'APPROVED' });
  await assert.rejects(
    PayrollApprovalService.markAsProcessingPayment(scenario.run.id, financeManager.id),
    /generation is incomplete/
  );
  await runRepo.update(scenario.run.id, { status: 'PROCESSING_PAYMENT' });
  await assert.rejects(
    PayrollApprovalService.markAsPaid(scenario.run.id, financeManager.id, 'TEST-REFERENCE'),
    /generation is incomplete/
  );
  assert.equal((await runRepo.findOne({ where: { id: scenario.run.id } })).status, 'PROCESSING_PAYMENT');
});

integrationTest('direct finance approval rejects incomplete runs', async () => {
  const scenario = await createScenario({ missingSalaryCount: 1 });
  const financeManager = await getConnection().getRepository(User).save({
    name: 'Test Finance Manager',
    email: `finance-direct-${sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'finance_manager',
    companyId: scenario.company.id,
    isActive: true,
  });
  await getConnection().getRepository(PayrollRun).update(scenario.run.id, {
    status: 'PENDING_FINANCE_APPROVAL',
  });
  await assert.rejects(
    PayrollApprovalService.approveByFinance(scenario.run.id, financeManager.id),
    /generation is incomplete/
  );
});

integrationTest('direct CEO approval service invocation cannot approve an incomplete run', async () => {
  const { company, run } = await createScenario({ missingSalaryCount: 1 });
  const ceo = await getConnection().getRepository(User).save({
    name: 'Test CEO',
    email: `ceo-${sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'ceo',
    companyId: company.id,
    isActive: true,
  });
  await getConnection().getRepository(PayrollRun).update(run.id, { status: 'PENDING_CEO_APPROVAL' });
  await assert.rejects(
    PayrollApprovalService.approveByCEO(run.id, ceo.id),
    /generation is incomplete/
  );
});

integrationTest('outcomes cannot be retried through a different payroll run', async () => {
  const first = await createScenario({ missingSalaryCount: 1 });
  const second = await createScenario({ missingSalaryCount: 1 });
  await assert.rejects(
    PayrollRunService.retryFailedEmployee(second.run.id, first.result.outcomes[0].id, second.actor.id),
    /not found/
  );
});

integrationTest('legacy payroll runs without outcome rows remain compatible with completeness checks', async () => {
  const { company, run } = await createLegacyRunScenario({ employeeCount: 1 });
  const employee = await getConnection().getRepository(User).save({
    name: 'Legacy payroll employee',
    email: `legacy-employee-${++sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'employee',
    companyId: company.id,
    isActive: true,
  });
  await createLegacyPayrollItem(run, employee);
  await assert.doesNotReject(PayrollRunService.assertGenerationComplete(run.id));
});

integrationTest('historical fallback rejects cross-company employee ownership', async () => {
  const scenario = await createLegacyRunScenario({ employeeCount: 1 });
  const otherCompany = await getConnection().getRepository(Company).save({
    name: `Historical cross-company ${++sequence}`,
    isActive: true,
  });
  const otherEmployee = await getConnection().getRepository(User).save({
    name: 'Cross-company employee',
    email: `cross-company-${sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'employee',
    companyId: otherCompany.id,
    isActive: true,
  });
  await createLegacyPayrollItem(scenario.run, otherEmployee);
  await assert.rejects(
    PayrollRunService.assertGenerationComplete(scenario.run.id),
    /employee ownership/
  );
});

integrationTest('historical fallback rejects duplicate employee payroll items', async () => {
  const scenario = await createLegacyRunScenario({ employeeCount: 2 });
  const employee = await getConnection().getRepository(User).save({
    name: 'Legacy duplicate employee',
    email: `legacy-duplicate-${++sequence}@example.test`,
    password: 'integration-test-hash',
    role: 'employee',
    companyId: scenario.company.id,
    isActive: true,
  });
  await createLegacyPayrollItem(scenario.run, employee);
  await createLegacyPayrollItem(scenario.run, employee);
  await assert.rejects(
    PayrollRunService.assertGenerationComplete(scenario.run.id),
    /employee IDs are not distinct/
  );
});

integrationTest('historical payroll item foreign keys reject missing employees', async () => {
  const scenario = await createScenario();
  await assert.rejects(
    getConnection().getRepository(PayrollItem).save({
      payrollRunId: scenario.run.id,
      employeeId: 999999,
      companyId: scenario.company.id,
      employeeName: 'Missing employee',
      basicSalary: 50000,
      grossSalary: 50000,
      netSalary: 50000,
      totalAllowances: 0,
      totalDeductions: 0,
      employerContributions: 0,
      workingDaysInPeriod: 0,
      daysPresent: 0,
      daysAbsent: 0,
      unpaidLeaveDays: 0,
      loanDeductions: 0,
      advanceDeductions: 0,
      otherDeductions: 0,
      status: 'PENDING',
    }),
    error => error.code === '23503'
  );
});

integrationTest('successful payroll item values match the existing calculation result', async () => {
  const { company, employees, run, result } = await createScenario();
  const expected = await PayrollCalculationService.calculateEmployeePayroll(
    employees[0].id,
    company.id,
    run.payPeriodStart,
    run.payPeriodEnd,
    false
  );
  assert.equal(Number(result.items[0].grossSalary), expected.grossSalary);
  assert.equal(Number(result.items[0].netSalary), expected.netSalary);
  assert.equal(result.outcomes[0].status, 'COMPLETED');
});

