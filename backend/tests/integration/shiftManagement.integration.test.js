const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { createConnection, getRepository } = require('typeorm');
const { PayrollCalculationService } = require('../../dist/services/PayrollCalculationService');

const host = process.env.SHIFT_TEST_PGHOST;
const port = Number(process.env.SHIFT_TEST_PGPORT);
const database = process.env.SHIFT_TEST_PGDATABASE;
const user = process.env.SHIFT_TEST_PGUSER;
const allowDropSchema = process.env.SHIFT_TEST_ALLOW_DROP_SCHEMA === 'YES';
const jwtSecret = 'local-shift-integration-test-secret';

if (!['127.0.0.1', '::1', 'localhost'].includes(host) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !/^workflex_shift_verify_api_[a-z0-9_]+$/.test(database || '') ||
    !user ||
    !allowDropSchema) {
  throw new Error(
    'Refusing destructive integration setup. Require loopback SHIFT_TEST_PGHOST, valid SHIFT_TEST_PGPORT, explicit SHIFT_TEST_PGUSER, disposable SHIFT_TEST_PGDATABASE beginning with workflex_shift_verify_api_, and SHIFT_TEST_ALLOW_DROP_SCHEMA=YES.'
  );
}

process.env.JWT_SECRET = jwtSecret;

const localDate = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

const currentEATMinutes = () => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return Number(values.hour) * 60 + Number(values.minute);
};

const timeOfDay = minutes => {
  const normalized = (minutes + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
};

const sessionIdFor = person =>
  `00000000-0000-4000-8000-${String(person.id).padStart(12, '0')}`;

const makeToken = person => jwt.sign(
  {
    id: person.id,
    companyId: person.companyId,
    sid: sessionIdFor(person),
    type: 'access'
  },
  jwtSecret,
  { expiresIn: '10m' }
);

const makeRequest = async (baseUrl, method, url, token, body) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  const parsedBody = text && response.headers.get('content-type')?.includes('application/json')
    ? JSON.parse(text)
    : text || null;
  return { status: response.status, body: parsedBody };
};

const makeRawRequest = async (baseUrl, method, url, token, body) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${url}`, { method, headers, body });
  const text = await response.text();
  const parsedBody = text && response.headers.get('content-type')?.includes('application/json')
    ? JSON.parse(text)
    : text || null;
  return { status: response.status, body: parsedBody };
};

test('shift API enforces authorization and tenant scope and preserves attendance snapshots', async t => {
  const connection = await createConnection({
    type: 'postgres',
    host,
    port,
    database,
    username: user,
    password: process.env.SHIFT_TEST_PGPASSWORD,
    ssl: false,
    synchronize: true,
    dropSchema: true,
    logging: false,
    entities: [path.resolve(__dirname, '../../dist/entity/**/*.js')]
  });
  let server;

  try {
    const migration = await require('node:fs/promises').readFile(
      path.join(__dirname, '../../migrations/2026-12-10-add-configurable-shift-attendance.sql'),
      'utf8'
    );
    await connection.query(migration);

    const { Company } = require('../../dist/entity/Company');
    const { User } = require('../../dist/entity/User');
    const { UserSession } = require('../../dist/entity/UserSession');
    const { AttendanceRecord } = require('../../dist/entity/AttendanceRecord');
    const { ShiftCategory } = require('../../dist/entity/ShiftCategory');
    const { WorkShift } = require('../../dist/entity/WorkShift');
    const { seedDefaultShiftCategories } = require('../../dist/services/seedShiftCategories');
    const {
      getAttendanceSummary,
      getAbsenteeismTrends
    } = require('../../dist/controllers/reports/hr/hrController');
    const { getCEOOverview } = require('../../dist/controllers/reports/ceo/ceoController');

    const companyRepo = getRepository(Company);
    const companyA = await companyRepo.save(companyRepo.create({
      name: 'Shift Test Company A',
      clockInLocations: [{
        name: 'Test office',
        latitude: 0,
        longitude: 0,
        radiusMeters: 500,
        enabled: true
      }]
    }));
    const companyB = await companyRepo.save(companyRepo.create({
      name: 'Shift Test Company B',
      clockInLocations: [{
        name: 'Test office',
        latitude: 0,
        longitude: 0,
        radiusMeters: 500,
        enabled: true
      }]
    }));
    const reportsCompany = await companyRepo.save(companyRepo.create({ name: 'Shift Reports Test Company' }));

    const userRepo = getRepository(User);
    const saveUser = async (company, role, email) => {
      const person = await userRepo.save(userRepo.create({
        companyId: company.id,
        email,
        name: email,
        password: 'integration-test-hash',
        role,
        isActive: true,
        isTemporaryPassword: false,
        requirePasswordChange: false,
        forcePasswordChange: false
      }));
      await getRepository(UserSession).save({
        id: sessionIdFor(person),
        userId: person.id,
        companyId: person.companyId,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        revokedAt: null
      });
      return person;
    };
    const managerA = await saveUser(companyA, 'hr_manager', 'manager-a@example.test');
    const managerB = await saveUser(companyB, 'hr_manager', 'manager-b@example.test');
    const hrOfficer = await saveUser(companyA, 'hr_officer', 'hr-officer-a@example.test');
    const ceo = await saveUser(companyA, 'ceo', 'ceo-a@example.test');
    const managingDirector = await saveUser(companyA, 'managing_director', 'director-a@example.test');
    const systemAdmin = await saveUser(companyA, 'system_admin', 'system-admin@example.test');
    const reportsManager = await saveUser(reportsCompany, 'hr_manager', 'reports-manager@example.test');
    const reportsCeo = await saveUser(reportsCompany, 'ceo', 'reports-ceo@example.test');
    const reportsEmployee = await saveUser(reportsCompany, 'employee', 'reports-employee@example.test');
    const employeeA = await saveUser(companyA, 'employee', 'employee-a@example.test');
    const employeeB = await saveUser(companyB, 'employee', 'employee-b@example.test');
    const reportEmployee = await saveUser(companyA, 'employee', 'report-employee@example.test');
    const singleSessionEmployee = await saveUser(companyA, 'employee', 'single-session@example.test');
    const legacyWeeklyEmployee = await saveUser(companyA, 'employee', 'legacy-weekly@example.test');
    const payrollBoundaryEmployee = await saveUser(companyA, 'employee', 'payroll-boundary@example.test');
    const invalidCheckoutEmployee = await saveUser(companyA, 'employee', 'invalid-checkout@example.test');
    const tokens = {
      managerA: makeToken(managerA),
      managerB: makeToken(managerB),
      employeeA: makeToken(employeeA),
      invalidCheckoutEmployee: makeToken(invalidCheckoutEmployee),
      hrOfficer: makeToken(hrOfficer),
      ceo: makeToken(ceo),
      managingDirector: makeToken(managingDirector),
      systemAdmin: makeToken(systemAdmin)
    };
    const employeeAttendanceRoles = [
      'employee',
      'hr_manager',
      'hr_officer',
      'ceo',
      'managing_director',
      'cfo',
      'finance_manager',
      'accountant',
      'payroll_officer',
      'department_head'
    ];
    const geofenceRoleUsers = [];
    for (const role of employeeAttendanceRoles) {
      const user = await saveUser(companyA, role, `geofence-${role}@example.test`);
      geofenceRoleUsers.push({ role, user, token: makeToken(user) });
    }

    await seedDefaultShiftCategories(companyA.id);
    await seedDefaultShiftCategories(companyA.id);
    await seedDefaultShiftCategories(companyB.id);
    await seedDefaultShiftCategories(companyB.id);
    const categoryRepo = getRepository(ShiftCategory);
    const shiftRepo = getRepository(WorkShift);
    for (const company of [companyA, companyB]) {
      const categories = await categoryRepo.find({ where: { companyId: company.id } });
      assert.equal(categories.length, 3);
      const seededShifts = await shiftRepo.createQueryBuilder('shift')
        .where('shift.categoryId IN (:...categoryIds)', {
          categoryIds: categories.map(category => category.id)
        })
        .getMany();
      assert.equal(seededShifts.length, 6);
    }

    const customerService = await categoryRepo.findOne({
      where: { companyId: companyA.id, name: 'Customer Service' }
    });
    const defaultDayShift = await shiftRepo.findOne({
      where: { categoryId: customerService.id, name: 'Day' }
    });
    defaultDayShift.startTime = '07:30';
    await shiftRepo.save(defaultDayShift);
    await seedDefaultShiftCategories(companyA.id);
    assert.equal(
      (await shiftRepo.findOne({ where: { id: defaultDayShift.id } })).startTime,
      '07:30'
    );

    const categoryA = await categoryRepo.save(categoryRepo.create({
      companyId: companyA.id,
      name: 'Custom A',
      isActive: true
    }));
    const optionalAttendanceCategory = await categoryRepo.save(categoryRepo.create({
      companyId: companyA.id,
      name: 'Optional attendance',
      isActive: true
    }));
    const scheduledAttendanceShift = await shiftRepo.save(shiftRepo.create({
      categoryId: optionalAttendanceCategory.id,
      name: 'Day',
      startTime: '08:00',
      endTime: '17:00',
      isFlexible: false,
      gracePeriodMinutes: 10,
      isActive: true
    }));
    const categoryB = await categoryRepo.save(categoryRepo.create({
      companyId: companyB.id,
      name: 'Custom B',
      isActive: true
    }));
    const inactiveCategory = await categoryRepo.save(categoryRepo.create({
      companyId: companyA.id,
      name: 'Inactive A',
      isActive: false
    }));
    const flexShift = await shiftRepo.save(shiftRepo.create({
      categoryId: categoryA.id,
      name: 'Flexible general',
      startTime: null,
      endTime: null,
      isFlexible: true,
      gracePeriodMinutes: 0,
      isActive: true
    }));
    const inactiveShift = await shiftRepo.save(shiftRepo.create({
      categoryId: categoryA.id,
      name: 'Inactive shift',
      startTime: '08:00',
      endTime: '17:00',
      isFlexible: false,
      gracePeriodMinutes: 10,
      isActive: false
    }));
    const foreignShift = await shiftRepo.save(shiftRepo.create({
      categoryId: categoryB.id,
      name: 'Company B shift',
      startTime: null,
      endTime: null,
      isFlexible: true,
      gracePeriodMinutes: 0,
      isActive: true
    }));

    const app = express();
    app.use(express.json());
    app.use('/api/shifts', require('../../dist/routes/shiftManagement').default);
    app.use('/api/employee', require('../../dist/routes/employee').default);
    app.use('/api/hr', require('../../dist/routes/hr').default);
    server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    for (const { role, user, token } of geofenceRoleUsers) {
      for (const [operation, endpoint] of [
        ['check-in', '/api/employee/check-in'],
        ['check-out', '/api/employee/check-out']
      ]) {
        const outside = await makeRequest(
          baseUrl, 'POST', endpoint, token, { latitude: 1, longitude: 1 }
        );
        assert.equal(outside.status, 403, `${role} ${operation} must reject outside coordinates`);
        assert.match(outside.body.message, /outside the allowed clock-in location/);

        const missing = await makeRequest(baseUrl, 'POST', endpoint, token, {});
        assert.equal(missing.status, 400, `${role} ${operation} requires coordinates`);

        for (const invalidCoordinates of [
          { latitude: 91, longitude: 0 },
          { latitude: 0, longitude: 181 },
          { latitude: 'NaN', longitude: 0 },
          { latitude: 0, longitude: 'Infinity' }
        ]) {
          const invalid = await makeRequest(
            baseUrl, 'POST', endpoint, token, invalidCoordinates
          );
          assert.equal(invalid.status, 400, `${role} ${operation} rejects invalid coordinates`);
        }
      }

      const insideCheckIn = await makeRequest(
        baseUrl,
        'POST',
        '/api/employee/check-in',
        token,
        { latitude: 0, longitude: 0, employeeId: employeeB.id }
      );
      assert.equal(insideCheckIn.status, 200, `${role} can check in inside an approved location`);
      const activeRecord = await getRepository(AttendanceRecord)
        .createQueryBuilder('attendance')
        .leftJoinAndSelect('attendance.user', 'user')
        .where('attendance.userId = :userId', { userId: user.id })
        .andWhere('attendance.timestamp_out IS NULL')
        .getOne();
      assert.equal(activeRecord.user.id, user.id, `${role} attendance must belong to the authenticated user`);
      assert.equal(
        await getRepository(AttendanceRecord).count({ where: { user: { id: employeeB.id } } }),
        0,
        `${role} cannot write attendance for employeeId in the request body`
      );
      const activeAvailability = await makeRequest(
        baseUrl, 'GET', '/api/employee/check-in/is-allowed', token
      );
      assert.equal(activeAvailability.status, 200);
      assert.equal(activeAvailability.body.hasActiveSession, true);
      assert.ok(activeAvailability.body.activeSession);

      const duplicateCheckIn = await makeRequest(
        baseUrl,
        'POST',
        '/api/employee/check-in',
        token,
        { latitude: 0, longitude: 0 }
      );
      assert.equal(duplicateCheckIn.status, 400, `${role} duplicate check-in must be rejected`);
      assert.match(duplicateCheckIn.body.message, /Already checked in/);

      const outsideCheckOut = await makeRequest(
        baseUrl,
        'POST',
        '/api/employee/check-out',
        token,
        { latitude: 1, longitude: 1 }
      );
      assert.equal(outsideCheckOut.status, 403, `${role} outside check-out must leave the session active`);

      const insideCheckOut = await makeRequest(
        baseUrl,
        'POST',
        '/api/employee/check-out',
        token,
        { latitude: 0, longitude: 0 }
      );
      assert.equal(insideCheckOut.status, 200, `${role} can check out inside an approved location`);
      const completedAvailability = await makeRequest(
        baseUrl, 'GET', '/api/employee/check-in/is-allowed', token
      );
      assert.equal(completedAvailability.status, 200);
      assert.equal(completedAvailability.body.hasActiveSession, false);
      assert.equal(completedAvailability.body.activeSession, null);

      const checkOutWithoutSession = await makeRequest(
        baseUrl,
        'POST',
        '/api/employee/check-out',
        token,
        { latitude: 0, longitude: 0 }
      );
      assert.equal(checkOutWithoutSession.status, 400, `${role} cannot check out without an active session`);
    }

    assert.equal((await makeRequest(
      baseUrl, 'GET', '/api/employee/check-in/is-allowed', tokens.systemAdmin
    )).status, 403);
    for (const endpoint of ['/api/employee/check-in', '/api/employee/check-out']) {
      const adminAttendance = await makeRequest(
        baseUrl, 'POST', endpoint, tokens.systemAdmin, { latitude: 0, longitude: 0 }
      );
      assert.equal(adminAttendance.status, 403);
      assert.match(adminAttendance.body.message, /not available for this account/);
    }

    const forgedTenantToken = jwt.sign(
      { id: employeeA.id, companyId: companyB.id, role: employeeA.role },
      jwtSecret,
      { expiresIn: '10m' }
    );
    for (const endpoint of ['/api/employee/check-in', '/api/employee/check-out']) {
      const crossCompanyAttempt = await makeRequest(
        baseUrl, 'POST', endpoint, forgedTenantToken, { latitude: 0, longitude: 0 }
      );
      assert.equal(crossCompanyAttempt.status, 401, 'attendance must reject a mismatched user/company token');
    }

    const savedLocations = companyA.clockInLocations;
    const invalidLocationUpdates = [
      null,
      [{ name: 'Missing coordinates', radiusMeters: 100, enabled: true }],
      [{ name: 'Invalid latitude', latitude: 91, longitude: 0, radiusMeters: 100, enabled: true }],
      [{ name: 'Invalid longitude', latitude: 0, longitude: 181, radiusMeters: 100, enabled: true }],
      [{ name: 'Invalid radius', latitude: 0, longitude: 0, radiusMeters: 9.99, enabled: true }],
      [{ name: 'Invalid radius', latitude: 0, longitude: 0, radiusMeters: 1000.01, enabled: true }],
      [{ name: 'Invalid enabled', latitude: 0, longitude: 0, radiusMeters: 100, enabled: 'true' }]
    ];
    for (const clockInLocations of invalidLocationUpdates) {
      const invalidUpdate = await makeRequest(
        baseUrl, 'PUT', '/api/hr/company', tokens.managerA, { clockInLocations }
      );
      assert.equal(invalidUpdate.status, 400, 'company API must reject malformed location configuration');
    }

    const updateCompanyLocations = async clockInLocations => {
      const response = await makeRequest(
        baseUrl, 'PUT', '/api/hr/company', tokens.managerA, { clockInLocations }
      );
      assert.equal(response.status, 200, 'valid location configuration must be accepted by the company API');
      companyA.clockInLocations = clockInLocations;
    };
    const geofenceEmployeeToken = geofenceRoleUsers[0].token;
    const assertAttendanceBlockedByConfiguration = async label => {
      for (const endpoint of ['/api/employee/check-in', '/api/employee/check-out']) {
        const response = await makeRequest(
          baseUrl, 'POST', endpoint, geofenceEmployeeToken, { latitude: 0, longitude: 0 }
        );
        assert.equal(response.status, 403, `${label} must block ${endpoint}`);
        assert.match(response.body.message, /No valid active company attendance locations/);
      }
    };

    for (const [label, locations] of [
      ['empty configuration', []],
      ['all disabled locations', [{ name: 'Disabled office', latitude: 0, longitude: 0, radiusMeters: 100, enabled: false }]]
    ]) {
      const response = await makeRequest(
        baseUrl, 'PUT', '/api/hr/company', tokens.managerA, { clockInLocations: locations }
      );
      assert.equal(response.status, 200, `${label} is a permitted saved state`);
      companyA.clockInLocations = locations;
      await companyRepo.save(companyA);
      await assertAttendanceBlockedByConfiguration(label);
    }

    const invalidStoredConfigurations = [
      ['null configuration', null],
      ['invalid latitude', [{ name: 'Bad office', latitude: 91, longitude: 0, radiusMeters: 100, enabled: true }]],
      ['invalid longitude', [{ name: 'Bad office', latitude: 0, longitude: 181, radiusMeters: 100, enabled: true }]],
      ['radius below 10 metres', [{ name: 'Bad office', latitude: 0, longitude: 0, radiusMeters: 9, enabled: true }]],
      ['radius above 1,000 metres', [{ name: 'Bad office', latitude: 0, longitude: 0, radiusMeters: 1001, enabled: true }]],
      ['invalid enabled state', [{ name: 'Bad office', latitude: 0, longitude: 0, radiusMeters: 100, enabled: 'true' }]]
    ];
    for (const [label, locations] of invalidStoredConfigurations) {
      companyA.clockInLocations = locations;
      await companyRepo.save(companyA);
      await assertAttendanceBlockedByConfiguration(label);
    }

    for (const radiusMeters of [10, 1000]) {
      await updateCompanyLocations([{
        name: `Boundary ${radiusMeters}m`,
        latitude: 0,
        longitude: 0,
        radiusMeters,
        enabled: true
      }]);
      const longitudeAtDistance = meters =>
        meters / 6_371_000 * 180 / Math.PI;
      const atBoundary = {
        latitude: 0,
        longitude: longitudeAtDistance(radiusMeters)
      };
      const justOutside = {
        latitude: 0,
        longitude: longitudeAtDistance(radiusMeters + 0.01)
      };
      const outsideCheckIn = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-in', geofenceEmployeeToken, justOutside
      );
      assert.equal(outsideCheckIn.status, 403, `${radiusMeters}m radius rejects points just outside`);
      const boundaryCheckIn = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-in', geofenceEmployeeToken, atBoundary
      );
      assert.equal(boundaryCheckIn.status, 200, `${radiusMeters}m radius includes its boundary`);
      const outsideCheckOut = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-out', geofenceEmployeeToken, justOutside
      );
      assert.equal(outsideCheckOut.status, 403, `${radiusMeters}m radius rejects outside check-out`);
      const boundaryCheckOut = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-out', geofenceEmployeeToken, atBoundary
      );
      assert.equal(boundaryCheckOut.status, 200, `${radiusMeters}m radius includes check-out boundary`);
    }

    await updateCompanyLocations([
      { name: 'First office', latitude: 0, longitude: 0, radiusMeters: 10, enabled: true },
      { name: 'Second office', latitude: 1, longitude: 1, radiusMeters: 10, enabled: true }
    ]);
    const secondLocationCheckIn = await makeRequest(
      baseUrl,
      'POST',
      '/api/employee/check-in',
      geofenceEmployeeToken,
      { latitude: 1, longitude: 1 }
    );
    assert.equal(secondLocationCheckIn.status, 200, 'any configured active location may authorize check-in');
    assert.equal((await makeRequest(
      baseUrl,
      'POST',
      '/api/employee/check-out',
      geofenceEmployeeToken,
      { latitude: 1, longitude: 1 }
    )).status, 200);

    companyA.clockInLocations = [
      { name: 'Valid office', latitude: 0, longitude: 0, radiusMeters: 100, enabled: true },
      { name: 'Invalid office', latitude: 1, longitude: 1, radiusMeters: 9, enabled: true }
    ];
    await companyRepo.save(companyA);
    const validMixedLocation = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-in', geofenceEmployeeToken, { latitude: 0, longitude: 0 }
    );
    assert.equal(validMixedLocation.status, 200, 'one valid active location remains usable beside an invalid entry');
    assert.equal((await makeRequest(
      baseUrl, 'POST', '/api/employee/check-out', geofenceEmployeeToken, { latitude: 0, longitude: 0 }
    )).status, 200);
    const invalidMixedLocation = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-in', geofenceEmployeeToken, { latitude: 1, longitude: 1 }
    );
    assert.equal(invalidMixedLocation.status, 403, 'an invalid entry cannot authorize attendance');

    companyA.clockInLocations = savedLocations;
    await companyRepo.save(companyA);

    for (const endpoint of ['/api/employee/check-in', '/api/employee/check-out']) {
      for (const rawCoordinates of [
        '{"latitude":1e309,"longitude":0}',
        '{"latitude":0,"longitude":1e309}'
      ]) {
        const invalidRawCoordinates = await makeRawRequest(
          baseUrl, 'POST', endpoint, geofenceEmployeeToken, rawCoordinates
        );
        assert.equal(invalidRawCoordinates.status, 400, `${endpoint} rejects non-finite or invalid JSON coordinates`);
      }
    }

    const legacyAttendanceRepo = getRepository(AttendanceRecord);
    const legacyInactiveAvailability = await makeRequest(
      baseUrl, 'GET', '/api/employee/check-in/is-allowed', tokens.managerA
    );
    assert.equal(legacyInactiveAvailability.body.hasActiveSession, false);
    assert.equal(legacyInactiveAvailability.body.activeSession, null);
    const legacyActiveRecord = await legacyAttendanceRepo.save(legacyAttendanceRepo.create({
      user: managerA,
      timestamp_in: new Date('2026-12-11T07:15:00Z'),
      status: 'present'
    }));
    const legacyActiveAvailability = await makeRequest(
      baseUrl, 'GET', '/api/employee/check-in/is-allowed', tokens.managerA
    );
    assert.equal(legacyActiveAvailability.body.hasActiveSession, true);
    assert.equal(legacyActiveAvailability.body.clockOutTime, null);
    assert.equal(legacyActiveAvailability.body.activeSession.shiftCategoryId, null);
    legacyActiveRecord.timestamp_out = new Date('2026-12-11T08:15:00Z');
    await legacyAttendanceRepo.save(legacyActiveRecord);
    const legacyCompletedAvailability = await makeRequest(
      baseUrl, 'GET', '/api/employee/check-in/is-allowed', tokens.managerA
    );
    assert.equal(legacyCompletedAvailability.body.hasActiveSession, false);
    assert.equal(legacyCompletedAvailability.body.activeSession, null);
    await legacyAttendanceRepo.remove(legacyActiveRecord);

    assert.equal((await makeRequest(baseUrl, 'GET', '/api/shifts/categories')).status, 401);
    assert.equal((await makeRequest(
      baseUrl, 'GET', '/api/shifts/categories', tokens.employeeA
    )).status, 403);
    const companyACategories = await makeRequest(
      baseUrl, 'GET', '/api/shifts/categories', tokens.managerA
    );
    assert.equal(companyACategories.status, 200);
    assert.ok(companyACategories.body.categories.some(category => category.id === categoryA.id));
    assert.ok(!companyACategories.body.categories.some(category => category.id === categoryB.id));
    const companyBCategories = await makeRequest(
      baseUrl, 'GET', '/api/shifts/categories', tokens.managerB
    );
    assert.ok(companyBCategories.body.categories.some(category => category.id === categoryB.id));
    assert.ok(!companyBCategories.body.categories.some(category => category.id === categoryA.id));

    assert.equal((await makeRequest(
      baseUrl, 'PATCH', `/api/shifts/categories/${categoryB.id}`, tokens.managerA, { name: 'Attempted cross-tenant edit' }
    )).status, 404);
    assert.equal((await makeRequest(
      baseUrl, 'PATCH', `/api/shifts/shifts/${foreignShift.id}`, tokens.managerA, { name: 'Attempted cross-tenant edit' }
    )).status, 404);
    assert.equal((await makeRequest(
      baseUrl, 'POST', `/api/shifts/categories/${categoryB.id}/shifts`, tokens.managerA, {
        name: 'Attempted cross-tenant create',
        startTime: '08:00',
        endTime: '17:00',
        isFlexible: false,
        gracePeriodMinutes: 10
      }
    )).status, 404);
    assert.equal((await makeRequest(
      baseUrl, 'PUT', `/api/shifts/employees/${employeeB.id}/shift-category`, tokens.managerA, { categoryId: categoryA.id }
    )).status, 404);
    assert.equal((await makeRequest(
      baseUrl, 'PUT', `/api/shifts/employees/${employeeA.id}/shift-category`, tokens.employeeA, { categoryId: categoryA.id }
    )).status, 403);
    assert.equal((await makeRequest(
      baseUrl, 'PUT', `/api/shifts/employees/${employeeA.id}/shift-category`, tokens.managerA, { categoryId: inactiveCategory.id }
    )).status, 400);
    assert.equal((await makeRequest(
      baseUrl, 'PUT', `/api/shifts/employees/${employeeA.id}/shift-category`, tokens.managerA, { categoryId: categoryA.id }
    )).status, 200);
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-11T07:30:00Z') });
    for (const [person, token] of [[hrOfficer, tokens.hrOfficer], [ceo, tokens.ceo]]) {
      assert.equal((await makeRequest(
        baseUrl,
        'PUT',
        `/api/shifts/employees/${person.id}/shift-category`,
        tokens.managerA,
        { categoryId: optionalAttendanceCategory.id }
      )).status, 200);
      const attendanceAvailability = await makeRequest(
        baseUrl,
        'GET',
        '/api/employee/check-in/is-allowed',
        token
      );
      assert.equal(attendanceAvailability.status, 200);
      assert.equal(attendanceAvailability.body.isOptionalAttendance, true);
      assert.equal(attendanceAvailability.body.hasActiveSession, false);
      assert.equal(attendanceAvailability.body.assignedCategory.id, optionalAttendanceCategory.id);
      assert.deepEqual(
        attendanceAvailability.body.availableShifts.map(shift => shift.id),
        [scheduledAttendanceShift.id]
      );
      assert.equal((await makeRequest(
        baseUrl,
        'POST',
        '/api/employee/check-in',
        token,
        { latitude: 0, longitude: 0 }
      )).status, 400);
      const managerCheckIn = await makeRequest(
        baseUrl,
        'POST',
        '/api/employee/check-in',
        token,
        { shiftId: scheduledAttendanceShift.id, latitude: 0, longitude: 0 }
      );
      assert.equal(managerCheckIn.status, 200);
      const managerAttendance = await getRepository(AttendanceRecord).findOne({
        where: { user: { id: person.id } }
      });
      assert.equal(managerAttendance.workShiftId, scheduledAttendanceShift.id);
      const activeAvailability = await makeRequest(
        baseUrl,
        'GET',
        '/api/employee/check-in/is-allowed',
        token
      );
      assert.equal(activeAvailability.body.allowed, false);
      assert.equal(activeAvailability.body.hasActiveSession, true);
      assert.notEqual(activeAvailability.body.clockInTime, scheduledAttendanceShift.startTime);
      assert.equal(
        activeAvailability.body.activeSession.timestampIn,
        managerCheckIn.body.checkInTime
      );
      assert.equal(
        activeAvailability.body.clockInTime,
        managerCheckIn.body.checkInTime.slice(11, 16)
      );
      assert.equal(activeAvailability.body.activeSession.shiftCategoryId, optionalAttendanceCategory.id);
      assert.equal(activeAvailability.body.activeSession.shiftCategoryName, optionalAttendanceCategory.name);
      assert.equal(activeAvailability.body.activeSession.workShiftId, scheduledAttendanceShift.id);
      assert.equal(activeAvailability.body.activeSession.workShiftName, scheduledAttendanceShift.name);
      assert.equal(activeAvailability.body.activeSession.shiftStart, scheduledAttendanceShift.startTime);
      assert.equal(activeAvailability.body.activeSession.shiftEnd, scheduledAttendanceShift.endTime);
      assert.equal(activeAvailability.body.activeSession.shiftIsFlexible, false);
      assert.equal(activeAvailability.body.activeSession.shiftGracePeriodMinutes, 10);
      t.mock.timers.setTime(Date.now() + 60 * 1000);
      assert.equal((await makeRequest(
        baseUrl,
        'POST',
        '/api/employee/check-out',
        token,
        { latitude: 0, longitude: 0 }
      )).status, 200);
      const completedAvailability = await makeRequest(
        baseUrl,
        'GET',
        '/api/employee/check-in/is-allowed',
        token
      );
      assert.equal(completedAvailability.body.hasActiveSession, false);
      assert.equal(completedAvailability.body.activeSession, null);
      const completedAttendance = await getRepository(AttendanceRecord).findOne({
        where: { id: managerAttendance.id }
      });
      assert.ok(completedAttendance.timestamp_out);
    }
    t.mock.timers.reset();

    const inactiveShiftResponse = await makeRequest(
      baseUrl, 'PATCH', `/api/shifts/shifts/${inactiveShift.id}`, tokens.managerA, { isActive: false }
    );
    assert.equal(inactiveShiftResponse.status, 200);
    const allowed = await makeRequest(
      baseUrl, 'GET', '/api/employee/check-in/is-allowed', tokens.employeeA
    );
    assert.equal(allowed.status, 200);
    assert.deepEqual(allowed.body.availableShifts.map(shift => shift.id), [flexShift.id]);

    const manualSelection = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-in', tokens.employeeA, {
        employeeId: employeeB.id,
        shiftStart: '00:00',
        shiftEnd: '23:59',
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(manualSelection.status, 400);
    const foreignSelection = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-in', tokens.employeeA, {
        shiftId: foreignShift.id,
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(foreignSelection.status, 400);
    const inactiveSelection = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-in', tokens.employeeA, {
        shiftId: inactiveShift.id,
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(inactiveSelection.status, 400);
    const missingLocation = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-in', tokens.employeeA, { shiftId: flexShift.id }
    );
    assert.equal(missingLocation.status, 400);

    const flexibleCheckIn = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-in', tokens.employeeA, {
        employeeId: employeeB.id,
        shiftId: flexShift.id,
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(flexibleCheckIn.status, 200);
    const activeRecord = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .leftJoinAndSelect('attendance.user', 'user')
      .where('attendance.userId = :employeeId', { employeeId: employeeA.id })
      .andWhere('attendance.timestamp_out IS NULL')
      .getOne();
    assert.ok(activeRecord);
    assert.equal(activeRecord.user.id, employeeA.id);
    assert.equal(activeRecord.shiftCategoryName, 'Custom A');
    assert.equal(activeRecord.workShiftName, 'Flexible general');
    assert.equal(activeRecord.shiftIsFlexible, true);
    assert.equal(
      require('../../dist/services/shiftAttendance')
        .formatBusinessDate(activeRecord.attendanceBusinessDate),
      localDate()
    );
    assert.equal((await getRepository(AttendanceRecord).count({ where: { user: { id: employeeB.id } } })), 0);

    const duplicateCheckIn = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-in', tokens.employeeA, {
        shiftId: flexShift.id,
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(duplicateCheckIn.status, 409);

    await makeRequest(baseUrl, 'PATCH', `/api/shifts/categories/${categoryA.id}`, tokens.managerA, {
      name: 'Renamed Custom A'
    });
    await makeRequest(baseUrl, 'PATCH', `/api/shifts/shifts/${flexShift.id}`, tokens.managerA, {
      name: 'Renamed flexible',
      startTime: '08:00',
      endTime: '17:00',
      isFlexible: false,
      gracePeriodMinutes: 15
    });

    await new Promise(resolve => setTimeout(resolve, 1100));
    const flexibleCheckOut = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-out', tokens.employeeA, {
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(flexibleCheckOut.status, 200);
    assert.ok(
      flexibleCheckOut.body.hoursWorked > 0,
      `Expected positive flexible-shift hours, received ${JSON.stringify(flexibleCheckOut.body)}`
    );
    assert.equal(flexibleCheckOut.body.earlyDepartureMinutes, null);
    const storedFlexibleRecord = await getRepository(AttendanceRecord).findOne({
      where: { id: activeRecord.id }
    });
    const storedFlexibleTimestamps = await connection.query(`
      SELECT to_char(timestamp_in, 'YYYY-MM-DD"T"HH24:MI:SS') AS timestamp_in,
        to_char(timestamp_out, 'YYYY-MM-DD"T"HH24:MI:SS') AS timestamp_out
      FROM attendance_record
      WHERE id = $1
    `, [activeRecord.id]);
    assert.equal(
      `${storedFlexibleTimestamps[0].timestamp_out}Z`,
      flexibleCheckOut.body.timestamp
    );
    assert.equal(
      flexibleCheckOut.body.hoursWorked,
      (Date.parse(`${storedFlexibleTimestamps[0].timestamp_out}Z`) -
        Date.parse(`${storedFlexibleTimestamps[0].timestamp_in}Z`)) / 3600000
    );

    const invalidIntervalRows = await connection.query(`
      INSERT INTO attendance_record (
        "userId", timestamp_in, timestamp_out, attendance_business_date,
        shift_is_flexible, status
      ) VALUES (
        $1, ($2 || ' 08:00:00')::timestamp, ($2 || ' 07:59:00')::timestamp,
        $2::date, true, 'present'
      )
      RETURNING id
    `, [employeeA.id, localDate()]);
    const invalidIntervalAttendanceId = invalidIntervalRows[0].id;
    const attendanceHistory = await makeRequest(
      baseUrl, 'GET', '/api/employee/attendance/history', tokens.employeeA
    );
    assert.equal(attendanceHistory.status, 200);
    assert.equal(attendanceHistory.body.attendanceRecords[0].date, localDate());
    assert.equal(attendanceHistory.body.attendanceRecords[0].shiftCategory, 'Custom A');
    assert.equal(attendanceHistory.body.attendanceRecords[0].shiftName, 'Flexible general');
    assert.equal(attendanceHistory.body.attendanceRecords[0].isFlexible, true);
    assert.equal(attendanceHistory.body.attendanceRecords[0].lateMinutes, null);
    assert.equal(attendanceHistory.body.attendanceRecords[0].checkIn, flexibleCheckIn.body.checkInTime);
    assert.equal(attendanceHistory.body.attendanceRecords[0].checkOut, flexibleCheckOut.body.timestamp);
    assert.equal(
      attendanceHistory.body.attendanceRecords[0].totalWorkedMinutes,
      Math.floor(flexibleCheckOut.body.hoursWorked * 60)
    );
    assert.deepEqual(attendanceHistory.body.durationIssues, [{
      attendanceId: invalidIntervalAttendanceId,
      reason: 'INVALID_INTERVAL'
    }]);
    const flexibleHrReport = await makeRequest(
      baseUrl,
      'GET',
      `/api/hr/attendance?date=${localDate()}`,
      tokens.managerA
    );
    assert.equal(flexibleHrReport.status, 200);
    const flexibleHrRecord = flexibleHrReport.body.attendance.find(
      record => record.employeeId === employeeA.id
    );
    assert.equal(flexibleHrRecord.lastCheckOut, flexibleCheckOut.body.timestamp);
    assert.equal(
      flexibleHrRecord.totalMinutes,
      Math.floor(flexibleCheckOut.body.hoursWorked * 60)
    );
    assert.deepEqual(flexibleHrReport.body.durationIssues, [{
      employeeId: employeeA.id,
      attendanceId: invalidIntervalAttendanceId,
      reason: 'INVALID_INTERVAL'
    }]);
    const repeatedFlexibleCheckOut = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-out', tokens.employeeA, {
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(repeatedFlexibleCheckOut.status, 400);
    const unchangedFlexibleRecord = await getRepository(AttendanceRecord).findOne({
      where: { id: activeRecord.id }
    });
    assert.equal(
      unchangedFlexibleRecord.timestamp_out.getTime(),
      storedFlexibleRecord.timestamp_out.getTime()
    );

    const invalidCheckoutRows = await connection.query(`
      INSERT INTO attendance_record ("userId", timestamp_in)
      VALUES ($1, '2099-12-31 23:59:00'::timestamp)
      RETURNING id
    `, [invalidCheckoutEmployee.id]);
    const invalidCheckoutRecordId = invalidCheckoutRows[0].id;
    const rejectedInvalidCheckout = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-out', tokens.invalidCheckoutEmployee, {
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(rejectedInvalidCheckout.status, 422);
    const unchangedInvalidCheckout = await getRepository(AttendanceRecord).findOne({
      where: { id: invalidCheckoutRecordId }
    });
    assert.equal(unchangedInvalidCheckout.timestamp_out, null);
    assert.equal(unchangedInvalidCheckout.hoursWorked, null);

    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-11T07:30:00Z') });
    const employeeBToken = makeToken(employeeB);
    const legacyCheckIn = await makeRequest(
      baseUrl,
      'POST',
      '/api/employee/check-in',
      employeeBToken,
      { latitude: 0, longitude: 0 }
    );
    assert.equal(legacyCheckIn.status, 200);
    t.mock.timers.setTime(Date.parse('2026-12-11T07:31:00Z'));
    const legacyCheckOut = await makeRequest(
      baseUrl,
      'POST',
      '/api/employee/check-out',
      employeeBToken,
      { latitude: 0, longitude: 0 }
    );
    assert.equal(legacyCheckOut.status, 200);
    assert.ok(legacyCheckOut.body.hoursWorked > 0);
    assert.ok(legacyCheckOut.body.hoursWorked < 0.1);
    const legacyHistory = await makeRequest(
      baseUrl,
      'GET',
      '/api/employee/attendance/history',
      employeeBToken
    );
    assert.equal(legacyHistory.status, 200);
    assert.equal(legacyHistory.body.attendanceRecords[0].checkIn, legacyCheckIn.body.checkInTime);
    assert.equal(legacyHistory.body.attendanceRecords[0].checkOut, legacyCheckOut.body.timestamp);
    t.mock.timers.reset();

    const scheduleCategory = await categoryRepo.save(categoryRepo.create({
      companyId: companyA.id,
      name: 'Scheduled A',
      isActive: true
    }));
    const nowMinutes = currentEATMinutes();
    const scheduledShift = await shiftRepo.save(shiftRepo.create({
      categoryId: scheduleCategory.id,
      name: 'Scheduled session',
      startTime: timeOfDay(nowMinutes - 20),
      endTime: timeOfDay(nowMinutes + 120),
      isFlexible: false,
      gracePeriodMinutes: 5,
      isActive: true
    }));
    assert.equal((await makeRequest(
      baseUrl, 'PUT', `/api/shifts/employees/${employeeA.id}/shift-category`, tokens.managerA, { categoryId: scheduleCategory.id }
    )).status, 200);
    const scheduledCheckIn = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-in', tokens.employeeA, {
        shiftId: scheduledShift.id,
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(scheduledCheckIn.status, 200);
    assert.ok(
      scheduledCheckIn.body.lateMinutes >= 20 && scheduledCheckIn.body.lateMinutes <= 21,
      `Expected 20-21 scheduled late minutes, received ${scheduledCheckIn.body.lateMinutes}`
    );

    const scheduleSnapshot = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .where('attendance.userId = :employeeId', { employeeId: employeeA.id })
      .andWhere('attendance.timestamp_out IS NULL')
      .getOne();
    const originalStart = scheduleSnapshot.shiftStart;
    const originalEnd = scheduleSnapshot.shiftEnd;
    assert.equal(scheduleSnapshot.shiftCategoryName, 'Scheduled A');
    assert.equal(scheduleSnapshot.workShiftName, 'Scheduled session');
    await makeRequest(baseUrl, 'PATCH', `/api/shifts/shifts/${scheduledShift.id}`, tokens.managerA, {
      name: 'Changed future schedule',
      startTime: '00:00',
      endTime: '00:01',
      isFlexible: false,
      gracePeriodMinutes: 0
    });
    const scheduledCheckOut = await makeRequest(
      baseUrl, 'POST', '/api/employee/check-out', tokens.employeeA, {
        latitude: 0,
        longitude: 0
      }
    );
    assert.equal(scheduledCheckOut.status, 200);
    assert.ok(scheduledCheckOut.body.hoursWorked >= 0);
    assert.ok(scheduledCheckOut.body.earlyDepartureMinutes >= 118);
    const storedScheduledRecord = await getRepository(AttendanceRecord).findOne({
      where: { id: scheduleSnapshot.id }
    });
    assert.equal(storedScheduledRecord.shiftStart, originalStart);
    assert.equal(storedScheduledRecord.shiftEnd, originalEnd);
    assert.equal(storedScheduledRecord.workShiftName, 'Scheduled session');
    assert.equal(storedScheduledRecord.shiftGracePeriodMinutes, 5);
    const assignmentHistory = await makeRequest(
      baseUrl,
      'GET',
      `/api/shifts/employees/${employeeA.id}/shift-category/history`,
      tokens.managerA
    );
    assert.equal(assignmentHistory.status, 200);
    assert.equal(assignmentHistory.body.history[0].previousCategory, 'Renamed Custom A');
    assert.equal(assignmentHistory.body.history[0].newCategory, 'Scheduled A');

    const overnightCategory = await categoryRepo.save(categoryRepo.create({
      companyId: companyA.id,
      name: 'Overnight A',
      isActive: true
    }));
    const overnightShift = await shiftRepo.save(shiftRepo.create({
      categoryId: overnightCategory.id,
      name: 'Overnight session',
      startTime: '17:00',
      endTime: '05:00',
      isFlexible: false,
      gracePeriodMinutes: 10,
      isActive: true
    }));
    assert.equal((await makeRequest(
      baseUrl,
      'PUT',
      `/api/shifts/employees/${employeeA.id}/shift-category`,
      tokens.managerA,
      { categoryId: overnightCategory.id }
    )).status, 200);

    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-11T00:30:00Z') });
    const overnightCheckIn = await makeRequest(
      baseUrl,
      'POST',
      '/api/employee/check-in',
      tokens.employeeA,
      { shiftId: overnightShift.id, latitude: 0, longitude: 0 }
    );
    assert.equal(overnightCheckIn.status, 200);
    assert.equal(overnightCheckIn.body.businessDate, '2026-12-10');
    assert.equal(overnightCheckIn.body.lateMinutes, 630);

    t.mock.timers.setTime(Date.parse('2026-12-11T02:15:00Z'));
    const overnightCheckOut = await makeRequest(
      baseUrl,
      'POST',
      '/api/employee/check-out',
      tokens.employeeA,
      { latitude: 0, longitude: 0 }
    );
    assert.equal(overnightCheckOut.status, 200);
    assert.equal(overnightCheckOut.body.hoursWorked, 1.75);
    assert.equal(overnightCheckOut.body.earlyDepartureMinutes, 0);

    const overnightRecord = await getRepository(AttendanceRecord).findOne({
      where: { user: { id: employeeA.id }, workShiftId: overnightShift.id }
    });
    const storedOvernightTimestamps = await connection.query(`
      SELECT to_char(timestamp_in, 'YYYY-MM-DD"T"HH24:MI:SS') AS timestamp_in,
        to_char(timestamp_out, 'YYYY-MM-DD"T"HH24:MI:SS') AS timestamp_out
      FROM attendance_record
      WHERE id = $1
    `, [overnightRecord.id]);
    assert.equal(
      `${storedOvernightTimestamps[0].timestamp_out}Z`,
      overnightCheckOut.body.timestamp
    );
    assert.equal(
      overnightCheckOut.body.hoursWorked,
      (Date.parse(`${storedOvernightTimestamps[0].timestamp_out}Z`) -
        Date.parse(`${storedOvernightTimestamps[0].timestamp_in}Z`)) / 3600000
    );
    assert.equal(
      require('../../dist/services/shiftAttendance')
        .formatBusinessDate(overnightRecord.attendanceBusinessDate),
      '2026-12-10'
    );
    const historyAfterReassignment = await makeRequest(
      baseUrl,
      'GET',
      '/api/employee/attendance/history',
      tokens.employeeA
    );
    const originalFlexibleAttendance = historyAfterReassignment.body.attendanceRecords
      .find(record => record.shiftName === 'Flexible general');
    assert.equal(originalFlexibleAttendance.shiftCategory, 'Custom A');

    const earlyMorningCategory = await categoryRepo.save(categoryRepo.create({
      companyId: companyA.id,
      name: 'Early Morning A',
      isActive: true
    }));
    const earlyMorningShift = await shiftRepo.save(shiftRepo.create({
      categoryId: earlyMorningCategory.id,
      name: 'Early Morning session',
      startTime: '01:00',
      endTime: '10:00',
      isFlexible: false,
      gracePeriodMinutes: 10,
      isActive: true
    }));
    assert.equal((await makeRequest(
      baseUrl,
      'PUT',
      `/api/shifts/employees/${employeeA.id}/shift-category`,
      tokens.managerA,
      { categoryId: earlyMorningCategory.id }
    )).status, 200);
    t.mock.timers.setTime(Date.parse('2026-12-11T23:00:00Z'));
    const earlyEmployeeToken = makeToken(employeeA);
    const earlyMorningCheckIn = await makeRequest(
      baseUrl,
      'POST',
      '/api/employee/check-in',
      earlyEmployeeToken,
      { shiftId: earlyMorningShift.id, latitude: 0, longitude: 0 }
    );
    assert.equal(earlyMorningCheckIn.status, 200);
    const activeAvailability = await makeRequest(
      baseUrl,
      'GET',
      '/api/employee/check-in/is-allowed',
      earlyEmployeeToken
    );
    assert.equal(activeAvailability.status, 200);
    assert.equal(activeAvailability.body.showClockOutReminder, false);

    const insertAttendanceSession = async ({
      employee,
      checkIn,
      checkOut,
      hoursWorked,
      businessDate,
      shift,
      categoryName,
      shiftName,
      startTime,
      endTime,
      isFlexible
    }) => connection.query(`
      INSERT INTO attendance_record (
        "userId", timestamp_in, timestamp_out, hoursworked,
        attendance_business_date, shift_category_id, work_shift_id,
        shift_category_name, work_shift_name, "shiftStart", "shiftEnd",
        shift_is_flexible, shift_grace_period_minutes, status
      ) VALUES (
        $1, $2::timestamp, $3::timestamp, $4, $5::date, $6, $7,
        $8, $9, $10, $11, $12, 0, 'present'
      )
    `, [
      employee.id,
      checkIn,
      checkOut,
      hoursWorked,
      businessDate,
      categoryName && shift ? shift.categoryId : null,
      shift?.id ?? null,
      categoryName,
      shiftName,
      startTime,
      endTime,
      isFlexible
    ]);

    await insertAttendanceSession({
      employee: reportEmployee,
      checkIn: '2026-12-10 08:00:00',
      checkOut: '2026-12-10 10:00:00',
      hoursWorked: 2,
      businessDate: '2026-12-10',
      shift: flexShift,
      categoryName: 'Custom A snapshot',
      shiftName: 'Flexible snapshot',
      startTime: null,
      endTime: null,
      isFlexible: true
    });
    await insertAttendanceSession({
      employee: reportEmployee,
      checkIn: '2026-12-10 11:00:00',
      checkOut: '2026-12-10 14:30:00',
      hoursWorked: 3.5,
      businessDate: '2026-12-10',
      shift: flexShift,
      categoryName: 'Custom A snapshot',
      shiftName: 'Flexible snapshot',
      startTime: null,
      endTime: null,
      isFlexible: true
    });
    await insertAttendanceSession({
      employee: reportEmployee,
      checkIn: '2026-12-10 15:00:00',
      checkOut: null,
      hoursWorked: null,
      businessDate: '2026-12-10',
      shift: flexShift,
      categoryName: 'Custom A snapshot',
      shiftName: 'Flexible snapshot',
      startTime: null,
      endTime: null,
      isFlexible: true
    });

    await insertAttendanceSession({
      employee: singleSessionEmployee,
      checkIn: '2026-12-10 09:00:00',
      checkOut: '2026-12-10 09:45:00',
      hoursWorked: 0.75,
      businessDate: '2026-12-10',
      shift: flexShift,
      categoryName: 'Custom A snapshot',
      shiftName: 'Flexible snapshot',
      startTime: null,
      endTime: null,
      isFlexible: true
    });
    await insertAttendanceSession({
      employee: singleSessionEmployee,
      checkIn: '2026-12-09 17:00:00',
      checkOut: '2026-12-10 05:00:00',
      hoursWorked: 12,
      businessDate: '2026-12-09',
      shift: overnightShift,
      categoryName: 'Overnight snapshot',
      shiftName: 'Night snapshot',
      startTime: '17:00',
      endTime: '05:00',
      isFlexible: false
    });
    await insertAttendanceSession({
      employee: payrollBoundaryEmployee,
      checkIn: '2026-12-11 02:00:00',
      checkOut: '2026-12-11 05:00:00',
      hoursWorked: 3,
      businessDate: '2026-12-10',
      shift: overnightShift,
      categoryName: 'Overnight snapshot',
      shiftName: 'Night snapshot',
      startTime: '17:00',
      endTime: '05:00',
      isFlexible: false
    });
    await insertAttendanceSession({
      employee: legacyWeeklyEmployee,
      checkIn: '2026-12-10 18:00:00',
      checkOut: '2026-12-11 05:00:00',
      hoursWorked: 11,
      businessDate: null,
      shift: null,
      categoryName: null,
      shiftName: null,
      startTime: null,
      endTime: null,
      isFlexible: null
    });

    const weeklyAttendance = await makeRequest(
      baseUrl,
      'GET',
      '/api/employee/attendance/weekly',
      makeToken(legacyWeeklyEmployee)
    );
    assert.equal(weeklyAttendance.status, 200);
    assert.equal(weeklyAttendance.body.presentDays, 1);

    const payrollBoundarySummary = await PayrollCalculationService.calculateAttendanceSummary(
      payrollBoundaryEmployee.id,
      new Date(2026, 11, 10, 0, 0, 0),
      new Date(2026, 11, 10, 23, 59, 59, 999),
      true
    );
    assert.equal(payrollBoundarySummary.daysPresent, 1);

    const todayBusinessDate = localDate();
    const yesterday = new Date(`${todayBusinessDate}T00:00:00.000Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yesterdayBusinessDate = yesterday.toISOString().slice(0, 10);
    await insertAttendanceSession({
      employee: reportsEmployee,
      checkIn: `${todayBusinessDate} 08:00:00`,
      checkOut: `${todayBusinessDate} 09:00:00`,
      hoursWorked: 1,
      businessDate: todayBusinessDate,
      shift: null,
      categoryName: null,
      shiftName: null,
      startTime: null,
      endTime: null,
      isFlexible: null
    });
    await insertAttendanceSession({
      employee: reportsEmployee,
      checkIn: `${todayBusinessDate} 11:00:00`,
      checkOut: `${todayBusinessDate} 12:00:00`,
      hoursWorked: 1,
      businessDate: todayBusinessDate,
      shift: null,
      categoryName: null,
      shiftName: null,
      startTime: null,
      endTime: null,
      isFlexible: null
    });
    await insertAttendanceSession({
      employee: reportsEmployee,
      checkIn: `${todayBusinessDate} 02:00:00`,
      checkOut: `${todayBusinessDate} 05:00:00`,
      hoursWorked: 3,
      businessDate: yesterdayBusinessDate,
      shift: null,
      categoryName: null,
      shiftName: null,
      startTime: null,
      endTime: null,
      isFlexible: null
    });

    const invokeReport = async (handler, companyId) => {
      const response = {
        statusCode: 200,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(body) {
          this.body = body;
          return this;
        }
      };
      await handler({ user: { companyId }, query: {} }, response);
      return response.body;
    };
    const attendanceSummary = await invokeReport(getAttendanceSummary, reportsCompany.id);
    assert.equal(attendanceSummary.attendanceToday, 1);
    const absenteeismTrends = await invokeReport(getAbsenteeismTrends, reportsCompany.id);
    assert.equal(absenteeismTrends.absenteeismTrends[todayBusinessDate], 1);
    assert.equal(absenteeismTrends.absenteeismTrends[yesterdayBusinessDate], 1);
    const ceoOverview = await invokeReport(getCEOOverview, reportsCompany.id);
    assert.equal(ceoOverview.present, 1);
    assert.equal(ceoOverview.absent, 2);

    const reportHistory = await makeRequest(
      baseUrl,
      'GET',
      '/api/employee/attendance/history',
      makeToken(reportEmployee)
    );
    const multiSessionDay = reportHistory.body.attendanceRecords.find(
      record => record.date === '2026-12-10'
    );
    assert.equal(multiSessionDay.totalWorkedMinutes, 330);
    assert.equal(multiSessionDay.isCurrentlyCheckedIn, true);
    assert.equal(multiSessionDay.currentCheckIn, '2026-12-10T15:00:00Z');
    assert.deepEqual(multiSessionDay.sessions, [
      { checkIn: '2026-12-10T08:00:00Z', checkOut: '2026-12-10T10:00:00Z' },
      { checkIn: '2026-12-10T11:00:00Z', checkOut: '2026-12-10T14:30:00Z' },
      { checkIn: '2026-12-10T15:00:00Z', checkOut: null }
    ]);
    assert.equal(multiSessionDay.shiftCategory, 'Custom A snapshot');
    assert.equal(multiSessionDay.shiftName, 'Flexible snapshot');

    const managerReport = await makeRequest(
      baseUrl,
      'GET',
      '/api/hr/attendance?date=2026-12-10',
      makeToken(managerA)
    );
    assert.equal(managerReport.status, 200);
    const managerMultiSessionDay = managerReport.body.attendance.find(
      record => record.employeeId === reportEmployee.id
    );
    assert.equal(managerMultiSessionDay.totalMinutes, 330);
    assert.equal(managerMultiSessionDay.hoursWorked, 5.5);
    assert.equal(managerMultiSessionDay.status, 'Checked In');
    assert.equal(managerMultiSessionDay.isCurrentlyCheckedIn, true);
    assert.equal(managerMultiSessionDay.currentCheckIn, '2026-12-10T15:00:00Z');

    const singleSessionHistory = await makeRequest(
      baseUrl,
      'GET',
      '/api/employee/attendance/history',
      makeToken(singleSessionEmployee)
    );
    assert.equal(
      singleSessionHistory.body.attendanceRecords.find(record => record.date === '2026-12-10').totalWorkedMinutes,
      45
    );
    const overnightHistory = singleSessionHistory.body.attendanceRecords.find(
      record => record.date === '2026-12-09'
    );
    assert.equal(overnightHistory.totalWorkedMinutes, 720);
    assert.equal(overnightHistory.shiftCategory, 'Overnight snapshot');
    const managerOvernightReport = await makeRequest(
      baseUrl,
      'GET',
      '/api/hr/attendance?date=2026-12-09',
      makeToken(managerA)
    );
    const managerOvernightDay = managerOvernightReport.body.attendance.find(
      record => record.employeeId === singleSessionEmployee.id
    );
    assert.equal(managerOvernightDay.totalMinutes, 720);
    assert.equal(managerOvernightDay.status, 'Checked Out');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await connection.close();
  }
});
