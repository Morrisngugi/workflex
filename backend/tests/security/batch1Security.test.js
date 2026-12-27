const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  resolvePrivateFilePath,
} = require('../../dist/services/privateFileAccess');
const {
  serializePayslip,
} = require('../../dist/services/payslipSerialization');

test('private file resolver supports private and legacy paths without traversal', () => {
  const backendRoot = path.resolve(__dirname, '../..');
  assert.equal(
    resolvePrivateFilePath('private/payslips/payslip-1.pdf', 'payslips'),
    path.join(backendRoot, 'uploads', 'private', 'payslips', 'payslip-1.pdf')
  );
  assert.equal(
    resolvePrivateFilePath('/uploads/payslips/payslip-1.pdf', 'payslips'),
    path.join(backendRoot, 'uploads', 'payslips', 'payslip-1.pdf')
  );
  assert.throws(
    () => resolvePrivateFilePath('/uploads/exports/export.csv', 'payslips'),
    /expected type/
  );
  assert.throws(
    () => resolvePrivateFilePath('/private/payslips/../secret.pdf', 'payslips'),
    /expected type|Invalid private file name/
  );
  assert.throws(
    () => resolvePrivateFilePath('C:\\secret.pdf', 'payslips'),
    /unsupported storage root/
  );
});

test('payslip serialization removes storage and employee banking fields', () => {
  const serialized = serializePayslip({
    id: 12,
    employeeId: 34,
    companyId: 56,
    payPeriodStart: '2026-01-01',
    payPeriodEnd: '2026-01-31',
    grossSalary: 100000,
    netSalary: 80000,
    status: 'PROCESSED',
    pdfPath: '/private/payslips/payslip.pdf',
    pdfPassword: 'sensitive',
    employee: {
      id: 34,
      name: 'Employee',
      employeeNumber: 'EMP-34',
      bankAccountNumber: 'sensitive',
      nationalId: 'sensitive',
      password: 'sensitive',
    },
  });

  assert.equal(serialized.pdfPath, undefined);
  assert.equal(serialized.pdfPassword, undefined);
  assert.equal(serialized.employee.name, 'Employee');
  assert.equal(serialized.employee.employeeNumber, 'EMP-34');
  assert.equal(serialized.employee.bankAccountNumber, undefined);
  assert.equal(serialized.employee.nationalId, undefined);
  assert.equal(serialized.employee.password, undefined);
});

test('finance report route authenticates and requires financial-report permission', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../../src/routes/reports/finance/index.ts'),
    'utf8'
  );
  assert.match(source, /router\.use\(authenticateJWT\)/);
  assert.match(source, /requirePermission\(Permission\.VIEW_FINANCIAL_REPORTS\)/);
});

test('finance controller derives tenant scope only from authenticated context', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../../src/controllers/reports/finance/financeController.ts'),
    'utf8'
  );
  assert.match(source, /const companyId = req\.user\?\.companyId/);
  assert.doesNotMatch(source, /req\.query\.companyId/);
  assert.match(source, /getRepository\(PayrollRun\)\.find\(\{ where: \{ companyId \} \}\)/);
});

test('only public logo and profile upload roots are statically exposed', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../../src/index.ts'),
    'utf8'
  );
  assert.match(source, /app\.use\('\/uploads\/profiles', express\.static\('uploads\/profiles'\)\)/);
  assert.match(source, /app\.use\('\/uploads\/logos', express\.static\('uploads\/logos'\)\)/);
  assert.doesNotMatch(source, /app\.use\('\/uploads', express\.static\('uploads'\)\)/);
  assert.doesNotMatch(source, /app\.use\('\/uploads\/payslips/);
  assert.doesNotMatch(source, /app\.use\('\/uploads\/exports/);
});

test('payslip downloads resolve private storage after authorization', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../../src/routes/payroll.ts'),
    'utf8'
  );
  assert.match(source, /resolvePrivateFilePath\(payslip\.pdfPath, 'payslips'\)/);
  assert.match(source, /user\.companyId\) !== Number\(payslip\.companyId\)/);
  assert.match(source, /payslip\.employeeId !== userId/);
});

test('CSV export generation and download use private storage', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../../src/services/CSVExportService.ts'),
    'utf8'
  );
  assert.match(source, /getPrivateFilePath\('exports', fileName\)/);
  assert.match(source, /getPrivateRelativePath\('exports', fileName\)/);
  assert.match(source, /resolvePrivateFilePath\(payrollRun\.csvFilePath, 'exports'\)/);
  assert.doesNotMatch(source, /\/uploads\/exports\//);
});

test('CSV path is not accepted from the client', () => {
  const routeSource = fs.readFileSync(
    path.join(__dirname, '../../src/routes/payroll.ts'),
    'utf8'
  );
  const serviceSource = fs.readFileSync(
    path.join(__dirname, '../../src/services/PayrollApprovalService.ts'),
    'utf8'
  );
  assert.doesNotMatch(routeSource, /const \{ csvFilePath \} = req\.body/);
  assert.doesNotMatch(serviceSource, /csvFilePath\?: string/);
  assert.doesNotMatch(serviceSource, /payrollRun\.csvFilePath = csvFilePath/);
});
