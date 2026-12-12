const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const {
  applyMigrationStatements,
  getMigrationChecksum,
  splitSqlStatements
} = require('../../dist/scripts/runMigrations');

test('SQL splitting retains comment-prefixed statements and dollar-quoted bodies', () => {
  const statements = splitSqlStatements(`
    -- leading comment
    ALTER TABLE "user" ADD COLUMN "example" text;
    DO $body$
    BEGIN
      PERFORM 'semi;colon';
    END
    $body$;
    SELECT "example" FROM "user";
  `);

  assert.equal(statements.length, 3);
  assert.match(statements[0], /ALTER TABLE/);
  assert.match(statements[1], /PERFORM 'semi;colon'/);
  assert.match(statements[2], /SELECT "example"/);
  assert.throws(() => splitSqlStatements("SELECT 'unterminated"), /unterminated quoted string/);
});

test('a failed SQL statement prevents later statements and the migration record', async () => {
  const submitted = [];
  let transactionActive = false;
  let rolledBack = false;
  const queryRunner = {
    async startTransaction() {
      transactionActive = true;
    },
    async query(sql) {
      submitted.push(sql);
      if (sql === 'SELECT FAIL') {
        throw Object.assign(new Error('deliberate test failure'), { code: 'XX000' });
      }
    },
    async commitTransaction() {
      transactionActive = false;
    },
    async rollbackTransaction() {
      rolledBack = true;
      transactionActive = false;
    },
    get isTransactionActive() {
      return transactionActive;
    }
  };

  await assert.rejects(
    applyMigrationStatements(
      queryRunner,
      'test-failure.sql',
      ['CREATE TABLE before_failure (id integer)', 'SELECT FAIL', 'CREATE TABLE after_failure (id integer)'],
      'a'.repeat(64)
    ),
    /test-failure\.sql, statement 2\/3 failed \(SQLSTATE XX000\)/
  );
  assert.equal(submitted.includes('CREATE TABLE after_failure (id integer)'), false);
  assert.equal(submitted.some(sql => sql.includes('INSERT INTO migrations_run')), false);
  assert.equal(rolledBack, true);
});

test('migration checksums are stable and detect content drift', () => {
  assert.equal(getMigrationChecksum('SELECT 1;'), getMigrationChecksum('SELECT 1;'));
  assert.equal(getMigrationChecksum('SELECT 1;\n'), getMigrationChecksum('SELECT 1;\r\n'));
  assert.notEqual(getMigrationChecksum('SELECT 1;'), getMigrationChecksum('SELECT 2;'));
});

test('startup exits unsuccessfully and does not start the server when migrations fail', () => {
  const runnerPath = path.resolve(__dirname, '../../dist/scripts/runMigrations.js');
  const startupPath = path.resolve(__dirname, '../../dist/startup.js');
  const script = `
    const runner = require(${JSON.stringify(runnerPath)});
    runner.runMigrations = async () => { throw new Error('injected migration failure'); };
    require(${JSON.stringify(startupPath)});
  `;
  const result = spawnSync(process.execPath, ['-e', script], {
    encoding: 'utf8',
    timeout: 10000
  });

  assert.equal(result.error, undefined, result.error && result.error.message);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /injected migration failure/);
  assert.doesNotMatch(result.stdout, /Starting Express server/);
});
