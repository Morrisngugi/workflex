/**
 * Startup script for production
 * Runs migrations then starts the Express server
 */

import { execSync, spawnSync } from 'child_process';
import { join } from 'path';

async function startApp() {
  console.log('[STARTUP] WorkFlex Backend - Initializing...');
  
  try {
    // Run migrations
    console.log('[STARTUP] Running database migrations...');
    
    // Use spawn to run the migration script
    const migrateProcess = spawnSync('node', [
      join(__dirname, 'scripts/runMigrations.js')
    ], {
      stdio: 'inherit',
      cwd: __dirname
    });

    if (migrateProcess.status !== 0) {
      console.error('[STARTUP] Migration process exited with code:', migrateProcess.status);
      throw new Error('Migrations failed');
    }
    
    console.log('[STARTUP] Migrations completed successfully');
  } catch (error) {
    console.error('[STARTUP] Migration error:', error);
    console.error('[STARTUP] Exiting due to migration failure');
    process.exit(1);
  }
  
  // Start the app
  console.log('[STARTUP] Starting Express server...');
  require('./index');
}

// Execute startup
startApp().catch((error) => {
  console.error('[STARTUP] Fatal error during initialization:', error);
  process.exit(1);
});
