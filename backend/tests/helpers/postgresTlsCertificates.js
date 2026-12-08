const forge = require('node-forge');

function createCertificate(subject, issuer, publicKey, issuerPrivateKey, extensions, validity) {
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = publicKey;
  certificate.serialNumber = forge.util.bytesToHex(forge.random.getBytesSync(16)).replace(/^0+/, '') || '01';
  certificate.validity.notBefore = validity.notBefore;
  certificate.validity.notAfter = validity.notAfter;
  certificate.setSubject([{ name: 'commonName', value: subject }]);
  certificate.setIssuer(issuer);
  certificate.setExtensions(extensions);
  certificate.sign(issuerPrivateKey, forge.md.sha256.create());
  return certificate;
}

function createCa(commonName) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const validity = {
    notBefore: new Date(Date.now() - 60_000),
    notAfter: new Date(Date.now() + 24 * 60 * 60 * 1000)
  };
  const certificate = createCertificate(
    commonName,
    [{ name: 'commonName', value: commonName }],
    keys.publicKey,
    keys.privateKey,
    [
      { name: 'basicConstraints', cA: true },
      { name: 'keyUsage', keyCertSign: true, cRLSign: true, digitalSignature: true }
    ],
    validity
  );
  return {
    certificate,
    privateKey: keys.privateKey,
    pem: forge.pki.certificateToPem(certificate)
  };
}

function createServerCertificate(ca, commonName, subjectAlternativeNames, validityOverrides = {}) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const validity = {
    notBefore: validityOverrides.notBefore || new Date(Date.now() - 60_000),
    notAfter: validityOverrides.notAfter || new Date(Date.now() + 60 * 60 * 1000)
  };
  const certificate = createCertificate(
    commonName,
    ca.certificate.subject.attributes,
    keys.publicKey,
    ca.privateKey,
    [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: subjectAlternativeNames.map(name => name.type === 'ip'
          ? { type: 7, ip: name.value }
          : { type: 2, value: name.value })
      }
    ],
    validity
  );
  return {
    certificate,
    certPem: forge.pki.certificateToPem(certificate),
    keyPem: forge.pki.privateKeyToPem(keys.privateKey)
  };
}

module.exports = { createCa, createServerCertificate };
