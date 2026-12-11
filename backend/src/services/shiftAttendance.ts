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

export const isValidTime = (value: unknown): value is string =>
  typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export const formatBusinessDate = (value: string | Date): string =>
  typeof value === 'string'
    ? value.slice(0, 10)
    : `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

export const formatEATWallClockTimestamp = (value: Date): string =>
  `${formatBusinessDate(value)}T${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}:${String(value.getSeconds()).padStart(2, '0')}Z`;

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

  return {
    businessDate: formatDate(shiftStartDate),
    lateMinutes: Math.max(0, lateByMinutes - Math.max(0, shift.gracePeriodMinutes)),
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

export const calculateActualHours = (checkIn: Date, checkOut: Date): number =>
  Math.max(0, (checkOut.getTime() - checkIn.getTime()) / 3600000);
