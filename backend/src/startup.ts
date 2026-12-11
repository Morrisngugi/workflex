/**
 * Startup script for production
 * Runs migrations then starts the Express server
 */

import { runMigrations } from './scripts/runMigrations';
import { logStartupError } from './startupErrors';

async function startApp() {
  console.log('[STARTUP] WorkFlex Backend - Initializing...');

  console.log('[STARTUP] Running database migrations...');
  await runMigrations();
  console.log('[STARTUP] Migrations completed successfully');

  console.log('[STARTUP] Starting Express server...');
  const application = require('./index') as typeof import('./index');
  await application.initializeApplication();
}

startApp().catch((error) => {
  logStartupError('[STARTUP] Fatal error during initialization:', error);
  process.exit(1);
});
