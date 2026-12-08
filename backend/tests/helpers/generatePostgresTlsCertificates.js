const fs = require('node:fs');
const path = require('node:path');
const { createCa, createServerCertificate } = require('./postgresTlsCertificates');

const outputDirectory = process.argv[2];
if (!outputDirectory) {
  throw new Error('Provide an output directory for disposable PostgreSQL TLS certificates');
}

fs.mkdirSync(outputDirectory, { recursive: true });
const ca = createCa('WorkFlex disposable PostgreSQL test CA');
const server = createServerCertificate(
  ca,
  '127.0.0.1',
  [{ type: 'ip', value: '127.0.0.1' }]
);
const untrustedCa = createCa('WorkFlex disposable untrusted test CA');

fs.writeFileSync(path.join(outputDirectory, 'ca.pem'), ca.pem, { mode: 0o644 });
fs.writeFileSync(path.join(outputDirectory, 'server.crt'), server.certPem, { mode: 0o644 });
fs.writeFileSync(path.join(outputDirectory, 'server.key'), server.keyPem, { mode: 0o600 });
fs.writeFileSync(path.join(outputDirectory, 'untrusted-ca.pem'), untrustedCa.pem, { mode: 0o644 });
