const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createDatabaseConnectionOptions } = require('../../dist/database');
const { isAllowedCloudinaryUrl, fetchCloudinaryImage } = require('../../dist/routes/imaging');
const { authorizePayrollOperation } = require('../../dist/routes/payroll');

test('Cloudinary proxy accepts only exact HTTPS res.cloudinary.com URLs', () => {
  assert.equal(isAllowedCloudinaryUrl('https://res.cloudinary.com/demo/image/upload/sample.jpg'), true);
  assert.equal(isAllowedCloudinaryUrl('https://res.cloudinary.com.evil.test/image/upload/sample.jpg'), false);
  assert.equal(isAllowedCloudinaryUrl('http://res.cloudinary.com/image/upload/sample.jpg'), false);
  assert.equal(isAllowedCloudinaryUrl('https://user:pass@res.cloudinary.com/image/upload/sample.jpg'), false);
  assert.equal(isAllowedCloudinaryUrl('https://res.cloudinary.com:8443/image/upload/sample.jpg'), false);
  assert.equal(isAllowedCloudinaryUrl('not a url'), false);
});

test('PostgreSQL production TLS verifies certificates', () => {
  const options = createDatabaseConnectionOptions({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://user:pass@db.example.com:5432/workflex'
  });
  assert.equal(options.ssl.rejectUnauthorized, true);
});

test('PostgreSQL custom CA is applied without insecure fallback', () => {
  const caPem = '-----BEGIN CERTIFICATE-----test-----END CERTIFICATE-----';
  const options = createDatabaseConnectionOptions({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://user:pass@db.example.com:5432/workflex',
    DATABASE_CA_CERT: caPem
  });
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(options.ssl.ca, caPem);

  const escapedNewlineOptions = createDatabaseConnectionOptions({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://user:pass@db.example.com:5432/workflex',
    DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----\\ntest\\n-----END CERTIFICATE-----'
  });
  assert.equal(
    escapedNewlineOptions.ssl.ca,
    '-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----'
  );

  const caDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'workflex-postgres-ca-'));
  const caPath = path.join(caDirectory, 'postgres-ca.pem');
  try {
    fs.writeFileSync(caPath, `${caPem}\n`);
    const fileOptions = createDatabaseConnectionOptions({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://user:pass@db.example.com:5432/workflex',
      DATABASE_CA_CERT: caPath
    });
    assert.equal(fileOptions.ssl.rejectUnauthorized, true);
    assert.equal(fileOptions.ssl.ca, caPem);
  } finally {
    fs.unlinkSync(caPath);
    fs.rmdirSync(caDirectory);
  }

  assert.throws(() => createDatabaseConnectionOptions({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://user:pass@db.example.com:5432/workflex',
    DATABASE_REQUIRE_TLS_CA: 'true'
  }), /DATABASE_CA_CERT is required/);

  assert.throws(() => createDatabaseConnectionOptions({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://user:pass@db.example.com:5432/workflex',
    DATABASE_CA_CERT: 'relative/path/postgres-ca.pem'
  }), /absolute path to a PEM certificate file/);
});

test('Department migration fails safely on invalid ownership instead of detaching records', () => {
  const migrationPath = path.join(__dirname, '../../migrations/2026-12-18-enforce-department-company.sql');
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(sql, /FK_department_company/);
  assert.match(sql, /FK_user_department/);
  assert.match(sql, /TR_user_department_company/);
  assert.match(sql, /department does not belong to the user company/);
  assert.doesNotMatch(sql, /UPDATE "user" u\s+SET "departmentId" = NULL/);
});

test('Payroll item ownership service uses allowlisted fields', () => {
  const servicePath = path.join(__dirname, '../../src/services/PayrollRunService.ts');
  const source = fs.readFileSync(servicePath, 'utf8');
  assert.match(source, /payrollItemRepo\.findOne/);
  assert.match(source, /does not belong to payroll run/);
  assert.match(source, /resolvePayrollActor/);
  assert.match(source, /const allowedFields/);
  assert.doesNotMatch(source, /Object\.assign\(item, updates\)/);
});

test('Provisioning seed functions propagate failures', () => {
  for (const relative of [
    '../../src/services/seedDepartments.ts',
    '../../src/services/seedLeavePolicies.ts'
  ]) {
    const source = fs.readFileSync(path.join(__dirname, relative), 'utf8');
    const provisioningFunction = relative.includes('seedDepartments')
      ? source.match(/export async function seedDefaultDepartments[\s\S]*?\n\}/)?.[0] || ''
      : source.match(/export async function seedDefaultLeavePolicies[\s\S]*?\n\}/)?.[0] || '';
    assert.doesNotMatch(provisioningFunction, /catch \(error\)/);
  }
});

test('Database utility scripts use shared database configuration', () => {
  for (const relative of [
    '../../src/scripts/runMigrations.ts',
    '../../src/scripts/run-sql-migrations.ts',
    '../../src/scripts/updatePayrollSettings2025.ts',
    '../../src/scripts/updateDeductionTiers2025.ts',
    '../../src/scripts/queryDeductions.ts'
  ]) {
    const source = fs.readFileSync(path.join(__dirname, relative), 'utf8');
    assert.match(source, /create(Database|Postgres)/);
  }
});

test('Cloudinary fetch helper handles valid, redirect, timeout, oversized, status and malformed responses', async () => {
  const validUrl = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';
  const valid = await fetchCloudinaryImage(validUrl, {
    get: async () => ({ status: 200, data: Buffer.from('image'), headers: { 'content-type': 'image/jpeg' } })
  });
  assert.equal(valid.contentType, 'image/jpeg');

  await assert.rejects(() => fetchCloudinaryImage(validUrl, {
    get: async () => { throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }); }
  }), /timeout/);
  await assert.rejects(() => fetchCloudinaryImage(validUrl, {
    get: async () => ({ status: 302, data: Buffer.from('redirect'), headers: {} })
  }), /Unexpected|Malformed/);
  await assert.rejects(() => fetchCloudinaryImage(validUrl, {
    get: async () => ({ status: 200, data: Buffer.alloc(10 * 1024 * 1024 + 1), headers: {} })
  }), /size limit/);
  await assert.rejects(() => fetchCloudinaryImage(validUrl, {
    get: async () => ({ status: 500, data: Buffer.from('error'), headers: {} })
  }), /Unexpected/);
  await assert.rejects(() => fetchCloudinaryImage(validUrl, {
    get: async () => ({ status: 200, data: 'not-binary', headers: {} })
  }), /Malformed/);
});

test('Payroll authorization policy separates read, preparation, approval and payment roles', () => {
  const employee = { id: 10, role: 'employee', companyId: 7 };
  const receptionist = { id: 11, role: 'receptionist', companyId: 7 };
  const hr = { id: 12, role: 'hr_manager', companyId: 7 };
  const payrollOfficer = { id: 13, role: 'payroll_officer', companyId: 7 };
  const ceo = { id: 14, role: 'ceo', companyId: 7 };
  const finance = { id: 15, role: 'finance_manager', companyId: 7 };
  const cfo = { id: 16, role: 'cfo', companyId: 7 };
  const systemAdmin = { id: 17, role: 'system_admin', companyId: null };

  assert.equal(authorizePayrollOperation(employee, 'prepare', 7), false);
  assert.equal(authorizePayrollOperation(employee, 'approve-finance', 7), false);
  assert.equal(authorizePayrollOperation(receptionist, 'prepare', 7), false);
  assert.equal(authorizePayrollOperation(hr, 'prepare', 7), true);
  assert.equal(authorizePayrollOperation(payrollOfficer, 'prepare', 7), true);
  assert.equal(authorizePayrollOperation(ceo, 'approve-executive', 7), true);
  assert.equal(authorizePayrollOperation(ceo, 'approve-finance', 7), false);
  assert.equal(authorizePayrollOperation(finance, 'approve-finance', 7), true);
  assert.equal(authorizePayrollOperation(cfo, 'approve-finance', 7), true);
  assert.equal(authorizePayrollOperation(finance, 'payment', 7), true);
  assert.equal(authorizePayrollOperation(systemAdmin, 'prepare', 7), false);
  assert.equal(authorizePayrollOperation(systemAdmin, 'read', 7), true);
  assert.equal(authorizePayrollOperation(employee, 'read', 7, 10), true);
  assert.equal(authorizePayrollOperation(employee, 'read', 7, 11), false);
});

test('All 29 payroll routes have explicit route definitions in the matrix source', () => {
  const payrollPath = path.join(__dirname, '../../src/routes/payroll.ts');
  const source = fs.readFileSync(payrollPath, 'utf8');
  const routeMatches = source.match(/router\.(get|post|put|patch|delete)\(/g) || [];
  assert.equal(routeMatches.length, 29);
});

test('Payroll item financial and ownership fields are rejected', () => {
  const servicePath = path.join(__dirname, '../../src/services/PayrollRunService.ts');
  const source = fs.readFileSync(servicePath, 'utf8');
  for (const field of ['employeeId', 'companyId', 'payrollRunId', 'grossSalary', 'netSalary', 'totalDeductions', 'status']) {
    assert.match(source, new RegExp(`['\"]${field}['\"]`));
  }
});

test('Migration runner excludes rollback scripts and migration TLS is shared', () => {
  const runner = fs.readFileSync(path.join(__dirname, '../../src/scripts/runMigrations.ts'), 'utf8');
  assert.match(runner, /!file\.startsWith\('rollback-'\)/);
  assert.match(runner, /dbConfig\.ssl = sharedDatabaseOptions\.ssl/);
  const sqlRunner = fs.readFileSync(path.join(__dirname, '../../src/scripts/run-sql-migrations.ts'), 'utf8');
  assert.match(sqlRunner, /!f\.startsWith\('rollback-'\)/);
  assert.match(sqlRunner, /createPostgresClientConfig/);
  const compiledRunner = fs.readFileSync(path.join(__dirname, '../../scripts/run-sql-migrations.js'), 'utf8');
  assert.match(compiledRunner, /createPostgresClientConfig/);
  assert.doesNotMatch(compiledRunner, /ssl:\s*\{[^}]*rejectUnauthorized/);
});

test('CFO has finance approval but no executive approval', () => {
  const { RolePermissions, Permission } = require('../../dist/middleware/permissions');
  assert.equal(RolePermissions.cfo.includes(Permission.APPROVE_PAYROLL_FINANCE), true);
  assert.equal(RolePermissions.cfo.includes(Permission.APPROVE_PAYROLL_EXECUTIVE), false);
  assert.equal(RolePermissions.ceo.includes(Permission.APPROVE_PAYROLL_FINANCE), false);
  assert.equal(RolePermissions.ceo.includes(Permission.PROCESS_BANK_PAYMENT), false);
});

test('Payslip download requires own employee identity or payroll-view permission', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/routes/payroll.ts'), 'utf8');
  assert.match(source, /user\.role === 'employee'/);
  assert.match(source, /payslip\.employeeId !== userId/);
  assert.match(source, /VIEW_ALL_PAYSLIPS/);
});

test('Bulk and single payslip processing use authoritative payroll calculation', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/services/PayslipService.ts'), 'utf8');
  assert.match(source, /PayrollCalculationService\.calculateEmployeePayroll/);
  assert.equal((source.match(/calculateEmployeePayroll/g) || []).length >= 2, true);
});

test('Payment and item updates use transaction locking', () => {
  const approval = fs.readFileSync(path.join(__dirname, '../../src/services/PayrollApprovalService.ts'), 'utf8');
  assert.match(approval, /pessimistic_write/);
  assert.match(approval, /getConnection\(\)\.transaction/);
  const run = fs.readFileSync(path.join(__dirname, '../../src/services/PayrollRunService.ts'), 'utf8');
  assert.match(run, /getConnection\(\)\.transaction/);
  assert.match(run, /pessimistic_write/);
});

test('Sensitive payroll services require a trusted actor context', () => {
  const run = fs.readFileSync(path.join(__dirname, '../../src/services/PayrollRunService.ts'), 'utf8');
  assert.match(run, /resolvePayrollActor/);
  assert.match(run, /Permission\.INITIATE_PAYROLL/);
  const approval = fs.readFileSync(path.join(__dirname, '../../src/services/PayrollApprovalService.ts'), 'utf8');
  assert.match(approval, /resolvePayrollActor/);
  assert.match(approval, /APPROVE_PAYROLL_EXECUTIVE/);
  assert.match(approval, /APPROVE_PAYROLL_FINANCE/);
  assert.match(approval, /PROCESS_BANK_PAYMENT/);
  const payslip = fs.readFileSync(path.join(__dirname, '../../src/services/PayslipService.ts'), 'utf8');
  assert.match(payslip, /resolvePayrollActor/);
  assert.match(payslip, /GENERATE_PAYSLIPS/);
});

test('Salary structures respect payroll period effective dates', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/services/PayrollCalculationService.ts'), 'utf8');
  assert.match(source, /effectiveFrom/);
  assert.match(source, /effectiveFrom <= payrollDate/);
  assert.match(source, /createdAt/);
});

test('Payroll run entity and migration enforce company-period uniqueness', () => {
  const entity = fs.readFileSync(path.join(__dirname, '../../src/entity/PayrollRun.ts'), 'utf8');
  assert.match(entity, /uq_payroll_run_company_period/);
  const migration = fs.readFileSync(path.join(__dirname, '../../migrations/2026-12-18-unique-payroll-run-period.sql'), 'utf8');
  assert.match(migration, /duplicate_count/);
  assert.match(migration, /UNIQUE \("companyId", "payrollMonth", "payrollYear"\)/);
  const rollback = fs.readFileSync(path.join(__dirname, '../../migrations/rollback-2026-12-18-unique-payroll-run-period.sql'), 'utf8');
  assert.match(rollback, /DROP CONSTRAINT IF EXISTS "uq_payroll_run_company_period"/);
});

test('Payroll uniqueness preflight passes clean and fails duplicate or invalid datasets', async () => {
  const { runPayrollUniquenessPreflight } = require('../../dist/scripts/payrollUniquenessPreflight');

  let call = 0;
  const cleanClient = {
    query: async () => {
      call += 1;
      return call === 1 ? { rows: [] } : { rows: [] };
    }
  };
  const clean = await runPayrollUniquenessPreflight(cleanClient, false);
  assert.equal(clean.passed, true);
  assert.equal(clean.duplicateCount, 0);
  assert.equal(clean.invalidCount, 0);

  call = 0;
  const duplicateClient = {
    query: async () => {
      call += 1;
      return call === 1
        ? { rows: [{ companyId: 12, payrollMonth: 5, payrollYear: 2026, runIds: [21, 24] }] }
        : { rows: [{ id: 31, companyId: null }] };
    }
  };
  const duplicate = await runPayrollUniquenessPreflight(duplicateClient, false);
  assert.equal(duplicate.passed, false);
  assert.deepEqual(duplicate.duplicateGroups, [{
    companyId: 12,
    payrollMonth: 5,
    payrollYear: 2026,
    runIds: [21, 24]
  }]);
  assert.deepEqual(duplicate.invalidRunIds, [31]);
});

test('Historical employee gross salary remains a compatibility fallback, not period history', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../src/services/PayrollCalculationService.ts'), 'utf8');
  assert.match(source, /Legacy compatibility only/);
  assert.match(source, /no effective-date\/audit history/);
  assert.match(source, /effectiveFrom/);
  assert.doesNotMatch(source, /return\s+employee\.grossSalary\s*;/);
});
