const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createDatabaseConnectionOptions } = require('../../dist/database');
const { isAllowedCloudinaryUrl, fetchCloudinaryImage } = require('../../dist/routes/imaging');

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
  const options = createDatabaseConnectionOptions({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://user:pass@db.example.com:5432/workflex',
    DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----test-----END CERTIFICATE-----'
  });
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(options.ssl.ca, '-----BEGIN CERTIFICATE-----test-----END CERTIFICATE-----');

  assert.throws(() => createDatabaseConnectionOptions({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://user:pass@db.example.com:5432/workflex',
    DATABASE_REQUIRE_TLS_CA: 'true'
  }), /DATABASE_CA_CERT is required/);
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
  assert.match(source, /does not belong to authorized company/);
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
