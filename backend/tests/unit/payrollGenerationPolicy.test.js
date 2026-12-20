const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { getMetadataArgsStorage } = require('typeorm');
const {
  payrollInputsHaveChanged,
  reconcilePayrollGeneration,
} = require('../../dist/services/payrollGenerationPolicy');
const {
  PAYROLL_CALCULATION_RULES_VERSION,
  classifyDatabaseFailure,
  fingerprintPayrollInputs,
  selectApplicableSalaryStructure,
} = require('../../dist/services/PayrollCalculationService');
const { PayrollRun } = require('../../dist/entity/PayrollRun');
const { PayrollRunEmployeeOutcome } = require('../../dist/entity/PayrollRunEmployeeOutcome');
const { PayrollRunEmployeeOutcomeAttempt } = require('../../dist/entity/PayrollRunEmployeeOutcomeAttempt');
const { PayrollRunEmployeeOutcomeArchive } = require('../../dist/entity/PayrollRunEmployeeOutcomeArchive');

function completeRecords(count, runId = 1, companyId = 1) {
  const outcomes = [];
  const items = [];
  for (let employeeId = 1; employeeId <= count; employeeId += 1) {
    outcomes.push({
      employeeId,
      status: 'COMPLETED',
      payrollItemId: employeeId + 100,
    });
    items.push({
      id: employeeId + 100,
      payrollRunId: runId,
      employeeId,
      companyId,
    });
  }
  return { outcomes, items };
}

test('100 employees with one failed outcome reconcile as incomplete, never complete', () => {
  const records = completeRecords(99);
  records.outcomes.push({
    employeeId: 100,
    status: 'FAILED',
    payrollItemId: undefined,
  });
  const result = reconcilePayrollGeneration(100, 1, 1, records.outcomes, records.items);
  assert.equal(result.generationStatus, 'INCOMPLETE');
  assert.equal(result.completedEmployeeCount, 99);
  assert.equal(result.failedEmployeeCount, 1);
  assert.equal(result.complete, false);
});

test('multiple failed employee outcomes remain explicitly counted', () => {
  const result = reconcilePayrollGeneration(3, 1, 1, [
    { employeeId: 1, status: 'COMPLETED', payrollItemId: 101 },
    { employeeId: 2, status: 'FAILED' },
    { employeeId: 3, status: 'FAILED' },
  ], [{
    id: 101,
    payrollRunId: 1,
    employeeId: 1,
    companyId: 1,
  }]);
  assert.equal(result.generationStatus, 'INCOMPLETE');
  assert.equal(result.completedEmployeeCount, 1);
  assert.equal(result.failedEmployeeCount, 2);
});

test('pending and processing outcomes cannot complete a payroll run', () => {
  const result = reconcilePayrollGeneration(1, 1, 1, [
    { employeeId: 1, status: 'PROCESSING' },
  ], []);
  assert.equal(result.generationStatus, 'GENERATING');
  assert.equal(result.complete, false);
});

test('completion requires a matching item for every employee outcome', () => {
  const records = completeRecords(2);
  records.items[1].companyId = 2;
  const result = reconcilePayrollGeneration(2, 1, 1, records.outcomes, records.items);
  assert.equal(result.complete, false);
  assert.equal(result.generationStatus, 'INCOMPLETE');
});

test('input fingerprints distinguish unchanged and stale retry inputs', () => {
  assert.equal(payrollInputsHaveChanged('a'.repeat(64), 'a'.repeat(64)), false);
  assert.equal(payrollInputsHaveChanged('a'.repeat(64), 'b'.repeat(64)), true);
  assert.equal(payrollInputsHaveChanged('a'.repeat(64), undefined), false);
});

test('payroll input fingerprints include period boundaries and rules version', () => {
  const january = {
    payPeriodStart: '2035-01-01',
    payPeriodEnd: '2035-01-31',
  };
  const february = {
    payPeriodStart: '2035-02-01',
    payPeriodEnd: '2035-02-28',
  };
  assert.notEqual(fingerprintPayrollInputs(january), fingerprintPayrollInputs(february));
  assert.notEqual(
    fingerprintPayrollInputs(january, PAYROLL_CALCULATION_RULES_VERSION),
    fingerprintPayrollInputs(january, `${PAYROLL_CALCULATION_RULES_VERSION}-next`)
  );
});

test('salary structure selection uses stable ID ordering for equivalent ties', () => {
  const createdAt = new Date('2030-01-01T00:00:00.000Z');
  const base = {
    effectiveFrom: new Date('2030-01-01T00:00:00.000Z'),
    createdAt,
    isActive: true,
    grossSalary: 50000,
    basicSalary: 50000,
    totalAllowances: 0,
    allowanceBreakdown: [],
  };
  const selected = selectApplicableSalaryStructure([
    { ...base, id: 20 },
    { ...base, id: 10 },
  ], new Date('2030-01-01T00:00:00.000Z'));
  assert.equal(selected.id, 10);
});

test('conflicting salary structures with equal effective and creation dates are rejected', () => {
  const createdAt = new Date('2030-01-01T00:00:00.000Z');
  const base = {
    effectiveFrom: new Date('2030-01-01T00:00:00.000Z'),
    createdAt,
    isActive: true,
    grossSalary: 50000,
    totalAllowances: 0,
    allowanceBreakdown: [],
  };
  assert.throws(() => selectApplicableSalaryStructure([
    { ...base, id: 10, basicSalary: 50000 },
    { ...base, id: 20, basicSalary: 45000 },
  ], new Date('2030-01-01T00:00:00.000Z')), /Ambiguous overlapping/);
});

function migrationCheckExpression(sql, name) {
  const marker = `CONSTRAINT "${name}"`;
  const markerIndex = sql.indexOf(marker);
  assert.notEqual(markerIndex, -1, `Migration is missing ${name}`);
  const checkIndex = sql.indexOf('CHECK', markerIndex);
  assert.notEqual(checkIndex, -1, `Migration is missing CHECK for ${name}`);
  const openIndex = sql.indexOf('(', checkIndex);
  assert.notEqual(openIndex, -1, `Migration has malformed CHECK for ${name}`);

  let depth = 0;
  let singleQuoted = false;
  let doubleQuoted = false;
  for (let index = openIndex; index < sql.length; index += 1) {
    const character = sql[index];
    const next = sql[index + 1];
    if (singleQuoted) {
      if (character === "'" && next === "'") index += 1;
      else if (character === "'") singleQuoted = false;
      continue;
    }
    if (doubleQuoted) {
      if (character === '"' && next === '"') index += 1;
      else if (character === '"') doubleQuoted = false;
      continue;
    }
    if (character === "'") singleQuoted = true;
    else if (character === '"') doubleQuoted = true;
    else if (character === '(') depth += 1;
    else if (character === ')') {
      depth -= 1;
      if (depth === 0) return sql.slice(openIndex + 1, index);
    }
  }
  assert.fail(`Migration has unbalanced CHECK for ${name}`);
}

function normalizedSql(expression) {
  return expression.replace(/\s+/g, '').toLowerCase();
}

test('outcome migration constraints match TypeORM metadata and guarded rollback', () => {
  const migration = fs.readFileSync(path.join(
    __dirname,
    '../../migrations/2026-12-19-add-payroll-run-employee-outcomes.sql'
  ), 'utf8');
  const rollback = fs.readFileSync(path.join(
    __dirname,
    '../../migrations/rollback-2026-12-19-add-payroll-run-employee-outcomes.sql'
  ), 'utf8');
  const metadata = getMetadataArgsStorage();
  const entityChecks = [
    [PayrollRun, [
      'ck_payroll_run_generation_status',
      'ck_payroll_run_generation_counts',
    ]],
    [PayrollRunEmployeeOutcome, [
      'ck_payroll_outcome_status',
      'ck_payroll_outcome_item_matches_status',
      'ck_payroll_outcome_failure_category',
      'ck_payroll_outcome_failure_details',
    ]],
    [PayrollRunEmployeeOutcomeAttempt, [
      'ck_payroll_outcome_attempt_status',
      'ck_payroll_outcome_attempt_completion',
      'ck_payroll_outcome_attempt_failure_category',
      'ck_payroll_outcome_attempt_failure_details',
    ]],
    [PayrollRunEmployeeOutcomeArchive, [
      'ck_payroll_outcome_archive_json_shapes',
    ]],
  ];

  for (const [target, names] of entityChecks) {
    const registeredChecks = metadata.checks.filter((check) => check.target === target);
    for (const name of names) {
      const entityCheck = registeredChecks.find((check) => check.name === name);
      assert.ok(entityCheck, `TypeORM metadata is missing ${name}`);
      assert.equal(
        normalizedSql(entityCheck.expression),
        normalizedSql(migrationCheckExpression(migration, name)),
        `${name} differs between TypeORM metadata and SQL migration`
      );
    }
  }
  assert.match(migration, /"completedAt" TIMESTAMP NULL/);
  assert.match(migration, /ON DELETE RESTRICT/);
  assert.doesNotMatch(migration, /CREATE INDEX "IDX_payroll_outcome_attempt_outcome"/);
  assert.match(rollback, /Cannot roll back payroll outcomes after audit history has been recorded/);
  assert.match(rollback, /BEGIN;/);
  assert.match(rollback, /pg_advisory_xact_lock\(1464288344, 1\)/);
});

test('database classifier retries availability errors but not permanent query failures', () => {
  const transient = Object.assign(new Error('private database detail'), {
    name: 'QueryFailedError',
    driverError: { code: '08006' },
  });
  const deadlock = Object.assign(new Error('deadlock'), {
    name: 'QueryFailedError',
    driverError: { code: '40P01' },
  });
  const constraint = Object.assign(new Error('constraint detail'), {
    name: 'QueryFailedError',
    driverError: { code: '23505' },
  });
  assert.equal(classifyDatabaseFailure(transient), 'TRANSIENT');
  assert.equal(classifyDatabaseFailure(deadlock), 'TRANSIENT');
  assert.equal(classifyDatabaseFailure(constraint), 'PERMANENT');
  assert.equal(classifyDatabaseFailure(new Error('calculation error')), null);
});

test('calculation source changes require a manually maintained rules-version digest', () => {
  const sourceFiles = [
    '../../src/services/PayrollCalculationService.ts',
    '../../src/services/PayrollDeductionService.ts',
    '../../src/services/shiftAttendance.ts',
  ];
  const calculationSource = sourceFiles.map((file) =>
    fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n')
  ).join('\0');
  const digest = createHash('sha256').update(calculationSource).digest('hex').slice(0, 12);
  assert.match(PAYROLL_CALCULATION_RULES_VERSION, /^workflex-payroll-calculation-v\d+-[a-f0-9]{12}$/);
  assert.equal(
    PAYROLL_CALCULATION_RULES_VERSION.split('-').pop(),
    digest,
    'Update payrollCalculationRulesVersion.ts with the new source digest and version when calculation code changes'
  );
});

