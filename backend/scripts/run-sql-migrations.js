"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
// Node.js types
const pg_1 = require("pg");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const MIGRATIONS_DIR = path.join(__dirname, '../migrations');
const MIGRATION_TABLE = 'migrations_run';
const config = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER || 'workflex',
    password: process.env.DB_PASS || 'workflexpass',
    database: process.env.DB_NAME || 'workflex',
};
async function ensureMigrationTable(client) {
    await client.query(`CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
    id SERIAL PRIMARY KEY,
    filename VARCHAR(255) UNIQUE NOT NULL,
    run_at TIMESTAMP DEFAULT now()
  )`);
}
async function getAppliedMigrations(client) {
    const res = await client.query(`SELECT filename FROM ${MIGRATION_TABLE}`);
    return new Set(res.rows.map((row) => row.filename));
}
async function runMigration(client, file, sql) {
    await client.query('BEGIN');
    try {
        await client.query(sql);
        await client.query(`INSERT INTO ${MIGRATION_TABLE} (filename) VALUES ($1)`, [file]);
        await client.query('COMMIT');
        console.log(`Migration applied: ${file}`);
    }
    catch (err) {
        await client.query('ROLLBACK');
        throw err;
    }
}
async function main() {
    const client = new pg_1.Client(config);
    await client.connect();
    await ensureMigrationTable(client);
    const applied = await getAppliedMigrations(client);
    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
        if (!applied.has(file)) {
            const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
            try {
                await runMigration(client, file, sql);
            }
            catch (err) {
                console.error(`Failed to apply migration ${file}:`, err);
                process.exit(1);
            }
        }
    }
    await client.end();
    console.log('All migrations applied.');
}
main().catch(err => {
    console.error('Migration script failed:', err);
    process.exit(1);
});
