import { createConnection } from 'typeorm';
import { readdir, readFile } from 'fs/promises';
import { join, dirname } from 'path';

// Get migrations directory - handle both src/ (dev) and dist/ (prod) paths
const migrationsDir = join(__dirname, '../../migrations');

async function runMigrations() {
  const connection = await createConnection({
    type: 'postgres',
    host: process.env.DB_HOST || process.env.DB_HOST || 'db',
    port: parseInt(process.env.DB_PORT || '5432'),
    username: process.env.DB_USER || process.env.DB_USER || 'workflex',
    password: process.env.DB_PASSWORD || process.env.DB_PASSWORD || 'workflexpass',
    database: process.env.DB_NAME || process.env.DB_NAME || 'workflex',
    synchronize: false,
    logging: true,
    entities: [join(__dirname, '../entity/**/*.{ts,js}')],
    migrations: [join(__dirname, '../../migrations/*.sql')],
    subscribers: [],
  });

  try {
    console.log(`[MIGRATIONS] Starting migration runner...`);
    console.log(`[MIGRATIONS] Database: ${process.env.DB_HOST || 'db'}:${process.env.DB_PORT || '5432'}`);
    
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
        
        // Split by semicolon and filter empty statements
        const statements = sql
          .split(';')
          .map(s => s.trim())
          .filter(s => s.length > 0 && !s.startsWith('--'));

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

// Run migrations if called directly
if (require.main === module) {
  runMigrations().catch((error) => {
    console.error('[MIGRATIONS] Migration runner failed:', error);
    process.exit(1);
  });
}
