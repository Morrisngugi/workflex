const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createConnection } = require('typeorm');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { runMigrations } = require('../../dist/scripts/runMigrations');
const adminRouter = require('../../dist/routes/admin').default;
const { createCompanyWithInitialLeadership } = require('../../dist/services/companyOnboarding');
const { getJwtSecret, getJwtSignOptions } = require('../../dist/middleware/jwtConfig');
const { provisionSystemAdmin } = require('../../dist/services/seedAdmin');
const { Company } = require('../../dist/entity/Company');
const { User } = require('../../dist/entity/User');

const databaseUrl = process.env.PROVISIONING_TEST_DATABASE_URL;

test('PostgreSQL serializes concurrent provisioning and rolls back failed inserts', {
  skip: databaseUrl ? false : 'Set PROVISIONING_TEST_DATABASE_URL to a disposable local *_test database.'
}, async () => {
  const parsedUrl = new URL(databaseUrl);
  const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ''));
  assert.match(databaseName, /_test$/i, 'integration tests require a database ending in _test');
  assert.ok(
    ['localhost', '127.0.0.1', '[::1]'].includes(parsedUrl.hostname),
    'integration tests connect only to a loopback host'
  );

  const commonOptions = {
    type: 'postgres',
    url: databaseUrl,
    logging: false,
    entities: [path.join(__dirname, '../../dist/entity/**/*.js')]
  };
  let firstConnection;
  let secondConnection;
  let resetConnection;

  try {
    resetConnection = await createConnection({
      type: 'postgres',
      url: databaseUrl,
      synchronize: false,
      logging: false,
      entities: []
    });
    await resetConnection.query('DROP SCHEMA public CASCADE');
    await resetConnection.query('CREATE SCHEMA public');
    await resetConnection.close();

    await runMigrations({
      migrationsDirectory: path.join(__dirname, '../../migrations'),
      connectionOptions: {
        type: 'postgres',
        url: databaseUrl,
        synchronize: false,
        logging: false,
        entities: [path.join(__dirname, '../../dist/entity/**/*.js')],
        migrations: [],
        subscribers: []
      }
    });

    firstConnection = await createConnection({
      ...commonOptions,
      name: 'default',
      synchronize: false
    });
    secondConnection = await createConnection({
      ...commonOptions,
      name: 'system-admin-provisioning-test-b',
      synchronize: false
    });

    const users = firstConnection.getRepository(User);
    assert.equal(await firstConnection.getRepository(Company).count(), 0);
    assert.equal(await users.count(), 0);
    const concurrentCredentials = [
      { email: 'first.admin@example.test', name: 'First Admin', password: 'FirstIntegrationPassword9!' },
      { email: 'second.admin@example.test', name: 'Second Admin', password: 'SecondIntegrationPassword9!' }
    ];
    const concurrentResults = await Promise.all([
      provisionSystemAdmin(firstConnection, concurrentCredentials[0]),
      provisionSystemAdmin(secondConnection, concurrentCredentials[1])
    ]);

    assert.equal(concurrentResults.filter((result) => result.status === 'created').length, 1);
    assert.equal(concurrentResults.filter((result) => result.status === 'administrator_exists').length, 1);
    assert.equal(await users.count({ where: { role: 'system_admin' } }), 1);

    await firstConnection.query(`
      CREATE OR REPLACE FUNCTION fail_system_admin_insert_for_test()
      RETURNS trigger AS $$
      BEGIN
        IF NEW.role = 'system_admin' THEN
          RAISE EXCEPTION 'injected provisioning test failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await firstConnection.query(`
      CREATE TRIGGER fail_system_admin_insert_for_test
      BEFORE INSERT ON "user"
      FOR EACH ROW EXECUTE FUNCTION fail_system_admin_insert_for_test()
    `);

    await users.delete({ role: 'system_admin' });
    await assert.rejects(
      provisionSystemAdmin(firstConnection, {
        email: 'retry.admin@example.test',
        name: 'Retry Admin',
        password: 'RetryIntegrationPassword9!'
      }),
      { message: 'System administrator provisioning failed' }
    );
    assert.equal(await users.count({ where: { role: 'system_admin' } }), 0);

    await firstConnection.query('DROP TRIGGER fail_system_admin_insert_for_test ON "user"');
    await firstConnection.query('DROP FUNCTION fail_system_admin_insert_for_test()');
    const retryResult = await provisionSystemAdmin(secondConnection, {
      email: 'retry.admin@example.test',
      name: 'Retry Admin',
      password: 'RetryIntegrationPassword9!'
    });
    assert.deepEqual(retryResult, { status: 'created' });

    const retryAdmin = await users.findOne({ where: { role: 'system_admin' } });
    assert.equal(await bcrypt.compare('RetryIntegrationPassword9!', retryAdmin.password), true);

    const onboarding = await createCompanyWithInitialLeadership(firstConnection, {
      company: { name: 'Platform-first test organization' },
      initialUsers: {
        ceo: { name: 'Test Chief Executive', email: 'ceo@example.test' },
        managing_director: { name: 'Test Director', email: 'director@example.test' },
        hr_manager: { name: 'Test HR Manager', email: 'hr@example.test' }
      }
    }, async () => true);
    assert.deepEqual(
      onboarding.users.map(user => user.role).sort(),
      ['ceo', 'hr_manager', 'managing_director']
    );
    assert.ok(onboarding.users.every(user => user.role !== 'system_admin'));
    const companyLeaders = await users.find({ where: { companyId: onboarding.company.id } });
    assert.equal(companyLeaders.length, 3);
    assert.ok(companyLeaders.every(user => user.companyId === onboarding.company.id));

    const companyAdministrator = await users.findOne({
      where: { email: 'ceo@example.test' }
    });
    companyAdministrator.isActivated = true;
    await users.save(companyAdministrator);

    const app = express();
    app.use(express.json());
    app.use('/api/admin', adminRouter);
    const server = await new Promise(resolve => {
      const listeningServer = app.listen(0, '127.0.0.1', () => resolve(listeningServer));
    });
    try {
      const token = jwt.sign({
        id: companyAdministrator.id,
        companyId: companyAdministrator.companyId,
        type: 'access'
      }, getJwtSecret(), getJwtSignOptions());
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/companies`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ companyName: 'Unauthorized second organization' })
      });
      assert.equal(response.status, 403);
      assert.equal(await firstConnection.getRepository(Company).count(), 1);
    } finally {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }

    const secondProvisioning = await provisionSystemAdmin(firstConnection, {
      email: 'another.admin@example.test',
      name: 'Second Administrator',
      password: 'SecondIntegrationPassword9!'
    });
    assert.deepEqual(secondProvisioning, { status: 'administrator_exists' });
    assert.equal(await users.count({ where: { role: 'system_admin', isActive: true } }), 1);
  } finally {
    if (secondConnection && secondConnection.isConnected) {
      await secondConnection.close();
    }
    if (firstConnection && firstConnection.isConnected) {
      await firstConnection.close();
    }
    if (resetConnection && resetConnection.isConnected) {
      await resetConnection.close();
    }
  }
});
