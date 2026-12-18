const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Pool } = require('pg');
const {
  getMigrationChecksum,
  runMigrations
} = require('../../dist/scripts/runMigrations');

const host = process.env.MIGRATION_TEST_PGHOST;
const port = Number(process.env.MIGRATION_TEST_PGPORT);
const database = process.env.MIGRATION_TEST_PGDATABASE;
const user = process.env.MIGRATION_TEST_PGUSER || 'postgres';

if (!['127.0.0.1', '::1', 'localhost'].includes(host) ||
    !Number.isInteger(port) ||
    !/^workflex_shift_verify_migrations_[a-z0-9_]+$/.test(database || '') ||
    process.env.MIGRATION_TEST_ALLOW_SCHEMA_RESET !== 'YES') {
  throw new Error(
    'Require loopback MIGRATION_TEST_PGHOST, MIGRATION_TEST_PGPORT, disposable MIGRATION_TEST_PGDATABASE beginning with workflex_shift_verify_migrations_, and MIGRATION_TEST_ALLOW_SCHEMA_RESET=YES.'
  );
}

test('migration runner is transactional, tracked, drift-safe, and concurrency-safe', async () => {
  const pool = new Pool({
    host,
    port,
    database,
    user,
    password: process.env.MIGRATION_TEST_PGPASSWORD,
    ssl: false
  });
  const migrationsDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'workflex-migration-runner-')
  );
  const options = {
    migrationsDirectory,
    connectionOptions: {
      host,
      port,
      database,
      username: user,
      password: process.env.MIGRATION_TEST_PGPASSWORD,
      ssl: false,
      retryAttempts: 1,
      retryDelay: 0
    }
  };
  const writeMigration = (filename, sql) =>
    fs.writeFile(path.join(migrationsDirectory, filename), sql, 'utf8');

  try {
    const identity = await pool.query(
      'SELECT current_database() AS database, current_schema() AS schema'
    );
    assert.equal(identity.rows[0].database, database, 'connected to the expected isolated database');
    assert.equal(identity.rows[0].schema, 'public', 'test uses the public schema');
    const initialRelations = await pool.query(`
      SELECT count(*)::integer AS count
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
    `);
    assert.equal(initialRelations.rows[0].count, 0, 'test database starts with an empty public schema');

    await writeMigration(
      '001-success-probe.sql',
      'CREATE TABLE runner_success_probe (id integer PRIMARY KEY);\nINSERT INTO runner_success_probe VALUES (1);\n'
    );
    await runMigrations(options);

    const successMigrationSql = await fs.readFile(
      path.join(migrationsDirectory, '001-success-probe.sql'),
      'utf8'
    );
    const crlfMigrationSql = successMigrationSql.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n');
    const windowsChecksum = createHash('sha256').update(crlfMigrationSql, 'utf8').digest('hex');
    await pool.query(
      `UPDATE migrations_run SET checksum = $1 WHERE filename = '001-success-probe.sql'`,
      [windowsChecksum]
    );
    await runMigrations(options);
    let result = await pool.query('SELECT count(*)::integer AS count FROM runner_success_probe');
    assert.equal(result.rows[0].count, 1, 'already-applied migration must not be rerun');
    result = await pool.query(
      `SELECT checksum FROM migrations_run WHERE filename = '001-success-probe.sql'`
    );
    assert.equal(result.rows[0].checksum, getMigrationChecksum(successMigrationSql));

    await writeMigration(
      '002-failure-probe.sql',
      'CREATE TABLE runner_rollback_probe (id integer); SELECT 1 / 0; CREATE TABLE runner_after_failure_probe (id integer);'
    );
    await assert.rejects(runMigrations(options), /002-failure-probe\.sql, statement 2\/3 failed/);
    result = await pool.query(`
      SELECT to_regclass('runner_rollback_probe') AS before_failure,
        to_regclass('runner_after_failure_probe') AS after_failure,
        (SELECT count(*)::integer FROM migrations_run WHERE filename = '002-failure-probe.sql') AS recorded
    `);
    assert.deepEqual(result.rows[0], {
      before_failure: null,
      after_failure: null,
      recorded: 0
    });
    await fs.unlink(path.join(migrationsDirectory, '002-failure-probe.sql'));

    await writeMigration(
      '003-partial-probe.sql',
      'CREATE TABLE runner_partial_probe (id integer); INSERT INTO runner_partial_probe VALUES (1);'
    );
    await pool.query('CREATE TABLE runner_partial_probe (id integer)');
    await assert.rejects(runMigrations(options), /003-partial-probe\.sql, statement 1\/2 failed/);
    result = await pool.query(
      `SELECT count(*)::integer AS count FROM migrations_run WHERE filename = '003-partial-probe.sql'`
    );
    assert.equal(result.rows[0].count, 0, 'untracked partial state must not be recorded as success');
    await assert.rejects(runMigrations(options), /003-partial-probe\.sql, statement 1\/2 failed/);
    await pool.query('DROP TABLE runner_partial_probe');
    await runMigrations(options);
    result = await pool.query('SELECT count(*)::integer AS count FROM runner_partial_probe');
    assert.equal(result.rows[0].count, 1);

    const shiftMigrationFilename = '2026-12-10-add-configurable-shift-attendance.sql';
    await fs.copyFile(
      path.resolve(__dirname, '../../migrations', shiftMigrationFilename),
      path.join(migrationsDirectory, shiftMigrationFilename)
    );
    await pool.query('CREATE TABLE shift_categories (id integer)');
    await assert.rejects(runMigrations(options), /partially applied schema/);
    result = await pool.query(
      `SELECT count(*)::integer AS count FROM migrations_run WHERE filename = $1`,
      [shiftMigrationFilename]
    );
    assert.equal(result.rows[0].count, 0, 'legacy partial schema must not be baselined');
    await pool.query('DROP TABLE shift_categories');
    await fs.unlink(path.join(migrationsDirectory, shiftMigrationFilename));

    await writeMigration(
      '004-concurrent-probe.sql',
      'CREATE TABLE runner_concurrent_probe (id integer PRIMARY KEY); INSERT INTO runner_concurrent_probe VALUES (1);'
    );
    await Promise.all([runMigrations(options), runMigrations(options)]);
    result = await pool.query('SELECT count(*)::integer AS count FROM runner_concurrent_probe');
    assert.equal(result.rows[0].count, 1, 'concurrent startup must apply a migration exactly once');

    await writeMigration(
      '001-success-probe.sql',
      'CREATE TABLE runner_success_probe (id integer PRIMARY KEY); INSERT INTO runner_success_probe VALUES (2);'
    );
    await assert.rejects(runMigrations(options), /Migration checksum mismatch for 001-success-probe\.sql/);
    result = await pool.query('SELECT id FROM runner_success_probe');
    assert.deepEqual(result.rows, [{ id: 1 }], 'checksum drift must not rerun or mutate an applied migration');

    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await pool.query(`
      CREATE TABLE company (
        id serial PRIMARY KEY,
        name varchar(255) NOT NULL UNIQUE,
        "deletedAt" timestamp NULL,
        "deletedBy" integer NULL
      );
      CREATE TABLE company_backup (
        "id" SERIAL NOT NULL PRIMARY KEY,
        "companyId" integer NOT NULL,
        "companyName" character varying NULL,
        "sqlDump" text NULL,
        "size" integer NULL,
        "backupType" character varying DEFAULT 'manual' NOT NULL,
        "description" character varying NULL,
        "isCompressed" boolean DEFAULT false NOT NULL,
        "createdByUserId" integer NULL,
        "isRestored" boolean DEFAULT false NOT NULL,
        "restoredAt" TIMESTAMP NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "FK_company_backup_companyId"
          FOREIGN KEY ("companyId") REFERENCES company ("id") ON DELETE CASCADE
      );
      CREATE INDEX "IDX_company_backup_companyId" ON company_backup ("companyId");
      CREATE INDEX "IDX_company_backup_backupType" ON company_backup ("backupType");
      CREATE TABLE department (
        id serial PRIMARY KEY,
        name varchar(255) NOT NULL,
        description text NULL,
        "companyId" integer NOT NULL REFERENCES company(id),
        "createdAt" timestamp NOT NULL DEFAULT now()
      );
      CREATE TABLE "user" (
        id serial PRIMARY KEY,
        "companyId" integer NULL REFERENCES company(id),
        "departmentId" integer NULL,
        email varchar(255) NOT NULL,
        name varchar(255) NOT NULL,
        role varchar(255) NOT NULL DEFAULT 'employee',
        CONSTRAINT "UQ_USER_EMAIL" UNIQUE (email),
        CONSTRAINT "UQ_user_email_companyId" UNIQUE (email, "companyId")
      );
      CREATE TABLE payslip (id serial PRIMARY KEY);
      CREATE TABLE "leave_request" (id serial PRIMARY KEY);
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
      CREATE TABLE payroll_run (
        id serial PRIMARY KEY,
        "companyId" integer NOT NULL,
        "payrollMonth" integer NOT NULL,
        "payrollYear" integer NOT NULL
      );
      INSERT INTO company (name) VALUES ('Migration baseline company');
      INSERT INTO "user" ("companyId", email, name)
        VALUES (1, 'baseline@example.test', 'Baseline employee');
      INSERT INTO attendance_record ("userId", timestamp_in, status, "shiftStart", "shiftEnd")
        VALUES (1, '2026-12-10 08:15:00', 'present', '08:00', '17:00');
    `);

    const repositoryMigrations = {
      ...options,
      migrationsDirectory: path.resolve(__dirname, '../../migrations')
    };
    const expectedForwardMigrations = (await fs.readdir(repositoryMigrations.migrationsDirectory))
      .filter(filename => filename.endsWith('.sql') && !filename.startsWith('rollback-'))
      .sort();
    await pool.query(`
      INSERT INTO "user" (email, name, role)
      VALUES ('admin-one@example.test', 'Admin one', 'system_admin'),
             ('admin-two@example.test', 'Admin two', 'system_admin')
    `);
    await assert.rejects(
      runMigrations(repositoryMigrations),
      /Cannot add single-admin constraint/
    );
    await pool.query(`DELETE FROM "user" WHERE email = 'admin-two@example.test'`);
    await runMigrations(repositoryMigrations);
    result = await pool.query(`
      SELECT filename FROM migrations_run ORDER BY filename
    `);
    assert.deepEqual(
      result.rows.map(row => row.filename).sort(),
      expectedForwardMigrations,
      'each discovered forward migration must be tracked; rollback SQL is excluded'
    );
    result = await pool.query(`
      SELECT
        (SELECT count(*)::integer FROM pg_class
          WHERE relnamespace = 'public'::regnamespace
            AND relname = 'shift_categories' AND relkind = 'r') AS shift_category_tables,
        (SELECT count(*)::integer FROM migrations_run
          WHERE filename = '2026-12-10-add-configurable-shift-attendance.sql') AS shift_migration_entries
    `);
    assert.deepEqual(result.rows[0], {
      shift_category_tables: 1,
      shift_migration_entries: 1
    });
    await assert.rejects(
      pool.query(`INSERT INTO "user" (email, name, role) VALUES ('admin-two@example.test', 'Admin two', 'system_admin')`),
      error => error.code === '23505'
    );
    await pool.query(`DELETE FROM "user" WHERE email = 'admin-one@example.test'`);
    result = await pool.query(`
      SELECT to_char(timestamp_in, 'YYYY-MM-DD HH24:MI:SS') AS timestamp_in,
        shift_category_id
      FROM attendance_record WHERE id = 1
    `);
    assert.deepEqual(result.rows[0], {
      timestamp_in: '2026-12-10 08:15:00',
      shift_category_id: null
    });
    result = await pool.query(`
      SELECT
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'company' AND column_name = 'isDeleted'
        ) AS company_soft_delete_repaired,
        EXISTS (
          SELECT 1 FROM pg_indexes
          WHERE schemaname = 'public' AND indexname = 'IDX_company_isDeleted'
        ) AS company_soft_delete_index_repaired,
        EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE connamespace = 'public'::regnamespace
            AND conname = 'UQ_user_email_companyId'
        ) AS company_email_constraint_preserved,
        EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE connamespace = 'public'::regnamespace
            AND conname = 'UQ_USER_EMAIL'
        ) AS legacy_global_email_constraint_remains
    `);
    assert.deepEqual(result.rows[0], {
      company_soft_delete_repaired: true,
      company_soft_delete_index_repaired: true,
      company_email_constraint_preserved: true,
      legacy_global_email_constraint_remains: false
    });
    await runMigrations(repositoryMigrations);
    result = await pool.query(`
      SELECT filename FROM migrations_run ORDER BY filename
    `);
    assert.deepEqual(
      result.rows.map(row => row.filename).sort(),
      expectedForwardMigrations,
      'second run must leave the forward migration ledger unchanged'
    );
    result = await pool.query(`
      SELECT count(*)::integer AS count FROM pg_class
      WHERE relnamespace = 'public'::regnamespace
        AND relname = 'shift_categories' AND relkind = 'r'
    `);
    assert.equal(result.rows[0].count, 1, 'second run must not recreate shift_categories');

    await pool.query(`
      DELETE FROM migrations_run
      WHERE filename = '2026-03-12-allow-same-email-across-companies.sql';
      ALTER TABLE "user" DROP CONSTRAINT "UQ_user_email_companyId";
      ALTER TABLE "user" ALTER COLUMN email DROP NOT NULL;
    `);
    await runMigrations(repositoryMigrations);
    result = await pool.query(`
      SELECT
        EXISTS (
          SELECT 1 FROM pg_constraint c
          WHERE c.conrelid = 'public.user'::regclass
            AND c.contype = 'u'
            AND c.conkey = ARRAY[
              (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.user'::regclass AND attname = 'email'),
              (SELECT attnum FROM pg_attribute WHERE attrelid = 'public.user'::regclass AND attname = 'companyId')
            ]
        ) AS company_email_constraint_repaired,
        (SELECT is_nullable = 'NO' FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'user' AND column_name = 'email'
        ) AS email_not_null_repaired,
        EXISTS (
          SELECT 1 FROM pg_index i
          JOIN pg_class tbl ON tbl.oid = i.indrelid
          JOIN pg_namespace n ON n.oid = tbl.relnamespace
          WHERE n.nspname = 'public' AND tbl.relname = 'user'
            AND i.indisunique AND i.indnkeyatts = 1 AND i.indpred IS NULL AND i.indexprs IS NULL
            AND i.indkey[0] = (
              SELECT attnum FROM pg_attribute
              WHERE attrelid = tbl.oid AND attname = 'email'
            )
        ) AS legacy_email_unique_remains
    `);
    assert.deepEqual(result.rows[0], {
      company_email_constraint_repaired: true,
      email_not_null_repaired: true,
      legacy_email_unique_remains: false
    });

    await pool.query(`
      INSERT INTO leave_request DEFAULT VALUES;
      DELETE FROM migrations_run
      WHERE filename = '2026-08-14-add-approved-days-to-leave-request.sql';
      ALTER TABLE leave_request DROP COLUMN "approvalReason";
      DROP INDEX "IDX_leave_request_approvedDays";
    `);
    await runMigrations(repositoryMigrations);
    result = await pool.query(`
      SELECT
        (SELECT data_type FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'leave_request' AND column_name = 'approvedDays'
        ) AS approved_days_type,
        (SELECT data_type FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'leave_request' AND column_name = 'approvalReason'
        ) AS approval_reason_type,
        EXISTS (
          SELECT 1
          FROM pg_index i
          JOIN pg_class idx ON idx.oid = i.indexrelid
          JOIN pg_class tbl ON tbl.oid = i.indrelid
          WHERE tbl.oid = 'public.leave_request'::regclass
            AND idx.relname = 'IDX_leave_request_approvedDays'
            AND i.indisvalid AND i.indisready AND NOT i.indisunique
            AND i.indpred IS NULL AND i.indexprs IS NULL AND i.indnatts = 1
            AND i.indkey[0] = (
              SELECT attnum FROM pg_attribute
              WHERE attrelid = tbl.oid AND attname = 'approvedDays'
            )
        ) AS approved_days_index_repaired,
        (SELECT count(*)::integer FROM leave_request) AS leave_request_rows_preserved
    `);
    assert.deepEqual(result.rows[0], {
      approved_days_type: 'integer',
      approval_reason_type: 'character varying',
      approved_days_index_repaired: true,
      leave_request_rows_preserved: 1
    });

    await pool.query(`
      DELETE FROM migrations_run
      WHERE filename = '2026-03-12-add-soft-delete-and-backups.sql';
      ALTER TABLE company_backup
        DROP CONSTRAINT "FK_company_backup_companyId";
      ALTER TABLE company_backup
        ADD CONSTRAINT "FK_legacy_company_backup_companyId"
        FOREIGN KEY ("companyId") REFERENCES company(id);
      DROP INDEX "IDX_company_backup_companyId";
      DROP INDEX "IDX_company_backup_backupType";
      DROP INDEX "IDX_company_isDeleted";
    `);
    await runMigrations(repositoryMigrations);
    result = await pool.query(`
      SELECT conname, convalidated, confdeltype, pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE conrelid = 'public.company_backup'::regclass AND contype = 'f'
    `);
    assert.deepEqual(result.rows, [{
      conname: 'FK_company_backup_companyId',
      convalidated: true,
      confdeltype: 'c',
      definition: 'FOREIGN KEY ("companyId") REFERENCES company(id) ON DELETE CASCADE'
    }]);
    result = await pool.query(`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname = ANY($1)
      ORDER BY indexname
    `, [[
      'IDX_company_backup_companyId',
      'IDX_company_backup_backupType',
      'IDX_company_isDeleted'
    ]]);
    assert.deepEqual(result.rows.map(row => row.indexname), [
      'IDX_company_backup_backupType',
      'IDX_company_backup_companyId',
      'IDX_company_isDeleted'
    ]);
    result = await pool.query(`
      SELECT count(*)::integer AS count FROM migrations_run
      WHERE filename = '2026-03-12-add-soft-delete-and-backups.sql'
    `);
    assert.equal(result.rows[0].count, 1, 'repaired legacy migration must be tracked');
  } finally {
    await pool.end();
    await fs.rm(migrationsDirectory, { recursive: true, force: true });
  }
});
