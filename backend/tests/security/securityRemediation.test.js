const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createDatabaseConnectionOptions } = require('../../dist/database');
const { isAllowedCloudinaryUrl } = require('../../dist/routes/imaging');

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

test('Department migration repairs cross-company references and defines enforcement', () => {
  const migrationPath = path.join(__dirname, '../../migrations/2026-12-18-enforce-department-company.sql');
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.match(sql, /UPDATE "user"/);
  assert.match(sql, /FK_department_company/);
  assert.match(sql, /FK_user_department/);
  assert.match(sql, /TR_user_department_company/);
  assert.match(sql, /department does not belong to the user company/);
});
