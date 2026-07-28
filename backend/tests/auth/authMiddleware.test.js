const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { authenticateJWT } = require('../../dist/middleware/auth');

test('expired access tokens return 401 Unauthorized', async () => {
  process.env.JWT_SECRET = 'test-secret';

  const expiredToken = jwt.sign(
    { id: 1, role: 'employee', companyId: 1, type: 'access' },
    process.env.JWT_SECRET,
    { expiresIn: '-1s' }
  );

  let statusCode = null;
  const req = {
    headers: { authorization: `Bearer ${expiredToken}` },
    cookies: {}
  };
  const res = {
    sendStatus(code) {
      statusCode = code;
      return this;
    },
    status(code) {
      statusCode = code;
      return {
        json() {}
      };
    }
  };

  await new Promise((resolve) => {
    authenticateJWT(req, res, () => {
      throw new Error('next() should not be called for an expired token');
    });
    resolve();
  });

  assert.equal(statusCode, 401);
});
