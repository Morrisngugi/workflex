const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createConnection, getConnection } = require('typeorm');

const { Company } = require('../../dist/entity/Company');
const { CompanyPayrollAuthorityBootstrap } = require('../../dist/entity/CompanyPayrollAuthorityBootstrap');
const { PayrollAuthorizationAuditEvent } = require('../../dist/entity/PayrollAuthorizationAuditEvent');
const { PayrollPermission, PayrollPermissionGrant } = require('../../dist/entity/PayrollPermissionGrant');
const { User } = require('../../dist/entity/User');
const {
  bootstrapCompanyPayrollAuthority,
  grantPayrollPermission,
  PayrollAuthorizationError,
  requirePayrollPermission,
  revokePayrollPermission,
} = require('../../dist/services/payrollAuthorization');
const { runMigrations } = require('../../dist/scripts/runMigrations');

const host = process.env.PAYROLL_AUTH_TEST_PGHOST;
const port = Number(process.env.PAYROLL_AUTH_TEST_PGPORT);
const database = process.env.PAYROLL_AUTH_TEST_PGDATABASE;
const user = process.env.PAYROLL_AUTH_TEST_PGUSER;
const safeDatabaseConfigured =
  ['127.0.0.1', '::1', 'localhost'].includes(host) &&
  Number.isInteger(port) &&
  /^workflex_payroll_authorization_test(?:_[a-z0-9_]+)?$/.test(database || '') &&
  Boolean(user) &&
  process.env.NODE_ENV !== 'production' &&
  process.env.PAYROLL_TEST_ALLOW_SCHEMA_RESET === 'YES';

test('PostgreSQL payroll authorization migration, isolation, revocation, bootstrap, and audit', {
  skip: !safeDatabaseConfigured,
}, async () => {
  const connectionOptions = {
    type: 'postgres',
    host,
    port,
    database,
    username: user,
    password: process.env.PAYROLL_AUTH_TEST_PGPASSWORD,
    ssl: false,
    retryAttempts: 1,
    retryDelay: 0,
  };
  const baselineConnection = await createConnection({
    ...connectionOptions,
    synchronize: true,
    dropSchema: true,
    entities: ['dist/entity/**/*.js'],
  });
  try {
    await baselineConnection.query('DROP TABLE IF EXISTS "company_payroll_authorization_audit_event" CASCADE');
    await baselineConnection.query('DROP TABLE IF EXISTS "company_payroll_permission_grant" CASCADE');
    await baselineConnection.query('DROP TABLE IF EXISTS "company_payroll_authority_bootstrap" CASCADE');
    await baselineConnection.query(
      'ALTER TABLE "user" ADD CONSTRAINT uq_user_id_company UNIQUE (id, "companyId")'
    );
  } finally {
    await baselineConnection.close();
  }

  const migrationDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'workflex-payroll-auth-migration-'));
  try {
    await fs.copyFile(
      path.resolve(__dirname, '../../migrations/2026-12-31-payroll-authorization-foundation.sql'),
      path.join(migrationDirectory, '2026-12-31-payroll-authorization-foundation.sql'),
    );
    await runMigrations({
      migrationsDirectory: migrationDirectory,
      connectionOptions: {
        host,
        port,
        database,
        username: user,
        password: process.env.PAYROLL_AUTH_TEST_PGPASSWORD,
        ssl: false,
        retryAttempts: 1,
        retryDelay: 0,
      },
    });
  } finally {
    await fs.rm(migrationDirectory, { recursive: true, force: true });
  }

  const connection = await createConnection({
    ...connectionOptions,
    synchronize: false,
    entities: ['dist/entity/**/*.js'],
  });
  try {
    const companyRepo = connection.getRepository(Company);
    const userRepo = connection.getRepository(User);
    let sequence = 0;
    const createCompany = async prefix => companyRepo.save(companyRepo.create({
      name: `${prefix} payroll auth ${Date.now()} ${++sequence}`,
      isActive: true,
      isDeleted: false,
    }));
    const createUser = async (companyId, role, prefix) => userRepo.save(userRepo.create({
      email: `${prefix}-${Date.now()}-${++sequence}@example.test`,
      password: 'integration-test-hash',
      role,
      companyId,
      isActive: true,
    }));
    const company = await createCompany('primary');
    const otherCompany = await createCompany('other');
    const platformAdmin = await createUser(null, 'system_admin', 'platform-admin');
    const nominee = await createUser(company.id, 'hr_manager', 'nominee');
    const ceoWithoutGrant = await createUser(company.id, 'ceo', 'ceo');
    const otherCompanyUser = await createUser(otherCompany.id, 'employee', 'other');
    const grantRepo = connection.getRepository(PayrollPermissionGrant);
    assert.equal(await grantRepo.count({ where: { companyId: company.id } }), 0);

    const staleRoleAdmin = await createUser(null, 'system_admin', 'stale-admin');
    staleRoleAdmin.role = 'ceo';
    await userRepo.save(staleRoleAdmin);
    await assert.rejects(
      bootstrapCompanyPayrollAuthority(
        staleRoleAdmin.id,
        company.id,
        nominee.id,
        'provisioning-ticket-stale-admin',
        'bootstrap-stale-admin',
      ),
      error => error.code === 'PLATFORM_BOOTSTRAP_PERMISSION_REQUIRED',
    );

    const inactiveProvisioningCompany = await createCompany('inactive-provisioning');
    inactiveProvisioningCompany.isActive = false;
    await companyRepo.save(inactiveProvisioningCompany);
    const inactiveProvisioningNominee = await createUser(
      inactiveProvisioningCompany.id,
      'hr_manager',
      'inactive-provisioning-nominee',
    );
    await assert.rejects(
      bootstrapCompanyPayrollAuthority(
        platformAdmin.id,
        inactiveProvisioningCompany.id,
        inactiveProvisioningNominee.id,
        'provisioning-ticket-inactive-company',
        'bootstrap-inactive-company',
      ),
      error => error.code === 'COMPANY_INACTIVE',
    );

    const bootstrap = await bootstrapCompanyPayrollAuthority(
      platformAdmin.id,
      company.id,
      nominee.id,
      'provisioning-ticket-1',
      'bootstrap-key-1',
    );
    assert.equal(bootstrap.created, true);
    assert.deepEqual(
      bootstrap.grants.map(grant => grant.permission).sort(),
      [
        PayrollPermission.MANAGE_PAYROLL_AUTHORIZATION,
        PayrollPermission.MANAGE_PAYROLL_ELIGIBILITY,
        PayrollPermission.MANAGE_PAYROLL_WORKFLOW,
      ].sort(),
    );
    assert.equal(
      await connection.getRepository(CompanyPayrollAuthorityBootstrap).count({ where: { companyId: otherCompany.id } }),
      0,
    );
    const replay = await bootstrapCompanyPayrollAuthority(
      platformAdmin.id,
      company.id,
      nominee.id,
      'provisioning-ticket-1',
      'bootstrap-key-1',
    );
    assert.equal(replay.created, false);
    assert.equal(replay.bootstrap.id, bootstrap.bootstrap.id);

    await assert.rejects(
      connection.transaction(manager =>
        requirePayrollPermission(manager, ceoWithoutGrant.id, company.id, PayrollPermission.PAYROLL_APPROVE)
      ),
      error => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );
    await assert.rejects(
      connection.transaction(manager =>
        requirePayrollPermission(manager, nominee.id, company.id, PayrollPermission.PAYMENT_PROCESS)
      ),
      error => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );

    const target = await createUser(company.id, 'employee', 'target');
    const grantResult = await grantPayrollPermission(
      nominee.id,
      company.id,
      target.id,
      PayrollPermission.VIEW_PAYROLL,
      'Payroll visibility needed',
      'grant-key-1',
    );
    assert.equal(grantResult.created, true);
    await connection.transaction(manager =>
      requirePayrollPermission(manager, target.id, company.id, PayrollPermission.VIEW_PAYROLL)
    );
    await assert.rejects(
      connection.query(
        `INSERT INTO "company_payroll_permission_grant"
          ("companyId", "userId", "permission", "grantedByUserId", "idempotencyKey", "grantReason")
         VALUES ($1, $2, 'VIEW_PAYROLL', $3, $4, 'duplicate active grant test')`,
        [company.id, target.id, nominee.id, 'direct-duplicate-active-grant'],
      ),
      error => error.code === '23505',
    );

    await assert.rejects(
      grantPayrollPermission(
        nominee.id,
        company.id,
        otherCompanyUser.id,
        PayrollPermission.VIEW_PAYROLL,
        'Cross-company attempt',
        'grant-key-cross-company',
      ),
      error => error.code === 'COMPANY_MEMBERSHIP_REQUIRED',
    );
    await assert.rejects(
      connection.query(
        `INSERT INTO "company_payroll_permission_grant"
          ("companyId", "userId", "permission", "grantedByUserId", "idempotencyKey", "grantReason")
         VALUES ($1, $2, 'VIEW_PAYROLL', $3, $4, 'direct constraint test')`,
        [company.id, otherCompanyUser.id, platformAdmin.id, 'cross-company-direct-insert'],
      ),
      error => error.code === '23503',
    );

    await revokePayrollPermission(
      nominee.id,
      company.id,
      grantResult.grant.id,
      grantResult.grant.version,
      'Access no longer required',
      'revoke-key-1',
    );
    await assert.rejects(
      connection.transaction(manager =>
        requirePayrollPermission(manager, target.id, company.id, PayrollPermission.VIEW_PAYROLL)
      ),
      error => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );
    const grantReplay = await grantPayrollPermission(
      nominee.id,
      company.id,
      target.id,
      PayrollPermission.VIEW_PAYROLL,
      'Payroll visibility needed',
      'grant-key-1',
    );
    assert.equal(grantReplay.created, false);
    assert.ok(grantReplay.grant.revokedAt);
    await assert.rejects(
      connection.transaction(manager =>
        requirePayrollPermission(manager, target.id, company.id, PayrollPermission.VIEW_PAYROLL)
      ),
      error => error.code === 'PAYROLL_PERMISSION_REQUIRED',
    );

    const versionTarget = await createUser(company.id, 'employee', 'version-target');
    const versionGrant = await grantPayrollPermission(
      nominee.id,
      company.id,
      versionTarget.id,
      PayrollPermission.VIEW_PAYROLL,
      'Version check',
      'grant-key-version',
    );
    await assert.rejects(
      revokePayrollPermission(
        nominee.id,
        company.id,
        versionGrant.grant.id,
        versionGrant.grant.version + 1,
        'Stale version attempt',
        'revoke-key-stale-version',
      ),
      error => error.code === 'STALE_GRANT_VERSION',
    );
    await revokePayrollPermission(
      nominee.id,
      company.id,
      versionGrant.grant.id,
      versionGrant.grant.version,
      'Correct version',
      'revoke-key-correct-version',
    );

    const inactiveTarget = await createUser(company.id, 'employee', 'inactive');
    const inactiveGrant = await grantPayrollPermission(
      nominee.id,
      company.id,
      inactiveTarget.id,
      PayrollPermission.VIEW_PAYROLL,
      'Inactive member check',
      'grant-key-inactive',
    );
    inactiveTarget.isActive = false;
    await userRepo.save(inactiveTarget);
    await assert.rejects(
      connection.transaction(manager =>
        requirePayrollPermission(manager, inactiveTarget.id, company.id, PayrollPermission.VIEW_PAYROLL)
      ),
      error => error.code === 'COMPANY_MEMBERSHIP_REQUIRED',
    );
    assert.ok(inactiveGrant.grant.id);

    const auditRepo = connection.getRepository(PayrollAuthorizationAuditEvent);
    const auditEvent = await auditRepo.findOne({ where: { grantId: grantResult.grant.id } });
    assert.ok(auditEvent);
    await assert.rejects(
      connection.query(
        'UPDATE "company_payroll_authorization_audit_event" SET reason = $1 WHERE id = $2',
        ['tampered', auditEvent.id],
      ),
      /append-only/,
    );
    await assert.rejects(
      connection.query(
        'DELETE FROM "company_payroll_authorization_audit_event" WHERE id = $1',
        [auditEvent.id],
      ),
      /append-only/,
    );
    await assert.rejects(
      connection.query('TRUNCATE "company_payroll_authorization_audit_event"'),
      /append-only/,
    );

    const concurrentCompany = await createCompany('concurrent');
    const concurrentNominee = await createUser(concurrentCompany.id, 'hr_manager', 'concurrent-nominee');
    const concurrentAttempts = await Promise.allSettled([
      bootstrapCompanyPayrollAuthority(
        platformAdmin.id,
        concurrentCompany.id,
        concurrentNominee.id,
        'provisioning-ticket-concurrent-a',
        'bootstrap-concurrent-a',
      ),
      bootstrapCompanyPayrollAuthority(
        platformAdmin.id,
        concurrentCompany.id,
        concurrentNominee.id,
        'provisioning-ticket-concurrent-b',
        'bootstrap-concurrent-b',
      ),
    ]);
    assert.equal(concurrentAttempts.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(concurrentAttempts.filter(result => result.status === 'rejected').length, 1);
    const rejection = concurrentAttempts.find(result => result.status === 'rejected');
    assert.ok(rejection.reason instanceof PayrollAuthorizationError);
    assert.equal(rejection.reason.code, 'BOOTSTRAP_ALREADY_COMPLETED');

    const inactiveCompany = await createCompany('inactive');
    const inactiveCompanyUser = await createUser(inactiveCompany.id, 'employee', 'inactive-company');
    const inactiveCompanyBootstrap = await bootstrapCompanyPayrollAuthority(
      platformAdmin.id,
      inactiveCompany.id,
      inactiveCompanyUser.id,
      'provisioning-ticket-inactive',
      'bootstrap-inactive',
    );
    inactiveCompany.isActive = false;
    await companyRepo.save(inactiveCompany);
    await assert.rejects(
      connection.transaction(manager =>
        requirePayrollPermission(
          manager,
          inactiveCompanyUser.id,
          inactiveCompany.id,
          PayrollPermission.MANAGE_PAYROLL_WORKFLOW,
        )
      ),
      error => error.code === 'COMPANY_INACTIVE',
    );
    assert.equal(inactiveCompanyBootstrap.grants.length, 3);
  } finally {
    await connection.close();
  }
});
