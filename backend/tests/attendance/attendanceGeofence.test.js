const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isSelfServiceAttendanceRole,
  validateAttendanceGeofence,
  validateClockInLocations
} = require('../../dist/services/attendanceGeofence');

const office = (overrides = {}) => ({
  name: 'Test office',
  latitude: 0,
  longitude: 0,
  radiusMeters: 100,
  enabled: true,
  ...overrides
});

test('all employee roles, including senior roles, use attendance while system admin does not', () => {
  for (const role of [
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
  ]) {
    assert.equal(isSelfServiceAttendanceRole(role), true, role);
  }

  assert.equal(isSelfServiceAttendanceRole('system_admin'), false);
  assert.equal(isSelfServiceAttendanceRole('unknown'), false);
});

test('accepts coordinates inside any valid active location, including the radius boundary', () => {
  const locations = [
    office(),
    office({ name: 'Branch', latitude: 1, longitude: 1, radiusMeters: 10 })
  ];

  assert.deepEqual(validateAttendanceGeofence(locations, 0, 0, 'check-in'), { allowed: true });
  assert.deepEqual(validateAttendanceGeofence(locations, 1, 1, 'check-out'), { allowed: true });
});

test('rejects coordinates outside every active location with the existing response fields', () => {
  const result = validateAttendanceGeofence([office()], 1, 1, 'check-in');

  assert.equal(result.allowed, false);
  assert.equal(result.status, 403);
  assert.match(result.body.message, /outside the allowed clock-in location/);
  assert.equal(typeof result.body.distance, 'number');
  assert.equal(result.body.allowedRadius, 100);
});

test('rejects missing and invalid submitted coordinates for both operations', () => {
  for (const action of ['check-in', 'check-out']) {
    const missing = validateAttendanceGeofence([office()], undefined, undefined, action);
    assert.equal(missing.allowed, false);
    assert.equal(missing.status, 400);
    assert.match(missing.body.message, new RegExp(`required for ${action}`));

    for (const [latitude, longitude] of [
      [91, 0],
      [-91, 0],
      [0, 181],
      [0, -181],
      [Number.NaN, 0],
      [0, Number.POSITIVE_INFINITY],
      ['0', 0]
    ]) {
      const invalid = validateAttendanceGeofence([office()], latitude, longitude, action);
      assert.equal(invalid.allowed, false);
      assert.equal(invalid.status, 400);
      assert.match(invalid.body.message, /Valid latitude and longitude/);
    }
  }
});

test('rejects absent, empty, or fully disabled location configuration', () => {
  for (const locations of [undefined, null, [], [office({ enabled: false })]]) {
    const result = validateAttendanceGeofence(locations, 0, 0, 'check-in');
    assert.equal(result.allowed, false);
    assert.equal(result.status, 403);
    assert.match(result.body.message, /No valid active company attendance locations/);
  }
});

test('does not use disabled locations to authorize attendance', () => {
  const result = validateAttendanceGeofence(
    [office({ enabled: false }), office({ latitude: 1, longitude: 1, enabled: true })],
    0,
    0,
    'check-out'
  );

  assert.equal(result.allowed, false);
  assert.equal(result.status, 403);
});

test('rejects invalid active radii and accepts the configured inclusive bounds', () => {
  for (const radiusMeters of [9.99, 1000.01, Number.NaN, Number.POSITIVE_INFINITY, '100']) {
    const result = validateAttendanceGeofence([office({ radiusMeters })], 0, 0, 'check-in');
    assert.equal(result.allowed, false);
    assert.equal(result.status, 403);
  }

  assert.equal(validateClockInLocations([office({ radiusMeters: 10 })]), null);
  assert.equal(validateClockInLocations([office({ radiusMeters: 1000 })]), null);
  assert.match(validateClockInLocations([office({ radiusMeters: 9 })]), /10 to 1,000 metres/);
  assert.match(validateClockInLocations([office({ radiusMeters: 1001 })]), /10 to 1,000 metres/);
});

test('validates company location configuration independently from browser constraints', () => {
  assert.equal(validateClockInLocations([]), null);
  assert.equal(validateClockInLocations('not-a-list'), 'Clock-in locations must be provided as a list.');
  assert.match(validateClockInLocations([office({ latitude: 91 })]), /valid coordinates/);
  assert.match(validateClockInLocations([office({ enabled: 'true' })]), /valid coordinates/);
});
