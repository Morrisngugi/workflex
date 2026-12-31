const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const payrollRouter = require('../../dist/routes/payroll').default;
const { authenticateJWT } = require('../../dist/middleware/auth');
const { PayslipService } = require('../../dist/services/PayslipService');

const retiredRoutes = [
  '/process-bulk/:companyId',
  '/process-single/:employeeId',
  '/generate-single',
  '/generate-bulk',
];

test('legacy payroll routes require authentication and return 410 without processing', async () => {
  for (const routePath of retiredRoutes) {
    const routeLayer = payrollRouter.stack.find(layer => layer.route?.path === routePath);
    assert.ok(routeLayer, `Expected retired route ${routePath} to remain registered`);
    assert.equal(routeLayer.route.methods.post, true);
    assert.equal(routeLayer.route.stack[0].handle, authenticateJWT);

    const handler = routeLayer.route.stack[routeLayer.route.stack.length - 1].handle;
    const response = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };

    await handler({}, response);
    assert.equal(response.statusCode, 410, routePath);
    assert.match(response.body.message, /payroll-run workflow/i);
  }
});

test('PayslipService retains only its unrelated branding utility', () => {
  assert.equal(typeof PayslipService.extractDominantColor, 'function');
  assert.equal(PayslipService.prototype.processPayrollForCompany, undefined);
  assert.equal(PayslipService.prototype.processPayrollForEmployee, undefined);
});

test('frontend payroll sources contain no legacy processing callers', () => {
  const repositoryRoot = path.resolve(__dirname, '../../..');
  const frontendSources = [
    fs.readFileSync(path.join(repositoryRoot, 'frontend/lib/api.ts'), 'utf8'),
    fs.readFileSync(path.join(repositoryRoot, 'frontend/app/dashboard/payroll/page.tsx'), 'utf8'),
  ].join('\n');

  for (const routePath of retiredRoutes) {
    assert.equal(frontendSources.includes(routePath), false, routePath);
  }
  assert.doesNotMatch(frontendSources, /processPayrollBulk|processPayrollSingle/);
});

test('payslip uniqueness migration checks duplicates before creating its index', () => {
  const migration = fs.readFileSync(
    path.resolve(__dirname, '../../migrations/2026-12-31-unique-payslip-period.sql'),
    'utf8'
  );
  const duplicateCheck = migration.indexOf('HAVING count(*) > 1');
  const indexCreation = migration.indexOf('CREATE UNIQUE INDEX');

  assert.ok(duplicateCheck >= 0);
  assert.ok(indexCreation > duplicateCheck);
  assert.match(migration, /null_period_count/);
  assert.match(migration, /"companyId"[\s\S]*"employeeId"[\s\S]*"payPeriodStart"::date[\s\S]*"payPeriodEnd"::date/);
  assert.match(migration, /no payslip rows were changed/i);
});
