import { createHash, randomBytes } from 'crypto';

const BCRYPT_MAX_PASSWORD_BYTES = 72;
const MIN_PASSWORD_BYTES = 14;
const TOKEN_TTL_MS = 60 * 60 * 1000;

export type AccountTokenPurpose = 'activation' | 'password_reset';

export function createAccountToken(): { token: string; tokenHash: string; expiresAt: Date } {
  const token = randomBytes(32).toString('hex');
  return {
    token,
    tokenHash: hashAccountToken(token),
    expiresAt: new Date(Date.now() + TOKEN_TTL_MS)
  };
}

export function hashAccountToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function validateNewPassword(password: unknown): asserts password is string {
  if (
    typeof password !== 'string' ||
    Buffer.byteLength(password, 'utf8') < MIN_PASSWORD_BYTES ||
    Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_PASSWORD_BYTES ||
    /[\u0000-\u001f\u007f]/.test(password)
  ) {
    throw new Error('Password does not meet security requirements');
  }
}

export function createAccountActionUrl(
  token: string,
  purpose: AccountTokenPurpose = 'activation'
): string {
  const configuredUrl = process.env.FRONTEND_URL || process.env.FRONTEND_APP_URL;
  if (!configuredUrl) {
    throw new Error('Account activation URL is not configured');
  }

  const frontendUrl = new URL(configuredUrl);
  const localHttpAllowed =
    process.env.NODE_ENV !== 'production' &&
    frontendUrl.protocol === 'http:' &&
    ['localhost', '127.0.0.1'].includes(frontendUrl.hostname);
  if (frontendUrl.protocol !== 'https:' && !localHttpAllowed) {
    throw new Error('Account activation URL must use HTTPS');
  }

  const path = purpose === 'activation' ? 'activate-account' : 'reset-password';
  return `${frontendUrl.origin}/${path}#token=${encodeURIComponent(token)}`;
}
