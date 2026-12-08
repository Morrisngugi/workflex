const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const bcrypt = require('bcrypt');
const { Company } = require('../../dist/entity/Company');
const { provisionSystemAdmin } = require('../../dist/services/seedAdmin');
const authRouter = require('../../dist/routes/auth').default;
const hrRouter = require('../../dist/routes/hr').default;
const { canAssignUserRole } = require('../../dist/middleware/permissions');

const credentials = {
  email: 'Initial.Admin@example.com',
  name: 'Initial Administrator',
  password: 'SecureInitialPassphrase9!'
};

class AdvisoryLock {
  constructor() {
    this.tail = Promise.resolve();
  }

  async acquire() {
    const previous = this.tail;
    let release;
    this.tail = new Promise((resolve) => {
      release = resolve;
    });
    await previous;
    return release;
  }
}

class MemoryConnection {
  constructor(users = [], options = {}) {
    this.users = users;
    this.companies = options.companies || [];
    this.failSave = options.failSave || false;
    this.lock = new AdvisoryLock();
    this.manager = {
      transaction: async (operation) => {
        let stagedUsers;
        let releaseLock;
        const repository = {
          findOne: async ({ where }) => {
            if (where.role) {
              return stagedUsers.find((user) => user.role === where.role) || null;
            }
            if (where.email) {
              const email = where.email._value;
              return stagedUsers.find((user) => user.email.toLowerCase() === email.toLowerCase()) || null;
            }
            return null;
          },
          count: async () => stagedUsers.length,
          create: (user) => ({ ...user }),
          save: async (user) => {
            if (this.failSave) {
              throw new Error('simulated database failure');
            }
            stagedUsers.push(user);
            return user;
          }
        };
        const manager = {
          query: async (sql, parameters) => {
            assert.equal(sql, 'SELECT pg_advisory_xact_lock($1, $2)');
            assert.deepEqual(parameters, [1463897172, 1]);
            releaseLock = await this.lock.acquire();
            stagedUsers = this.users.slice();
          },
          getRepository: (entity) => entity === Company
            ? { count: async () => this.companies.length }
            : repository
        };

        try {
          const result = await operation(manager);
          this.users = stagedUsers;
          return result;
        } finally {
          if (releaseLock) {
            releaseLock();
          }
        }
      }
    };
  }
}

test('provisions an administrator when none exists', async () => {
  const connection = new MemoryConnection();
  const result = await provisionSystemAdmin(connection, credentials);

  assert.deepEqual(result, { status: 'created' });
  assert.equal(connection.users.length, 1);
  assert.equal(connection.users[0].role, 'system_admin');
  assert.equal(connection.users[0].isActive, true);
});

test('refuses provisioning when an administrator already exists, including an inactive one', async () => {
  const existingAdmin = {
    id: 8,
    email: 'existing@example.com',
    name: 'Existing Administrator',
    password: 'existing-hash',
    role: 'system_admin',
    isActive: false
  };
  const connection = new MemoryConnection([existingAdmin]);

  const result = await provisionSystemAdmin(connection, credentials);

  assert.deepEqual(result, { status: 'administrator_exists' });
  assert.deepEqual(connection.users, [existingAdmin]);
});

test('does not alter existing administrator credentials or details', async () => {
  const existingAdmin = {
    id: 8,
    email: 'existing@example.com',
    name: 'Existing Administrator',
    password: 'existing-hash',
    role: 'system_admin',
    isActive: true,
    requirePasswordChange: true
  };
  const before = structuredClone(existingAdmin);
  const connection = new MemoryConnection([existingAdmin]);

  await provisionSystemAdmin(connection, credentials);

  assert.deepEqual(connection.users[0], before);
});

test('repeated provisioning does not create duplicates', async () => {
  const connection = new MemoryConnection();

  assert.deepEqual(await provisionSystemAdmin(connection, credentials), { status: 'created' });
  assert.deepEqual(await provisionSystemAdmin(connection, credentials), { status: 'administrator_exists' });
  assert.equal(connection.users.length, 1);
});

test('concurrent attempts cannot create duplicate administrators', async () => {
  const connection = new MemoryConnection();

  const results = await Promise.all([
    provisionSystemAdmin(connection, credentials),
    provisionSystemAdmin(connection, { ...credentials, password: 'OtherSecurePassphrase8!' })
  ]);

  assert.equal(results.filter((result) => result.status === 'created').length, 1);
  assert.equal(results.filter((result) => result.status === 'administrator_exists').length, 1);
  assert.equal(connection.users.length, 1);
});

test('rejects invalid provisioning credentials without including them in errors', async () => {
  const invalidCredentials = [
    { ...credentials, email: 'not-an-email' },
    { ...credentials, name: '   ' },
    { ...credentials, password: 'A'.repeat(13) },
    { ...credentials, password: 'x'.repeat(73) }
  ];

  for (const invalid of invalidCredentials) {
    await assert.rejects(
      provisionSystemAdmin(new MemoryConnection(), invalid),
      (error) => {
        assert.equal(error.message, 'Invalid system administrator provisioning credentials');
        assert.equal(error.message.includes(invalid.password), false);
        return true;
      }
    );
  }
});

test('stores only a bcrypt hash of the supplied password', async () => {
  const connection = new MemoryConnection();
  await provisionSystemAdmin(connection, credentials);

  const storedPassword = connection.users[0].password;
  assert.notEqual(storedPassword, credentials.password);
  assert.equal(await bcrypt.compare(credentials.password, storedPassword), true);
});

test('rolls back the account when persistence fails', async () => {
  const connection = new MemoryConnection([], { failSave: true });

  await assert.rejects(
    provisionSystemAdmin(connection, credentials),
    (error) => {
      assert.equal(error.message, 'System administrator provisioning failed');
      assert.equal(error.message.includes(credentials.password), false);
      return true;
    }
  );
  assert.deepEqual(connection.users, []);
});

test('does not log credentials or include them in the provisioning result', async () => {
  const output = [];
  const originalLog = console.log;
  const originalError = console.error;
  const originalWarn = console.warn;
  console.log = (...args) => output.push(args.join(' '));
  console.error = (...args) => output.push(args.join(' '));
  console.warn = (...args) => output.push(args.join(' '));

  try {
    const result = await provisionSystemAdmin(new MemoryConnection(), credentials);
    assert.deepEqual(result, { status: 'created' });
  } finally {
    console.log = originalLog;
    console.error = originalError;
    console.warn = originalWarn;
  }

  assert.equal(output.length, 0);
  assert.equal(JSON.stringify(output).includes(credentials.password), false);
});

test('refuses to reuse an email address belonging to another account', async () => {
  const existingUser = {
    id: 11,
    email: credentials.email.toLowerCase(),
    name: 'Existing User',
    password: 'existing-hash',
    role: 'employee',
    isActive: true
  };
  const connection = new MemoryConnection([existingUser]);

  const result = await provisionSystemAdmin(connection, credentials);

  assert.deepEqual(result, { status: 'email_in_use' });
  assert.deepEqual(connection.users, [existingUser]);
});

test('refuses provisioning when organizations or unrelated accounts already exist', async () => {
  const existingUser = {
    id: 11,
    email: 'employee@example.com',
    name: 'Existing User',
    password: 'existing-hash',
    role: 'employee',
    isActive: true
  };
  const existingCompany = { id: 3, name: 'Existing organization' };

  assert.deepEqual(
    await provisionSystemAdmin(new MemoryConnection([existingUser]), credentials),
    { status: 'database_not_pristine' }
  );
  assert.deepEqual(
    await provisionSystemAdmin(new MemoryConnection([], { companies: [existingCompany] }), credentials),
    { status: 'database_not_pristine' }
  );
});

test('public registration cannot create accounts or assign privileged roles', async () => {
  const registerRoute = authRouter.stack.find((layer) => layer.route && layer.route.path === '/register').route;
  for (const role of ['system_admin', 'ceo', 'employee']) {
    const response = {
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      }
    };

    await registerRoute.stack[0].handle({ body: { role } }, response);

    assert.equal(response.statusCode, 403);
    assert.match(response.body.message, /Public registration is disabled/);
  }
});

test('role assignment policy excludes system administrators and restricts HR role elevation', () => {
  assert.equal(canAssignUserRole('ceo', 'system_admin'), false);
  assert.equal(canAssignUserRole('hr_manager', 'system_admin'), false);
  assert.equal(canAssignUserRole('hr_officer', 'system_admin'), false);
  assert.equal(canAssignUserRole('hr_manager', 'employee'), true);
  assert.equal(canAssignUserRole('hr_manager', 'ceo'), false);
  assert.equal(canAssignUserRole('hr_officer', 'employee'), true);
  assert.equal(canAssignUserRole('hr_officer', 'hr_manager'), false);
  assert.equal(canAssignUserRole('ceo', 'cfo'), true);
  assert.equal(canAssignUserRole('ceo', 'unknown'), false);
});

test('HR employee creation and updates refuse system_admin role assignment', async () => {
  const typeorm = require('typeorm');
  const connectionManager = typeorm.getConnectionManager();
  const originalGetConnection = connectionManager.get;
  const actor = { id: 1, role: 'hr_manager', companyId: 7 };
  const target = { id: 2, role: 'employee', companyId: 7 };
  connectionManager.get = () => ({
    getRepository: () => ({
      findOne: async ({ where }) => where.id === actor.id ? actor : target
    })
  });

  const invokeHandler = async (routePath, method, request) => {
    const route = hrRouter.stack.find((layer) => layer.route && layer.route.path === routePath && layer.route.methods[method]).route;
    const response = {
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      }
    };
    const handler = route.stack[route.stack.length - 1].handle;
    await handler(request, response);
    return response;
  };

  try {
    const createResponse = await invokeHandler('/employees', 'post', {
      user: { id: actor.id },
      body: { role: 'system_admin' }
    });
    const updateResponse = await invokeHandler('/employees/:id', 'put', {
      user: { id: actor.id },
      params: { id: String(target.id) },
      body: { role: 'system_admin' }
    });

    assert.equal(createResponse.statusCode, 403);
    assert.equal(updateResponse.statusCode, 403);
  } finally {
    connectionManager.get = originalGetConnection;
  }
});

test('provisioning command output never includes credentials', () => {
  const commandCredentials = {
    email: 'private.initial.admin@example.com',
    name: 'Private Initial Administrator',
    password: 'PrivateInitialPassword9!'
  };
  const result = spawnSync(process.execPath, [path.join(__dirname, '../../dist/scripts/provisionSystemAdmin.js')], {
    cwd: path.resolve(__dirname, '../..'),
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: 'not-a-valid-database-url',
      SYSTEM_ADMIN_EMAIL: commandCredentials.email,
      SYSTEM_ADMIN_NAME: commandCredentials.name,
      SYSTEM_ADMIN_PASSWORD: commandCredentials.password
    }
  });
  const output = `${result.stdout || ''}${result.stderr || ''}`;

  assert.equal(result.status, 1);
  assert.match(output, /No credentials were printed/);
  for (const credential of Object.values(commandCredentials)) {
    assert.equal(output.includes(credential), false);
  }
});
