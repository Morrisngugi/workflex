import { createHash, randomBytes } from 'crypto';
import { readdir, readFile } from 'fs/promises';
import { join } from 'path';
import { createConnection } from 'typeorm';

const migrationsDir = join(__dirname, '../../migrations');
const migrationTable = 'migrations_run';
const advisoryLockKeys = [1464288344, 1];

type MigrationQueryRunner = {
  query: (sql: string, parameters?: unknown[]) => Promise<any>;
  startTransaction: () => Promise<void>;
  commitTransaction: () => Promise<void>;
  rollbackTransaction: () => Promise<void>;
  isTransactionActive?: boolean;
};

export interface MigrationRunnerOptions {
  migrationsDirectory?: string;
  connectionOptions?: {
    host?: string;
    port?: number;
    username?: string;
    password?: string;
    database?: string;
    ssl?: boolean | object;
    retryAttempts?: number;
    retryDelay?: number;
  };
}

const legacyBaselineQueries: Record<string, string[]> = {
  '2026-03-02-add-pdf-password-column.sql': [
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'payslip' AND column_name = 'pdfPassword'
    ) AS complete`
  ],
  '2026-03-11-add-force-password-change-flag.sql': [
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'user' AND column_name = 'forcePasswordChange'
    ) AS complete`
  ],
  '2026-03-12-add-soft-delete-and-backups.sql': [
    ...['isDeleted', 'deletedAt', 'deletedBy'].map(column => `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'company' AND column_name = '${column}'
    ) AS complete`),
    `SELECT to_regclass('company_backup') IS NOT NULL AS complete`,
    ...[
      'id',
      'companyId',
      'companyName',
      'sqlDump',
      'size',
      'backupType',
      'description',
      'isCompressed',
      'createdByUserId',
      'isRestored',
      'restoredAt',
      'createdAt',
      'updatedAt'
    ].map(column => `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'company_backup' AND column_name = '${column}'
    ) AS complete`),
    `SELECT EXISTS (
      SELECT 1 FROM pg_constraint c
      WHERE c.connamespace = current_schema()::regnamespace
        AND c.conname = 'FK_company_backup_companyId'
        AND c.contype = 'f'
        AND c.conrelid = to_regclass('company_backup')
        AND c.confrelid = to_regclass('company')
        AND c.confdeltype = 'c'
        AND c.convalidated
        AND c.conkey = ARRAY[(
          SELECT attnum FROM pg_attribute
          WHERE attrelid = to_regclass('company_backup') AND attname = 'companyId'
        )]
        AND c.confkey = ARRAY[(
          SELECT attnum FROM pg_attribute
          WHERE attrelid = to_regclass('company') AND attname = 'id'
        )]
    ) AS complete`,
    ...[
      'IDX_company_backup_companyId',
      'IDX_company_backup_backupType',
      'IDX_company_isDeleted'
    ].map(index => `SELECT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE schemaname = current_schema() AND indexname = '${index}'
    ) AS complete`)
  ],
  '2026-03-14-add-clockinlocations-to-company.sql': [
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'company' AND column_name = 'clockInLocations'
    ) AS complete`
  ],
  '2026-08-14-add-approved-days-to-leave-request.sql': [
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'leave_request'
        AND column_name = 'approvedDays' AND data_type = 'integer'
    ) AS complete`,
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'leave_request'
        AND column_name = 'approvalReason' AND data_type = 'character varying'
    ) AS complete`,
    `SELECT EXISTS (
      SELECT 1
      FROM pg_index i
      JOIN pg_class idx ON idx.oid = i.indexrelid
      JOIN pg_class tbl ON tbl.oid = i.indrelid
      JOIN pg_namespace n ON n.oid = tbl.relnamespace
      WHERE n.nspname = current_schema()
        AND tbl.relname = 'leave_request'
        AND idx.relname = 'IDX_leave_request_approvedDays'
        AND i.indisvalid
        AND i.indisready
        AND NOT i.indisunique
        AND i.indpred IS NULL
        AND i.indexprs IS NULL
        AND i.indnatts = 1
        AND i.indkey[0] = (
          SELECT attnum FROM pg_attribute
          WHERE attrelid = tbl.oid AND attname = 'approvedDays'
        )
    ) AS complete`
  ],
  '2026-12-10-add-configurable-shift-attendance.sql': [
    `SELECT to_regclass('shift_categories') IS NOT NULL AS complete`,
    `SELECT to_regclass('work_shifts') IS NOT NULL AS complete`,
    `SELECT to_regclass('employee_shift_assignment_history') IS NOT NULL AS complete`,
    ...[
      ['user', 'shiftCategoryId'],
      ['attendance_record', 'shift_category_id'],
      ['attendance_record', 'work_shift_id'],
      ['attendance_record', 'shift_category_name'],
      ['attendance_record', 'work_shift_name'],
      ['attendance_record', 'shift_is_flexible'],
      ['attendance_record', 'shift_grace_period_minutes'],
      ['attendance_record', 'attendance_business_date'],
      ['attendance_record', 'late_minutes'],
      ['attendance_record', 'early_departure_minutes']
    ].map(([table, column]) => `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = '${table}' AND column_name = '${column}'
    ) AS complete`),
    ...[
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
    ].map(constraint => `SELECT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE connamespace = current_schema()::regnamespace AND conname = '${constraint}'
    ) AS complete`),
    ...[
      'idx_shift_categories_company_active',
      'idx_work_shifts_category_active',
      'idx_shift_assignment_history_employee',
      'idx_attendance_business_date'
    ].map(index => `SELECT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE schemaname = current_schema() AND indexname = '${index}'
    ) AS complete`)
  ]
};

const emailMigrationStateQuery = `
  SELECT
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'user' AND column_name = 'email'
    ) AS has_email_column,
    EXISTS (
      SELECT 1
      FROM pg_constraint c
      WHERE c.connamespace = current_schema()::regnamespace
        AND c.conrelid = to_regclass('"user"')
        AND c.contype = 'u'
        AND c.conkey = ARRAY[
          (SELECT attnum FROM pg_attribute WHERE attrelid = to_regclass('"user"') AND attname = 'email'),
          (SELECT attnum FROM pg_attribute WHERE attrelid = to_regclass('"user"') AND attname = 'companyId')
        ]
    ) AS has_company_unique,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'user'
        AND column_name = 'email' AND is_nullable = 'NO'
    ) AS email_not_null,
    EXISTS (
      SELECT 1
      FROM pg_index i
      JOIN pg_class idx ON idx.oid = i.indexrelid
      JOIN pg_class tbl ON tbl.oid = i.indrelid
      JOIN pg_namespace n ON n.oid = tbl.relnamespace
      WHERE n.nspname = current_schema()
        AND tbl.relname = 'user'
        AND i.indisunique
        AND i.indpred IS NULL
        AND i.indexprs IS NULL
        AND i.indnkeyatts = 1
        AND i.indkey[0] = (
          SELECT attnum FROM pg_attribute
          WHERE attrelid = tbl.oid AND attname = 'email'
        )
    ) AS has_legacy_unique
`;

const departmentMigrationStateQuery = `
  SELECT
    NOT EXISTS (
      SELECT 1 FROM company c
      WHERE NOT EXISTS (SELECT 1 FROM department d WHERE d."companyId" = c.id)
    )
    AND NOT EXISTS (
      SELECT 1 FROM "user" u
      WHERE u."companyId" IS NOT NULL AND u."departmentId" IS NULL
    ) AS complete
`;

export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let hasCode = false;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inLineComment = false;
  let blockCommentDepth = 0;
  let dollarQuoteTag: string | null = null;

  const pushStatement = () => {
    const statement = current.trim();
    if (hasCode && statement) statements.push(statement);
    current = '';
    hasCode = false;
  };

  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    const nextChar = sql[i + 1];

    if (inLineComment) {
      current += char;
      if (char === '\n') inLineComment = false;
      continue;
    }

    if (blockCommentDepth > 0) {
      if (char === '/' && nextChar === '*') {
        blockCommentDepth++;
        current += '/*';
        i++;
      } else if (char === '*' && nextChar === '/') {
        blockCommentDepth--;
        current += '*/';
        i++;
      } else {
        current += char;
      }
      continue;
    }

    if (dollarQuoteTag) {
      if (char === '$' && sql.slice(i, i + dollarQuoteTag.length) === dollarQuoteTag) {
        current += dollarQuoteTag;
        i += dollarQuoteTag.length - 1;
        dollarQuoteTag = null;
      } else {
        current += char;
      }
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && char === '-' && nextChar === '-') {
      inLineComment = true;
      current += '--';
      i++;
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && char === '/' && nextChar === '*') {
      blockCommentDepth = 1;
      current += '/*';
      i++;
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && char === '$') {
      const match = sql.slice(i).match(/^\$[A-Za-z0-9_]*\$/);
      if (match) {
        dollarQuoteTag = match[0];
        current += match[0];
        hasCode = true;
        i += match[0].length - 1;
        continue;
      }
    }

    if (char === "'" && !inDoubleQuote) {
      hasCode = true;
      current += char;
      if (inSingleQuote && nextChar === "'") {
        current += nextChar;
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (char === '"' && !inSingleQuote) {
      hasCode = true;
      current += char;
      if (inDoubleQuote && nextChar === '"') {
        current += nextChar;
        i++;
      } else {
        inDoubleQuote = !inDoubleQuote;
      }
      continue;
    }

    if (char === ';' && !inSingleQuote && !inDoubleQuote) {
      pushStatement();
      continue;
    }

    if (!/\s/.test(char)) hasCode = true;
    current += char;
  }

  if (inSingleQuote || inDoubleQuote || blockCommentDepth > 0 || dollarQuoteTag) {
    throw new Error('Migration SQL contains an unterminated quoted string or comment.');
  }
  pushStatement();
  return statements;
}

const normalizeMigrationLineEndings = (sql: string): string => sql.replace(/\r\n?/g, '\n');

const hashMigrationSql = (sql: string): string =>
  createHash('sha256').update(sql, 'utf8').digest('hex');

export const getMigrationChecksum = (sql: string): string =>
  hashMigrationSql(normalizeMigrationLineEndings(sql));

const getLineEndingEquivalentChecksums = (sql: string): Set<string> => {
  const normalizedSql = normalizeMigrationLineEndings(sql);
  return new Set([
    hashMigrationSql(normalizedSql),
    hashMigrationSql(normalizedSql.replace(/\n/g, '\r\n'))
  ]);
};

async function applyLegacyRepair(
  queryRunner: MigrationQueryRunner,
  filename: string,
  statements: string[]
): Promise<void> {
  console.warn(`[MIGRATIONS] Repairing verified legacy partial state for ${filename}`);
  await queryRunner.startTransaction();
  try {
    for (const statement of statements) {
      await queryRunner.query(statement);
    }
    await queryRunner.commitTransaction();
  } catch (error) {
    if (queryRunner.isTransactionActive !== false) {
      await queryRunner.rollbackTransaction();
    }
    const pgError = error as { code?: string; message?: string };
    throw new Error(
      `Legacy repair for ${filename} failed` +
      `${pgError.code ? ` (SQLSTATE ${pgError.code})` : ''}: ${pgError.message || 'database error'}`
    );
  }
}

async function getLegacyMigrationState(
  queryRunner: MigrationQueryRunner,
  filename: string
): Promise<'applied' | 'not-applied' | 'partial' | null> {
  const verifier = legacyBaselineQueries[filename];
  if (verifier) {
    const results = [];
    for (const query of verifier) {
      results.push(await queryRunner.query(query));
    }
    const states = results.map(result => Boolean(result[0]?.complete));
    const completeCount = states.filter(Boolean).length;
    if (completeCount === results.length) return 'applied';
    if (completeCount === 0) return 'not-applied';

    if (
      filename === '2026-03-12-add-soft-delete-and-backups.sql' &&
      states.length === 21 &&
      states.slice(0, 17).every(Boolean) &&
      states.slice(17).every(state => !state)
    ) {
      const legacyForeignKeys = await queryRunner.query(`
        SELECT convalidated, confdeltype
        FROM pg_constraint c
        WHERE c.conrelid = to_regclass('company_backup')
          AND c.confrelid = to_regclass('company')
          AND c.contype = 'f'
          AND c.conkey = ARRAY[(
            SELECT attnum FROM pg_attribute
            WHERE attrelid = to_regclass('company_backup') AND attname = 'companyId'
          )]
          AND c.confkey = ARRAY[(
            SELECT attnum FROM pg_attribute
            WHERE attrelid = to_regclass('company') AND attname = 'id'
          )]
      `) as Array<{ convalidated: boolean; confdeltype: string }>;

      if (
        legacyForeignKeys.length === 1 &&
        legacyForeignKeys[0].convalidated &&
        legacyForeignKeys[0].confdeltype === 'a'
      ) {
        await applyLegacyRepair(queryRunner, filename, [
          'LOCK TABLE "company" IN SHARE ROW EXCLUSIVE MODE',
          'LOCK TABLE "company_backup" IN ACCESS EXCLUSIVE MODE',
          `DO $repair$
          DECLARE
            legacy_fk_name text;
            matching_fk_count integer;
          BEGIN
            SELECT count(*) INTO matching_fk_count
            FROM pg_constraint c
            WHERE c.conrelid = to_regclass('company_backup')
              AND c.confrelid = to_regclass('company')
              AND c.contype = 'f'
              AND c.convalidated
              AND c.confdeltype = 'a'
              AND c.conkey = ARRAY[(
                SELECT attnum FROM pg_attribute
                WHERE attrelid = to_regclass('company_backup') AND attname = 'companyId'
              )]
              AND c.confkey = ARRAY[(
                SELECT attnum FROM pg_attribute
                WHERE attrelid = to_regclass('company') AND attname = 'id'
              )];
            IF matching_fk_count <> 1 THEN
              RAISE EXCEPTION 'Expected one validated non-cascading company backup foreign key';
            END IF;
            SELECT c.conname INTO legacy_fk_name
            FROM pg_constraint c
            WHERE c.conrelid = to_regclass('company_backup')
              AND c.confrelid = to_regclass('company')
              AND c.contype = 'f'
              AND c.convalidated
              AND c.confdeltype = 'a'
              AND c.conkey = ARRAY[(
                SELECT attnum FROM pg_attribute
                WHERE attrelid = to_regclass('company_backup') AND attname = 'companyId'
              )]
              AND c.confkey = ARRAY[(
                SELECT attnum FROM pg_attribute
                WHERE attrelid = to_regclass('company') AND attname = 'id'
              )];
            EXECUTE format(
              'ALTER TABLE %I.%I DROP CONSTRAINT %I',
              current_schema(),
              'company_backup',
              legacy_fk_name
            );
          END
          $repair$`,
          'ALTER TABLE "company_backup" ADD CONSTRAINT "FK_company_backup_companyId" FOREIGN KEY ("companyId") REFERENCES "company" ("id") ON DELETE CASCADE',
          'CREATE INDEX IF NOT EXISTS "IDX_company_backup_companyId" ON "company_backup" ("companyId")',
          'CREATE INDEX IF NOT EXISTS "IDX_company_backup_backupType" ON "company_backup" ("backupType")',
          'CREATE INDEX IF NOT EXISTS "IDX_company_isDeleted" ON "company" ("isDeleted")'
        ]);
        return getLegacyMigrationState(queryRunner, filename);
      }
    }

    if (
      filename === '2026-03-12-add-soft-delete-and-backups.sql' &&
      states[0] === false &&
      states.slice(1, -1).every(Boolean) &&
      states[states.length - 1] === false
    ) {
      await applyLegacyRepair(queryRunner, filename, [
        'ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "isDeleted" boolean DEFAULT false',
        'CREATE INDEX IF NOT EXISTS "IDX_company_isDeleted" ON "company" ("isDeleted")'
      ]);
      return getLegacyMigrationState(queryRunner, filename);
    }

    if (
      filename === '2026-08-14-add-approved-days-to-leave-request.sql' &&
      states.length === 3 &&
      states.some(Boolean)
    ) {
      await applyLegacyRepair(queryRunner, filename, [
        'ALTER TABLE "leave_request" ADD COLUMN IF NOT EXISTS "approvedDays" integer, ADD COLUMN IF NOT EXISTS "approvalReason" character varying',
        'CREATE INDEX IF NOT EXISTS "IDX_leave_request_approvedDays" ON "leave_request" ("approvedDays")'
      ]);
      return getLegacyMigrationState(queryRunner, filename);
    }

    return 'partial';
  }

  if (filename === '2026-03-12-allow-same-email-across-companies.sql') {
    let result = (await queryRunner.query(emailMigrationStateQuery))[0];
    if (result?.has_company_unique && result?.email_not_null && !result?.has_legacy_unique) {
      return 'applied';
    }
    if (!result?.has_company_unique && result?.email_not_null && result?.has_legacy_unique) {
      return 'not-applied';
    }
    if (
      result?.has_email_column &&
      !result?.has_company_unique &&
      !result?.has_legacy_unique
    ) {
      await applyLegacyRepair(queryRunner, filename, [
        'LOCK TABLE "user" IN ACCESS EXCLUSIVE MODE',
        'ALTER TABLE "user" ADD CONSTRAINT "UQ_user_email_companyId" UNIQUE ("email", "companyId")',
        'ALTER TABLE "user" ALTER COLUMN "email" SET NOT NULL'
      ]);
      result = (await queryRunner.query(emailMigrationStateQuery))[0];
      if (result?.has_company_unique && result?.email_not_null && !result?.has_legacy_unique) {
        return 'applied';
      }
    }
    if (result?.has_company_unique && result?.email_not_null && result?.has_legacy_unique) {
      await applyLegacyRepair(queryRunner, filename, [
        'ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "UQ_USER_EMAIL"',
        'ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "UQ_e12875dfb3b7d33f61b8985e9b"',
        'ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "email" CASCADE'
      ]);
      result = (await queryRunner.query(emailMigrationStateQuery))[0];
      if (result?.has_company_unique && result?.email_not_null && !result?.has_legacy_unique) {
        return 'applied';
      }
    }
    return 'partial';
  }

  if (filename === '2026-03-24-make-department-required.sql') {
    const result = (await queryRunner.query(departmentMigrationStateQuery))[0];
    return result?.complete ? 'applied' : 'not-applied';
  }

  return null;
}

function assertTransactionalStatements(filename: string, statements: string[]): void {
  const unsupported = statements.find(statement =>
    /\b(?:CREATE|DROP|REINDEX)\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY\b|\bVACUUM\b|\bCREATE\s+DATABASE\b|\bALTER\s+SYSTEM\b/i.test(statement)
  );
  if (unsupported) {
    throw new Error(
      `Migration ${filename} contains a statement that cannot run inside a transaction; add an explicit non-transactional migration strategy before applying it.`
    );
  }
}

export async function applyMigrationStatements(
  queryRunner: MigrationQueryRunner,
  filename: string,
  statements: string[],
  checksum: string
): Promise<void> {
  assertTransactionalStatements(filename, statements);
  if (!statements.length) {
    throw new Error(`Migration ${filename} contains no SQL statements.`);
  }

  await queryRunner.startTransaction();
  try {
    for (let index = 0; index < statements.length; index++) {
      try {
        await queryRunner.query(statements[index]);
      } catch (error) {
        const pgError = error as { code?: string; message?: string };
        throw new Error(
          `Migration ${filename}, statement ${index + 1}/${statements.length} failed` +
          `${pgError.code ? ` (SQLSTATE ${pgError.code})` : ''}: ${pgError.message || 'database error'}`
        );
      }
    }

    await queryRunner.query(
      `INSERT INTO ${migrationTable} (filename, checksum) VALUES ($1, $2)`,
      [filename, checksum]
    );
    await queryRunner.commitTransaction();
  } catch (error) {
    if (queryRunner.isTransactionActive !== false) {
      await queryRunner.rollbackTransaction();
    }
    throw error;
  }
}

async function recordVerifiedLegacyMigration(
  queryRunner: MigrationQueryRunner,
  filename: string,
  checksum: string
): Promise<void> {
  await queryRunner.startTransaction();
  try {
    await queryRunner.query(
      `INSERT INTO ${migrationTable} (filename, checksum) VALUES ($1, $2)`,
      [filename, checksum]
    );
    await queryRunner.commitTransaction();
  } catch (error) {
    if (queryRunner.isTransactionActive !== false) {
      await queryRunner.rollbackTransaction();
    }
    throw error;
  }
}

export async function runMigrations(options: MigrationRunnerOptions = {}): Promise<void> {
  const directory = options.migrationsDirectory || migrationsDir;
  const databaseUrl = process.env.DATABASE_URL;
  const dbConfig: any = {
    type: 'postgres',
    name: `migration-runner-${randomBytes(8).toString('hex')}`,
    synchronize: false,
    logging: false,
    retryAttempts: options.connectionOptions?.retryAttempts ?? 10,
    retryDelay: options.connectionOptions?.retryDelay ?? 3000,
    ...options.connectionOptions
  };

  if (databaseUrl) {
    const url = new URL(databaseUrl);
    dbConfig.host = url.hostname;
    dbConfig.port = parseInt(url.port || '5432', 10);
    dbConfig.username = decodeURIComponent(url.username);
    dbConfig.password = decodeURIComponent(url.password);
    dbConfig.database = decodeURIComponent(url.pathname.slice(1));
  } else {
    dbConfig.host = dbConfig.host || process.env.DB_HOST || 'localhost';
    dbConfig.port = dbConfig.port || parseInt(process.env.DB_PORT || '5432', 10);
    dbConfig.username = dbConfig.username || process.env.DB_USERNAME || 'workflex';
    dbConfig.password = dbConfig.password || process.env.DB_PASSWORD || 'workflexpass';
    dbConfig.database = dbConfig.database || process.env.DB_NAME || 'workflex';
  }

  const connection = await createConnection(dbConfig);
  const queryRunner = connection.createQueryRunner();
  let lockAcquired = false;
  let migrationError: unknown;

  try {
    await queryRunner.connect();
    await queryRunner.query('SELECT pg_advisory_lock($1, $2)', advisoryLockKeys);
    lockAcquired = true;

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS ${migrationTable} (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) UNIQUE NOT NULL,
        run_at TIMESTAMP DEFAULT now()
      )
    `);
    await queryRunner.query(
      `ALTER TABLE ${migrationTable} ADD COLUMN IF NOT EXISTS checksum VARCHAR(64)`
    );

    const files = (await readdir(directory))
      .filter(file => file.endsWith('.sql'))
      .sort();
    const appliedRows = await queryRunner.query(
      `SELECT filename, checksum FROM ${migrationTable}`
    ) as Array<{ filename: string; checksum: string | null }>;
    const applied = new Map(appliedRows.map(row => [row.filename, row.checksum]));
    const currentFiles = new Set(files);
    const removedMigration = appliedRows.find(row => !currentFiles.has(row.filename));
    if (removedMigration) {
      throw new Error(
        `Applied migration ${removedMigration.filename} is missing from ${directory}; refusing migration drift.`
      );
    }

    console.log(`[MIGRATIONS] Processing ${files.length} SQL migration(s)`);
    for (const filename of files) {
      const sql = await readFile(join(directory, filename), 'utf8');
      const checksum = getMigrationChecksum(sql);
      const recordedChecksum = applied.get(filename);

      if (recordedChecksum !== undefined) {
        if (recordedChecksum && recordedChecksum !== checksum) {
          if (!getLineEndingEquivalentChecksums(sql).has(recordedChecksum)) {
            throw new Error(
              `Migration checksum mismatch for ${filename}; restore the applied migration or add a forward migration.`
            );
          }
          await queryRunner.query(
            `UPDATE ${migrationTable} SET checksum = $1 WHERE filename = $2 AND checksum = $3`,
            [checksum, filename, recordedChecksum]
          );
          const updatedRows = await queryRunner.query(
            `SELECT checksum FROM ${migrationTable} WHERE filename = $1`,
            [filename]
          ) as Array<{ checksum: string }>;
          if (updatedRows.length !== 1 || updatedRows[0].checksum !== checksum) {
            throw new Error(`Could not normalize the line-ending-only checksum for ${filename}.`);
          }
          console.warn(`[MIGRATIONS] Normalized line-ending-only checksum for ${filename}`);
        }
        if (!recordedChecksum) {
          await queryRunner.query(
            `UPDATE ${migrationTable} SET checksum = $1 WHERE filename = $2 AND checksum IS NULL`,
            [checksum, filename]
          );
        }
        console.log(`[MIGRATIONS] Already applied: ${filename}`);
        continue;
      }

      const legacyState = await getLegacyMigrationState(queryRunner, filename);
      if (legacyState === 'partial') {
        throw new Error(
          `Legacy migration ${filename} has a partially applied schema and no tracking record; refusing to mark it successful or rerun it blindly. Repair it with a reviewed forward migration.`
        );
      }
      if (legacyState === 'applied') {
        await recordVerifiedLegacyMigration(queryRunner, filename, checksum);
        console.log(`[MIGRATIONS] Verified and baselined existing migration: ${filename}`);
        continue;
      }

      const statements = splitSqlStatements(sql);
      console.log(`[MIGRATIONS] Applying ${filename} (${statements.length} statements)`);
      await applyMigrationStatements(queryRunner, filename, statements, checksum);
      console.log(`[MIGRATIONS] Applied: ${filename}`);
    }
  } catch (error) {
    migrationError = error;
    console.error('[MIGRATIONS] Migration execution failed:', error);
    throw error;
  } finally {
    let cleanupError: unknown;
    if (lockAcquired) {
      try {
        await queryRunner.query('SELECT pg_advisory_unlock($1, $2)', advisoryLockKeys);
      } catch (error) {
        cleanupError = error;
      }
    }
    try {
      await queryRunner.release();
    } catch (error) {
      cleanupError = cleanupError || error;
    }
    try {
      await connection.close();
    } catch (error) {
      cleanupError = cleanupError || error;
    }
    if (cleanupError) {
      console.error('[MIGRATIONS] Failed to cleanly release the migration connection:', cleanupError);
      if (!migrationError) throw cleanupError;
    }
  }
}
