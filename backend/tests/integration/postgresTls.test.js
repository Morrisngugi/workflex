const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const test = require('node:test');
const { createConnection } = require('typeorm');
const { getTypeOrmPostgresOptions } = require('../../dist/config/postgres');
const { runMigrations } = require('../../dist/scripts/runMigrations');
const { createCa } = require('../helpers/postgresTlsCertificates');

const backendRoot = path.join(__dirname, '../..');
const tlsTestUrl = process.env.POSTGRES_TLS_TEST_URL;
const caPath = process.env.DATABASE_SSL_CA_PATH;

function assertDisposableLoopbackUrl(value) {
  const url = new URL(value);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
  assert.match(decodeURIComponent(url.pathname.replace(/^\/+/, '')), /_test$/i);
  return url;
}

function connectionOptions(env, name) {
  return getTypeOrmPostgresOptions({
    name,
    synchronize: false,
    logging: false,
    entities: [path.join(backendRoot, 'dist/entity/**/*.js')],
    migrations: [],
    subscribers: []
  }, env);
}

function runNodeScript(scriptPath, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath], {
      cwd: backendRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ child, code, signal, stdout, stderr }));
  });
}

async function getAvailablePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
  return port;
}

async function waitForApi(child, port) {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (child.exitCode !== null) {
      throw new Error('API process exited before becoming ready');
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`);
      if (response.ok) return await response.json();
    } catch {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  throw new Error('API process did not become ready in time');
}

async function stopChild(child) {
  if (child.exitCode !== null) return;
  child.kill('SIGTERM');
  await new Promise(resolve => child.once('exit', resolve));
}

test('API, migration runner, and provisioning CLI use verified PostgreSQL TLS', {
  skip: tlsTestUrl && caPath
    ? false
    : 'Set POSTGRES_TLS_TEST_URL and DATABASE_SSL_CA_PATH to a disposable TLS PostgreSQL database.'
}, async () => {
  const testUrl = assertDisposableLoopbackUrl(tlsTestUrl);
  assert.ok(fs.existsSync(caPath), 'configured test CA file must exist');
  const dataSource = require('../../dist/data-source').default;
  assert.equal(dataSource.options.synchronize, false);
  assert.equal(dataSource.options.ssl.rejectUnauthorized, true);
  assert.deepEqual(dataSource.options.ssl.ca, fs.readFileSync(caPath, 'utf8').match(
    /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g
  ));
  const commonEnv = {
    ...process.env,
    NODE_ENV: 'production',
    DATABASE_URL: tlsTestUrl,
    DATABASE_SSL_MODE: 'verify-full',
    DATABASE_SSL_CA_PATH: caPath,
    SYSTEM_ADMIN_EMAIL: 'tls.admin@example.test',
    SYSTEM_ADMIN_NAME: 'TLS Integration Administrator',
    SYSTEM_ADMIN_PASSWORD: 'Disposable-TLS-Test-Password-9!'
  };
  delete commonEnv.DB_HOST;
  delete commonEnv.DB_PORT;
  delete commonEnv.DB_USERNAME;
  delete commonEnv.DB_PASSWORD;
  delete commonEnv.DB_NAME;

  const resetConnection = await createConnection(connectionOptions(commonEnv, `tls-reset-${process.pid}`));
  try {
    const publicObjects = await resetConnection.query(`
      SELECT count(*)::int AS count
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
    `);
    assert.equal(publicObjects[0].count, 0, 'TLS test database must be empty before migrations');
  } finally {
    await resetConnection.close();
  }

  await runMigrations({ migrationsDirectory: path.join(backendRoot, 'migrations') });

  const provisioning = await runNodeScript(
    path.join(backendRoot, 'dist/scripts/provisionSystemAdmin.js'),
    commonEnv
  );
  assert.equal(provisioning.code, 0, provisioning.stderr);
  assert.match(provisioning.stdout, /Initial system administrator provisioned/);

  const validConnection = await createConnection(connectionOptions(commonEnv, `tls-valid-${process.pid}`));
  const schemaSnapshot = await validConnection.query(`
    SELECT count(*)::int AS count FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
  `);
  await validConnection.close();

  const untrustedCa = createCa('Untrusted PostgreSQL integration CA');
  const untrustedEnv = { ...commonEnv, DATABASE_SSL_CA_PEM: untrustedCa.pem };
  delete untrustedEnv.DATABASE_SSL_CA_PATH;
  await assert.rejects(
    createConnection(connectionOptions(untrustedEnv, `tls-untrusted-${process.pid}`)),
    /certificate|issuer|authority|self-signed|verify/i
  );

  const wrongHostnameUrl = new URL(tlsTestUrl);
  wrongHostnameUrl.hostname = testUrl.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  const wrongHostnameEnv = { ...commonEnv, DATABASE_URL: wrongHostnameUrl.toString() };
  await assert.rejects(
    createConnection(connectionOptions(wrongHostnameEnv, `tls-hostname-${process.pid}`)),
    /hostname|altname|certificate/i
  );

  const schemaAfterTlsFailures = await createConnection(connectionOptions(commonEnv, `tls-after-failure-${process.pid}`));
  const unchangedSchema = await schemaAfterTlsFailures.query(`
    SELECT count(*)::int AS count FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
  `);
  assert.deepEqual(unchangedSchema, schemaSnapshot);
  await schemaAfterTlsFailures.close();

  const port = await getAvailablePort();
  const api = spawn(process.execPath, [path.join(backendRoot, 'dist/startup.js')], {
    cwd: backendRoot,
    env: { ...commonEnv, PORT: String(port), JWT_SECRET: 'disposable-tls-api-startup-test-secret-0123456789' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let apiOutput = '';
  api.stdout.setEncoding('utf8').on('data', chunk => { apiOutput += chunk; });
  api.stderr.setEncoding('utf8').on('data', chunk => { apiOutput += chunk; });
  try {
    const response = await waitForApi(api, port);
    assert.equal(response.status, 'running');
    assert.ok(apiOutput.includes('[STARTUP] Migrations completed successfully'));
  } finally {
    await stopChild(api);
  }

  const unavailableUrl = new URL(tlsTestUrl);
  unavailableUrl.port = '1';
  const unavailable = await runNodeScript(
    path.join(backendRoot, 'dist/scripts/runMigrations.js'),
    { ...commonEnv, DATABASE_URL: unavailableUrl.toString() }
  );
  assert.equal(unavailable.code, 1);
});
