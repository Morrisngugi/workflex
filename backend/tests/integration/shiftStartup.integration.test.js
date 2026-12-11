const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Pool } = require('pg');
const { runMigrations } = require('../../dist/scripts/runMigrations');

const host = process.env.SHIFT_SCHEMA_TEST_PGHOST;
const port = Number(process.env.SHIFT_SCHEMA_TEST_PGPORT);
const database = process.env.SHIFT_SCHEMA_TEST_PGDATABASE;
const user = process.env.SHIFT_SCHEMA_TEST_PGUSER || 'postgres';
const hasTestTarget = Boolean(host || process.env.SHIFT_SCHEMA_TEST_PGDATABASE);

if (hasTestTarget &&
    (!['127.0.0.1', '::1', 'localhost'].includes(host) ||
      !Number.isInteger(port) ||
      !/^workflex_shift_verify_startup_[a-z0-9_]+$/.test(database || ''))) {
  throw new Error(
    'Shift startup integration tests accept only loopback PostgreSQL and a disposable database named workflex_shift_verify_startup_<suffix>.'
  );
}

test('migration then production database initialization preserves shift constraints and active attendance', {
  skip: !hasTestTarget && 'Set SHIFT_SCHEMA_TEST_PGHOST/PORT and a disposable SHIFT_SCHEMA_TEST_PGDATABASE to run.'
}, async () => {
  const pool = new Pool({
    host,
    port,
    database,
    user,
    password: process.env.SHIFT_SCHEMA_TEST_PGPASSWORD,
    ssl: false
  });
  const migrationsDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'workflex-shift-startup-migrations-')
  );
  const sourceMigration = path.resolve(
    __dirname,
    '../../migrations/2026-12-10-add-configurable-shift-attendance.sql'
  );
  const targetMigration = path.join(
    migrationsDirectory,
    '2026-12-10-add-configurable-shift-attendance.sql'
  );
  const environmentKeys = [
    'NODE_ENV',
    'DATABASE_URL',
    'DB_HOST',
    'DB_PORT',
    'DB_USERNAME',
    'DB_PASSWORD',
    'DB_NAME',
    'JWT_SECRET'
  ];
  const previousEnvironment = new Map(
    environmentKeys.map(key => [key, process.env[key]])
  );
  let applicationConnection;

  try {
    process.env.NODE_ENV = 'production';
    process.env.DATABASE_URL = '';
    process.env.DB_HOST = host;
    process.env.DB_PORT = String(port);
    process.env.DB_USERNAME = user;
    process.env.DB_PASSWORD = process.env.SHIFT_SCHEMA_TEST_PGPASSWORD || '';
    process.env.DB_NAME = database;
    process.env.JWT_SECRET = 'local-shift-schema-test-secret';
    const { initializeDatabase } = require('../../dist/index');

    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await pool.query(`
      CREATE TABLE company (
        id serial PRIMARY KEY
      );
      CREATE TABLE "user" (
        id serial PRIMARY KEY,
        "companyId" integer NULL REFERENCES company(id),
        email varchar(255) NOT NULL,
        name varchar(255),
        password varchar(255)
      );
      CREATE TABLE attendance_record (
        id serial PRIMARY KEY,
        "userId" integer NOT NULL REFERENCES "user"(id),
        timestamp_in timestamp NOT NULL,
        timestamp_out timestamp NULL,
        status varchar(255) NOT NULL DEFAULT 'present',
        "shiftStart" varchar(255) NULL,
        "shiftEnd" varchar(255) NULL,
        hoursworked double precision NULL,
        hourslateorearly double precision NULL
      );
      INSERT INTO company DEFAULT VALUES;
      INSERT INTO "user" ("companyId", email, name, password)
        VALUES (1, 'shift-startup@example.test', 'Shift startup test', 'test-hash');
      INSERT INTO attendance_record ("userId", timestamp_in, status)
        VALUES (1, '2026-12-11 08:15:00', 'present');
    `);
    await fs.copyFile(sourceMigration, targetMigration);

    const savedDatabaseUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      await runMigrations({
        migrationsDirectory,
        connectionOptions: {
          host,
          port,
          database,
          username: user,
          password: process.env.SHIFT_SCHEMA_TEST_PGPASSWORD,
          ssl: false,
          retryAttempts: 1,
          retryDelay: 0
        }
      });
    } finally {
      process.env.DATABASE_URL = savedDatabaseUrl;
    }

    const constraintNames = [
      'uq_shift_categories_company_name',
      'uq_shift_categories_id_company',
      'uq_work_shifts_category_name',
      'ck_work_shifts_grace_period',
      'ck_work_shifts_schedule',
      'fk_user_shift_category',
      'fk_user_shift_category_company',
      'uq_user_id_company',
      'fk_shift_history_employee_company',
      'fk_shift_history_actor_company',
      'fk_shift_history_previous_category_company',
      'fk_shift_history_new_category_company',
      'fk_attendance_shift_category',
      'fk_attendance_work_shift'
    ];
    const indexNames = [
      'idx_shift_categories_company_active',
      'idx_work_shifts_category_active',
      'idx_shift_assignment_history_employee',
      'idx_attendance_business_date'
    ];
    const queryRows = async (queryable, sql, parameters) => {
      const result = await queryable.query(sql, parameters);
      return Array.isArray(result) ? result : result.rows;
    };
    const readConstraints = async (queryable) => {
      return queryRows(queryable, `
        SELECT c.conname, c.contype, pg_get_constraintdef(c.oid) AS definition,
          relation.relname AS table_name
        FROM pg_constraint c
        JOIN pg_class relation ON relation.oid = c.conrelid
        WHERE c.connamespace = 'public'::regnamespace
          AND c.conname = ANY($1)
        ORDER BY c.conname
      `, [constraintNames]);
    };
    const readIndexes = async (queryable) => {
      return queryRows(queryable, `
        SELECT indexname, indexdef
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname = ANY($1)
        ORDER BY indexname
      `, [indexNames]);
    };
    const before = await readConstraints(pool);
    assert.equal(before.length, constraintNames.length, 'all migration constraints must exist before app initialization');
    const indexesBefore = await readIndexes(pool);
    assert.equal(indexesBefore.length, indexNames.length, 'all migration indexes must exist before app initialization');

    applicationConnection = await initializeDatabase();
    const after = await readConstraints(applicationConnection);
    assert.deepEqual(after, before, 'application database initialization must preserve migration constraints');
    const indexesAfter = await readIndexes(applicationConnection);
    assert.deepEqual(indexesAfter, indexesBefore, 'application database initialization must preserve migration indexes');

    const [attendance] = await queryRows(applicationConnection, `
      SELECT "userId", to_char(timestamp_in, 'YYYY-MM-DD HH24:MI:SS') AS timestamp_in,
        timestamp_out, status
      FROM attendance_record WHERE id = 1
    `);
    assert.deepEqual(attendance, {
      userId: 1,
      timestamp_in: '2026-12-11 08:15:00',
      timestamp_out: null,
      status: 'present'
    });
  } finally {
    if (applicationConnection?.isConnected) await applicationConnection.close();
    await pool.end();
    await fs.rm(migrationsDirectory, { recursive: true, force: true });
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
