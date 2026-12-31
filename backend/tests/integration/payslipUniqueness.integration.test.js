const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Client } = require('pg');

const host = process.env.PAYSLIP_UNIQUENESS_TEST_PGHOST;
const port = Number(process.env.PAYSLIP_UNIQUENESS_TEST_PGPORT);
const database = process.env.PAYSLIP_UNIQUENESS_TEST_PGDATABASE;
const user = process.env.PAYSLIP_UNIQUENESS_TEST_PGUSER || 'postgres';
const password = process.env.PAYSLIP_UNIQUENESS_TEST_PGPASSWORD;
const safeDatabaseConfigured =
  ['127.0.0.1', '::1', 'localhost'].includes(host) &&
  Number.isInteger(port) &&
  /^workflex_payslip_uniqueness_test(?:_[a-z0-9_]+)?$/.test(database || '') &&
  process.env.PAYSLIP_UNIQUENESS_TEST_ALLOW_TEMP_TABLES === 'YES';
const testOptions = safeDatabaseConfigured
  ? {}
  : { skip: 'requires an explicitly disposable loopback PostgreSQL database' };
const migrationPath = path.resolve(
  __dirname,
  '../../migrations/2026-12-31-unique-payslip-period.sql'
);

async function withTemporaryPayslipTable(run) {
  const client = new Client({ host, port, database, user, password, ssl: false });
  await client.connect();
  try {
    await client.query(`
      CREATE TEMP TABLE payslip (
        id SERIAL PRIMARY KEY,
        "companyId" INTEGER,
        "employeeId" INTEGER,
        "payPeriodStart" TIMESTAMP,
        "payPeriodEnd" TIMESTAMP
      )
    `);
    await run(client);
  } finally {
    await client.end();
  }
}

test('unique payslip period index rejects duplicates but permits other employees and companies', testOptions, async () => {
  await withTemporaryPayslipTable(async client => {
    const migration = await fs.readFile(migrationPath, 'utf8');
    await client.query(`
      INSERT INTO payslip ("companyId", "employeeId", "payPeriodStart", "payPeriodEnd")
      VALUES (1, 10, '2025-01-01 00:00:00', '2025-01-31 23:59:59')
    `);
    await client.query(migration);

    await assert.rejects(
      client.query(`
        INSERT INTO payslip ("companyId", "employeeId", "payPeriodStart", "payPeriodEnd")
        VALUES (1, 10, '2025-01-01 08:30:00', '2025-01-31 18:00:00')
      `),
      error => error.code === '23505'
    );

    await client.query(`
      INSERT INTO payslip ("companyId", "employeeId", "payPeriodStart", "payPeriodEnd")
      VALUES
        (1, 11, '2025-01-01', '2025-01-31'),
        (2, 10, '2025-01-01', '2025-01-31')
    `);
    const result = await client.query('SELECT count(*)::integer AS count FROM payslip');
    assert.equal(result.rows[0].count, 3);
  });
});

test('duplicate preflight aborts without deleting historical payslips', testOptions, async () => {
  await withTemporaryPayslipTable(async client => {
    const migration = await fs.readFile(migrationPath, 'utf8');
    await client.query(`
      INSERT INTO payslip ("companyId", "employeeId", "payPeriodStart", "payPeriodEnd")
      VALUES
        (1, 10, '2025-01-01 00:00:00', '2025-01-31 23:59:59'),
        (1, 10, '2025-01-01 08:30:00', '2025-01-31 18:00:00')
    `);

    await assert.rejects(
      client.query(migration),
      error => error.code === 'P0001' &&
        error.message.includes('historical records') &&
        error.message.includes('{1,2}')
    );

    const result = await client.query('SELECT count(*)::integer AS count FROM payslip');
    assert.equal(result.rows[0].count, 2);
    const index = await client.query(
      `SELECT to_regclass('uq_payslip_company_employee_period') IS NOT NULL AS exists`
    );
    assert.equal(index.rows[0].exists, false);
  });
});

test('null period identity fields block migration without changing historical rows', testOptions, async () => {
  await withTemporaryPayslipTable(async client => {
    const migration = await fs.readFile(migrationPath, 'utf8');
    await client.query(`
      INSERT INTO payslip ("companyId", "employeeId", "payPeriodStart", "payPeriodEnd")
      VALUES (1, NULL, '2025-01-01', '2025-01-31')
    `);

    await assert.rejects(
      client.query(migration),
      error => error.code === 'P0001' &&
        error.message.includes('null company, employee, or period value')
    );

    const result = await client.query('SELECT count(*)::integer AS count FROM payslip');
    assert.equal(result.rows[0].count, 1);
    const index = await client.query(
      `SELECT to_regclass('uq_payslip_company_employee_period') IS NOT NULL AS exists`
    );
    assert.equal(index.rows[0].exists, false);
  });
});
