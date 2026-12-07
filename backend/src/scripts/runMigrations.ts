import { createConnection } from 'typeorm';
import { readdir, readFile } from 'fs/promises';
import { join, dirname } from 'path';

// Get migrations directory - handle both src/ (dev) and dist/ (prod) paths
const migrationsDir = join(__dirname, '../../migrations');

function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;
  let dollarQuoteTag: string | null = null;

  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    const nextChar = sql[i + 1];

    if (inLineComment) {
      if (char === '\n') {
        inLineComment = false;
      }
      current += char;
      continue;
    }

    if (inBlockComment) {
      if (char === '*' && nextChar === '/') {
        inBlockComment = false;
        current += '*/';
        i++;
        continue;
      }
      current += char;
      continue;
    }

    if (dollarQuoteTag) {
      if (char === '$' && sql.substr(i, dollarQuoteTag.length) === dollarQuoteTag) {
        current += dollarQuoteTag;
        i += dollarQuoteTag.length - 1;
        dollarQuoteTag = null;
        continue;
      }
      current += char;
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && char === '-' && nextChar === '-') {
      inLineComment = true;
      current += char;
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && char === '/' && nextChar === '*') {
      inBlockComment = true;
      current += '/*';
      i++;
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && char === '$') {
      const match = sql.slice(i).match(/^\$[A-Za-z0-9_]*\$/);
      if (match) {
        dollarQuoteTag = match[0];
        current += match[0];
        i += match[0].length - 1;
        continue;
      }
    }

    if (char === "'" && !inDoubleQuote) {
      inSingleQuote = !inSingleQuote;
      current += char;
      continue;
    }

    if (char === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      current += char;
      continue;
    }

    if (char === ';' && !inSingleQuote && !inDoubleQuote && !dollarQuoteTag) {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }

    current += char;
  }

  const trimmed = current.trim();
  if (trimmed.length > 0) {
    statements.push(trimmed);
  }

  return statements
    .map(s => s.trim())
    .filter(s => s.length > 0 && !s.startsWith('--'));
}

async function runMigrations() {
  // Parse DATABASE_URL if provided (Railway format)
  let dbConfig: any = {
    type: 'postgres',
    synchronize: false,
    logging: false,
    entities: [join(__dirname, '../entity/**/*.{ts,js}')],
    migrations: [join(__dirname, '../../migrations/*.sql')],
    subscribers: [],
  };

  // Priority 1: Use DATABASE_URL if provided (Railway deployment)
  if (process.env.DATABASE_URL) {
    const url = new URL(process.env.DATABASE_URL);
    dbConfig.host = url.hostname;
    dbConfig.port = parseInt(url.port || '5432');
    dbConfig.username = url.username;
    dbConfig.password = url.password;
    dbConfig.database = url.pathname.slice(1); // Remove leading slash
    console.log(`[MIGRATIONS] Using DATABASE_URL: ${url.hostname}:${url.port}/${url.pathname.slice(1)}`);
  } else {
    // Priority 2: Use individual environment variables
    dbConfig.host = process.env.DB_HOST || 'localhost';
    dbConfig.port = parseInt(process.env.DB_PORT || '5432');
    dbConfig.username = process.env.DB_USERNAME || 'workflex';
    dbConfig.password = process.env.DB_PASSWORD || 'workflexpass';
    dbConfig.database = process.env.DB_NAME || 'workflex';
  }

  const connection = await createConnection(dbConfig);

  try {
    console.log(`[MIGRATIONS] Starting migration runner...`);
    console.log(`[MIGRATIONS] Database: ${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS migrations_run (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) UNIQUE NOT NULL,
        run_at TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    const appliedRows = await connection.query('SELECT filename FROM migrations_run');
    const applied = new Set<string>(appliedRows.map((row: { filename: string }) => row.filename));
    
    // Get all SQL migration files, sorted by name
    const files = await readdir(migrationsDir);
    const sqlFiles = files
      .filter(f => f.endsWith('.sql') && !f.endsWith('.rollback.sql'))
      .sort();

    if (sqlFiles.length === 0) {
      console.log('[MIGRATIONS] No migration files found');
      await connection.close();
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

      const filePath = join(migrationsDir, file);
      console.log(`\n[MIGRATIONS] Running: ${file}`);
      const sql = await readFile(filePath, 'utf-8');
      const statements = splitSqlStatements(sql);
      if (statements.length === 0) {
        throw new Error(`Migration ${file} contains no SQL statements`);
      }

      await connection.transaction(async manager => {
        for (const statement of statements) {
          await manager.query(statement);
        }
        await manager.query('INSERT INTO migrations_run (filename) VALUES ($1)', [file]);
      });

      migrationsRun++;
      console.log(`[MIGRATIONS] Applied: ${file}`);
    }

    console.log(`\n[MIGRATIONS] Successfully completed ${migrationsRun}/${sqlFiles.length} migration file(s)!`);
  } catch (error) {
    console.error('[MIGRATIONS] Fatal error:', error);
    throw error;
  } finally {
    try {
      await connection.close();
    } catch (e) {
      console.error('[MIGRATIONS] Error closing database connection:', e);
    }
  }
}

// Export for use in startup.ts
export { runMigrations };
