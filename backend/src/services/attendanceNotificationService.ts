import { getRepository, MoreThan } from 'typeorm';
import { AttendanceRecord } from '../entity/AttendanceRecord';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import { AttendanceNotification } from '../entity/AttendanceNotification';
import { LeaveRequest } from '../entity/LeaveRequest';
import { sendClockOutReminderEmail, sendClockInReminderEmail, isEmailServiceReady } from './emailService';
import { sendLeaveReminderEmail, sendReturnToWorkReminderEmail, sendLeavePendingReminderEmail } from './emailService';

const CLOCK_IN_REMINDER_BEFORE_MINUTES = 20; // Send reminder 20 min BEFORE expected clock-in
const CLOCK_OUT_REMINDER_AFTER_MINUTES = 30; // Send reminder 30 min AFTER expected clock-out
const IGNORE_AFTER_HOURS = 3; // Stop sending reminders after 3 hours past clock-out

// Helper function to get current time in EAT (UTC+3)
const getCurrentTimeInEAT = (): Date => {
  // Get current UTC time
  const utcNow = new Date();
  
  // Convert to EAT (UTC+3) using Intl.DateTimeFormat for accurate timezone conversion
  const eatFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
  
  const parts = eatFormatter.formatToParts(utcNow);
  const partsMap = new Map(parts.map(p => [p.type, p.value]));
  
  // Return a Date object where getHours/getMinutes represent EAT time
  return new Date(
    parseInt(partsMap.get('year')!),
    parseInt(partsMap.get('month')!) - 1,
    parseInt(partsMap.get('day')!),
    parseInt(partsMap.get('hour')!),
    parseInt(partsMap.get('minute')!),
    parseInt(partsMap.get('second')!)
  );
};

// Helper function to get current time as EAT ISO string for storage
// Format: "2026-02-17T07:30:45Z" - stored in database (treated as UTC representation of EAT time)
// NO timezone offset - we store the EAT time value directly
const getEATTimestampString = (): string => {
  const utcNow = new Date();
  
  const eatFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
  
  const parts = eatFormatter.formatToParts(utcNow);
  const partsMap = new Map(parts.map(p => [p.type, p.value]));
  
  // Return EAT time WITHOUT timezone offset - store as-is (as if it's UTC)
  return `${partsMap.get('year')}-${partsMap.get('month')}-${partsMap.get('day')}T${partsMap.get('hour')}:${partsMap.get('minute')}:${partsMap.get('second')}Z`;
};

// Helper function to parse EAT timestamp string WITHOUT any timezone conversion
// Input: "2026-02-17T07:30:45Z" (EAT time stored directly)
// Output: Date object where .getHours() returns the EAT hour value
// This reads timestamps directly from the database as-is, with ZERO conversion
const parseEATTimestampString = (eatTimestampStr: string | Date): Date => {
  // If it's already a Date, return it as-is
  if (eatTimestampStr instanceof Date) {
    return eatTimestampStr;
  }
  
  // Parse "2026-02-17T07:30:45Z" without any timezone interpretation
  const match = eatTimestampStr.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
  if (!match) {
    throw new Error(`Invalid EAT timestamp format: ${eatTimestampStr}`);
  }
  
  const [, year, month, day, hour, minute, second] = match;
  
  // Create Date using UTC constructor to preserve the EAT time values as-is
  // When we call .getHours() on this Date in any timezone, it will represent
  // the correct EAT time because the values are already in EAT
  return new Date(Date.UTC(
    parseInt(year),
    parseInt(month) - 1,
    parseInt(day),
    parseInt(hour),
    parseInt(minute),
    parseInt(second)
  ));
};

const parseTimeToMinutes = (time: string): number => {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};

const formatMinutesToTime = (minutes: number): string => {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

const getDayShifts = (
  dayConfig: any,
  isWorkingDay: boolean,
  defaultClockInTime: string,
  defaultClockOutTime: string
): Array<{ start: string; end: string }> => {
  const shifts: Array<{ start: string; end: string }> = [];

  if (dayConfig && dayConfig.enabled) {
    if (dayConfig.start && dayConfig.end) {
      shifts.push({ start: dayConfig.start, end: dayConfig.end });
    }
    if (dayConfig.start2 && dayConfig.end2) {
      shifts.push({ start: dayConfig.start2, end: dayConfig.end2 });
    }
  }

  if (shifts.length === 0 && isWorkingDay) {
    shifts.push({ start: defaultClockInTime, end: defaultClockOutTime });
  }

  return shifts;
};

const findShiftByTimestamp = (
  timestamp: Date,
  shifts: Array<{ start: string; end: string }>
): { start: string; end: string } | null => {
  const currentMinutes = timestamp.getHours() * 60 + timestamp.getMinutes();
  let best: { start: string; end: string } | null = null;
  let bestDistance = Number.MAX_SAFE_INTEGER;

  for (const shift of shifts) {
    const startMinutes = parseTimeToMinutes(shift.start);
    const endMinutes = parseTimeToMinutes(shift.end);

    if (currentMinutes >= startMinutes && currentMinutes <= endMinutes + 60) {
      return shift;
    }

    const distance = Math.abs(currentMinutes - startMinutes);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = shift;
    }
  }

  return best;
};

export const checkAndSendAttendanceNotifications = async () => {
  try {
    const now = getCurrentTimeInEAT();
    console.log(`[ATTENDANCE_SCHEDULER] Notification check at ${now.toISOString()} (EAT)`);
    console.log(`[ATTENDANCE_SCHEDULER] Email service ready: ${isEmailServiceReady()}`);

    const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const todayName = dayNames[now.getDay()];
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    // Get all active employees with salary
    const employees = await getRepository(User).find({
      where: { 
        isActive: true,
        grossSalary: MoreThan(0)
      },
      relations: ['company']
    });

    console.log(`[ATTENDANCE_SCHEDULER] Checking ${employees.length} employees for reminders`);

    for (const employee of employees) {
      if (!employee.company || !employee.email) {
        continue;
      }

      const company = employee.company;
      
      // Determine if today is a working day and get working hours
      const isWorkingDay = company.workingDays?.includes(dayNames[now.getDay()].charAt(0).toUpperCase() + dayNames[now.getDay()].slice(1)) || false;
      const hasWorkingHours = company.workingHours && (company.workingHours as any)[todayName] && (company.workingHours as any)[todayName].enabled;
      
      if (!isWorkingDay && !hasWorkingHours) {
        continue; // Not a working day for this employee
      }

      // Get clock-in and clock-out times for today
      let clockInTime = company.clockInTime || '08:00';
      let clockOutTime = company.clockOutTime || '17:00';
      
      if (hasWorkingHours) {
        const todayHours = (company.workingHours as any)[todayName];
        clockInTime = todayHours.start || clockInTime;
        clockOutTime = todayHours.end || clockOutTime;
      }

      const dayShifts = getDayShifts(
        hasWorkingHours ? (company.workingHours as any)[todayName] : null,
        isWorkingDay,
        company.clockInTime || '08:00',
        company.clockOutTime || '17:00'
      );

      // Determine the upcoming shift for clock-in reminder
      const upcomingShift = dayShifts.find((shift) => {
        const startMinutes = parseTimeToMinutes(shift.start);
        return currentMinutes >= startMinutes - CLOCK_IN_REMINDER_BEFORE_MINUTES && currentMinutes < startMinutes;
      });

      // === CHECK 1: CLOCK-IN REMINDER (20 minutes BEFORE expected clock-in) ===
      // Only send to employees who haven't clocked in yet today (in EAT timezone)
      const eatDateStr = now.toISOString().split('T')[0]; // Get date in EAT
      const todayClockIn = await getRepository(AttendanceRecord)
        .createQueryBuilder('attendance')
        .where('attendance.userId = :userId', { userId: employee.id })
        .andWhere('DATE(attendance.timestamp_in AT TIME ZONE \'Africa/Nairobi\') = :eatDate', { eatDate: eatDateStr })
        .getOne();

      if (!todayClockIn && upcomingShift) {
        const reminderMinutes = parseTimeToMinutes(upcomingShift.start) - CLOCK_IN_REMINDER_BEFORE_MINUTES;
        if (currentMinutes >= reminderMinutes && currentMinutes < parseTimeToMinutes(upcomingShift.start)) {
          const reminderSent = await getRepository(AttendanceNotification)
            .createQueryBuilder('notification')
            .where('notification.userId = :userId', { userId: employee.id })
            .andWhere('notification.notificationType = :type', { type: 'clock_in_reminder' })
            .andWhere('DATE("notification"."sentAt" AT TIME ZONE \'Africa/Nairobi\') = :eatDate', { eatDate: eatDateStr })
            .getOne();

          if (!reminderSent) {
            console.log(
              `[ATTENDANCE_SCHEDULER] Sending clock-in reminder to ${employee.name} (remind at ${upcomingShift.start})`
            );

            const sent = await sendClockInReminderEmail(
              employee.name,
              employee.email,
              upcomingShift.start,
              `You have ${CLOCK_IN_REMINDER_BEFORE_MINUTES} minutes to clock in`
            );

            if (sent) {
              const notification = new AttendanceNotification();
              notification.userId = employee.id;
              notification.notificationType = 'clock_in_reminder';
              notification.emailSent = true;
              await getRepository(AttendanceNotification).save(notification);
            }
          }
        }
      }

      // === CHECK 2: CLOCK-OUT REMINDER (30+ min past expected) ===
      // For employees who have clocked in but not clocked out (in EAT timezone)
      const incompleteCheckIn = await getRepository(AttendanceRecord)
        .createQueryBuilder('attendance')
        .where('attendance.userId = :userId', { userId: employee.id })
        .andWhere('attendance.timestamp_out IS NULL')
        .andWhere('DATE(attendance.timestamp_in AT TIME ZONE \'Africa/Nairobi\') = :eatDate', { eatDate: eatDateStr })
        .getOne();

      if (incompleteCheckIn) {
        const checkInTimestamp = parseEATTimestampString(incompleteCheckIn.timestamp_in as any);
        const activeShift = findShiftByTimestamp(checkInTimestamp, dayShifts) || dayShifts[0];
        const targetClockOutTime = activeShift?.end || clockOutTime;
        const outMinutes = parseTimeToMinutes(targetClockOutTime);
        const minutesPastClockOut = currentMinutes - outMinutes;
        const hoursPastClockOut = minutesPastClockOut / 60;

        if (minutesPastClockOut >= CLOCK_OUT_REMINDER_AFTER_MINUTES && hoursPastClockOut < IGNORE_AFTER_HOURS) {
          const clockOutReminder = await getRepository(AttendanceNotification)
            .createQueryBuilder('notification')
            .where('notification.userId = :userId', { userId: employee.id })
            .andWhere('notification.attendanceRecordId = :recordId', { recordId: incompleteCheckIn.id })
            .andWhere('notification.notificationType = :type', { type: 'clock_out_reminder' })
            .andWhere('DATE("notification"."sentAt" AT TIME ZONE \'Africa/Nairobi\') = :eatDate', { eatDate: eatDateStr })
            .getOne();

          if (!clockOutReminder) {
            console.log(
              `[ATTENDANCE_SCHEDULER] Sending clock-out reminder to ${employee.name} (${minutesPastClockOut} min late)`
            );

            const sent = await sendClockOutReminderEmail(
              employee.name,
              employee.email,
              Math.floor(hoursPastClockOut),
              targetClockOutTime
            );

            if (sent) {
              const notification = new AttendanceNotification();
              notification.userId = employee.id;
              notification.attendanceRecordId = incompleteCheckIn.id;
              notification.notificationType = 'clock_out_reminder';
              notification.emailSent = true;
              notification.minutesLate = minutesPastClockOut;
              await getRepository(AttendanceNotification).save(notification);
            }
          }
        }
      }
    }

    // === CHECK 3: LEAVE REMINDERS ===
    await checkAndSendLeaveReminders();

    console.log('[ATTENDANCE_SCHEDULER] Notification check completed');
  } catch (error) {
    console.error('[ATTENDANCE_SCHEDULER] Error during notification check:', error);
  }
};

// Leave reminder checks
const checkAndSendLeaveReminders = async () => {
  try {
    console.log('[LEAVE_SCHEDULER] Starting leave reminder checks...');
    
    const now = getCurrentTimeInEAT();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split('T')[0];
    const todayStr = now.toISOString().split('T')[0];

    // === PRE-LEAVE REMINDER (1 day before leave starts) ===
    const leaveStartingTomorrow = await getRepository(LeaveRequest)
      .createQueryBuilder('leave')
      .where('DATE(leave.start_date AT TIME ZONE \'Africa/Nairobi\') = :date', { date: tomorrowStr })
      .andWhere('leave.status = :status', { status: 'Approved' })
      .leftJoinAndSelect('leave.employee', 'employee')
      .getMany();

    for (const leave of leaveStartingTomorrow) {
      const alreadySent = await getRepository(AttendanceNotification)
        .createQueryBuilder('notification')
        .where('notification.userId = :userId', { userId: leave.employee.id })
        .andWhere('notification.notificationType = :type', { type: 'leave_reminder' })
        .andWhere('DATE("notification"."sentAt" AT TIME ZONE \'Africa/Nairobi\') = :date', { date: todayStr })
        .getOne();

      if (!alreadySent && leave.employee.email) {
        console.log(`[LEAVE_SCHEDULER] Sending pre-leave reminder to ${leave.employee.name}`);
        const startDate = new Date(leave.start_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const sent = await sendLeaveReminderEmail(
          leave.employee.name,
          leave.employee.email,
          leave.type,
          startDate
        );

        if (sent) {
          const notification = new AttendanceNotification();
          notification.userId = leave.employee.id;
          notification.notificationType = 'leave_reminder';
          notification.emailSent = true;
          await getRepository(AttendanceNotification).save(notification);
        }
      }
    }

    // === RETURN-TO-WORK REMINDER (day of return) ===
    // Employee returns the day after leave ends, so find leaves that ended yesterday
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];
    
    const returningToday = await getRepository(LeaveRequest)
      .createQueryBuilder('leave')
      .where('DATE(leave.end_date AT TIME ZONE \'Africa/Nairobi\') = :date', { date: yesterdayStr })
      .andWhere('leave.status = :status', { status: 'Approved' })
      .leftJoinAndSelect('leave.employee', 'employee')
      .getMany();

    for (const leave of returningToday) {
      const alreadySent = await getRepository(AttendanceNotification)
        .createQueryBuilder('notification')
        .where('notification.userId = :userId', { userId: leave.employee.id })
        .andWhere('notification.notificationType = :type', { type: 'return_reminder' })
        .andWhere('DATE("notification"."sentAt" AT TIME ZONE \'Africa/Nairobi\') = :date', { date: todayStr })
        .getOne();

      if (!alreadySent && leave.employee.email) {
        console.log(`[LEAVE_SCHEDULER] Sending return-to-work reminder to ${leave.employee.name}`);
        const sent = await sendReturnToWorkReminderEmail(
          leave.employee.name,
          leave.employee.email,
          leave.type
        );

        if (sent) {
          const notification = new AttendanceNotification();
          notification.userId = leave.employee.id;
          notification.notificationType = 'return_reminder';
          notification.emailSent = true;
          await getRepository(AttendanceNotification).save(notification);
        }
      }
    }

    // === LEAVE PENDING REMINDER (if pending >3 days) ===
    const thresholdDate = new Date(now);
    thresholdDate.setDate(thresholdDate.getDate() - 3); // 3+ days old

    const oldPendingLeaves = await getRepository(LeaveRequest)
      .createQueryBuilder('leave')
      .where('leave.status = :status', { status: 'Pending' })
      .andWhere('leave.createdAt < :threshold', { threshold: thresholdDate })
      .leftJoinAndSelect('leave.employee', 'employee')
      .getMany();

    for (const leave of oldPendingLeaves) {
      const alreadySent = await getRepository(AttendanceNotification)
        .createQueryBuilder('notification')
        .where('notification.userId = :userId', { userId: leave.employee.id })
        .andWhere('notification.notificationType = :type', { type: 'leave_pending_reminder' })
        .andWhere('DATE("notification"."sentAt" AT TIME ZONE \'Africa/Nairobi\') = :date', { date: todayStr })
        .getOne();

      if (!alreadySent && leave.employee.email) {
        const daysWaiting = Math.floor((now.getTime() - leave.createdAt.getTime()) / (1000 * 60 * 60 * 24));
        console.log(`[LEAVE_SCHEDULER] Sending pending leave reminder to ${leave.employee.name} (waiting ${daysWaiting} days)`);
        
        const sent = await sendLeavePendingReminderEmail(
          leave.employee.name,
          leave.employee.email,
          leave.type,
          daysWaiting
        );

        if (sent) {
          const notification = new AttendanceNotification();
          notification.userId = leave.employee.id;
          notification.notificationType = 'leave_pending_reminder';
          notification.emailSent = true;
          await getRepository(AttendanceNotification).save(notification);
        }
      }
    }

    console.log('[LEAVE_SCHEDULER] Leave reminder checks completed');
  } catch (error) {
    console.error('[LEAVE_SCHEDULER] Error during leave reminder checks:', error);
  }
};

// Run every 15 minutes
export const startAttendanceScheduler = () => {
  console.log('[ATTENDANCE_SCHEDULER] ⏰ Starting attendance notification scheduler');
  console.log('[ATTENDANCE_SCHEDULER] Scheduler runs every 5 minutes');
  
  // Run immediately on startup
  console.log('[ATTENDANCE_SCHEDULER] Running initial check...');
  checkAndSendAttendanceNotifications();
  
  // Then run every 5 minutes for better accuracy
  setInterval(() => {
    console.log('[ATTENDANCE_SCHEDULER] Running scheduled check...');
    checkAndSendAttendanceNotifications();
  }, 5 * 60 * 1000);
};
