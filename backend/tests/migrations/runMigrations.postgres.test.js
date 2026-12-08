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
    entities: [path.join(backendRoot, 'dist/entity/**/*.js')],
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

    const snapshotDatabase = async () => {
      const objects = await cleanupConnection.query(`
        SELECT n.nspname, c.relname, c.relkind
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
        ORDER BY n.nspname, c.relname
      `);
      const columns = await cleanupConnection.query(`
        SELECT table_name, column_name, udt_name, is_nullable
        FROM information_schema.columns
        WHERE table_schema = 'public'
        ORDER BY table_name, ordinal_position
      `);
      const ledgerExists = await cleanupConnection.query(
        "SELECT to_regclass('public.migrations_run') AS ledger"
      );
      const ledger = ledgerExists[0].ledger
        ? await cleanupConnection.query('SELECT id, filename, checksum FROM migrations_run ORDER BY id')
        : [];
      const companyCount = await cleanupConnection.query('SELECT count(*)::int AS count FROM company');
      const userCount = await cleanupConnection.query('SELECT count(*)::int AS count FROM "user"');
      const constraints = await cleanupConnection.query(`
        SELECT conname, pg_get_constraintdef(oid) AS definition
        FROM pg_constraint
        WHERE connamespace = 'public'::regnamespace
        ORDER BY conname
      `);
      return {
        objects,
        columns,
        ledger,
        companyCount: companyCount[0].count,
        userCount: userCount[0].count,
        constraints
      };
    };
    let preflightRun = 0;
    const runCurrentMigrations = () => runMigrations({
      migrationsDirectory,
      connectionOptions: connectionOptions(details, `migration-preflight-${process.pid}-${preflightRun++}`)
    });
    const resetSchemaAndRunBaseline = async (name) => {
      if (cleanupConnection && cleanupConnection.isConnected) {
        await cleanupConnection.close();
      }
      await setupConnection.query('DROP SCHEMA public CASCADE');
      await setupConnection.query('CREATE SCHEMA public');
      await runMigrations({
        migrationsDirectory,
        connectionOptions: connectionOptions(details, name)
      });
      cleanupConnection = await createConnection(connectionOptions(details, `${name}-verify`));
    };
    const assertRejectedWithoutChanges = async (expectedError, runner = runCurrentMigrations) => {
      const before = await snapshotDatabase();
      await assert.rejects(runner(), expectedError);
      assert.deepEqual(await snapshotDatabase(), before, 'failed preflight must not alter schema, ledger, or business rows');
    };

    await cleanupConnection.query('INSERT INTO company (name) VALUES ($1)', ['Preflight sentinel']);
    await cleanupConnection.query('DROP TABLE migrations_run CASCADE');
    await assertRejectedWithoutChanges(/without a migration ledger.*explicit legacy reconciliation/i);
    await resetSchemaAndRunBaseline(`migration-reset-${process.pid}`);

    await cleanupConnection.query(
      "DELETE FROM migrations_run WHERE filename = 'BASELINE:2026-12-08-platform-first-schema'"
    );
    await assertRejectedWithoutChanges(/incomplete or out of order/i);
    await resetSchemaAndRunBaseline(`migration-reset-${process.pid + 1}`);

    await cleanupConnection.query(
      'INSERT INTO migrations_run (filename, checksum) VALUES ($1, $2)',
      ['unknown-migration.sql', 'a'.repeat(64)]
    );
    await assertRejectedWithoutChanges(/unknown or superseded entries/i);
    await resetSchemaAndRunBaseline(`migration-reset-${process.pid + 2}`);

    await cleanupConnection.query('ALTER TABLE migrations_run ALTER COLUMN checksum DROP NOT NULL');
    await cleanupConnection.query(
      `UPDATE migrations_run SET checksum = NULL
       WHERE filename = 'BASELINE:2026-12-08-platform-first-schema'`
    );
    await assertRejectedWithoutChanges(/NULL checksums.*explicit legacy reconciliation/i);
    await resetSchemaAndRunBaseline(`migration-reset-${process.pid + 3}`);

    await cleanupConnection.query('ALTER TABLE company DROP COLUMN "clockInLocations"');
    await assertRejectedWithoutChanges(/Schema compatibility preflight failed/i);
    await resetSchemaAndRunBaseline(`migration-reset-${process.pid + 4}`);

    await cleanupConnection.query('DROP INDEX "UQ_user_single_system_admin"');
    await assertRejectedWithoutChanges(/missing or incompatible index UQ_user_single_system_admin/i);
    await resetSchemaAndRunBaseline(`migration-reset-${process.pid + 5}`);

    await cleanupConnection.query('ALTER TABLE "user" DROP CONSTRAINT "CHK_user_role_company_scope"');
    await assertRejectedWithoutChanges(/missing or incompatible constraint CHK_user_role_company_scope/i);
    await resetSchemaAndRunBaseline(`migration-reset-${process.pid + 6}`);

    temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'workflex-migration-test-'));
    for (const filename of migrationFiles) {
      await fs.copyFile(path.join(migrationsDirectory, filename), path.join(temporaryDirectory, filename));
    }
    const runnerOptions = async (name, expectedMigrationFiles) => ({
      migrationsDirectory: temporaryDirectory,
      expectedMigrationFiles: expectedMigrationFiles || [
        ...migrationFiles,
        ...(await fs.readdir(temporaryDirectory)).filter(file => !migrationFiles.includes(file))
      ],
      connectionOptions: connectionOptions(details, name)
    });

    await fs.writeFile(
      path.join(temporaryDirectory, '2027-01-01-comment-only.sql'),
      '-- comments are not executable migrations;\n/* another comment; */\n'
    );
    await assert.rejects(
      runMigrations(await runnerOptions(`migration-empty-${process.pid}`)),
      /contains no executable SQL statements/
    );
    let rows = await cleanupConnection.query(
      "SELECT filename FROM migrations_run WHERE filename = '2027-01-01-comment-only.sql'"
    );
    assert.equal(rows.length, 0, 'comment-only migration must not be recorded');
    await fs.unlink(path.join(temporaryDirectory, '2027-01-01-comment-only.sql'));

    const missingFile = path.join(temporaryDirectory, '2026-12-04-platform-admin-and-account-tokens.sql');
    const missingFileBackup = `${missingFile}.held`;
    await fs.rename(missingFile, missingFileBackup);
    await assertRejectedWithoutChanges(
      /missing migration files/i,
      async () => runMigrations(await runnerOptions(`migration-missing-file-${process.pid}`, migrationFiles))
    );
    await fs.rename(missingFileBackup, missingFile);

    const unknownFile = path.join(temporaryDirectory, '2099-01-01-unknown.sql');
    await fs.writeFile(unknownFile, 'SELECT 1;');
    await assertRejectedWithoutChanges(
      /unknown migration files/i,
      async () => runMigrations(await runnerOptions(`migration-unknown-file-${process.pid}`, migrationFiles))
    );
    await fs.unlink(unknownFile);

    const appliedFile = path.join(temporaryDirectory, '2026-12-08-platform-first-initialization.sql');
    const appliedFileSql = await fs.readFile(appliedFile, 'utf-8');
    await fs.writeFile(appliedFile, `${appliedFileSql}\n-- modified after application\n`);
    await assertRejectedWithoutChanges(
      /Checksum mismatch for applied migration/i,
      async () => runMigrations(await runnerOptions(`migration-modified-file-${process.pid}`, migrationFiles))
    );
    await fs.writeFile(appliedFile, appliedFileSql);

    await fs.writeFile(
      path.join(temporaryDirectory, '2027-01-02-create-and-insert.sql'),
      `CREATE TABLE migration_runner_test_rows (id integer PRIMARY KEY, note text);
       INSERT INTO migration_runner_test_rows VALUES (1, 'first; value');`
    );
    await fs.writeFile(
      path.join(temporaryDirectory, '2027-01-03-failing.sql'),
      `ALTER TABLE migration_runner_test_rows ADD COLUMN rolled_back text;
       INSERT INTO migration_runner_missing_table VALUES (2);`
    );
    await fs.writeFile(
      path.join(temporaryDirectory, '2027-01-04-after-failure.sql'),
      `INSERT INTO migration_runner_test_rows (id, note) VALUES (3, 'must wait');`
    );

    await assert.rejects(runMigrations(await runnerOptions(`migration-failure-${process.pid}`)));
    rows = await cleanupConnection.query(
      `SELECT filename FROM migrations_run
       WHERE filename IN (
         '2027-01-02-create-and-insert.sql',
         '2027-01-03-failing.sql',
         '2027-01-04-after-failure.sql'
       )
       ORDER BY filename`
    );
    assert.deepEqual(rows.map(row => row.filename), ['2027-01-02-create-and-insert.sql']);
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
      path.join(temporaryDirectory, '2027-01-03-failing.sql'),
      `ALTER TABLE migration_runner_test_rows ADD COLUMN recovered text;
       INSERT INTO migration_runner_test_rows (id, note) VALUES (2, 'recovered');`
    );
    await runMigrations(await runnerOptions(`migration-retry-${process.pid}`));
    await runMigrations(await runnerOptions(`migration-duplicate-${process.pid}`));
    insertedRows = await cleanupConnection.query(
      'SELECT id, note FROM migration_runner_test_rows ORDER BY id'
    );
    assert.deepEqual(insertedRows.map(row => row.id), [1, 2, 3]);

    await fs.writeFile(
      path.join(temporaryDirectory, '2027-01-05-concurrent.sql'),
      `CREATE TABLE migration_runner_concurrent_rows (id integer PRIMARY KEY);
       SELECT pg_sleep(0.5);
       INSERT INTO migration_runner_concurrent_rows VALUES (1);`
    );
    await Promise.all([
      runnerOptions(`migration-concurrent-a-${process.pid}`),
      runnerOptions(`migration-concurrent-b-${process.pid}`)
    ].map(optionsPromise => optionsPromise.then(options => runMigrations(options))));
    const concurrentRows = await cleanupConnection.query(
      'SELECT id FROM migration_runner_concurrent_rows'
    );
    assert.deepEqual(concurrentRows.map(row => row.id), [1]);

    const testFilenames = [
      '2027-01-02-create-and-insert.sql',
      '2027-01-03-failing.sql',
      '2027-01-04-after-failure.sql',
      '2027-01-05-concurrent.sql'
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
