import { Client } from 'pg';
import * as fs from 'fs';
import * as path from 'path';

const MIGRATIONS_DIR = path.join(__dirname, '../../migrations');
const MIGRATION_TABLE = 'migrations_run';

const config = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: true, ...(process.env.DATABASE_CA_CERT ? { ca: process.env.DATABASE_CA_CERT } : {}) },
    }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      user: process.env.DB_USER || 'workflex',
      password: process.env.DB_PASS || 'workflexpass',
      database: process.env.DB_NAME || 'workflex',
    };

async function ensureMigrationTable(client: any) {
  await client.query(`CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
    id SERIAL PRIMARY KEY,
    filename VARCHAR(255) UNIQUE NOT NULL,
    run_at TIMESTAMP DEFAULT now()
  )`);
}

async function getAppliedMigrations(client: any): Promise<Set<string>> {
  const res = await client.query(`SELECT filename FROM ${MIGRATION_TABLE}`);
  return new Set(res.rows.map((row: any) => row.filename));
}

async function runMigration(client: any, file: string, sql: string) {
  await client.query('BEGIN');
  try {
    await client.query(sql);
    await client.query(`INSERT INTO ${MIGRATION_TABLE} (filename) VALUES ($1)`, [file]);
    await client.query('COMMIT');
    console.log(`Migration applied: ${file}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

async function main() {
  const client = new Client(config);
  await client.connect();
  await ensureMigrationTable(client);
  const applied = await getAppliedMigrations(client);
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f: string) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (!applied.has(file)) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      console.log(`\n---\nAbout to apply migration: ${file}`);
      console.log('SQL to execute (first 500 chars):');
      console.log(sql.slice(0, 500));
      try {
        await runMigration(client, file, sql);
      } catch (err) {
        console.error(`Failed to apply migration ${file}:`, err);
        process.exit(1);
      }
    } else {
      console.log(`Migration already applied: ${file}`);
    }
  }
  await client.end();
  console.log('All migrations applied.');
}

main().catch(err => {
  console.error('Migration script failed:', err);
  process.exit(1);
});
