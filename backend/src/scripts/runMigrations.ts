import { Connection, ConnectionOptions, createConnection, QueryRunner } from 'typeorm';
import { readdir, readFile } from 'fs/promises';
import { join } from 'path';
import { createHash } from 'crypto';

// Get migrations directory - handle both src/ (dev) and dist/ (prod) paths
const migrationsDir = join(__dirname, '../../migrations');
const baselinePath = join(migrationsDir, 'baseline/initial-schema.sql');
const baselineFilename = 'BASELINE:2026-12-08-platform-first-schema';
const requiredMigrationFiles = [
  '2026-03-02-add-pdf-password-column.sql',
  '2026-03-11-add-force-password-change-flag.sql',
  '2026-03-12-add-soft-delete-and-backups.sql',
  '2026-03-12-allow-same-email-across-companies.sql',
  '2026-03-14-add-clockinlocations-to-company.sql',
  '2026-03-24-make-department-required.sql',
  '2026-08-14-add-approved-days-to-leave-request.sql',
  '2026-12-04-platform-admin-and-account-tokens.sql',
  '2026-12-08-platform-first-initialization.sql'
];
const baselineCoveredMigrations = new Set(requiredMigrationFiles.slice(0, -1));

function sha256(contents: string): string {
  return createHash('sha256').update(contents).digest('hex');
}

async function findDatabaseObjects(
  queryRunner: QueryRunner,
  ledgerExists: boolean
): Promise<string[]> {
  const rows = await queryRunner.query(`
    SELECT object_type, schema_name, object_name
    FROM (
      SELECT
        CASE c.relkind
          WHEN 'r' THEN 'table'
          WHEN 'p' THEN 'partitioned table'
          WHEN 'v' THEN 'view'
          WHEN 'm' THEN 'materialized view'
          WHEN 'S' THEN 'sequence'
          WHEN 'f' THEN 'foreign table'
        END AS object_type,
        n.nspname AS schema_name,
        c.relname AS object_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
        AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')

      UNION ALL

      SELECT 'type', n.nspname, t.typname
      FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
        AND t.typtype IN ('e', 'd', 'r', 'm')

      UNION ALL

      SELECT 'routine', n.nspname, p.proname
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
        AND p.prokind IN ('f', 'p', 'w')

      UNION ALL

      SELECT 'schema', n.nspname, n.nspname
      FROM pg_namespace n
      WHERE n.nspname !~ '^pg_' AND n.nspname NOT IN ('information_schema', 'public')
    ) objects
    WHERE NOT (
      $1
      AND schema_name = 'public'
      AND (
        (object_type = 'table' AND object_name = 'migrations_run')
        OR (object_type = 'sequence' AND object_name = 'migrations_run_id_seq')
      )
    )
    ORDER BY schema_name, object_type, object_name
  `, [ledgerExists]);
  return rows.map((row: { object_type: string; schema_name: string; object_name: string }) =>
    `${row.schema_name}.${row.object_name} (${row.object_type})`
  );
}

async function validateMigrationFiles(
  migrationDirectory: string,
  expectedFiles: readonly string[]
): Promise<Array<{ filename: string; sql: string; checksum: string }>> {
  const entries = await readdir(migrationDirectory, { withFileTypes: true });
  const actualFiles = entries
    .filter(file => file.isFile() && file.name.endsWith('.sql') && !file.name.endsWith('.rollback.sql'))
    .map(file => file.name)
    .sort();
  const expected = [...expectedFiles].sort();
  const missing = expected.filter(file => !actualFiles.includes(file));
  const unknown = actualFiles.filter(file => !expected.includes(file));
  if (missing.length || unknown.length) {
    const details = [
      missing.length ? `missing migration files: ${missing.join(', ')}` : '',
      unknown.length ? `unknown migration files: ${unknown.join(', ')}` : ''
    ].filter(Boolean).join('; ');
    throw new Error(`Migration file preflight failed (${details}). Update the reviewed migration manifest explicitly.`);
  }

  return Promise.all(actualFiles.map(async filename => {
    const sql = await readFile(join(migrationDirectory, filename), 'utf-8');
    return { filename, sql, checksum: sha256(sql) };
  }));
}

async function validateLedgerTable(queryRunner: QueryRunner): Promise<void> {
  const rows = await queryRunner.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'migrations_run'
  `);
  const columns = new Set(rows.map((row: { column_name: string }) => row.column_name));
  const required = ['id', 'filename', 'checksum', 'run_at'];
  const missing = required.filter(column => !columns.has(column));
  if (missing.length) {
    throw new Error(
      `Legacy migration ledger is missing ${missing.join(', ')}; explicit legacy reconciliation is required.`
    );
  }
}

async function validateRequiredMigrationObjects(queryRunner: QueryRunner): Promise<string[]> {
  const errors: string[] = [];
  const expectedIndexes: Array<{
    name: string;
    table: string;
    column?: string;
    requiredFragments?: string[];
  }> = [
    { name: 'IDX_company_backup_companyId', table: 'company_backup', column: 'companyId' },
    { name: 'IDX_company_backup_backupType', table: 'company_backup', column: 'backupType' },
    { name: 'IDX_company_isDeleted', table: 'company', column: 'isDeleted' },
    { name: 'IDX_leave_request_approvedDays', table: 'leave_request', column: 'approvedDays' },
    {
      name: 'UQ_user_single_system_admin',
      table: 'user',
      requiredFragments: ['unique', 'where', '(role)', 'system_admin']
    }
  ];
  const indexRows = await queryRunner.query(`
    SELECT tablename, indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = 'public'
  `);
  for (const expected of expectedIndexes) {
    const found = indexRows.find((row: { tablename: string; indexname: string; indexdef: string }) =>
      row.tablename === expected.table &&
      row.indexname === expected.name &&
      (
        expected.column
          ? row.indexdef.includes(`"${expected.column}"`)
          : expected.requiredFragments?.every(fragment =>
            row.indexdef.toLowerCase().replace(/["\s]/g, '').includes(fragment.replace(/["\s]/g, '').toLowerCase())
          )
      )
    );
    if (!found) {
      errors.push(`missing or incompatible index ${expected.name} on ${expected.table}`);
    }
  }

  const namedChecks = await queryRunner.query(`
    SELECT conname, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint
    WHERE conrelid = 'public."user"'::regclass AND contype = 'c'
  `);
  const requiredChecks = [
    {
      name: 'CHK_user_account_token_purpose',
      fragments: ['"accountTokenPurpose"', 'activation', 'password_reset']
    },
    {
      name: 'CHK_user_role_company_scope',
      fragments: ['role', 'system_admin', '"companyId"']
    },
    {
      name: 'CHK_user_system_admin_active',
      fragments: ['role', 'system_admin', '"isActive"']
    }
  ];
  const definitionsByName = new Map<string, string>(
    namedChecks.map((row: { conname: string; definition: string }): [string, string] => [
      row.conname,
      row.definition.replace(/["\s]/g, '').toLowerCase()
    ])
  );
  for (const expected of requiredChecks) {
    const definition = definitionsByName.get(expected.name);
    if (!definition || !expected.fragments.every(fragment =>
      definition.includes(fragment.replace(/["\s]/g, '').toLowerCase())
    )) {
      errors.push(`missing or incompatible constraint ${expected.name} on public."user"`);
    }
  }
  return errors;
}

async function validateSchemaCompatibility(connection: Connection): Promise<void> {
  if (connection.entityMetadatas.length === 0) {
    throw new Error('Schema compatibility preflight requires registered TypeORM entity metadata.');
  }

  const queryRunner = connection.createQueryRunner();
  try {
    const requiredObjectErrors = await validateRequiredMigrationObjects(queryRunner);
    if (requiredObjectErrors.length) {
      throw new Error(`Schema compatibility preflight failed:\n- ${requiredObjectErrors.join('\n- ')}`);
    }

    const uniqueRows = await queryRunner.query(`
      SELECT pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE conrelid = 'public."user"'::regclass AND contype = 'u'
    `);
    const hasEmailCompanyUnique = uniqueRows.some((row: { definition: string }) =>
      row.definition.replace(/["\s]/g, '').toLowerCase() === 'unique(email,companyid)'
    );
    const schemaDiff = await connection.driver.createSchemaBuilder().log();
    const actionable = schemaDiff.upQueries
      .map(query => query.query.trim())
      .filter(query => {
        if (/^DROP INDEX\b/i.test(query)) return false;
        if (/^ALTER TABLE\b.*DROP CONSTRAINT\b/i.test(query)) return false;
        if (/^ALTER TABLE\b.*DROP COLUMN\b/i.test(query)) return false;
        if (/^ALTER TABLE\b.*ALTER COLUMN\b.*(?:SET DEFAULT|DROP DEFAULT)\b/i.test(query)) {
          return false;
        }
        if (
          hasEmailCompanyUnique &&
          /^ALTER TABLE\s+"user"\s+ADD CONSTRAINT\s+"UQ_[^"]+"\s+UNIQUE\s*\("email",\s*"companyId"\)/i.test(query)
        ) {
          return false;
        }
        return true;
      });

    if (actionable.length) {
      throw new Error(
        `Schema compatibility preflight failed; no automatic repair was attempted. ` +
        `Detected differences:\n- ${actionable.join('\n- ')}`
      );
    }
  } finally {
    await queryRunner.release();
  }
}

async function executeStatements(queryRunner: QueryRunner, sql: string): Promise<void> {
  const statements = splitSqlStatements(sql);
  if (statements.length === 0) {
    throw new Error('Migration SQL contains no executable statements');
  }
  for (const statement of statements) {
    await queryRunner.query(statement);
  }
}

function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let escapeString = false;
  let inDoubleQuote = false;
  let inLineComment = false;
  let blockCommentDepth = 0;
  let dollarQuoteTag: string | null = null;

  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    const nextChar = sql[i + 1];

    if (inLineComment) {
      if (char === '\n' || char === '\r') {
        inLineComment = false;
        current += char;
      }
      continue;
    }

    if (blockCommentDepth > 0) {
      if (char === '*' && nextChar === '/') {
        blockCommentDepth--;
        i++;
        if (blockCommentDepth === 0) {
          current += ' ';
        }
      } else if (char === '/' && nextChar === '*') {
        blockCommentDepth++;
        i++;
      }
      continue;
    }

    if (dollarQuoteTag) {
      if (sql.startsWith(dollarQuoteTag, i)) {
        current += dollarQuoteTag;
        i += dollarQuoteTag.length - 1;
        dollarQuoteTag = null;
        continue;
      }
      current += char;
      continue;
    }

    if (inSingleQuote) {
      current += char;
      if (escapeString && char === '\\' && i + 1 < sql.length) {
        current += sql[++i];
      } else if (char === "'" && nextChar === "'") {
        current += sql[++i];
      } else if (char === "'") {
        inSingleQuote = false;
        escapeString = false;
      }
      continue;
    }

    if (inDoubleQuote) {
      current += char;
      if (char === '"' && nextChar === '"') {
        current += sql[++i];
      } else if (char === '"') {
        inDoubleQuote = false;
      }
      continue;
    }

    if (char === '-' && nextChar === '-') {
      inLineComment = true;
      current += ' ';
      continue;
    }

    if (char === '/' && nextChar === '*') {
      blockCommentDepth = 1;
      current += ' ';
      i++;
      continue;
    }

    const previousChar = sql[i - 1];
    if (char === '$' && (i === 0 || !/[A-Za-z0-9_$]/.test(previousChar))) {
      const match = sql.slice(i).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (match) {
        dollarQuoteTag = match[0];
        current += match[0];
        i += match[0].length - 1;
        continue;
      }
    }

    if (char === "'") {
      const beforePrefixChar = sql[i - 2];
      escapeString = (previousChar === 'e' || previousChar === 'E')
        && (i < 2 || !/[A-Za-z0-9_$]/.test(beforePrefixChar));
      inSingleQuote = true;
      current += char;
      continue;
    }

    if (char === '"') {
      inDoubleQuote = true;
      current += char;
      continue;
    }

    if (char === ';') {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }

    current += char;
  }

  if (inSingleQuote || inDoubleQuote || blockCommentDepth > 0 || dollarQuoteTag) {
    throw new Error('Migration SQL contains an unterminated quoted value, identifier, comment, or dollar-quoted block');
  }

  const trimmed = current.trim();
  if (trimmed.length > 0) {
    statements.push(trimmed);
  }

  return statements;
}

interface MigrationRunnerOptions {
  migrationsDirectory?: string;
  expectedMigrationFiles?: readonly string[];
  connectionOptions?: Extract<ConnectionOptions, { type: 'postgres' }>;
}

async function runMigrations(options: MigrationRunnerOptions = {}) {
  const migrationDirectory = options.migrationsDirectory || migrationsDir;
  const migrationFiles = await validateMigrationFiles(
    migrationDirectory,
    options.expectedMigrationFiles || requiredMigrationFiles
  );
  const migrationsByName = new Map(migrationFiles.map(file => [file.filename, file]));
  const migrationChain = [
    baselineFilename,
    ...migrationFiles
      .map(file => file.filename)
      .filter(filename => !baselineCoveredMigrations.has(filename))
  ];
  const defaultOptions = {
    type: 'postgres' as const,
    synchronize: false,
    logging: false,
    entities: [join(__dirname, '../entity/**/*.{ts,js}')],
    migrations: [join(__dirname, '../../migrations/*.sql')],
    subscribers: [],
  };
  let dbConfig: Extract<ConnectionOptions, { type: 'postgres' }>;

  if (options.connectionOptions) {
    dbConfig = options.connectionOptions;
  } else if (process.env.DATABASE_URL) {
    // Priority 1: Use DATABASE_URL if provided (Railway format)
    const url = new URL(process.env.DATABASE_URL);
    dbConfig = {
      ...defaultOptions,
      host: url.hostname,
      port: parseInt(url.port || '5432'),
      username: url.username,
      password: url.password,
      database: url.pathname.slice(1), // Remove leading slash
    };
    console.log(`[MIGRATIONS] Using DATABASE_URL: ${url.hostname}:${url.port}/${url.pathname.slice(1)}`);
  } else {
    // Priority 2: Use individual environment variables
    dbConfig = {
      ...defaultOptions,
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432'),
      username: process.env.DB_USERNAME || 'workflex',
      password: process.env.DB_PASSWORD || 'workflexpass',
      database: process.env.DB_NAME || 'workflex',
    };
  }

  const connection = await createConnection(dbConfig);
  const queryRunner = connection.createQueryRunner();
  const advisoryLockKeys = [0x57464c58, 1];
  let queryRunnerConnected = false;
  let advisoryLockAcquired = false;

  try {
    console.log(`[MIGRATIONS] Starting migration runner...`);
    console.log(`[MIGRATIONS] Database: ${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`);

    await queryRunner.connect();
    queryRunnerConnected = true;
    await queryRunner.query('SELECT pg_advisory_lock($1, $2)', advisoryLockKeys);
    advisoryLockAcquired = true;

    const ledgerResult = await queryRunner.query(
      "SELECT to_regclass('public.migrations_run') AS ledger"
    );
    const ledgerExists = ledgerResult[0].ledger !== null;
    const databaseObjects = await findDatabaseObjects(queryRunner, ledgerExists);
    let isFreshDatabase = false;
    let appliedRows: Array<{ id: number; filename: string; checksum: string | null }> = [];
    const baselineSql = await readFile(baselinePath, 'utf-8');
    const baselineChecksum = sha256(baselineSql);

    if (!ledgerExists) {
      if (databaseObjects.length) {
        throw new Error(
          `Application database objects exist without a migration ledger; refusing automatic migration. ` +
          `Objects found: ${databaseObjects.join(', ')}. Explicit legacy reconciliation is required.`
        );
      }
      isFreshDatabase = true;
    } else {
      const ledgerKind = await queryRunner.query(`
        SELECT c.relkind
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = 'migrations_run'
      `);
      if (ledgerKind[0]?.relkind !== 'r') {
        throw new Error('Migration ledger is not a regular table; explicit reconciliation is required.');
      }
      await validateLedgerTable(queryRunner);
      appliedRows = await queryRunner.query(
        'SELECT id, filename, checksum FROM public.migrations_run ORDER BY id'
      );
      if (!appliedRows.length) {
        throw new Error(
          'An empty migration ledger is not a fresh database; explicit reconciliation is required.'
        );
      }

      const nullChecksumRows = appliedRows.filter(row => row.checksum === null);
      if (nullChecksumRows.length) {
        throw new Error(
          `Legacy migration ledger entries have NULL checksums: ` +
          `${nullChecksumRows.map(row => row.filename).join(', ')}. ` +
          `No checksums were inferred; explicit legacy reconciliation is required.`
        );
      }

      const knownFiles = new Set(migrationChain);
      const unknownRows = appliedRows.filter(row => !knownFiles.has(row.filename));
      if (unknownRows.length) {
        throw new Error(
          `Migration ledger contains unknown or superseded entries: ` +
          `${unknownRows.map(row => row.filename).join(', ')}. Explicit reconciliation is required.`
        );
      }
      for (let index = 0; index < appliedRows.length; index++) {
        if (appliedRows[index].filename !== migrationChain[index]) {
          throw new Error(
            `Migration ledger is incomplete or out of order at row ${appliedRows[index].id}: ` +
            `expected ${migrationChain[index] || 'no further entry'}, found ${appliedRows[index].filename}.`
          );
        }
      }

      const baselineRow = appliedRows.find(row => row.filename === baselineFilename);
      if (!baselineRow) {
        throw new Error(
          'Existing migration history has no platform-first baseline marker; refusing automatic legacy adoption. ' +
          'Preserve the ledger and perform explicit reconciliation.'
        );
      }
      if (!databaseObjects.length) {
        throw new Error(
          'Migration history exists but the application schema is absent; refusing automatic baseline initialization.'
        );
      }

      for (const row of appliedRows) {
        const expectedChecksum = row.filename === baselineFilename
          ? baselineChecksum
          : migrationsByName.get(row.filename)?.checksum;
        if (!expectedChecksum) {
          throw new Error(`Applied migration file ${row.filename} is missing; explicit reconciliation is required.`);
        }
        if (row.checksum !== expectedChecksum) {
          throw new Error(
            `Checksum mismatch for applied migration ${row.filename}; refusing to continue.`
          );
        }
      }

      await validateSchemaCompatibility(connection);
    }

    if (isFreshDatabase) {
      await queryRunner.startTransaction();
      try {
        await executeStatements(queryRunner, baselineSql);
        await queryRunner.query(`
          CREATE TABLE public.migrations_run (
            id SERIAL PRIMARY KEY,
            filename VARCHAR(255) UNIQUE NOT NULL,
            checksum VARCHAR(64) NOT NULL,
            run_at TIMESTAMP NOT NULL DEFAULT now()
          )
        `);
        await queryRunner.query(
          'INSERT INTO public.migrations_run (filename, checksum) VALUES ($1, $2)',
          [baselineFilename, baselineChecksum]
        );
        await queryRunner.commitTransaction();
      } catch (error) {
        if (queryRunner.isTransactionActive) {
          await queryRunner.rollbackTransaction();
        }
        throw error;
      }
      console.log(`[MIGRATIONS] Initialized fresh schema baseline: ${baselineFilename}`);
    }

    if (isFreshDatabase) {
      await validateSchemaCompatibility(connection);
      appliedRows = [{
        id: 1,
        filename: baselineFilename,
        checksum: baselineChecksum
      }];
    }

    const applied = new Set(appliedRows.map(row => row.filename));
    const pendingFiles = migrationChain.filter(filename => !applied.has(filename) && filename !== baselineFilename);
    console.log(`[MIGRATIONS] Found ${migrationFiles.length} migration file(s):`);
    migrationFiles.forEach(file => console.log(`  - ${file.filename}`));

    let migrationsRun = 0;
    for (const file of pendingFiles) {
      const migration = migrationsByName.get(file);
      if (!migration) {
        throw new Error(`Pending migration file ${file} is missing; refusing to continue.`);
      }
      console.log(`\n[MIGRATIONS] Running: ${file}`);
      const statements = splitSqlStatements(migration.sql);
      if (statements.length === 0) {
        throw new Error(`Migration ${file} contains no executable SQL statements after comments are removed`);
      }

      await queryRunner.startTransaction();
      try {
        for (const statement of statements) {
          await queryRunner.query(statement);
        }
        await queryRunner.query(
          'INSERT INTO public.migrations_run (filename, checksum) VALUES ($1, $2)',
          [file, migration.checksum]
        );
        await queryRunner.commitTransaction();
      } catch (error) {
        if (queryRunner.isTransactionActive) {
          await queryRunner.rollbackTransaction();
        }
        throw error;
      }

      applied.add(file);
      migrationsRun++;
      console.log(`[MIGRATIONS] Applied: ${file}`);
    }

    await validateSchemaCompatibility(connection);
    console.log(`\n[MIGRATIONS] Successfully completed ${migrationsRun}/${pendingFiles.length} pending migration(s)!`);
  } catch (error) {
    console.error('[MIGRATIONS] Fatal error:', error);
    throw error;
  } finally {
    try {
      if (advisoryLockAcquired) {
        await queryRunner.query('SELECT pg_advisory_unlock($1, $2)', advisoryLockKeys);
      }
    } finally {
      try {
        if (queryRunnerConnected) {
          await queryRunner.release();
        }
      } finally {
        await connection.close();
      }
    }
  }
}

// Export for use in startup.ts
export { runMigrations, splitSqlStatements };

if (require.main === module) {
  runMigrations().catch((error) => {
    console.error('[MIGRATIONS] Migration command failed:', error);
    process.exitCode = 1;
  });
}
