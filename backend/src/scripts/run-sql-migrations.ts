import { runMigrations } from './runMigrations';

if (require.main === module) {
  runMigrations().catch((error) => {
    console.error('[MIGRATIONS] Migration command failed:', error);
    process.exitCode = 1;
  });
}
