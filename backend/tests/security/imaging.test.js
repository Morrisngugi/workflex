const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const test = require('node:test');
const {
  createImageProxyHandler,
  isPublicIpAddress,
  parseCloudinaryImageUrl
} = require('../../dist/routes/imaging');

const cloudinaryUrl = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';
const publicAddress = { address: '8.8.8.8', family: 4 };

async function requestImageProxy(url, overrides = {}) {
  const dependencies = {
    resolveAddresses: async () => [publicAddress],
    fetchImage: async () => ({
      status: 200,
      contentType: 'image/png',
      contentLength: '4',
      data: Buffer.from([137, 80, 78, 71])
    }),
    ...overrides
  };
  const app = express();
  app.get('/proxy', createImageProxyHandler(dependencies));
  const server = http.createServer(app);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    const response = await fetch(
      `http://127.0.0.1:${address.port}/proxy?url=${encodeURIComponent(url)}`
    );
    return {
      status: response.status,
      contentType: response.headers.get('content-type'),
      body: Buffer.from(await response.arrayBuffer())
    };
  } finally {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
}

test('accepts a Cloudinary image URL and returns a bounded raster image', async () => {
  const parsed = parseCloudinaryImageUrl(cloudinaryUrl);
  assert.equal(parsed.hostname, 'res.cloudinary.com');

  let fetchedAddress;
  const response = await requestImageProxy(cloudinaryUrl, {
    fetchImage: async (_url, address) => {
      fetchedAddress = address;
      return {
        status: 200,
        contentType: 'image/png; charset=binary',
        contentLength: '4',
        data: Buffer.from([137, 80, 78, 71])
      };
    }
  });

  assert.equal(response.status, 200);
  assert.equal(response.contentType, 'image/png');
  assert.deepEqual(response.body, Buffer.from([137, 80, 78, 71]));
  assert.equal(fetchedAddress, publicAddress);
});

test('rejects lookalike, non-HTTPS, credentialed, malformed and nonstandard-port URLs', async () => {
  const rejectedUrls = [
    'https://res.cloudinary.com.attacker.example/demo/image/upload/a.jpg',
    'http://res.cloudinary.com/demo/image/upload/a.jpg',
    'https://user:password@res.cloudinary.com/demo/image/upload/a.jpg',
    'https://res.cloudinary.com:8443/demo/image/upload/a.jpg',
    'not a URL',
    'https://127.0.0.1/demo/image/upload/a.jpg',
    'https://localhost/demo/image/upload/a.jpg'
  ];

  for (const url of rejectedUrls) {
    assert.throws(() => parseCloudinaryImageUrl(url));
    const response = await requestImageProxy(url);
    assert.equal(response.status, 400, url);
  }
});

test('rejects DNS answers containing loopback, private, link-local or reserved addresses', async () => {
  const restrictedAddresses = [
    { address: '127.0.0.1', family: 4 },
    { address: '10.1.2.3', family: 4 },
    { address: '169.254.169.254', family: 4 },
    { address: '192.0.2.1', family: 4 },
    { address: '::1', family: 6 },
    { address: '::ffff:8.8.8.8', family: 6 },
    { address: 'fc00::1', family: 6 },
    { address: 'fe80::1', family: 6 },
    { address: '2001:db8::1', family: 6 }
  ];

  for (const address of restrictedAddresses) {
    assert.equal(isPublicIpAddress(address.address, address.family), false);
    let fetchCalled = false;
    const response = await requestImageProxy(cloudinaryUrl, {
      resolveAddresses: async () => [address],
      fetchImage: async () => {
        fetchCalled = true;
        throw new Error('must not fetch restricted address');
      }
    });
    assert.equal(response.status, 400);
    assert.equal(fetchCalled, false);
  }

  assert.equal(isPublicIpAddress(publicAddress.address, publicAddress.family), true);
});

test('rejects redirects instead of following a destination that was not validated', async () => {
  let fetchCount = 0;
  const response = await requestImageProxy(cloudinaryUrl, {
    fetchImage: async () => {
      fetchCount++;
      return {
        status: 302,
        location: 'https://attacker.example/image.jpg',
        contentType: 'text/html',
        contentLength: '0',
        data: Buffer.alloc(0)
      };
    }
  });

  assert.equal(response.status, 502);
  assert.equal(fetchCount, 1);
});

test('rejects non-image and oversized upstream responses', async () => {
  const invalidType = await requestImageProxy(cloudinaryUrl, {
    fetchImage: async () => ({
      status: 200,
      contentType: 'text/html',
      contentLength: '4',
      data: Buffer.from('html')
    })
  });
  assert.equal(invalidType.status, 502);

  const oversized = await requestImageProxy(cloudinaryUrl, {
    fetchImage: async () => ({
      status: 200,
      contentType: 'image/png',
      contentLength: String(5 * 1024 * 1024 + 1),
      data: Buffer.from([1])
    })
  });
  assert.equal(oversized.status, 502);

  const oversizedBody = await requestImageProxy(cloudinaryUrl, {
    fetchImage: async () => ({
      status: 200,
      contentType: 'image/png',
      data: Buffer.alloc(5 * 1024 * 1024 + 1)
    })
  });
  assert.equal(oversizedBody.status, 502);
});

test('maps upstream timeouts to a controlled gateway timeout', async () => {
  const response = await requestImageProxy(cloudinaryUrl, {
    fetchImage: async () => {
      throw Object.assign(new Error('private upstream detail'), { code: 'ETIMEDOUT' });
    }
  });

  assert.equal(response.status, 504);
  assert.doesNotMatch(response.body.toString(), /private upstream detail|res\.cloudinary\.com/);
});
