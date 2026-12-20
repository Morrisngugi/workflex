const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { getLogoutSessionId } = require('../../dist/services/authSessionService');

test('logout can identify the session from an expired signed access token', () => {
  process.env.JWT_SECRET = 'test-secret';
  const expiredAccessToken = jwt.sign(
    { id: 1, companyId: 7, sid: 'session-id', type: 'access' },
    process.env.JWT_SECRET,
    { expiresIn: '-1s' }
  );

  assert.equal(getLogoutSessionId(expiredAccessToken), 'session-id');
});

test('logout does not accept invalid tokens or refresh tokens as access tokens', () => {
  process.env.JWT_SECRET = 'test-secret';
  const refreshToken = jwt.sign(
    { id: 1, companyId: 7, sid: 'session-id', type: 'refresh' },
    process.env.JWT_SECRET,
    { expiresIn: '5m' }
  );

  assert.equal(getLogoutSessionId(undefined), null);
  assert.equal(getLogoutSessionId('not-a-token'), null);
  assert.equal(getLogoutSessionId(refreshToken), null);
});
