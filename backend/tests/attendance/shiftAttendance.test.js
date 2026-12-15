const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateActualHours,
  calculateCompletedSessionMinutes,
  calculateCheckInMetrics,
  calculateEarlyDepartureMinutes,
  countUniqueEmployeesPerBusinessDate,
  countUniqueAttendanceBusinessDates,
  formatAttendanceMinutes,
  formatBusinessDate,
  formatEATWallClockTimestamp,
  getNairobiBusinessDate,
  isValidTime,
  isShiftOpenForCheckIn,
  toEATWallClockDate
} = require('../../dist/services/shiftAttendance');

const eat = (value) => new Date(`${value}Z`);

test('scheduled shift treats the grace period as a threshold and retains full lateness', () => {
  const shift = {
    startTime: '09:00',
    endTime: '17:00',
    isFlexible: false,
    gracePeriodMinutes: 10
  };

  assert.equal(calculateCheckInMetrics(eat('2026-12-10T09:10:00'), shift).lateMinutes, 0);
  assert.equal(calculateCheckInMetrics(eat('2026-12-10T09:11:00'), shift).lateMinutes, 11);
  assert.equal(calculateCheckInMetrics(eat('2026-12-10T09:25:00'), shift).lateMinutes, 25);
});

test('attendance lateness formats hour-sized values with a minute remainder', () => {
  assert.equal(formatAttendanceMinutes(128), '2h 8m');
  assert.equal(formatAttendanceMinutes(60), '1h 0m');
  assert.equal(formatAttendanceMinutes(59), '59m');
});

test('an overnight punch after midnight belongs to the prior shift-start date', () => {
  const metrics = calculateCheckInMetrics(eat('2026-12-10T02:00:00'), {
    startTime: '17:00',
    endTime: '05:00',
    isFlexible: false,
    gracePeriodMinutes: 10
  });

  assert.equal(metrics.businessDate, '2026-12-09');
  assert.equal(metrics.lateMinutes, 540);
  assert.equal(new Date(metrics.scheduledEndTimestamp).toISOString(), '2026-12-10T05:00:00.000Z');
});

test('an early-morning day shift uses the current calendar date', () => {
  const metrics = calculateCheckInMetrics(eat('2026-12-10T01:00:00'), {
    startTime: '01:00',
    endTime: '10:00',
    isFlexible: false,
    gracePeriodMinutes: 10
  });

  assert.equal(metrics.businessDate, '2026-12-10');
  assert.equal(metrics.lateMinutes, 0);
});

test('flexible shifts do not invent scheduled lateness or early departures', () => {
  const metrics = calculateCheckInMetrics(eat('2026-12-10T10:00:00'), {
    startTime: null,
    endTime: null,
    isFlexible: true,
    gracePeriodMinutes: 0
  });

  assert.equal(metrics.businessDate, '2026-12-10');
  assert.equal(metrics.lateMinutes, null);
  assert.equal(calculateEarlyDepartureMinutes(eat('2026-12-10T15:00:00'), metrics.scheduledEndTimestamp), null);
});

test('actual hours and early departure use the next-day scheduled end', () => {
  const checkIn = eat('2026-12-09T17:00:00');
  const checkOut = eat('2026-12-10T04:30:00');
  const metrics = calculateCheckInMetrics(checkIn, {
    startTime: '17:00',
    endTime: '05:00',
    isFlexible: false,
    gracePeriodMinutes: 10
  });

  assert.equal(calculateActualHours(checkIn, checkOut), 11.5);
  assert.equal(calculateActualHours(
    eat('2026-12-10T08:00:00'),
    eat('2026-12-10T20:00:00')
  ), 12);
  assert.equal(calculateEarlyDepartureMinutes(checkOut, metrics.scheduledEndTimestamp), 30);
});

test('completed-session totals add worked intervals without counting breaks', () => {
  const first = calculateCompletedSessionMinutes(
    eat('2026-12-10T08:00:00'),
    eat('2026-12-10T10:00:00')
  );
  const second = calculateCompletedSessionMinutes(
    eat('2026-12-10T11:00:00'),
    eat('2026-12-10T14:30:00')
  );

  assert.equal(first + second, 330);
});

test('completed-session totals preserve full elapsed hours for overnight and overtime sessions', () => {
  assert.equal(calculateCompletedSessionMinutes(
    eat('2026-12-10T17:00:00'),
    eat('2026-12-11T05:00:00')
  ), 720);
  assert.equal(calculateCompletedSessionMinutes(
    eat('2026-12-10T08:00:00'),
    eat('2026-12-10T20:00:00')
  ), 720);
});

test('flexible sessions retain full elapsed duration across multiple dates', () => {
  assert.equal(calculateCompletedSessionMinutes(
    eat('2026-12-14T10:46:00'),
    eat('2026-12-16T00:58:00')
  ), 2292);
});

test('unique attendance days use the saved overnight business date', () => {
  assert.equal(countUniqueAttendanceBusinessDates([
    { attendanceBusinessDate: '2026-12-10', timestamp_in: '2026-12-10T17:00:00Z' },
    { attendanceBusinessDate: '2026-12-10', timestamp_in: '2026-12-11T02:00:00Z' },
    { timestamp_in: '2026-12-11T08:00:00Z' }
  ]), 2);
});

test('attendance summaries count employees once per saved business date', () => {
  assert.deepEqual(countUniqueEmployeesPerBusinessDate([
    { employeeId: 7, attendanceBusinessDate: '2026-12-10', timestamp_in: '2026-12-10T08:00:00Z' },
    { employeeId: 7, attendanceBusinessDate: '2026-12-10', timestamp_in: '2026-12-10T13:00:00Z' },
    { employeeId: 8, attendanceBusinessDate: '2026-12-10', timestamp_in: '2026-12-11T02:00:00Z' },
    { employeeId: 8, timestamp_in: '2026-12-11T08:00:00Z' }
  ]), {
    '2026-12-10': 2,
    '2026-12-11': 1
  });
});

test('Nairobi business date is used across the UTC date boundary', () => {
  assert.equal(getNairobiBusinessDate(new Date('2026-12-10T21:30:00Z')), '2026-12-11');
});

test('time validation rejects malformed and out-of-range values', () => {
  assert.equal(isValidTime('23:59'), true);
  assert.equal(isValidTime('24:00'), false);
  assert.equal(isValidTime('9:00'), false);
});

test('database date values are formatted without shifting the calendar day', () => {
  assert.equal(formatBusinessDate('2026-12-10'), '2026-12-10');
  assert.equal(formatBusinessDate(new Date(2026, 11, 10)), '2026-12-10');
});

test('database timestamps are normalized to EAT wall-clock fields for shift math', () => {
  const databaseTimestamp = new Date(2026, 11, 10, 8, 15, 30);
  const normalized = toEATWallClockDate(databaseTimestamp);

  assert.equal(normalized.toISOString(), '2026-12-10T08:15:30.000Z');
  assert.equal(formatEATWallClockTimestamp(databaseTimestamp), '2026-12-10T08:15:30Z');
});

test('check-in windows allow the existing two-hour early period and overnight sessions', () => {
  const dayShift = {
    startTime: '09:00',
    endTime: '17:00',
    isFlexible: false,
    gracePeriodMinutes: 10
  };
  const nightShift = {
    startTime: '17:00',
    endTime: '05:00',
    isFlexible: false,
    gracePeriodMinutes: 10
  };

  assert.equal(isShiftOpenForCheckIn(eat('2026-12-10T07:30:00'), dayShift), true);
  assert.equal(isShiftOpenForCheckIn(eat('2026-12-10T06:59:00'), dayShift), false);
  assert.equal(isShiftOpenForCheckIn(eat('2026-12-10T02:00:00'), nightShift), true);
  assert.equal(isShiftOpenForCheckIn(eat('2026-12-10T05:01:00'), nightShift), false);
});
