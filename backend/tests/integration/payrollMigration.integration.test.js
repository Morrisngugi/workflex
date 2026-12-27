const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Pool } = require('pg');
const { createConnection } = require('typeorm');
const { PayrollRunEmployeeOutcome } = require('../../dist/entity/PayrollRunEmployeeOutcome');
const { PayrollRunEmployeeOutcomeAttempt } = require('../../dist/entity/PayrollRunEmployeeOutcomeAttempt');
const { PayrollRunEmployeeOutcomeArchive } = require('../../dist/entity/PayrollRunEmployeeOutcomeArchive');
const { PayrollRun } = require('../../dist/entity/PayrollRun');
const { PayrollRunService } = require('../../dist/services/PayrollRunService');
const { runMigrations } = require('../../dist/scripts/runMigrations');

const host = process.env.PHASE3A_MIGRATION_TEST_PGHOST;
const port = Number(process.env.PHASE3A_MIGRATION_TEST_PGPORT);
const database = process.env.PHASE3A_MIGRATION_TEST_PGDATABASE;
const user = process.env.PHASE3A_MIGRATION_TEST_PGUSER || 'postgres';
const password = process.env.PHASE3A_MIGRATION_TEST_PGPASSWORD;
const safeDatabaseConfigured =
  ['127.0.0.1', '::1', 'localhost'].includes(host) &&
  Number.isInteger(port) &&
  /^workflex_phase3a_migration_test(?:_[a-z0-9_]+)?$/.test(database || '') &&
  process.env.PHASE3A_MIGRATION_TEST_ALLOW_SCHEMA_RESET === 'YES';

if (!safeDatabaseConfigured) {
  throw new Error(
    'Require loopback PHASE3A_MIGRATION_TEST_PGHOST, PHASE3A_MIGRATION_TEST_PGPORT, disposable PHASE3A_MIGRATION_TEST_PGDATABASE beginning with workflex_phase3a_migration_test_, PHASE3A_MIGRATION_TEST_PGUSER, and PHASE3A_MIGRATION_TEST_ALLOW_SCHEMA_RESET=YES.'
  );
}

const migrationFilename = '2026-12-19-add-payroll-run-employee-outcomes.sql';
const claimGenerationMigrationFilename = '2026-12-21-add-payroll-claim-generation-checks.sql';
const archiveSnapshotMigrationFilename = '2026-12-21-add-payroll-archive-snapshot.sql';
const rollbackFilename = 'rollback-2026-12-19-add-payroll-run-employee-outcomes.sql';
const claimGenerationRollbackFilename = 'rollback-2026-12-21-add-payroll-claim-generation-checks.sql';
const archiveSnapshotRollbackFilename = 'rollback-2026-12-21-add-payroll-archive-snapshot.sql';
const migrationsDirectory = path.resolve(__dirname, '../../migrations');
const migrationPath = path.join(migrationsDirectory, migrationFilename);
const claimGenerationMigrationPath = path.join(migrationsDirectory, claimGenerationMigrationFilename);
const archiveSnapshotMigrationPath = path.join(migrationsDirectory, archiveSnapshotMigrationFilename);
const rollbackPath = path.join(migrationsDirectory, rollbackFilename);
const claimGenerationRollbackPath = path.join(migrationsDirectory, claimGenerationRollbackFilename);
const archiveSnapshotRollbackPath = path.join(migrationsDirectory, archiveSnapshotRollbackFilename);

const pool = new Pool({ host, port, database, user, password, ssl: false, max: 5 });

const baselineSchemaSql = `
  DROP SCHEMA public CASCADE;
  CREATE SCHEMA public;

  CREATE TYPE payroll_run_status_enum AS ENUM (
    'DRAFT', 'PENDING_HR_REVIEW', 'PENDING_CEO_APPROVAL',
    'PENDING_FINANCE_APPROVAL', 'APPROVED', 'PROCESSING_PAYMENT',
    'PAID', 'REJECTED', 'CANCELLED'
  );
  CREATE TYPE payroll_item_status_enum AS ENUM (
    'PENDING', 'APPROVED', 'PAID', 'ON_HOLD'
  );

  CREATE TABLE company (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
    "isDeleted" BOOLEAN NOT NULL DEFAULT FALSE,
    "deletedAt" TIMESTAMP NULL
  );

  CREATE TABLE "user" (
    id SERIAL PRIMARY KEY,
    "companyId" INTEGER NULL REFERENCES company(id),
    email VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    role VARCHAR(255) NOT NULL DEFAULT 'employee',
    "isActive" BOOLEAN NOT NULL DEFAULT TRUE
  );

  CREATE TABLE payroll_run (
    id SERIAL PRIMARY KEY,
    "companyId" INTEGER NOT NULL REFERENCES company(id),
    "payrollMonth" INTEGER NOT NULL,
    "payrollYear" INTEGER NOT NULL,
    "payPeriodStart" DATE NOT NULL,
    "payPeriodEnd" DATE NOT NULL,
    status payroll_run_status_enum NOT NULL DEFAULT 'DRAFT',
    "generatedById" INTEGER NOT NULL REFERENCES "user"(id),
    "approvedByCEOId" INTEGER NULL REFERENCES "user"(id),
    "approvedByCEOAt" TIMESTAMP NULL,
    "approvedByFinanceId" INTEGER NULL REFERENCES "user"(id),
    "approvedByFinanceAt" TIMESTAMP NULL,
    "totalBasicSalary" NUMERIC(15,2) NOT NULL DEFAULT 0,
    "totalGross" NUMERIC(15,2) NOT NULL DEFAULT 0,
    "totalNet" NUMERIC(15,2) NOT NULL DEFAULT 0,
    "totalAllowances" NUMERIC(15,2) NOT NULL DEFAULT 0,
    "totalDeductions" NUMERIC(15,2) NOT NULL DEFAULT 0,
    "totalEmployerContributions" NUMERIC(15,2) NOT NULL DEFAULT 0,
    "employeeCount" INTEGER NOT NULL DEFAULT 0,
    currency VARCHAR(255) NOT NULL DEFAULT 'KES',
    notes TEXT NULL,
    "rejectionReason" TEXT NULL,
    "csvFilePath" VARCHAR(255) NULL,
    "bankPaymentReference" VARCHAR(255) NULL,
    "paidAt" TIMESTAMP NULL,
    "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
    "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
  );

  CREATE TABLE payroll_item (
    id SERIAL PRIMARY KEY,
    "payrollRunId" INTEGER NOT NULL REFERENCES payroll_run(id) ON DELETE CASCADE,
    "employeeId" INTEGER NOT NULL REFERENCES "user"(id),
    "companyId" INTEGER NOT NULL REFERENCES company(id),
    "employeeName" VARCHAR(255) NOT NULL,
    "employeeNumber" VARCHAR(255) NULL,
    position VARCHAR(255) NULL,
    department VARCHAR(255) NULL,
    "bankName" VARCHAR(255) NULL,
    "bankAccountNumber" VARCHAR(255) NULL,
    "bankAccountName" VARCHAR(255) NULL,
    "basicSalary" NUMERIC(12,2) NOT NULL,
    "grossSalary" NUMERIC(12,2) NOT NULL,
    "netSalary" NUMERIC(12,2) NOT NULL,
    "totalAllowances" NUMERIC(12,2) NOT NULL DEFAULT 0,
    "allowanceBreakdown" JSON NULL,
    "totalDeductions" NUMERIC(12,2) NOT NULL DEFAULT 0,
    "deductionBreakdown" JSON NULL,
    "employerContributions" NUMERIC(12,2) NOT NULL DEFAULT 0,
    "workingDaysInPeriod" INTEGER NOT NULL DEFAULT 0,
    "daysPresent" INTEGER NOT NULL DEFAULT 0,
    "daysAbsent" INTEGER NOT NULL DEFAULT 0,
    "unpaidLeaveDays" NUMERIC(5,2) NOT NULL DEFAULT 0,
    "proratedSalary" NUMERIC(12,2) NULL,
    "loanDeductions" NUMERIC(12,2) NOT NULL DEFAULT 0,
    "advanceDeductions" NUMERIC(12,2) NOT NULL DEFAULT 0,
    "otherDeductions" NUMERIC(12,2) NOT NULL DEFAULT 0,
    "otherDeductionsDescription" TEXT NULL,
    status payroll_item_status_enum NOT NULL DEFAULT 'PENDING',
    notes TEXT NULL,
    "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
    "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
  );

  CREATE TABLE payslip (
    id SERIAL PRIMARY KEY,
    "payrollRunId" INTEGER NOT NULL REFERENCES payroll_run(id),
    "employeeId" INTEGER NOT NULL REFERENCES "user"(id),
    "companyId" INTEGER NOT NULL REFERENCES company(id),
    "netSalary" NUMERIC(12,2) NOT NULL,
    "createdAt" TIMESTAMP NOT NULL DEFAULT now()
  );
`;

const historicalSeedSql = `
  INSERT INTO company (id, name) VALUES
    (1, 'Historical company one'),
    (2, 'Historical company two');
  INSERT INTO "user" (id, "companyId", email, name, role) VALUES
    (1, 1, 'employee-one@example.test', 'Employee One', 'employee'),
    (2, 2, 'employee-two@example.test', 'Employee Two', 'employee'),
    (3, 1, 'employee-three@example.test', 'Employee Three', 'employee');
  INSERT INTO payroll_run (
    id, "companyId", "payrollMonth", "payrollYear", "payPeriodStart", "payPeriodEnd",
    status, "generatedById", "totalBasicSalary", "totalGross", "totalNet",
    "totalAllowances", "totalDeductions", "totalEmployerContributions", "employeeCount"
  ) VALUES
    (1, 1, 1, 2025, '2025-01-01', '2025-01-31', 'APPROVED', 1, 50000, 50000, 45000, 0, 5000, 1000, 1),
    (2, 2, 2, 2025, '2025-02-01', '2025-02-28', 'APPROVED', 2, 60000, 60000, 54000, 0, 6000, 1200, 1),
    (3, 1, 3, 2025, '2025-03-01', '2025-03-31', 'APPROVED', 1, 70000, 70000, 63000, 0, 7000, 1400, 1);
  INSERT INTO payroll_item (
    id, "payrollRunId", "employeeId", "companyId", "employeeName",
    "basicSalary", "grossSalary", "netSalary", "totalDeductions", "employerContributions"
  ) VALUES
    (1, 1, 1, 1, 'Employee One', 50000, 50000, 45000, 5000, 1000),
    (2, 2, 2, 2, 'Employee Two', 60000, 60000, 54000, 6000, 1200),
    (3, 3, 3, 1, 'Employee Three', 70000, 70000, 63000, 7000, 1400);
  INSERT INTO payslip (id, "payrollRunId", "employeeId", "companyId", "netSalary")
    VALUES (1, 1, 1, 1, 45000);
`;

async function resetDatabase() {
  await pool.query(baselineSchemaSql);
  await pool.query(historicalSeedSql);
}

async function applyPhase3aMigration() {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'workflex-phase3a-migration-'));
  try {
    await fs.copyFile(migrationPath, path.join(tempDirectory, migrationFilename));
    await runMigrations({
      migrationsDirectory: tempDirectory,
      connectionOptions: {
        host,
        port,
        database,
        username: user,
        password,
        ssl: false,
        retryAttempts: 1,
        retryDelay: 0
      }
    });
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true });
  }
}

async function applyClaimGenerationMigration() {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'workflex-phase3a-claim-generation-'));
  try {
    await fs.copyFile(migrationPath, path.join(tempDirectory, migrationFilename));
    await fs.copyFile(
      claimGenerationMigrationPath,
      path.join(tempDirectory, claimGenerationMigrationFilename)
    );
    await fs.copyFile(
      archiveSnapshotMigrationPath,
      path.join(tempDirectory, archiveSnapshotMigrationFilename)
    );
    await runMigrations({
      migrationsDirectory: tempDirectory,
      connectionOptions: {
        host,
        port,
        database,
        username: user,
        password,
        ssl: false,
        retryAttempts: 1,
        retryDelay: 0
      }
    });
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true });
  }
}

async function applyRollback(filename = rollbackFilename) {
  const rollbackPathForFilename =
    filename === claimGenerationRollbackFilename
      ? claimGenerationRollbackPath
      : filename === archiveSnapshotRollbackFilename
        ? archiveSnapshotRollbackPath
        : rollbackPath;
  const sql = await fs.readFile(rollbackPathForFilename, 'utf8');
  await pool.query(sql);
}

async function assertSqlState(promise, sqlState) {
  await assert.rejects(promise, error => error && error.code === sqlState);
}

async function catalogColumns(tableName) {
  const result = await pool.query(`
    SELECT column_name, data_type, is_nullable, column_default, character_maximum_length
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = $1
    ORDER BY ordinal_position
  `, [tableName]);
  return result.rows;
}

async function catalogConstraints(tableName) {
  const result = await pool.query(`
    SELECT c.conname, c.contype, c.convalidated, c.confdeltype,
      confrel.relname AS referenced_table,
      ARRAY(
        SELECT a.attname
        FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
        ORDER BY k.ord
      ) AS column_names,
      ARRAY(
        SELECT a.attname
        FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum
        ORDER BY k.ord
      ) AS referenced_column_names,
      pg_get_constraintdef(c.oid) AS definition,
      pg_get_expr(c.conbin, c.conrelid) AS expression
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    LEFT JOIN pg_class confrel ON confrel.oid = c.confrelid
    WHERE n.nspname = 'public' AND t.relname = $1
    ORDER BY c.conname
  `, [tableName]);
  return result.rows;
}

async function catalogIndexes(tableName) {
  const result = await pool.query(`
    SELECT idx.relname AS indexname,
      pg_get_indexdef(idx.oid) AS indexdef,
      ARRAY(
        SELECT a.attname
        FROM unnest(i.indkey) WITH ORDINALITY k(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
        WHERE k.attnum > 0
        ORDER BY k.ord
      ) AS column_names
    FROM pg_index i
    JOIN pg_class idx ON idx.oid = i.indexrelid
    JOIN pg_class tbl ON tbl.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = tbl.relnamespace
    WHERE n.nspname = 'public' AND tbl.relname = $1
    ORDER BY idx.relname
  `, [tableName]);
  return result.rows;
}

function normalizeType(type) {
  if (typeof type === 'function') type = type.name;
  if (type === 'Number') return 'integer';
  if (type === 'serial') return 'integer';
  if (type === 'int') return 'integer';
  if (type === 'varchar') return 'character varying';
  if (type === 'timestamp') return 'timestamp without time zone';
  return type;
}

function normalizeSqlExpression(value) {
  return String(value)
    .toLowerCase()
    .replace(/::[\w\s]+/g, '')
    .replace(/"/g, '')
    .replace(/[\s()]/g, '');
}

function normalizeDefault(value) {
  if (value === undefined || value === null) return null;
  return String(value)
    .replace(/::[\w\s]+/g, '')
    .replace(/^'|'$/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function parsePgArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  return value.slice(1, -1).split(',').filter(Boolean);
}

async function assertColumnMetadata(connection, tableName, metadataClass) {
  const metadata = connection.getMetadata(metadataClass);
  const actual = await catalogColumns(tableName);
  const actualByName = new Map(actual.map(column => [column.column_name, column]));
  assert.deepEqual(
    actual.map(column => column.column_name).sort(),
    metadata.columns.map(column => column.databaseName).sort(),
    `${tableName} columns must match TypeORM metadata`
  );
  for (const column of metadata.columns) {
    const databaseColumn = actualByName.get(column.databaseName);
    assert.ok(databaseColumn, `${tableName}.${column.databaseName} exists`);
    assert.equal(
      databaseColumn.is_nullable,
      column.isNullable ? 'YES' : 'NO',
      `${tableName}.${column.databaseName} nullability`
    );
    assert.equal(
      normalizeType(databaseColumn.data_type),
      normalizeType(column.databaseType || column.type),
      `${tableName}.${column.databaseName} type`
    );
    if (column.length !== undefined && Number(column.length) > 0) {
      assert.equal(
        databaseColumn.character_maximum_length,
        Number(column.length),
        `${tableName}.${column.databaseName} length`
      );
    }
    if (column.default !== undefined || column.isCreateDate || column.isUpdateDate || column.isGenerated) {
      assert.ok(databaseColumn.column_default, `${tableName}.${column.databaseName} default`);
    }
    if (column.default !== undefined) {
      assert.equal(
        normalizeDefault(databaseColumn.column_default),
        normalizeDefault(column.default),
        `${tableName}.${column.databaseName} default`
      );
    }
  }
}

async function assertMetadataParity(connection) {
  const tableClasses = [
    ['payroll_run_employee_outcome', PayrollRunEmployeeOutcome],
    ['payroll_run_employee_outcome_attempt', PayrollRunEmployeeOutcomeAttempt],
    ['payroll_run_employee_outcome_archive', PayrollRunEmployeeOutcomeArchive]
  ];
  for (const [tableName, metadataClass] of tableClasses) {
    await assertColumnMetadata(connection, tableName, metadataClass);
    const metadata = connection.getMetadata(metadataClass);
    const constraints = await catalogConstraints(tableName);
    const actualCheckNames = constraints.filter(item => item.contype === 'c').map(item => item.conname);
    const actualUniqueNames = constraints.filter(item => item.contype === 'u').map(item => item.conname);
    assert.deepEqual(
      actualCheckNames.sort(),
      metadata.checks.map(item => item.name).sort(),
      `${tableName} check metadata`
    );
    for (const metadataCheck of metadata.checks) {
      const actualCheck = constraints.find(item =>
        item.contype === 'c' && item.conname === metadataCheck.name
      );
      assert.ok(actualCheck, `${tableName}.${metadataCheck.name} check exists`);
      assert.equal(
        normalizeSqlExpression(actualCheck.expression),
        normalizeSqlExpression(metadataCheck.expression),
        `${tableName}.${metadataCheck.name} check expression`
      );
    }
    assert.deepEqual(
      actualUniqueNames.sort(),
      metadata.uniques
        .filter(item => !item.name.startsWith('REL_'))
        .map(item => item.name)
        .sort(),
      `${tableName} unique metadata`
    );
    for (const metadataUnique of metadata.uniques.filter(item => !item.name.startsWith('REL_'))) {
      const actualUnique = constraints.find(item =>
        item.contype === 'u' && item.conname === metadataUnique.name
      );
      assert.ok(actualUnique, `${tableName}.${metadataUnique.name} unique exists`);
      assert.deepEqual(
        parsePgArray(actualUnique.column_names).sort(),
        metadataUnique.columns.map(column => column.databaseName).sort(),
        `${tableName}.${metadataUnique.name} unique columns`
      );
    }
    const indexes = await catalogIndexes(tableName);
    assert.deepEqual(
      indexes
        .filter(item =>
          !item.indexname.endsWith('_pkey') &&
          !item.indexname.startsWith('uq_')
        )
        .map(item => item.indexname)
        .sort(),
      metadata.indices.map(item => item.name).sort(),
      `${tableName} index metadata`
    );
    for (const metadataIndex of metadata.indices) {
      const actualIndex = indexes.find(item => item.indexname === metadataIndex.name);
      assert.ok(actualIndex, `${tableName}.${metadataIndex.name} index exists`);
      assert.deepEqual(
        parsePgArray(actualIndex.column_names).sort(),
        metadataIndex.columns.map(column => column.databaseName).sort(),
        `${tableName}.${metadataIndex.name} index columns`
      );
    }
    const actualForeignKeys = constraints.filter(item => item.contype === 'f');
    assert.equal(
      actualForeignKeys.length,
      metadata.foreignKeys.length,
      `${tableName} foreign-key count`
    );
    for (const foreignKey of metadata.foreignKeys) {
      assert.equal(foreignKey.onDelete, 'RESTRICT');
      const actualForeignKey = actualForeignKeys.find(item =>
        item.referenced_table === foreignKey.referencedEntityMetadata.tableName &&
        parsePgArray(item.column_names).join(',') === foreignKey.columnNames.join(',') &&
        parsePgArray(item.referenced_column_names).join(',') === foreignKey.referencedColumnNames.join(',')
      );
      assert.ok(
        actualForeignKey,
        `${tableName}.${foreignKey.columnNames.join(',')} foreign-key metadata`
      );
      assert.equal(actualForeignKey.confdeltype, 'r');
    }
  }

  async function assertPayrollRunGenerationMetadata(connection) {
    const metadata = connection.getMetadata(PayrollRun);
    const generationNames = [
      'generationStatus',
      'expectedEmployeeCount',
      'completedEmployeeCount',
      'failedEmployeeCount',
      'usesAttendance',
      'generationStartedAt',
      'generationCompletedAt'
    ];
    const actual = await catalogColumns('payroll_run');
    const actualByName = new Map(actual.map(column => [column.column_name, column]));
    for (const columnName of generationNames) {
      const metadataColumn = metadata.columns.find(column => column.databaseName === columnName);
      const databaseColumn = actualByName.get(columnName);
      assert.ok(metadataColumn, `PayrollRun.${columnName} entity metadata`);
      assert.ok(databaseColumn, `payroll_run.${columnName} catalog column`);
      assert.equal(databaseColumn.is_nullable, metadataColumn.isNullable ? 'YES' : 'NO');
      assert.equal(
        normalizeType(databaseColumn.data_type),
        normalizeType(metadataColumn.databaseType || metadataColumn.type)
      );
      if (metadataColumn.default !== undefined) {
        assert.equal(
          normalizeDefault(databaseColumn.column_default),
          normalizeDefault(metadataColumn.default)
        );
      }
    }
    const constraints = await catalogConstraints('payroll_run');
    const generationChecks = constraints.filter(item =>
      item.contype === 'c' &&
      ['ck_payroll_run_generation_status', 'ck_payroll_run_generation_counts'].includes(item.conname)
    );
    assert.equal(generationChecks.length, 2);
    for (const metadataCheck of metadata.checks.filter(item =>
      ['ck_payroll_run_generation_status', 'ck_payroll_run_generation_counts'].includes(item.name)
    )) {
      const actualCheck = generationChecks.find(item => item.conname === metadataCheck.name);
      assert.ok(actualCheck);
      assert.equal(
        normalizeSqlExpression(actualCheck.expression),
        normalizeSqlExpression(metadataCheck.expression)
      );
    }
  }
}

test.before(async () => {
  const identity = await pool.query(
    'SELECT current_database() AS database, current_schema() AS schema'
  );
  assert.equal(identity.rows[0].database, database);
  assert.equal(identity.rows[0].schema, 'public');
});

test.beforeEach(async () => {
  await resetDatabase();
});

test.after(async () => {
  await pool.end();
});

test('actual Phase 3A migration preserves historical payroll data and catalog metadata', async () => {
  await applyClaimGenerationMigration();

  const runRows = await pool.query(`
    SELECT id, "totalGross", "totalNet", "employeeCount",
      "generationStatus", "expectedEmployeeCount", "completedEmployeeCount",
      "failedEmployeeCount", "usesAttendance", "generationStartedAt", "generationCompletedAt"
    FROM payroll_run ORDER BY id
  `);
  assert.deepEqual(runRows.rows, [
    {
      id: 1,
      totalGross: '50000.00',
      totalNet: '45000.00',
      employeeCount: 1,
      generationStatus: 'COMPLETE',
      expectedEmployeeCount: 0,
      completedEmployeeCount: 0,
      failedEmployeeCount: 0,
      usesAttendance: false,
      generationStartedAt: null,
      generationCompletedAt: null
    },
    {
      id: 2,
      totalGross: '60000.00',
      totalNet: '54000.00',
      employeeCount: 1,
      generationStatus: 'COMPLETE',
      expectedEmployeeCount: 0,
      completedEmployeeCount: 0,
      failedEmployeeCount: 0,
      usesAttendance: false,
      generationStartedAt: null,
      generationCompletedAt: null
    },
    {
      id: 3,
      totalGross: '70000.00',
      totalNet: '63000.00',
      employeeCount: 1,
      generationStatus: 'COMPLETE',
      expectedEmployeeCount: 0,
      completedEmployeeCount: 0,
      failedEmployeeCount: 0,
      usesAttendance: false,
      generationStartedAt: null,
      generationCompletedAt: null
    }
  ]);
  const preserved = await pool.query(`
    SELECT
      (SELECT count(*)::integer FROM payroll_item) AS items,
      (SELECT count(*)::integer FROM payslip) AS payslips,
      (SELECT count(*)::integer FROM payroll_run WHERE "companyId" = 1) AS company_one_runs,
      (SELECT count(*)::integer FROM payroll_run WHERE "companyId" = 2) AS company_two_runs
  `);
  assert.deepEqual(preserved.rows[0], {
    items: 3,
    payslips: 1,
    company_one_runs: 2,
    company_two_runs: 1
  });

  const connection = await createConnection({
    type: 'postgres',
    host,
    port,
    database,
    username: user,
    password,
    ssl: false,
    entities: ['dist/entity/**/*.js'],
    synchronize: false,
    logging: false
  });
  try {
    await assertMetadataParity(connection);
    await assertPayrollRunGenerationMetadata(connection);
    await PayrollRunService.assertGenerationComplete(1);
  } finally {
    await connection.close();
  }
});

test('actual migrated constraints reject invalid operations and preserve archive history', async () => {
  await applyClaimGenerationMigration();

  await pool.query(`
    INSERT INTO payroll_run_employee_outcome
      ("payrollRunId", "employeeId", status)
    VALUES (1, 1, 'PENDING')
  `);
  const zeroGeneration = await pool.query(`
    SELECT "claimGeneration"
    FROM payroll_run_employee_outcome
    WHERE "payrollRunId" = 1 AND "employeeId" = 1
  `);
  assert.equal(zeroGeneration.rows[0].claimGeneration, 0);
  await assertSqlState(
    pool.query(`
      INSERT INTO payroll_run_employee_outcome
        ("payrollRunId", "employeeId", status)
      VALUES (1, 1, 'PENDING')
    `),
    '23505'
  );
  await assertSqlState(
    pool.query(`
      INSERT INTO payroll_run_employee_outcome
        ("payrollRunId", "employeeId", status)
      VALUES (1, 2, 'INVALID')
    `),
    '23514'
  );
  await assertSqlState(pool.query(`
    INSERT INTO payroll_run_employee_outcome
      ("payrollRunId", "employeeId", status, "claimGeneration")
    VALUES (1, 2, 'PENDING', -1)
  `), '23514');
  await assertSqlState(pool.query(`
    INSERT INTO payroll_run_employee_outcome
      ("payrollRunId", "employeeId", status, "claimGeneration")
    VALUES (1, 2, 'PENDING', NULL)
  `), '23502');
  await pool.query(`
    INSERT INTO payroll_run_employee_outcome
      ("payrollRunId", "employeeId", status, "claimGeneration")
    VALUES (1, 2, 'PENDING', 1)
  `);
  await assertSqlState(pool.query(`
    INSERT INTO payroll_run_employee_outcome_attempt
      ("outcomeId", "attemptNumber", "claimGeneration", status)
    VALUES (1, 1, -1, 'PROCESSING')
  `), '23514');
  await assertSqlState(pool.query(`
    INSERT INTO payroll_run_employee_outcome_attempt
      ("outcomeId", "attemptNumber", "claimGeneration", status)
    VALUES (1, 1, NULL, 'PROCESSING')
  `), '23502');
  await assertSqlState(pool.query(`
    INSERT INTO payroll_run_employee_outcome_archive
      ("sourceOutcomeId", "payrollRunId", "companyId", "employeeId",
       "outcomeData", "attemptsData")
    VALUES (998, 1, 1, 1,
      '{"claimGeneration": -1}', '[{"claimGeneration": -1}]')
  `), '23514');
  for (const [index, [outcomeData, attemptsData]] of [
    ['{"status":"PENDING"}', '[]'],
    ['{"claimGeneration":null}', '[]'],
    ['{"claimGeneration":"1"}', '[]'],
    ['{"claimGeneration":1}', '[{}]'],
    ['{"claimGeneration":1}', '[{"claimGeneration":null}]'],
    ['{"claimGeneration":1}', '[{"claimGeneration":"1"}]'],
  ].entries()) {
    await assertSqlState(pool.query(`
      INSERT INTO payroll_run_employee_outcome_archive
        ("sourceOutcomeId", "payrollRunId", "companyId", "employeeId",
         "outcomeData", "attemptsData")
      VALUES ($1, 1, 1, 1, $2::jsonb, $3::jsonb)
    `, [998 + index, outcomeData, attemptsData]), '23514');
  }
  await assertSqlState(pool.query(`
    INSERT INTO payroll_run_employee_outcome_archive
      ("sourceOutcomeId", "payrollRunId", "companyId", "employeeId",
       "outcomeData", "attemptsData")
    VALUES (998, 1, 1, 1, NULL, '[]')
  `), '23502');

  await pool.query(`
    INSERT INTO payroll_run_employee_outcome
      ("payrollRunId", "employeeId", status, "payrollItemId")
    VALUES (2, 3, 'COMPLETED', 2)
  `);
  await assertSqlState(
    pool.query(`
      INSERT INTO payroll_run_employee_outcome
        ("payrollRunId", "employeeId", status, "payrollItemId")
      VALUES (1, 3, 'COMPLETED', 2)
    `),
    '23505'
  );
  await assertSqlState(
    pool.query(`
      INSERT INTO payroll_run_employee_outcome
        ("payrollRunId", "employeeId", status)
      VALUES (999, 1, 'PENDING')
    `),
    '23503'
  );
  await assertSqlState(
    pool.query(`
      INSERT INTO payroll_run_employee_outcome
        ("payrollRunId", "employeeId", status, "failureCategory",
         "diagnosticCode", "diagnosticMessage")
      VALUES (2, 2, 'FAILED', 'INVALID_CATEGORY', 'X', 'Y')
    `),
    '23514'
  );
  await pool.query(`
    INSERT INTO payroll_run_employee_outcome
      ("payrollRunId", "employeeId", status, "failureCategory",
       "diagnosticCode", "diagnosticMessage")
    VALUES
      (3, 2, 'FAILED', 'DATABASE_FAILURE', 'PAYROLL_DATABASE_UNAVAILABLE', 'Temporary'),
      (2, 2, 'FAILED', 'DATABASE_PERMANENT_FAILURE', 'PAYROLL_DATABASE_OPERATION_FAILED', 'Permanent')
  `);

  const outcome = await pool.query(`
    SELECT id FROM payroll_run_employee_outcome
    WHERE "payrollRunId" = 1 AND "employeeId" = 1
  `);
  await pool.query(`
    INSERT INTO payroll_run_employee_outcome_attempt
      ("outcomeId", "attemptNumber", "claimGeneration", status)
    VALUES ($1, 1, 1, 'PROCESSING')
  `, [outcome.rows[0].id]);
  await pool.query(`
    INSERT INTO payroll_run_employee_outcome_archive
      ("sourceOutcomeId", "payrollRunId", "companyId", "employeeId",
       "outcomeData", "attemptsData")
    VALUES ($1, 1, 1, 1,
      '{"status":"PENDING","claimGeneration":1}',
      '[{"claimGeneration":1}]')
  `, [outcome.rows[0].id]);
  await pool.query('DELETE FROM payroll_run_employee_outcome_attempt WHERE "outcomeId" = $1', [outcome.rows[0].id]);
  await pool.query('DELETE FROM payroll_run_employee_outcome WHERE id = $1', [outcome.rows[0].id]);
  const archive = await pool.query(
    'SELECT count(*)::integer AS count FROM payroll_run_employee_outcome_archive WHERE "sourceOutcomeId" = $1',
    [outcome.rows[0].id]
  );
  assert.equal(archive.rows[0].count, 1);

  await pool.query(`
    INSERT INTO payroll_run_employee_outcome
      ("payrollRunId", "employeeId", status)
    VALUES (1, 1, 'PENDING')
  `);
  await assertSqlState(pool.query('DELETE FROM payroll_run WHERE id = 1'), '23503');
});

test('rollback succeeds without Phase 3A generation data and preserves historical rows', async () => {
  await applyPhase3aMigration();
  await applyRollback();

  const objects = await pool.query(`
    SELECT to_regclass('payroll_run_employee_outcome') AS outcome,
      to_regclass('payroll_run_employee_outcome_attempt') AS attempt,
      to_regclass('payroll_run_employee_outcome_archive') AS archive
  `);
  assert.deepEqual(objects.rows[0], { outcome: null, attempt: null, archive: null });
  const columns = await pool.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payroll_run'
      AND column_name IN (
        'generationStatus', 'expectedEmployeeCount', 'completedEmployeeCount',
        'failedEmployeeCount', 'usesAttendance', 'generationStartedAt', 'generationCompletedAt'
      )
  `);
  assert.deepEqual(columns.rows, []);
  const preserved = await pool.query(`
    SELECT
      (SELECT count(*)::integer FROM payroll_run) AS runs,
      (SELECT count(*)::integer FROM payroll_item) AS items,
      (SELECT count(*)::integer FROM payslip) AS payslips,
      (SELECT count(*)::integer FROM migrations_run
       WHERE filename = $1) AS migration_entries
  `, [migrationFilename]);
  assert.deepEqual(preserved.rows[0], {
    runs: 3,
    items: 3,
    payslips: 1,
    migration_entries: 0
  });
});

test('original rollback refuses until later migrations are rolled back', async () => {
  await applyClaimGenerationMigration();
  await assertSqlState(applyRollback(), 'P0001');

  let state = await pool.query(`
    SELECT
      to_regclass('payroll_run_employee_outcome') AS outcome,
      (SELECT count(*)::integer FROM migrations_run
       WHERE filename = $1) AS original_entry,
      (SELECT count(*)::integer FROM migrations_run
       WHERE filename = $2) AS claim_entry,
      (SELECT count(*)::integer FROM migrations_run
       WHERE filename = $3) AS snapshot_entry
  `, [migrationFilename, claimGenerationMigrationFilename, archiveSnapshotMigrationFilename]);
  assert.ok(state.rows[0].outcome);
  assert.equal(state.rows[0].original_entry, 1);
  assert.equal(state.rows[0].claim_entry, 1);
  assert.equal(state.rows[0].snapshot_entry, 1);

  await applyRollback(archiveSnapshotRollbackFilename);
  await applyRollback(claimGenerationRollbackFilename);
  await applyRollback();

  state = await pool.query(`
    SELECT
      to_regclass('payroll_run_employee_outcome') AS outcome,
      (SELECT count(*)::integer FROM migrations_run
       WHERE filename = $1) AS original_entry,
      (SELECT count(*)::integer FROM migrations_run
       WHERE filename = $2) AS claim_entry,
      (SELECT count(*)::integer FROM migrations_run
       WHERE filename = $3) AS snapshot_entry,
      (SELECT count(*)::integer FROM payroll_run) AS runs,
      (SELECT count(*)::integer FROM payroll_item) AS items,
      (SELECT count(*)::integer FROM payslip) AS payslips
  `, [migrationFilename, claimGenerationMigrationFilename, archiveSnapshotMigrationFilename]);
  assert.equal(state.rows[0].outcome, null);
  assert.equal(state.rows[0].original_entry, 0);
  assert.equal(state.rows[0].claim_entry, 0);
  assert.equal(state.rows[0].snapshot_entry, 0);
  assert.equal(state.rows[0].runs, 3);
  assert.equal(state.rows[0].items, 3);
  assert.equal(state.rows[0].payslips, 1);
});

test('rollback refuses active generation data and leaves schema unchanged', async () => {
  await applyPhase3aMigration();
  await pool.query(`
    INSERT INTO payroll_run_employee_outcome
      ("payrollRunId", "employeeId", status)
    VALUES (1, 1, 'PENDING')
  `);
  await assertSqlState(applyRollback(), 'P0001');
  const table = await pool.query(
    `SELECT to_regclass('payroll_run_employee_outcome') AS outcome`
  );
  assert.ok(table.rows[0].outcome);
});

test('rollback refuses run generation state without outcome rows', async () => {
  await applyPhase3aMigration();
  await pool.query(`
    UPDATE payroll_run
    SET "generationStatus" = 'GENERATING',
      "expectedEmployeeCount" = 1,
      "completedEmployeeCount" = 0,
      "failedEmployeeCount" = 0
    WHERE id = 1
  `);
  await assertSqlState(applyRollback(), 'P0001');
  const state = await pool.query(`
    SELECT
      to_regclass('payroll_run_employee_outcome') AS outcome,
      "generationStatus",
      "expectedEmployeeCount"
    FROM payroll_run
    WHERE id = 1
  `);
  assert.ok(state.rows[0].outcome);
  assert.equal(state.rows[0].generationStatus, 'GENERATING');
  assert.equal(state.rows[0].expectedEmployeeCount, 1);
});

test('rollback refuses archived history and leaves archive intact', async () => {
  await applyPhase3aMigration();
  await pool.query(`
    INSERT INTO payroll_run_employee_outcome_archive
      ("sourceOutcomeId", "payrollRunId", "companyId", "employeeId",
       "outcomeData", "attemptsData")
    VALUES (999, 1, 1, 1, '{"status":"PENDING"}', '[]')
  `);
  await assertSqlState(applyRollback(), 'P0001');
  const archive = await pool.query(`
    SELECT count(*)::integer AS count
    FROM payroll_run_employee_outcome_archive
    WHERE "sourceOutcomeId" = 999
  `);
  assert.equal(archive.rows[0].count, 1);
});

test('rollback failure is atomic and restores schema and migration record', async () => {
  await applyPhase3aMigration();
  await pool.query(`
    CREATE FUNCTION fail_migration_delete() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'injected rollback failure';
    END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER fail_migration_delete
    BEFORE DELETE ON migrations_run
    FOR EACH ROW EXECUTE FUNCTION fail_migration_delete();
  `);
  try {
    await assertSqlState(applyRollback(), 'P0001');
  } finally {
    await pool.query(`
      DROP TRIGGER IF EXISTS fail_migration_delete ON migrations_run;
      DROP FUNCTION IF EXISTS fail_migration_delete();
    `);
  }
  const state = await pool.query(`
    SELECT
      to_regclass('payroll_run_employee_outcome') AS outcome,
      (SELECT count(*)::integer FROM migrations_run
       WHERE filename = $1) AS migration_entries
  `, [migrationFilename]);
  assert.ok(state.rows[0].outcome);
  assert.equal(state.rows[0].migration_entries, 1);
});

test('rollback table lock prevents concurrent schema removal', async () => {
  await applyPhase3aMigration();
  const blocker = await pool.connect();
  const rollbackClient = await pool.connect();
  try {
    await blocker.query('BEGIN');
    await blocker.query('LOCK TABLE payroll_run_employee_outcome IN ACCESS EXCLUSIVE MODE');
    await rollbackClient.query('SET statement_timeout = 500');
    const sql = await fs.readFile(rollbackPath, 'utf8');
    await assertSqlState(rollbackClient.query(sql), '57014');
    await rollbackClient.query('ROLLBACK');
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
    rollbackClient.release();
  }
  const state = await pool.query(`
    SELECT to_regclass('payroll_run_employee_outcome') AS outcome,
      (SELECT count(*)::integer FROM migrations_run
       WHERE filename = $1) AS migration_entries
  `, [migrationFilename]);
  assert.ok(state.rows[0].outcome);
  assert.equal(state.rows[0].migration_entries, 1);
});

test('claim-generation rollback lock prevents concurrent generation', async () => {
  await applyClaimGenerationMigration();
  const blocker = await pool.connect();
  const rollbackClient = await pool.connect();
  try {
    await blocker.query('BEGIN');
    await blocker.query('LOCK TABLE payroll_run_employee_outcome IN ACCESS EXCLUSIVE MODE');
    await rollbackClient.query('SET statement_timeout = 500');
    const sql = await fs.readFile(claimGenerationRollbackPath, 'utf8');
    await assertSqlState(rollbackClient.query(sql), '57014');
    await rollbackClient.query('ROLLBACK');
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
    rollbackClient.release();
  }
  const constraint = await pool.query(`
    SELECT count(*)::integer AS count
    FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conname = 'ck_payroll_outcome_claim_generation'
  `);
  assert.equal(constraint.rows[0].count, 1);
});

test('claim-generation rollback removes only forward checks', async () => {
  await applyClaimGenerationMigration();
  await applyRollback(claimGenerationRollbackFilename);
  const constraints = await pool.query(`
    SELECT conname
    FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conname IN (
        'ck_payroll_outcome_claim_generation',
        'ck_payroll_outcome_attempt_claim_generation',
        'ck_payroll_outcome_archive_claim_generations'
      )
  `);
  assert.deepEqual(constraints.rows, []);
  const migrationEntry = await pool.query(`
    SELECT count(*)::integer AS count
    FROM migrations_run
    WHERE filename = $1
  `, [claimGenerationMigrationFilename]);
  assert.equal(migrationEntry.rows[0].count, 0);
});

test('archive snapshot rollback removes only snapshot columns', async () => {
  await applyClaimGenerationMigration();
  await applyRollback(archiveSnapshotRollbackFilename);
  const columns = await pool.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'payroll_run_employee_outcome_archive'
      AND column_name IN ('runData', 'itemData', 'calculationRulesVersion')
  `);
  assert.deepEqual(columns.rows, []);
  const migrationEntry = await pool.query(`
    SELECT count(*)::integer AS count
    FROM migrations_run
    WHERE filename = $1
  `, [archiveSnapshotMigrationFilename]);
  assert.equal(migrationEntry.rows[0].count, 0);
});

test('archive snapshot rollback refuses recorded snapshot history', async () => {
  await applyClaimGenerationMigration();
  await pool.query(`
    INSERT INTO payroll_run_employee_outcome_archive
      ("sourceOutcomeId", "payrollRunId", "companyId", "employeeId",
       "outcomeData", "attemptsData", "runData", "itemData",
       "calculationRulesVersion")
    VALUES (996, 1, 1, 1,
      '{"status":"PENDING","claimGeneration":1}',
      '[{"claimGeneration":1}]',
      '{"payrollRunId":1}',
      '[{"employeeId":1}]',
      'workflex-payroll-calculation-v3')
  `);
  await assertSqlState(applyRollback(archiveSnapshotRollbackFilename), 'P0001');
  const state = await pool.query(`
    SELECT
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'payroll_run_employee_outcome_archive'
          AND column_name = 'runData'
      ) AS run_data_exists,
      count(*)::integer AS archive_count
    FROM payroll_run_employee_outcome_archive
    WHERE "sourceOutcomeId" = 996
  `);
  assert.equal(state.rows[0].run_data_exists, true);
  assert.equal(state.rows[0].archive_count, 1);
});

test('existing archived records survive the claim-generation migration', async () => {
  await applyPhase3aMigration();
  await pool.query(`
    INSERT INTO payroll_run_employee_outcome_archive
      ("sourceOutcomeId", "payrollRunId", "companyId", "employeeId",
       "outcomeData", "attemptsData")
    VALUES (997, 1, 1, 1,
      '{"status":"PENDING","claimGeneration":1}',
      '[{"claimGeneration":1}]')
  `);
  await applyClaimGenerationMigration();
  const archive = await pool.query(`
    SELECT "outcomeData", "attemptsData"
    FROM payroll_run_employee_outcome_archive
    WHERE "sourceOutcomeId" = 997
  `);
  assert.deepEqual(archive.rows[0], {
    outcomeData: { status: 'PENDING', claimGeneration: 1 },
    attemptsData: [{ claimGeneration: 1 }]
  });
});
