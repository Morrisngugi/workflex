/**
 * Centralized JWT Secret management
 * Uses environment-specific JWT_SECRET configured in each environment
 * - Production: Uses Railway JWT_SECRET
 * - Development: Uses local JWT_SECRET or fallback
 */

export const getJwtSecret = (): string => {
  // Always try to use the environment variable first
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }
  
  // Fallback for local development only
  if (process.env.NODE_ENV !== 'production') {
    console.warn('⚠️  JWT_SECRET not set, using fallback for development');
    return 'development-fallback-secret-only';
  }
  
  // In production, JWT_SECRET MUST be set
  throw new Error('JWT_SECRET environment variable is required in production');
};

/**
 * Validate JWT_SECRET on application startup
 * Ensures production has JWT_SECRET configured
 */
export const validateJwtSecret = (): void => {
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.JWT_SECRET) {
      console.error('❌ CRITICAL: JWT_SECRET environment variable is not set in production!');
      console.error('Set JWT_SECRET in Railway environment variables and redeploy');
      process.exit(1);
    }
    console.log('✅ JWT_SECRET is configured for production');
  }
};
