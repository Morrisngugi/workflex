import { runMigrations } from '../src/scripts/runMigrations';

runMigrations().catch((error) => {
  console.error('[MIGRATIONS] Migration command failed:', error);
  process.exitCode = 1;
});
