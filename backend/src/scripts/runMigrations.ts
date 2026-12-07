import { ConnectionOptions, createConnection } from 'typeorm';
import { readdir, readFile } from 'fs/promises';
import { join } from 'path';

// Get migrations directory - handle both src/ (dev) and dist/ (prod) paths
const migrationsDir = join(__dirname, '../../migrations');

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
  connectionOptions?: Extract<ConnectionOptions, { type: 'postgres' }>;
}

async function runMigrations(options: MigrationRunnerOptions = {}) {
  const migrationDirectory = options.migrationsDirectory || migrationsDir;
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

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS migrations_run (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) UNIQUE NOT NULL,
        run_at TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    const appliedRows = await queryRunner.query('SELECT filename FROM migrations_run');
    const applied = new Set<string>(appliedRows.map((row: { filename: string }) => row.filename));
    
    // Get all SQL migration files, sorted by name
    const files = await readdir(migrationDirectory, { withFileTypes: true });
    const sqlFiles = files
      .filter(file => file.isFile() && file.name.endsWith('.sql') && !file.name.endsWith('.rollback.sql'))
      .map(file => file.name)
      .sort();

    if (sqlFiles.length === 0) {
      console.log('[MIGRATIONS] No migration files found');
      return;
    }

    console.log(`[MIGRATIONS] Found ${sqlFiles.length} migration file(s):`);
    sqlFiles.forEach(f => console.log(`  - ${f}`));

    let migrationsRun = 0;

    for (const file of sqlFiles) {
      if (applied.has(file)) {
        console.log(`[MIGRATIONS] Already applied: ${file}`);
        continue;
      }

      const filePath = join(migrationDirectory, file);
      console.log(`\n[MIGRATIONS] Running: ${file}`);
      const sql = await readFile(filePath, 'utf-8');
      const statements = splitSqlStatements(sql);
      if (statements.length === 0) {
        throw new Error(`Migration ${file} contains no executable SQL statements after comments are removed`);
      }

      await queryRunner.startTransaction();
      try {
        for (const statement of statements) {
          await queryRunner.query(statement);
        }
        await queryRunner.query('INSERT INTO migrations_run (filename) VALUES ($1)', [file]);
        await queryRunner.commitTransaction();
      } catch (error) {
        if (queryRunner.isTransactionActive) {
          await queryRunner.rollbackTransaction();
        }
        throw error;
      }

      migrationsRun++;
      console.log(`[MIGRATIONS] Applied: ${file}`);
    }

    console.log(`\n[MIGRATIONS] Successfully completed ${migrationsRun}/${sqlFiles.length} migration file(s)!`);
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
