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
const user = process.env.SHIFT_TEST_PGUSER || 'postgres';
const jwtSecret = 'local-shift-integration-test-secret';

if (!['127.0.0.1', '::1', 'localhost'].includes(host) ||
    !Number.isInteger(port) ||
    !/^workflex_shift_verify_api_[a-z0-9_]+$/.test(database || '')) {
  throw new Error(
    'Set SHIFT_TEST_PGHOST to loopback, SHIFT_TEST_PGPORT, and a disposable SHIFT_TEST_PGDATABASE beginning with workflex_shift_verify_api_.'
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

const makeToken = person => jwt.sign(
  { id: person.id, companyId: person.companyId, role: person.role },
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
    const saveUser = async (company, role, email) => userRepo.save(userRepo.create({
      companyId: company.id,
      email,
      name: email,
      password: 'integration-test-hash',
      role,
      isActive: true
    }));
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
    const tokens = {
      managerA: makeToken(managerA),
      managerB: makeToken(managerB),
      employeeA: makeToken(employeeA),
      hrOfficer: makeToken(hrOfficer),
      ceo: makeToken(ceo),
      managingDirector: makeToken(managingDirector),
      systemAdmin: makeToken(systemAdmin)
    };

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

    const attendanceRoleUsers = [
      ['employee', tokens.employeeA],
      ['hr_manager', tokens.managerA],
      ['hr_officer', tokens.hrOfficer],
      ['ceo', tokens.ceo],
      ['managing_director', tokens.managingDirector]
    ];
    for (const [role, token] of attendanceRoleUsers) {
      const outsideCheckIn = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-in', token, { latitude: 1, longitude: 1 }
      );
      assert.equal(outsideCheckIn.status, 403, `${role} check-in must enforce geofencing`);
      assert.match(outsideCheckIn.body.message, /outside the allowed clock-in location/);

      const missingCheckInCoordinates = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-in', token, {}
      );
      assert.equal(missingCheckInCoordinates.status, 400, `${role} check-in requires coordinates`);

      const invalidCheckInCoordinates = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-in', token, { latitude: 91, longitude: 0 }
      );
      assert.equal(invalidCheckInCoordinates.status, 400, `${role} check-in rejects invalid coordinates`);

      const outsideCheckOut = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-out', token, { latitude: 1, longitude: 1 }
      );
      assert.equal(outsideCheckOut.status, 403, `${role} check-out must enforce geofencing`);
      assert.match(outsideCheckOut.body.message, /outside the allowed clock-in location/);

      const missingCheckOutCoordinates = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-out', token, {}
      );
      assert.equal(missingCheckOutCoordinates.status, 400, `${role} check-out requires coordinates`);

      const invalidCheckOutCoordinates = await makeRequest(
        baseUrl, 'POST', '/api/employee/check-out', token, { latitude: 0, longitude: 181 }
      );
      assert.equal(invalidCheckOutCoordinates.status, 400, `${role} check-out rejects invalid coordinates`);
    }

    assert.equal((await makeRequest(
      baseUrl, 'GET', '/api/employee/check-in/is-allowed', tokens.systemAdmin
    )).status, 403);
    for (const [url, body] of [
      ['/api/employee/check-in', { latitude: 0, longitude: 0 }],
      ['/api/employee/check-out', { latitude: 0, longitude: 0 }]
    ]) {
      const adminAttendance = await makeRequest(baseUrl, 'POST', url, tokens.systemAdmin, body);
      assert.equal(adminAttendance.status, 403);
      assert.match(adminAttendance.body.message, /not available for this account/);
    }

    const savedLocations = companyA.clockInLocations;
    for (const [label, locations] of [
      ['missing', []],
      ['disabled', [{ name: 'Disabled office', latitude: 0, longitude: 0, radiusMeters: 100, enabled: false }]],
      ['radius below range', [{ name: 'Invalid office', latitude: 0, longitude: 0, radiusMeters: 9, enabled: true }]],
      ['radius above range', [{ name: 'Invalid office', latitude: 0, longitude: 0, radiusMeters: 1001, enabled: true }]]
    ]) {
      companyA.clockInLocations = locations;
      await companyRepo.save(companyA);
      for (const [url, body] of [
        ['/api/employee/check-in', { latitude: 0, longitude: 0 }],
        ['/api/employee/check-out', { latitude: 0, longitude: 0 }]
      ]) {
        const invalidConfiguration = await makeRequest(baseUrl, 'POST', url, tokens.employeeA, body);
        assert.equal(invalidConfiguration.status, 403, `${label} locations must block ${url}`);
        assert.match(invalidConfiguration.body.message, /No valid active company attendance locations/);
      }
    }

    companyA.clockInLocations = [
      { name: 'First office', latitude: 0, longitude: 0, radiusMeters: 10, enabled: true },
      { name: 'Second office', latitude: 1, longitude: 1, radiusMeters: 10, enabled: true }
    ];
    await companyRepo.save(companyA);
    const secondLocationCheckOut = await makeRequest(
      baseUrl,
      'POST',
      '/api/employee/check-out',
      tokens.employeeA,
      { latitude: 1, longitude: 1 }
    );
    assert.equal(secondLocationCheckOut.status, 400);
    assert.match(secondLocationCheckOut.body.message, /Not checked in/);

    for (const radiusMeters of [9, 1001]) {
      const invalidLocationUpdate = await makeRequest(
        baseUrl,
        'PUT',
        '/api/hr/company',
        tokens.managerA,
        { clockInLocations: [{ name: 'Invalid office', latitude: 0, longitude: 0, radiusMeters, enabled: true }] }
      );
      assert.equal(invalidLocationUpdate.status, 400);
      assert.match(invalidLocationUpdate.body.message, /10 to 1,000 metres/);
    }

    companyA.clockInLocations = savedLocations;
    await companyRepo.save(companyA);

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
    assert.ok(scheduledCheckIn.body.lateMinutes >= 14);
    assert.ok(scheduledCheckIn.body.lateMinutes <= 17);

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
    assert.equal(overnightCheckIn.body.lateMinutes, 620);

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
