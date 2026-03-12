/**
 * Startup script for production
 * Runs migrations then starts the Express server
 */

import { runMigrations } from './scripts/runMigrations';

async function startApp() {
  console.log('[STARTUP] WorkFlex Backend - Initializing...');
  
  try {
    // Run migrations directly before starting app
    console.log('[STARTUP] Running database migrations...');
    await runMigrations();
    console.log('[STARTUP] Migrations completed successfully');
  } catch (error) {
    console.error('[STARTUP] Migration error:', error);
    process.exit(1);
  }
  
  // Start the Express app
  console.log('[STARTUP] Starting Express server...');
  require('./index');
}

// Execute startup
startApp().catch((error) => {
  console.error('[STARTUP] Fatal error during initialization:', error);
  process.exit(1);
});
