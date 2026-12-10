const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const typeorm = require('typeorm');
const { Payslip } = require('../../dist/entity/Payslip');
const { PayrollRun } = require('../../dist/entity/PayrollRun');
const { User } = require('../../dist/entity/User');
const payrollRouter = require('../../dist/routes/payroll').default;
const uploadsRouter = require('../../dist/routes/uploads').default;
const { resolvePrivateUploadFile } = require('../../dist/utils/privateUploadFiles');

const originalGet = typeorm.getConnectionManager().get;
const originalJwtSecret = process.env.JWT_SECRET;
const testJwtSecret = 'private-file-download-test-secret';
const testFiles = [];
let server;
let actor;
let payslip;
let payrollRun;

function findOneFor(entity, options) {
  const where = options.where || {};
  if (entity === User) {
    return actor && actor.id === where.id ? actor : null;
  }
  if (entity === Payslip) {
    return payslip && payslip.id === Number(where.id) ? payslip : null;
  }
  if (entity === PayrollRun) {
    if (!payrollRun || payrollRun.id !== Number(where.id)) {
      return null;
    }
    if (where.companyId !== undefined && payrollRun.companyId !== where.companyId) {
      return null;
    }
    return payrollRun;
  }
  return null;
}

function makeActor(overrides = {}) {
  const companyId = overrides.companyId === undefined ? 42 : overrides.companyId;
  return {
    id: 7,
    role: 'employee',
    companyId,
    isActive: true,
    isActivated: true,
    company: { isActive: true, isDeleted: false },
    ...overrides
  };
}

function issueToken(user) {
  return jwt.sign({
    id: user.id,
    role: user.role,
    companyId: user.companyId,
    type: 'access'
  }, testJwtSecret);
}

async function get(pathname, user) {
  const headers = user ? { Authorization: `Bearer ${issueToken(user)}` } : {};
  return fetch(`http://127.0.0.1:${server.address().port}${pathname}`, { headers });
}

function createTestFile(category, extension, content) {
  const directory = path.join(process.cwd(), 'uploads', category);
  fs.mkdirSync(directory, { recursive: true });
  const filename = `security-test-${randomUUID()}${extension}`;
  const fullPath = path.join(directory, filename);
  fs.writeFileSync(fullPath, content, { flag: 'wx' });
  testFiles.push(fullPath);
  return {
    filename,
    reference: `/uploads/${category}/${filename}`,
    content
  };
}

test.before(async () => {
  process.env.JWT_SECRET = testJwtSecret;
  typeorm.getConnectionManager().get = () => ({
    getRepository: entity => ({
      findOne: async options => findOneFor(entity, options)
    })
  });

  const app = express();
  app.use('/api/payroll', payrollRouter);
  app.use('/uploads', uploadsRouter);
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
  for (const file of testFiles) {
    fs.rmSync(file, { force: true });
  }
  typeorm.getConnectionManager().get = originalGet;
  if (originalJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = originalJwtSecret;
  }
});

test('denies unauthenticated payslip downloads', async () => {
  const response = await get('/api/payroll/payslips/1/download');
  assert.equal(response.status, 401);
});

test('does not expose a private file through the public uploads namespace', async () => {
  const file = createTestFile('payslips', '.pdf', Buffer.from('private-upload'));
  const response = await get(`/uploads/payslips/${file.filename}`);
  assert.equal(response.status, 404);
});

test('allows an employee to download their own payslip', async () => {
  actor = makeActor();
  const file = createTestFile('payslips', '.pdf', Buffer.from('test-payslip'));
  payslip = { id: 1, employeeId: actor.id, companyId: actor.companyId, pdfPath: file.reference };

  const response = await get('/api/payroll/payslips/1/download', actor);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), file.content);
});

test('denies access to another employee payslip and to another company payslip', async () => {
  actor = makeActor();
  const file = createTestFile('payslips', '.pdf', Buffer.from('restricted-payslip'));
  payslip = { id: 2, employeeId: actor.id + 1, companyId: actor.companyId, pdfPath: file.reference };

  const otherEmployeeResponse = await get('/api/payroll/payslips/2/download', actor);
  assert.equal(otherEmployeeResponse.status, 403);

  payslip = { ...payslip, id: 3, employeeId: actor.id, companyId: 99 };
  const otherCompanyResponse = await get('/api/payroll/payslips/3/download', actor);
  assert.equal(otherCompanyResponse.status, 403);
});

test('rejects invalid payslip identifiers and path traversal references', async () => {
  actor = makeActor();
  const invalidIdResponse = await get('/api/payroll/payslips/not-an-id/download', actor);
  assert.equal(invalidIdResponse.status, 400);

  assert.equal(await resolvePrivateUploadFile('/uploads/payslips/../../outside.pdf', 'payslips'), null);
  assert.equal(await resolvePrivateUploadFile('uploads\\payslips\\..\\outside.pdf', 'payslips'), null);
  assert.equal(await resolvePrivateUploadFile('/uploads/exports/export.csv', 'payslips'), null);
});

test('denies unauthorized and cross-company access to bank-payment exports', async () => {
  const file = createTestFile('exports', '.csv', Buffer.from('employee,account,amount'));
  payrollRun = {
    id: 9,
    companyId: 42,
    status: 'APPROVED',
    csvFilePath: file.reference
  };

  actor = makeActor();
  const unauthorizedResponse = await get('/api/payroll/runs/9/download-csv', actor);
  assert.equal(unauthorizedResponse.status, 403);

  const unauthenticatedResponse = await get('/api/payroll/runs/9/download-csv');
  assert.equal(unauthenticatedResponse.status, 401);

  actor = makeActor({ role: 'finance_manager', companyId: 99 });
  const otherCompanyResponse = await get('/api/payroll/runs/9/download-csv', actor);
  assert.equal(otherCompanyResponse.status, 404);
});

test('allows an authorized finance manager to download the existing export', async () => {
  const file = createTestFile('exports', '.csv', Buffer.from('employee,account,amount\nTest,1234,100'));
  actor = makeActor({ role: 'finance_manager' });
  payrollRun = {
    id: 10,
    companyId: actor.companyId,
    status: 'APPROVED',
    csvFilePath: file.reference
  };

  const response = await get('/api/payroll/runs/10/download-csv', actor);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), file.content);
});

test('does not resolve a payslip reference outside the private upload directory', async () => {
  actor = makeActor();
  payslip = {
    id: 11,
    employeeId: actor.id,
    companyId: actor.companyId,
    pdfPath: '/uploads/payslips/../../package.json'
  };

  const response = await get('/api/payroll/payslips/11/download', actor);
  assert.equal(response.status, 404);
  assert.doesNotMatch(Buffer.from(await response.arrayBuffer()).toString(), /package\.json|uploads|filesystem/i);
});
