const assert = require('node:assert/strict');
const tls = require('node:tls');
const test = require('node:test');
const {
  getNodePostgresOptions,
  getPostgresConnectionConfig,
  getTypeOrmPostgresOptions
} = require('../../dist/config/postgres');
const { createCa, createServerCertificate } = require('../helpers/postgresTlsCertificates');

const trustedCa = createCa('WorkFlex PostgreSQL test CA');
const untrustedCa = createCa('Untrusted WorkFlex test CA');
const validServer = createServerCertificate(
  trustedCa,
  'postgres.test',
  [{ type: 'dns', value: 'postgres.test' }]
);
const expiredServer = createServerCertificate(
  trustedCa,
  'postgres.test',
  [{ type: 'dns', value: 'postgres.test' }],
  {
    notBefore: new Date('2020-01-01T00:00:00Z'),
    notAfter: new Date('2020-01-02T00:00:00Z')
  }
);
const wrongHostnameServer = createServerCertificate(
  trustedCa,
  'other.test',
  [{ type: 'dns', value: 'other.test' }]
);

function productionEnvironment(overrides = {}) {
  return {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://test-user:test-password@postgres.test:5432/workflex_test',
    DATABASE_SSL_MODE: 'verify-full',
    DATABASE_SSL_CA_PEM: trustedCa.pem,
    ...overrides
  };
}

async function startTlsServer(serverCertificate) {
  const server = tls.createServer({
    key: serverCertificate.keyPem,
    cert: serverCertificate.certPem
  }, socket => socket.end());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server;
}

function connectAndVerify(server, caPem, expectedHostname = 'postgres.test') {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host: '127.0.0.1',
      port: server.address().port,
      ca: caPem,
      rejectUnauthorized: true,
      servername: expectedHostname,
      checkServerIdentity: (_serverName, certificate) =>
        tls.checkServerIdentity(expectedHostname, certificate)
    }, () => {
      socket.end();
      resolve();
    });
    socket.once('error', reject);
  });
}

async function withTlsServer(serverCertificate, callback) {
  const server = await startTlsServer(serverCertificate);
  try {
    await callback(server);
  } finally {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
}

test('production PostgreSQL settings require verified TLS and preserve one shared configuration', () => {
  const env = productionEnvironment();
  const apiOptions = getTypeOrmPostgresOptions({ synchronize: false }, env);
  const migrationOptions = getTypeOrmPostgresOptions({ synchronize: false, logging: false }, env);
  const provisioningOptions = getTypeOrmPostgresOptions({ synchronize: false }, env);
  const pgOptions = getNodePostgresOptions(env);
  const ssl = apiOptions.ssl;

  assert.equal(ssl.rejectUnauthorized, true);
  assert.equal(ssl.servername, 'postgres.test');
  assert.equal(ssl.minVersion, 'TLSv1.2');
  assert.deepEqual(ssl.ca, [trustedCa.pem.trim()]);
  assert.equal(typeof ssl.checkServerIdentity, 'function');
  for (const options of [migrationOptions, provisioningOptions, pgOptions]) {
    assert.equal(options.ssl.rejectUnauthorized, true);
    assert.deepEqual(options.ssl.ca, ssl.ca);
    assert.equal(options.ssl.servername, ssl.servername);
    assert.equal(options.ssl.minVersion, ssl.minVersion);
    assert.equal(typeof options.ssl.checkServerIdentity, 'function');
  }
  assert.equal(pgOptions.user, 'test-user');
  assert.equal(apiOptions.synchronize, false);
});

test('production configuration fails closed for missing or unsafe TLS settings', () => {
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({ DATABASE_SSL_CA_PEM: undefined })),
    /requires DATABASE_SSL_CA_PATH or DATABASE_SSL_CA_PEM/
  );
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({ DATABASE_SSL_MODE: 'disable' })),
    /require DATABASE_SSL_MODE=verify-full/
  );
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({ DATABASE_SSL_MODE: 'require' })),
    /must be verify-full/
  );
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({ NODE_TLS_REJECT_UNAUTHORIZED: '0' })),
    /forbidden/
  );
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({ PGSSLMODE: 'disable' })),
    /instead of PGSSLMODE/
  );
});

test('rejects malformed, non-CA, and conflicting CA configuration', () => {
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({ DATABASE_SSL_CA_PEM: 'not a certificate' })),
    /PEM certificates only/
  );
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({
      DATABASE_SSL_CA_PEM: validServer.certPem
    })),
    /invalid or non-CA certificate/
  );
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({
      DATABASE_SSL_CA_PATH: 'missing-ca.pem'
    })),
    /only one of DATABASE_SSL_CA_PATH or DATABASE_SSL_CA_PEM/
  );
});

test('rejects unsupported URL parameters and mixed connection sources', () => {
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({
      DATABASE_URL: 'postgresql://test-user:test-password@postgres.test:5432/workflex_test?sslmode=require'
    })),
    /query parameters are unsupported \(sslmode\)/
  );
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({ DB_HOST: 'other-db' })),
    /Use DATABASE_URL or DB_HOST/
  );
  assert.throws(
    () => getPostgresConnectionConfig(productionEnvironment({
      DATABASE_URL: 'not a PostgreSQL URL'
    })),
    /DATABASE_URL is invalid/
  );
});

test('non-production TLS disable mode and production connection requirements', () => {
  const local = getPostgresConnectionConfig({
    NODE_ENV: 'development',
    DATABASE_SSL_MODE: 'disable'
  });
  assert.equal(local.ssl, false);
  assert.throws(
    () => getPostgresConnectionConfig({
      NODE_ENV: 'production',
      DB_HOST: 'postgres.test',
      DB_PORT: '5432',
      DB_USERNAME: 'test-user',
      DB_PASSWORD: 'test-password',
      DATABASE_SSL_MODE: 'verify-full',
      DATABASE_SSL_CA_PEM: trustedCa.pem
    }),
    /Production PostgreSQL configuration is missing DB_NAME/
  );
});

test('Node TLS accepts a CA-signed certificate with the matching hostname', async () => {
  await withTlsServer(validServer, async server => {
    await connectAndVerify(server, trustedCa.pem);
  });
});

test('Node TLS rejects an untrusted certificate authority', async () => {
  await withTlsServer(validServer, async server => {
    await assert.rejects(connectAndVerify(server, untrustedCa.pem));
  });
});

test('Node TLS rejects expired certificates', async () => {
  await withTlsServer(expiredServer, async server => {
    await assert.rejects(connectAndVerify(server, trustedCa.pem), {
      code: 'CERT_HAS_EXPIRED'
    });
  });
});

test('Node TLS rejects a certificate whose hostname does not match', async () => {
  await withTlsServer(wrongHostnameServer, async server => {
    await assert.rejects(connectAndVerify(server, trustedCa.pem), {
      code: 'ERR_TLS_CERT_ALTNAME_INVALID'
    });
  });
});
