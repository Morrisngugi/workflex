const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { createConnection, getConnection } = require('typeorm');

const { Company } = require('../../dist/entity/Company');
const { User } = require('../../dist/entity/User');
const { UserSession } = require('../../dist/entity/UserSession');
const { Payslip } = require('../../dist/entity/Payslip');
const { PayrollRun } = require('../../dist/entity/PayrollRun');
const { PayrollItem } = require('../../dist/entity/PayrollItem');
const { PayrollApproval } = require('../../dist/entity/PayrollApproval');
const { EmployeeSalaryStructure } = require('../../dist/entity/EmployeeSalaryStructure');
const { resolvePayrollActor } = require('../../dist/services/payrollActor');
const { selectApplicableSalaryStructure } = require('../../dist/services/PayrollCalculationService');
const payrollRouter = require('../../dist/routes/payroll').default;

const host = process.env.PAYROLL_TEST_PGHOST;
const port = Number(process.env.PAYROLL_TEST_PGPORT);
const database = process.env.PAYROLL_TEST_PGDATABASE;
const user = process.env.PAYROLL_TEST_PGUSER;

if (!['127.0.0.1', '::1', 'localhost'].includes(host) ||
    !Number.isInteger(port) ||
    !/^workflex_shift_verify_api_payroll_phase2f(?:_[a-z0-9_]+)?$/.test(database || '') ||
    !user ||
    process.env.PAYROLL_TEST_ALLOW_SCHEMA_RESET !== 'YES') {
  throw new Error(
    'Set loopback PAYROLL_TEST_PGHOST/PGPORT/PGUSER, disposable workflex_shift_verify_api_payroll_phase2f_<suffix>, and PAYROLL_TEST_ALLOW_SCHEMA_RESET=YES.'
  );
}

process.env.JWT_SECRET = 'phase2f-payroll-integration-secret';

let connection;
let server;
let baseUrl;

async function createSession(userRecord) {
  const sessionId = randomUUID();
  await getConnection().getRepository(UserSession).save({
    id: sessionId,
    userId: userRecord.id,
    companyId: userRecord.companyId ?? null,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    revokedAt: null
  });
  return jwt.sign(
    { id: userRecord.id, companyId: userRecord.companyId ?? null, sid: sessionId, type: 'access' },
    process.env.JWT_SECRET,
    { expiresIn: '5m' }
  );
}

test.before(async () => {
  connection = await createConnection({
    type: 'postgres',
    host,
    port,
    database,
    username: user,
    password: process.env.PAYROLL_TEST_PGPASSWORD,
    ssl: false,
    synchronize: true,
    dropSchema: true,
    entities: ['dist/entity/**/*.js']
  });

  const app = express();
  app.use(express.json());
  app.use('/api/payroll', payrollRouter);
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (connection) await connection.close();
});

test('database-backed actor resolution rejects demoted and cross-company actors', async () => {
  const companyRepo = getConnection().getRepository(Company);
  const userRepo = getConnection().getRepository(User);
  const company = await companyRepo.save(companyRepo.create({ name: 'Phase2F Company', isActive: true }));
  const other = await companyRepo.save(companyRepo.create({ name: 'Phase2F Other', isActive: true }));
  const hr = await userRepo.save(userRepo.create({
    name: 'Phase2F HR',
    email: 'phase2f.hr@example.test',
    password: 'integration-test-hash',
    role: 'hr_manager',
    companyId: company.id,
    isActive: true
  }));
  const employee = await userRepo.save(userRepo.create({
    name: 'Phase2F Employee',
    email: 'phase2f.employee@example.test',
    password: 'integration-test-hash',
    role: 'employee',
    companyId: company.id,
    isActive: true,
    isTemporaryPassword: false,
    requirePasswordChange: false,
    forcePasswordChange: false
  }));

  await getConnection().transaction(async manager => {
    const actor = await resolvePayrollActor(manager, hr.id, company.id, 'INITIATE_PAYROLL');
    assert.equal(actor.role, 'hr_manager');
  });
  await assert.rejects(
    getConnection().transaction(manager => resolvePayrollActor(manager, employee.id, company.id, 'INITIATE_PAYROLL')),
    /lacks required permission/
  );
  await assert.rejects(
    getConnection().transaction(manager => resolvePayrollActor(manager, hr.id, other.id, 'INITIATE_PAYROLL')),
    /not authorized/
  );

  hr.role = 'employee';
  await userRepo.save(hr);
  await assert.rejects(
    getConnection().transaction(manager => resolvePayrollActor(manager, hr.id, company.id, 'INITIATE_PAYROLL')),
    /lacks required permission/
  );
});

test('salary structure effective-date helper handles future, historical and overlap cases', () => {
  const structure = (id, effectiveFrom, grossSalary, createdAt) => ({
    id,
    employeeId: 1,
    companyId: 1,
    effectiveFrom,
    grossSalary,
    createdAt,
    isActive: true
  });
  const older = structure(1, new Date('2025-01-01'), 50000, new Date('2025-01-02'));
  const newer = structure(2, new Date('2025-06-01'), 60000, new Date('2025-06-02'));
  const future = structure(3, new Date('2027-01-01'), 70000, new Date('2026-01-01'));

  assert.equal(selectApplicableSalaryStructure([older, newer, future], new Date('2025-05-01')).id, 1);
  assert.equal(selectApplicableSalaryStructure([older, newer, future], new Date('2025-06-01')).id, 2);
  assert.equal(selectApplicableSalaryStructure([future], new Date('2026-05-01')), null);
  assert.throws(
    () => selectApplicableSalaryStructure([
      structure(4, new Date('2025-01-01'), 50000, new Date('2025-01-02')),
      structure(5, new Date('2025-01-01'), 55000, new Date('2025-01-03'))
    ], new Date('2025-06-01')),
    /Ambiguous overlapping/
  );
});

test('payslip download HTTP route rejects missing and cross-employee IDs', async () => {
  const companyRepo = getConnection().getRepository(Company);
  const userRepo = getConnection().getRepository(User);
  const payslipRepo = getConnection().getRepository(Payslip);
  const company = await companyRepo.save(companyRepo.create({ name: 'Phase2F Payslip', isActive: true }));
  const otherCompany = await companyRepo.save(companyRepo.create({ name: 'Phase2F Payslip Other', isActive: true }));
  const employee = await userRepo.save(userRepo.create({
    name: 'Own Employee',
    email: 'own.phase2f@example.test',
    password: 'integration-test-hash',
    role: 'employee',
    companyId: company.id,
    isActive: true,
    isTemporaryPassword: false,
    requirePasswordChange: false,
    forcePasswordChange: false
  }));
  const otherEmployee = await userRepo.save(userRepo.create({
    name: 'Other Employee',
    email: 'other.phase2f@example.test',
    password: 'integration-test-hash',
    role: 'employee',
    companyId: company.id,
    isActive: true,
    isTemporaryPassword: false,
    requirePasswordChange: false,
    forcePasswordChange: false
  }));
  const crossEmployee = await userRepo.save(userRepo.create({
    name: 'Cross Employee',
    email: 'cross.phase2f@example.test',
    password: 'integration-test-hash',
    role: 'employee',
    companyId: otherCompany.id,
    isActive: true,
    isTemporaryPassword: false,
    requirePasswordChange: false,
    forcePasswordChange: false
  }));
  const payslip = await payslipRepo.save(payslipRepo.create({
    employeeId: otherEmployee.id,
    companyId: company.id,
    payPeriodStart: new Date('2026-01-01'),
    payPeriodEnd: new Date('2026-01-31'),
    grossSalary: 60000,
    deductions: [],
    totalDeductions: 0,
    netSalary: 60000,
    employerContributions: 0,
    processedById: employee.id
  }));

  const ownToken = await createSession(employee);
  const ownResponse = await fetch(`${baseUrl}/api/payroll/payslips/${payslip.id}/download`, {
    headers: { authorization: `Bearer ${ownToken}` }
  });
  assert.equal(ownResponse.status, 403);

  const otherToken = await createSession(otherEmployee);
  const otherResponse = await fetch(`${baseUrl}/api/payroll/payslips/${payslip.id}/download`, {
    headers: { authorization: `Bearer ${otherToken}` }
  });
  assert.equal([403, 404].includes(otherResponse.status), true);

  const crossToken = await createSession(crossEmployee);
  const crossResponse = await fetch(`${baseUrl}/api/payroll/payslips/${payslip.id}/download`, {
    headers: { authorization: `Bearer ${crossToken}` }
  });
  assert.equal(crossResponse.status, 403);

  const missingResponse = await fetch(`${baseUrl}/api/payroll/payslips/999999/download`, {
    headers: { authorization: `Bearer ${ownToken}` }
  });
  assert.equal(missingResponse.status, 404);
});
