const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createConnection } = require('typeorm');
const bcrypt = require('bcrypt');
const { provisionSystemAdmin } = require('../../dist/services/seedAdmin');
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

  try {
    firstConnection = await createConnection({
      ...commonOptions,
      name: 'system-admin-provisioning-test-a',
      synchronize: true,
      dropSchema: true
    });
    secondConnection = await createConnection({
      ...commonOptions,
      name: 'system-admin-provisioning-test-b',
      synchronize: false
    });

    const users = firstConnection.getRepository(User);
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
  } finally {
    if (secondConnection && secondConnection.isConnected) {
      await secondConnection.close();
    }
    if (firstConnection && firstConnection.isConnected) {
      await firstConnection.close();
    }
  }
});
