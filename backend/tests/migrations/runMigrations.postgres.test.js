const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createConnection } = require('typeorm');
const backendRoot = process.env.WORKFLEX_BACKEND_ROOT || path.join(__dirname, '../..');
const { runMigrations } = require(path.join(backendRoot, 'dist/scripts/runMigrations'));

const migrationTestUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const migrationsDirectory = path.join(backendRoot, 'migrations');

function getSafeDatabaseDetails() {
  assert.ok(migrationTestUrl, 'MIGRATION_TEST_DATABASE_URL is required');
  const url = new URL(migrationTestUrl);
  const allowedHosts = process.env.MIGRATION_TEST_CONTAINER_NETWORK === 'true'
    ? ['postgres']
    : ['localhost', '127.0.0.1', '[::1]'];
  assert.ok(
    allowedHosts.includes(url.hostname),
    'migration tests only connect to an explicitly allowed disposable PostgreSQL host'
  );

  const database = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  assert.match(database, /_test$/i, 'migration tests require a database ending in _test');

  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    username: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database
  };
}

function connectionOptions(details, name) {
  return {
    type: 'postgres',
    name,
    ...details,
    synchronize: false,
    logging: false,
    entities: [],
    migrations: [],
    subscribers: []
  };
}

test('initializes an empty PostgreSQL database from the platform-first baseline', {
  skip: migrationTestUrl ? false : 'Set MIGRATION_TEST_DATABASE_URL to a disposable loopback *_test database.'
}, async () => {
  const details = getSafeDatabaseDetails();
  const setupConnection = await createConnection(connectionOptions(details, `migration-setup-${process.pid}`));
  let temporaryDirectory;
  let cleanupConnection;

  try {
    await setupConnection.query('DROP SCHEMA public CASCADE');
    await setupConnection.query('CREATE SCHEMA public');
    const initialTables = await setupConnection.query(
      "SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'"
    );
    assert.equal(initialTables[0].count, 0, 'test database must be empty before baseline DDL');

    const migrationFiles = (await fs.readdir(migrationsDirectory, { withFileTypes: true }))
      .filter(file => file.isFile() && file.name.endsWith('.sql') && !file.name.endsWith('.rollback.sql'))
      .map(file => file.name)
      .sort();
    assert.equal(migrationFiles.length, 9);

    await runMigrations({
      migrationsDirectory,
      connectionOptions: connectionOptions(details, `migration-empty-${process.pid}`)
    });

    cleanupConnection = await createConnection(connectionOptions(details, `migration-verify-${process.pid}`));
    const ledgerRows = await cleanupConnection.query(
      'SELECT filename, checksum FROM migrations_run ORDER BY id'
    );
    assert.deepEqual(ledgerRows.map(row => row.filename), [
      'BASELINE:2026-12-08-platform-first-schema',
      '2026-12-08-platform-first-initialization.sql'
    ]);
    assert.ok(ledgerRows.every(row => row.checksum && row.checksum.length === 64));

    const initializedTables = await cleanupConnection.query(`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> 'migrations_run'
    `);
    assert.equal(initializedTables.length, 20, 'baseline creates all TypeORM entity tables');
    const emptyOrganizations = await cleanupConnection.query(
      'SELECT count(*)::int AS count FROM company'
    );
    const emptyUsers = await cleanupConnection.query(
      'SELECT count(*)::int AS count FROM "user"'
    );
    assert.equal(emptyOrganizations[0].count, 0);
    assert.equal(emptyUsers[0].count, 0);

    await runMigrations({
      migrationsDirectory,
      connectionOptions: connectionOptions(details, `migration-restart-${process.pid}`)
    });
    const organizationsAfterRestart = await cleanupConnection.query(
      'SELECT count(*)::int AS count FROM company'
    );
    const usersAfterRestart = await cleanupConnection.query(
      'SELECT count(*)::int AS count FROM "user"'
    );
    assert.equal(organizationsAfterRestart[0].count, 0);
    assert.equal(usersAfterRestart[0].count, 0);
    const ledgerAfterRestart = await cleanupConnection.query(
      'SELECT filename FROM migrations_run ORDER BY id'
    );
    assert.deepEqual(ledgerAfterRestart.map(row => row.filename), ledgerRows.map(row => row.filename));

    const columns = await cleanupConnection.query(`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
    `);
    const columnSet = new Set(columns.map(row => `${row.table_name}.${row.column_name}`));
    for (const column of [
      'payslip.pdfPassword',
      'user.forcePasswordChange',
      'user.accountTokenHash',
      'user.accountTokenExpiresAt',
      'user.accountTokenPurpose',
      'user.isActivated',
      'company.isDeleted',
      'company.deletedAt',
      'company.deletedBy',
      'company.clockInLocations',
      'leave_request.approvedDays',
      'leave_request.approvalReason'
    ]) {
      assert.ok(columnSet.has(column), `expected migrated column ${column}`);
    }

    const tables = await cleanupConnection.query(`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    `);
    assert.ok(tables.some(row => row.tablename === 'company_backup'));

    const indexes = await cleanupConnection.query(`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
    `);
    const indexSet = new Set(indexes.map(row => row.indexname));
    for (const index of [
      'IDX_company_backup_companyId',
      'IDX_company_backup_backupType',
      'IDX_company_isDeleted',
      'IDX_leave_request_approvedDays',
      'UQ_user_single_system_admin',
      'UQ_user_email_companyId'
    ]) {
      assert.ok(indexSet.has(index), `expected migrated index ${index}`);
    }

    const constraints = await cleanupConnection.query(`
      SELECT conname FROM pg_constraint
      JOIN pg_namespace ON pg_namespace.oid = pg_constraint.connamespace
      WHERE nspname = 'public'
    `);
    const constraintSet = new Set(constraints.map(row => row.conname));
    for (const constraint of [
      'FK_company_backup_companyId',
      'CHK_user_role_company_scope',
      'CHK_user_account_token_purpose',
      'CHK_user_system_admin_active'
    ]) {
      assert.ok(constraintSet.has(constraint), `expected migrated constraint ${constraint}`);
    }

    temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'workflex-migration-test-'));
    const runnerOptions = name => ({
      migrationsDirectory: temporaryDirectory,
      connectionOptions: connectionOptions(details, name)
    });

    await fs.writeFile(
      path.join(temporaryDirectory, '00-comment-only.sql'),
      '-- comments are not executable migrations;\n/* another comment; */\n'
    );
    await assert.rejects(
      runMigrations(runnerOptions(`migration-empty-${process.pid}`)),
      /contains no executable SQL statements/
    );
    let rows = await cleanupConnection.query(
      "SELECT filename FROM migrations_run WHERE filename = '00-comment-only.sql'"
    );
    assert.equal(rows.length, 0, 'comment-only migration must not be recorded');
    await fs.unlink(path.join(temporaryDirectory, '00-comment-only.sql'));

    await fs.writeFile(
      path.join(temporaryDirectory, '01-create-and-insert.sql'),
      `CREATE TABLE migration_runner_test_rows (id integer PRIMARY KEY, note text);
       INSERT INTO migration_runner_test_rows VALUES (1, 'first; value');`
    );
    await fs.writeFile(
      path.join(temporaryDirectory, '02-failing.sql'),
      `ALTER TABLE migration_runner_test_rows ADD COLUMN rolled_back text;
       INSERT INTO migration_runner_missing_table VALUES (2);`
    );
    await fs.writeFile(
      path.join(temporaryDirectory, '03-after-failure.sql'),
      `INSERT INTO migration_runner_test_rows (id, note) VALUES (3, 'must wait');`
    );

    await assert.rejects(runMigrations(runnerOptions(`migration-failure-${process.pid}`)));
    rows = await cleanupConnection.query(
      `SELECT filename FROM migrations_run
       WHERE filename IN ('01-create-and-insert.sql', '02-failing.sql', '03-after-failure.sql')
       ORDER BY filename`
    );
    assert.deepEqual(rows.map(row => row.filename), ['01-create-and-insert.sql']);
    const rolledBackColumn = await cleanupConnection.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'migration_runner_test_rows'
        AND column_name = 'rolled_back'
    `);
    assert.equal(rolledBackColumn.length, 0, 'failed migration DDL must roll back');
    let insertedRows = await cleanupConnection.query(
      'SELECT id, note FROM migration_runner_test_rows ORDER BY id'
    );
    assert.deepEqual(insertedRows.map(row => row.id), [1], 'failed and later migrations must not run');

    await fs.writeFile(
      path.join(temporaryDirectory, '02-failing.sql'),
      `ALTER TABLE migration_runner_test_rows ADD COLUMN recovered text;
       INSERT INTO migration_runner_test_rows (id, note) VALUES (2, 'recovered');`
    );
    await runMigrations(runnerOptions(`migration-retry-${process.pid}`));
    await runMigrations(runnerOptions(`migration-duplicate-${process.pid}`));
    insertedRows = await cleanupConnection.query(
      'SELECT id, note FROM migration_runner_test_rows ORDER BY id'
    );
    assert.deepEqual(insertedRows.map(row => row.id), [1, 2, 3]);

    await fs.writeFile(
      path.join(temporaryDirectory, '04-concurrent.sql'),
      `CREATE TABLE migration_runner_concurrent_rows (id integer PRIMARY KEY);
       SELECT pg_sleep(0.5);
       INSERT INTO migration_runner_concurrent_rows VALUES (1);`
    );
    await Promise.all([
      runMigrations(runnerOptions(`migration-concurrent-a-${process.pid}`)),
      runMigrations(runnerOptions(`migration-concurrent-b-${process.pid}`))
    ]);
    const concurrentRows = await cleanupConnection.query(
      'SELECT id FROM migration_runner_concurrent_rows'
    );
    assert.deepEqual(concurrentRows.map(row => row.id), [1]);

    const testFilenames = [
      '01-create-and-insert.sql',
      '02-failing.sql',
      '03-after-failure.sql',
      '04-concurrent.sql'
    ];
    await cleanupConnection.query(
      'DELETE FROM migrations_run WHERE filename = ANY($1)',
      [testFilenames]
    );
    await cleanupConnection.query('DROP TABLE migration_runner_concurrent_rows');
    await cleanupConnection.query('DROP TABLE migration_runner_test_rows');
  } finally {
    if (temporaryDirectory) {
      await fs.rm(temporaryDirectory, { recursive: true, force: true });
    }
    if (cleanupConnection && cleanupConnection.isConnected) {
      await cleanupConnection.close();
    }
    if (setupConnection.isConnected) {
      await setupConnection.close();
    }
  }
});
