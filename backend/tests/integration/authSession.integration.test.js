const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { createConnection, getConnection, getRepository } = require('typeorm');
const { Company } = require('../../dist/entity/Company');
const { User } = require('../../dist/entity/User');
const { UserSession } = require('../../dist/entity/UserSession');
const { RefreshToken } = require('../../dist/entity/RefreshToken');
const { PasswordResetToken } = require('../../dist/entity/PasswordResetToken');
const {
  createUserSession,
  hashOpaqueToken,
  revokeSessionByRefreshToken,
  rotateRefreshToken
} = require('../../dist/services/authSessionService');
const {
  consumePasswordResetToken,
  issuePasswordResetToken,
  PasswordResetError
} = require('../../dist/services/passwordResetService');
const { authenticateJWT } = require('../../dist/middleware/auth');

const host = process.env.AUTH_TEST_PGHOST;
const port = Number(process.env.AUTH_TEST_PGPORT);
const database = process.env.AUTH_TEST_PGDATABASE;
const user = process.env.AUTH_TEST_PGUSER;

if (
  !['127.0.0.1', '::1', 'localhost'].includes(host) ||
  !Number.isInteger(port) ||
  !/^workflex_auth_verify_[a-z0-9_]+$/.test(database || '') ||
  !user ||
  process.env.AUTH_TEST_ALLOW_SCHEMA_RESET !== 'YES'
) {
  throw new Error(
    'Auth integration tests require loopback AUTH_TEST_PGHOST, AUTH_TEST_PGPORT, AUTH_TEST_PGDATABASE beginning with workflex_auth_verify_, AUTH_TEST_PGUSER, and AUTH_TEST_ALLOW_SCHEMA_RESET=YES.'
  );
}

async function authenticate(token, path = '/api/payroll') {
  let statusCode = null;
  let responseBody;
  let calledNext = false;
  const req = {
    headers: { authorization: `Bearer ${token}` },
    cookies: {},
    path
  };
  const res = {
    sendStatus(code) {
      statusCode = code;
      return this;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    }
  };

  await authenticateJWT(req, res, () => {
    calledNext = true;
  });
  return { req, statusCode, responseBody, calledNext };
}

test('database-backed auth sessions use current account state and one-use tokens', async t => {
  process.env.JWT_SECRET = 'disposable-auth-integration-secret';
  const connection = await createConnection({
    name: 'default',
    type: 'postgres',
    host,
    port,
    username: user,
    password: process.env.AUTH_TEST_PGPASSWORD || '',
    database,
    entities: ['dist/entity/**/*.js'],
    synchronize: true,
    dropSchema: true,
    logging: false
  });
  t.after(async () => {
    if (connection.isConnected) await connection.close();
  });

  const companyRepo = getRepository(Company);
  const userRepo = getRepository(User);
  const company = await companyRepo.save(companyRepo.create({ name: 'Auth verification tenant' }));
  const otherCompany = await companyRepo.save(companyRepo.create({ name: 'Other verification tenant' }));
  const employee = await userRepo.save(userRepo.create({
    email: 'employee@auth-verify.test',
    password: await bcrypt.hash('Temporary-Pass1!', 4),
    name: 'Verification employee',
    role: 'hr_manager',
    companyId: company.id,
    isActive: true,
    isTemporaryPassword: false,
    requirePasswordChange: false,
    forcePasswordChange: false
  }));
  const session = await createUserSession(employee.id, company.id);

  const forgedRoleToken = jwt.sign({
    id: employee.id,
    role: 'system_admin',
    companyId: company.id,
    sid: session.sessionId,
    type: 'access'
  }, process.env.JWT_SECRET);
  const authorized = await authenticate(forgedRoleToken);
  assert.equal(authorized.calledNext, true);
  assert.equal(authorized.req.user.role, 'hr_manager');

  const crossTenantToken = jwt.sign({
    id: employee.id,
    companyId: otherCompany.id,
    sid: session.sessionId,
    type: 'access'
  }, process.env.JWT_SECRET);
  const crossTenant = await authenticate(crossTenantToken);
  assert.equal(crossTenant.calledNext, false);
  assert.equal(crossTenant.statusCode, 401);

  await userRepo.update({ id: employee.id }, { role: 'employee' });
  const roleChanged = await authenticate(forgedRoleToken);
  assert.equal(roleChanged.calledNext, true);
  assert.equal(roleChanged.req.user.role, 'employee');

  await userRepo.update({ id: employee.id }, { isActive: false });
  const deactivated = await authenticate(forgedRoleToken);
  assert.equal(deactivated.calledNext, false);
  assert.equal(deactivated.statusCode, 403);
  await userRepo.update({ id: employee.id }, { isActive: true });

  const refreshSession = await createUserSession(employee.id, company.id);
  const rotated = await rotateRefreshToken(refreshSession.refreshToken);
  assert.notEqual(rotated.refreshToken, refreshSession.refreshToken);
  const storedOldToken = await getRepository(RefreshToken).findOne({
    where: { tokenHash: hashOpaqueToken(refreshSession.refreshToken) }
  });
  assert.ok(storedOldToken.consumedAt);

  await assert.rejects(
    rotateRefreshToken(refreshSession.refreshToken),
    error => error.code === 'REFRESH_TOKEN_REUSED'
  );
  const revokedSession = await getRepository(UserSession).findOne({
    where: { id: refreshSession.sessionId }
  });
  assert.ok(revokedSession.revokedAt);
  await assert.rejects(
    rotateRefreshToken(rotated.refreshToken),
    error => error.code === 'INVALID_REFRESH_TOKEN'
  );

  const logoutSession = await createUserSession(employee.id, company.id);
  await revokeSessionByRefreshToken(logoutSession.refreshToken);
  const loggedOutSession = await getRepository(UserSession).findOne({
    where: { id: logoutSession.sessionId }
  });
  assert.ok(loggedOutSession.revokedAt);
  await assert.rejects(
    rotateRefreshToken(logoutSession.refreshToken),
    error => error.code === 'INVALID_REFRESH_TOKEN'
  );

  const resetToken = await issuePasswordResetToken(employee.id);
  await consumePasswordResetToken(resetToken, 'New-Password2!');
  const storedResetToken = await getRepository(PasswordResetToken).findOne({
    where: { tokenHash: hashOpaqueToken(resetToken) }
  });
  assert.ok(storedResetToken.consumedAt);
  await assert.rejects(
    consumePasswordResetToken(resetToken, 'Another-Password3!'),
    error => error instanceof PasswordResetError
  );

  assert.equal(getConnection().isConnected, true);
});
