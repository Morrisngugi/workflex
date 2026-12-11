const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateActualHours,
  calculateCheckInMetrics,
  calculateEarlyDepartureMinutes,
  formatBusinessDate,
  formatEATWallClockTimestamp,
  isValidTime,
  isShiftOpenForCheckIn,
  toEATWallClockDate
} = require('../../dist/services/shiftAttendance');

const eat = (value) => new Date(`${value}Z`);

test('scheduled shift applies grace and stores lateness after the grace period', () => {
  const shift = {
    startTime: '09:00',
    endTime: '17:00',
    isFlexible: false,
    gracePeriodMinutes: 10
  };

  assert.equal(calculateCheckInMetrics(eat('2026-12-10T09:08:00'), shift).lateMinutes, 0);
  assert.equal(calculateCheckInMetrics(eat('2026-12-10T09:25:00'), shift).lateMinutes, 15);
});

test('an overnight punch after midnight belongs to the prior shift-start date', () => {
  const metrics = calculateCheckInMetrics(eat('2026-12-10T02:00:00'), {
    startTime: '17:00',
    endTime: '05:00',
    isFlexible: false,
    gracePeriodMinutes: 10
  });

  assert.equal(metrics.businessDate, '2026-12-09');
  assert.equal(metrics.lateMinutes, 530);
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
  assert.equal(calculateEarlyDepartureMinutes(checkOut, metrics.scheduledEndTimestamp), 30);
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
