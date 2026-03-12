/**
 * Startup script for production
 * Runs migrations then starts the Express server
 * NOTE: In distroless containers, we directly call runMigrations instead of spawning
 */

import { runMigrations } from './scripts/runMigrations';

async function startApp() {
  console.log('[STARTUP] WorkFlex Backend - Initializing...');
  
  try {
    // Run migrations directly (no spawning needed)
    console.log('[STARTUP] Running database migrations...');
    await runMigrations();
    console.log('[STARTUP] Migrations completed successfully');
  } catch (error) {
    console.error('[STARTUP] Migration error:', error);
    console.error('[STARTUP] Exiting due to migration failure');
    process.exit(1);
  }
  
  // Start the app
  console.log('[STARTUP] Starting Express server...');
  await import('./index');
}

// Execute startup
startApp().catch((error) => {
  console.error('[STARTUP] Fatal error during initialization:', error);
  process.exit(1);
});
