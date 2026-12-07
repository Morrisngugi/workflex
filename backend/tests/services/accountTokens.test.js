const test = require('node:test');
const assert = require('node:assert/strict');
const { createAccountActionUrl, createAccountToken, hashAccountToken, validateNewPassword } = require('../../dist/services/accountTokens');

test('account action tokens are random, hashed for storage, and expire', () => {
  const first = createAccountToken();
  const second = createAccountToken();

  assert.match(first.token, /^[a-f0-9]{64}$/);
  assert.match(first.tokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(first.token, first.tokenHash);
  assert.notEqual(first.token, second.token);
  assert.equal(first.tokenHash, hashAccountToken(first.token));
  assert.ok(first.expiresAt.getTime() > Date.now());
});

test('new passwords enforce byte limits and reject control characters', () => {
  assert.doesNotThrow(() => validateNewPassword('Correct-Horse-Battery'));
  assert.throws(() => validateNewPassword('short'));
  assert.throws(() => validateNewPassword('é'.repeat(37)));
  assert.throws(() => validateNewPassword('ValidPassword123\n'));
});

test('account action links use HTTPS and select the purpose-specific page', () => {
  const previousUrl = process.env.FRONTEND_URL;
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.FRONTEND_URL = 'https://workflex.example.test';
  process.env.NODE_ENV = 'production';

  try {
    assert.equal(
      createAccountActionUrl('abc123', 'activation'),
      'https://workflex.example.test/activate-account#token=abc123'
    );
    assert.equal(
      createAccountActionUrl('abc123', 'password_reset'),
      'https://workflex.example.test/reset-password#token=abc123'
    );
  } finally {
    if (previousUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previousUrl;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});
