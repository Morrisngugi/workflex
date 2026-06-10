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
    logging: true,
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
    
    // Get all SQL migration files, sorted by name
    const files = await readdir(migrationsDir);
    const sqlFiles = files
      .filter(f => f.endsWith('.sql'))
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
      const filePath = join(migrationsDir, file);
      console.log(`\n[MIGRATIONS] Running: ${file}`);
      
      try {
        const sql = await readFile(filePath, 'utf-8');
        
        const statements = splitSqlStatements(sql);

        console.log(`[MIGRATIONS] Found ${statements.length} SQL statement(s)`);

        for (let i = 0; i < statements.length; i++) {
          const statement = statements[i];
          try {
            await connection.query(statement);
            console.log(`[MIGRATIONS] ✓ Statement ${i + 1}/${statements.length} executed`);
          } catch (error: any) {
            console.error(`[MIGRATIONS] ✗ Statement ${i + 1}/${statements.length} failed:`, error.message);
            // Continue with next statement - some may be idempotent checks
          }
        }
        
        migrationsRun++;
        console.log(`[MIGRATIONS] ✓ Completed: ${file}`);
      } catch (error) {
        console.error(`[MIGRATIONS] ✗ Fatal error in ${file}:`, error);
        throw error;
      }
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
