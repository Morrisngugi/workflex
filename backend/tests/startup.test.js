const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createDatabaseConnectionOptions } = require('../dist/index');

test('database schema synchronization is disabled only in production', () => {
  const productionOptions = createDatabaseConnectionOptions({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://test-user:test-password@db.example.test/workflex'
  });
  const developmentOptions = createDatabaseConnectionOptions({
    NODE_ENV: 'development',
    DB_HOST: 'localhost',
    DB_PORT: '5432',
    DB_USERNAME: 'developer',
    DB_PASSWORD: 'local-password',
    DB_NAME: 'workflex_dev'
  });

  assert.equal(productionOptions.synchronize, false);
  assert.equal(developmentOptions.synchronize, true);
});

const startupScript = (databaseFailure) => `
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'local-startup-test-secret';
  process.env.DATABASE_URL = '';
  process.env.DB_HOST = '127.0.0.1';
  process.env.DB_PORT = '5432';
  process.env.DB_USERNAME = 'test-user';
  process.env.DB_PASSWORD = 'test-password';
  process.env.DB_NAME = 'workflex_test';
  process.env.PORT = '0';

  const path = require('node:path');
  const http = require('node:http');
  const typeormPath = require.resolve('typeorm');
  const typeorm = require(typeormPath);
  require.cache[typeormPath].exports = {
    ...typeorm,
    createConnection: async (options) => {
      console.log('[TEST] APPLICATION_DATABASE_INITIALIZATION synchronize=' + options.synchronize);
      ${databaseFailure ? "throw Object.assign(new Error('database initialization sentinel'), { code: 'ECONNREFUSED' });" : 'return {};'}
    }
  };
  const migrationModule = require(${JSON.stringify(path.resolve(__dirname, '../dist/scripts/runMigrations.js'))});
  migrationModule.runMigrations = async () => {
    console.log('[TEST] MIGRATIONS_COMPLETED');
  };

  const moduleDirectory = ${JSON.stringify(path.resolve(__dirname, '../dist/services'))};
  const stubs = {
    'seedAdmin.js': ['seedDefaultAdmin'],
    'seedHolidays.js': ['seedDefaultHolidays'],
    'seedDeductions.js': ['seedDefaultPayrollDeductions'],
    'seedMissingPayrollDeductions.js': ['seedMissingPayrollDeductions'],
    'seedDepartments.js': ['seedMissingDepartments'],
    'seedLeavePolicies.js': ['seedMissingLeavePolicies'],
    'seedShiftCategories.js': ['seedMissingShiftCategories'],
    'emailService.js': ['initializeEmailService'],
    'attendanceNotificationService.js': ['startAttendanceScheduler']
  };
  for (const [file, names] of Object.entries(stubs)) {
    const exports = require(path.join(moduleDirectory, file));
    for (const name of names) exports[name] = async () => {};
  }

  const listen = http.Server.prototype.listen;
  http.Server.prototype.listen = function (...args) {
    if (${databaseFailure}) {
      process.stdout.write('[TEST] HTTP_LISTENER_ATTEMPTED\\\\n');
      return this;
    }

    const callbackIndex = args.findIndex((argument) => typeof argument === 'function');
    const server = this;
    if (callbackIndex !== -1) {
      const callback = args[callbackIndex];
      args[callbackIndex] = (...callbackArgs) => {
        callback.apply(server, callbackArgs);
        process.stdout.write('[TEST] HTTP_LISTENER_STARTED\\\\n', () => {
          server.close(() => process.exit(0));
        });
      };
    }
    return listen.apply(server, args);
  };

  require(${JSON.stringify(path.resolve(__dirname, '../dist/startup.js'))});
`;

test('production startup runs migrations before database initialization and starts HTTP normally', () => {
  const result = spawnSync(process.execPath, ['-e', startupScript(false)], {
    encoding: 'utf8',
    timeout: 10000
  });
  const output = `${result.stdout}\n${result.stderr}`;

  assert.equal(result.error, undefined, result.error && result.error.message);
  assert.equal(result.status, 0, output);
  assert.ok(output.indexOf('[TEST] MIGRATIONS_COMPLETED') < output.indexOf('[TEST] APPLICATION_DATABASE_INITIALIZATION'));
  assert.match(output, /\[TEST\] APPLICATION_DATABASE_INITIALIZATION synchronize=false/);
  assert.match(output, /\[TEST\] HTTP_LISTENER_STARTED/);
});

test('database initialization failure is logged and exits without starting HTTP', () => {
  const result = spawnSync(process.execPath, ['-e', startupScript(true)], {
    encoding: 'utf8',
    timeout: 10000
  });
  const output = `${result.stdout}\n${result.stderr}`;

  assert.equal(result.error, undefined, result.error && result.error.message);
  assert.equal(result.status, 1, output);
  assert.match(output, /database initialization sentinel/);
  assert.match(output, /ECONNREFUSED/);
  assert.doesNotMatch(output, /HTTP_LISTENER_ATTEMPTED/);
  assert.doesNotMatch(output, /HTTP_LISTENER_STARTED/);
});
