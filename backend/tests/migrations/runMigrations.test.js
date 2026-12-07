const test = require('node:test');
const assert = require('node:assert/strict');
const { splitSqlStatements } = require('../../dist/scripts/runMigrations');

test('splits statements after leading and inline comments', () => {
  const statements = splitSqlStatements(`
    -- leading comment with a semicolon;
    SELECT 1 /* inline comment; */ + 1; -- trailing comment;
    /* block comment
       with a semicolon; */
    SELECT 2;
  `);

  assert.deepEqual(statements, [
    'SELECT 1    + 1',
    'SELECT 2'
  ]);
});

test('preserves semicolons and escaped quotes inside string and identifier values', () => {
  const statements = splitSqlStatements(
    `SELECT 'semi;colon''quote', "semi;""identifier"; SELECT E'escaped\\';semi;colon';`
  );

  assert.equal(statements.length, 2);
  assert.equal(statements[0], `SELECT 'semi;colon''quote', "semi;""identifier"`);
  assert.equal(statements[1], `SELECT E'escaped\\';semi;colon'`);
});

test('keeps dollar-quoted procedural blocks intact', () => {
  const statements = splitSqlStatements(`
    DO $migration$
    BEGIN
      RAISE NOTICE 'inside; block';
      PERFORM 1;
    END
    $migration$;
    SELECT 3;
  `);

  assert.equal(statements.length, 2);
  assert.match(statements[0], /^DO \$migration\$/);
  assert.match(statements[0], /PERFORM 1;/);
  assert.equal(statements[1], 'SELECT 3');
  assert.deepEqual(splitSqlStatements('SELECT foo$tag$; SELECT 4;'), [
    'SELECT foo$tag$',
    'SELECT 4'
  ]);
});

test('handles nested block comments and comment-only input', () => {
  assert.deepEqual(
    splitSqlStatements('/* outer /* nested; */ comment */ SELECT 1;'),
    ['SELECT 1']
  );
  assert.deepEqual(splitSqlStatements('-- only a comment;\n/* and another; */'), []);
});

test('rejects unterminated SQL lexical constructs', () => {
  for (const sql of [
    "SELECT 'unfinished",
    'SELECT "unfinished',
    'SELECT 1 /* unfinished',
    'DO $tag$ BEGIN'
  ]) {
    assert.throws(() => splitSqlStatements(sql), /unterminated/);
  }
});
