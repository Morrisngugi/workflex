import { EARLY_OPEN_MINUTES } from '../utils/shiftWindow';

export interface ScheduledShift {
  startTime: string | null | undefined;
  endTime: string | null | undefined;
  isFlexible: boolean;
  gracePeriodMinutes: number;
}

export interface ShiftAttendanceMetrics {
  businessDate: string;
  lateMinutes: number | null;
  earlyDepartureMinutes: number | null;
  scheduledStartTimestamp: number | null;
  scheduledEndTimestamp: number | null;
}

export class InvalidAttendanceTimestampError extends RangeError {
  constructor() {
    super('Attendance timestamps must be valid dates');
    this.name = 'InvalidAttendanceTimestampError';
  }
}

export class InvalidAttendanceIntervalError extends RangeError {
  constructor() {
    super('Checkout timestamp must not be earlier than check-in timestamp');
    this.name = 'InvalidAttendanceIntervalError';
  }
}

export const formatAttendanceMinutes = (minutes: number): string => {
  const totalMinutes = Math.max(0, Math.floor(minutes));
  const hours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${remainingMinutes}m` : `${remainingMinutes}m`;
};

export const isValidTime = (value: unknown): value is string =>
  typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export const formatBusinessDate = (value: string | Date): string =>
  typeof value === 'string'
    ? value.slice(0, 10)
    : `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

export const countUniqueAttendanceBusinessDates = (
  records: Array<{ attendanceBusinessDate?: string | Date | null; timestamp_in: string | Date }>
): number => new Set(
  records.map(record => formatBusinessDate(record.attendanceBusinessDate || record.timestamp_in))
).size;

export interface EmployeeAttendanceBusinessDateRecord {
  employeeId: number;
  attendanceBusinessDate?: string | Date | null;
  timestamp_in: string | Date;
}

export const countUniqueEmployeesPerBusinessDate = (
  records: EmployeeAttendanceBusinessDateRecord[]
): Record<string, number> => {
  const employeesByDate = new Map<string, Set<number>>();
  for (const record of records) {
    const businessDate = formatBusinessDate(record.attendanceBusinessDate || record.timestamp_in);
    const employeeIds = employeesByDate.get(businessDate) || new Set<number>();
    employeeIds.add(record.employeeId);
    employeesByDate.set(businessDate, employeeIds);
  }

  const counts: Record<string, number> = {};
  for (const [businessDate, employeeIds] of employeesByDate) {
    counts[businessDate] = employeeIds.size;
  }
  return counts;
};

export const getNairobiBusinessDate = (value: Date): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(value);
  const values = new Map(parts.map(part => [part.type, part.value]));
  return `${values.get('year')}-${values.get('month')}-${values.get('day')}`;
};

export const formatEATWallClockTimestamp = (value: Date): string => {
  const time = [
    value.getHours(),
    value.getMinutes(),
    value.getSeconds()
  ].map(part => String(part).padStart(2, '0')).join(':');
  // API clients interpret these ISO digits as EAT wall time, not UTC.
  return `${formatBusinessDate(value)}T${time}Z`;
};

export const toEATWallClockDate = (value: Date): Date =>
  new Date(Date.UTC(
    value.getFullYear(),
    value.getMonth(),
    value.getDate(),
    value.getHours(),
    value.getMinutes(),
    value.getSeconds(),
    value.getMilliseconds()
  ));

const minutesOfDay = (value: string): number => {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
};

const formatDate = (date: Date): string =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;

export const calculateCheckInMetrics = (
  checkIn: Date,
  shift: ScheduledShift
): ShiftAttendanceMetrics => {
  const calendarDate = new Date(Date.UTC(
    checkIn.getUTCFullYear(),
    checkIn.getUTCMonth(),
    checkIn.getUTCDate()
  ));

  if (
    shift.isFlexible ||
    !isValidTime(shift.startTime) ||
    !isValidTime(shift.endTime)
  ) {
    return {
      businessDate: formatDate(calendarDate),
      lateMinutes: null,
      earlyDepartureMinutes: null,
      scheduledStartTimestamp: null,
      scheduledEndTimestamp: null
    };
  }

  const startMinutes = minutesOfDay(shift.startTime);
  const endMinutes = minutesOfDay(shift.endTime);
  const isOvernight = endMinutes < startMinutes;
  const checkInMinutes = checkIn.getUTCHours() * 60 + checkIn.getUTCMinutes();

  // An after-midnight punch at or before an overnight shift's end belongs to
  // the shift that started on the previous local calendar date.
  const shiftStartDate = new Date(calendarDate);
  if (isOvernight && checkInMinutes <= endMinutes) {
    shiftStartDate.setUTCDate(shiftStartDate.getUTCDate() - 1);
  }

  const scheduledStart = Date.UTC(
    shiftStartDate.getUTCFullYear(),
    shiftStartDate.getUTCMonth(),
    shiftStartDate.getUTCDate(),
    Math.floor(startMinutes / 60),
    startMinutes % 60
  );
  const scheduledEnd = Date.UTC(
    shiftStartDate.getUTCFullYear(),
    shiftStartDate.getUTCMonth(),
    shiftStartDate.getUTCDate() + (isOvernight ? 1 : 0),
    Math.floor(endMinutes / 60),
    endMinutes % 60
  );
  const lateByMinutes = Math.floor((checkIn.getTime() - scheduledStart) / 60000);
  const gracePeriodMinutes = Math.max(0, shift.gracePeriodMinutes);

  return {
    businessDate: formatDate(shiftStartDate),
    lateMinutes: lateByMinutes > gracePeriodMinutes ? lateByMinutes : 0,
    earlyDepartureMinutes: null,
    scheduledStartTimestamp: scheduledStart,
    scheduledEndTimestamp: scheduledEnd
  };
};

export const isShiftOpenForCheckIn = (checkIn: Date, shift: ScheduledShift): boolean => {
  const metrics = calculateCheckInMetrics(checkIn, shift);
  if (shift.isFlexible) return true;
  if (metrics.scheduledStartTimestamp === null || metrics.scheduledEndTimestamp === null) return false;
  return checkIn.getTime() >= metrics.scheduledStartTimestamp - EARLY_OPEN_MINUTES * 60000 &&
    checkIn.getTime() <= metrics.scheduledEndTimestamp;
};

export const calculateEarlyDepartureMinutes = (
  checkOut: Date,
  scheduledEndTimestamp: number | null
): number | null => scheduledEndTimestamp === null
  ? null
  : Math.max(0, Math.ceil((scheduledEndTimestamp - checkOut.getTime()) / 60000));

const getElapsedMilliseconds = (checkIn: Date, checkOut: Date): number => {
  const checkInMilliseconds = checkIn.getTime();
  const checkOutMilliseconds = checkOut.getTime();
  if (!Number.isFinite(checkInMilliseconds) || !Number.isFinite(checkOutMilliseconds)) {
    throw new InvalidAttendanceTimestampError();
  }
  if (checkOutMilliseconds < checkInMilliseconds) {
    throw new InvalidAttendanceIntervalError();
  }
  return checkOutMilliseconds - checkInMilliseconds;
};

export const calculateActualHours = (checkIn: Date, checkOut: Date): number =>
  getElapsedMilliseconds(checkIn, checkOut) / 3600000;

export const calculateCompletedSessionMinutes = (
  checkIn: Date,
  checkOut: Date
): number => getElapsedMilliseconds(checkIn, checkOut) / 60000;

export const getConfiguredWorkingMinutes = (dayConfig: unknown): number => {
  if (!dayConfig || typeof dayConfig !== 'object' || !('enabled' in dayConfig) || !dayConfig.enabled) {
    return 0;
  }

  const config = dayConfig as {
    start?: unknown;
    end?: unknown;
    start2?: unknown;
    end2?: unknown;
  };
  let totalMinutes = 0;

  for (const [start, end] of [[config.start, config.end], [config.start2, config.end2]]) {
    if (!isValidTime(start) || !isValidTime(end)) continue;
    let duration = minutesOfDay(end) - minutesOfDay(start);
    if (duration < 0) duration += 24 * 60;
    totalMinutes += duration;
  }

  return totalMinutes;
};
