import { getRepository } from 'typeorm';
import { AttendanceRecord } from '../entity/AttendanceRecord';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import { AttendanceNotification } from '../entity/AttendanceNotification';
import { sendClockOutReminderEmail, sendClockInReminderEmail, isEmailServiceReady } from './emailService';

const CLOCK_IN_REMINDER_MINUTES = 20; // Send reminder 20 min after clock-in
const CLOCK_OUT_REMINDER_MINUTES = 30; // Send reminder 30 min past expected clock-out
const IGNORE_AFTER_HOURS = 3; // Stop sending reminders after 3 hours past clock-out

export const checkAndSendAttendanceNotifications = async () => {
  try {
    const now = new Date();
    console.log(`[ATTENDANCE_SCHEDULER] Notification check at ${now.toISOString()}`);
    console.log(`[ATTENDANCE_SCHEDULER] Email service ready: ${isEmailServiceReady()}`);

    // Get all incomplete attendance records (no clock-out)
    const incompleteRecords = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .where('attendance.timestamp_out IS NULL')
      .leftJoinAndSelect('attendance.user', 'user')
      .leftJoinAndSelect('user.company', 'company')
      .getMany();

    console.log(`[ATTENDANCE_SCHEDULER] Found ${incompleteRecords.length} incomplete records`);

    for (const record of incompleteRecords) {
      const employee = record.user;
      const company = employee.company;

      if (!employee || !employee.email) {
        console.warn(`[ATTENDANCE_SCHEDULER] Employee ${employee?.id} has no email`);
        continue;
      }

      const checkInTime = new Date(record.timestamp_in);
      const now = new Date();
      const minutesElapsed = Math.floor((now.getTime() - checkInTime.getTime()) / (1000 * 60));

      // === CHECK 1: CLOCK-IN REMINDER (20+ minutes since check-in) ===
      if (minutesElapsed >= CLOCK_IN_REMINDER_MINUTES) {
        const clockInReminder = await getRepository(AttendanceNotification)
          .createQueryBuilder('notification')
          .where('notification.userId = :userId', { userId: employee.id })
          .andWhere('notification.attendanceRecordId = :recordId', { recordId: record.id })
          .andWhere('notification.notificationType = :type', { type: 'clock_in_reminder' })
          .getOne();

        if (!clockInReminder) {
          console.log(
            `[ATTENDANCE_SCHEDULER] Sending clock-in reminder to ${employee.name} (${minutesElapsed} min elapsed)`
          );

          const sent = await sendClockInReminderEmail(
            employee.name,
            employee.email,
            checkInTime.toLocaleTimeString(),
            minutesElapsed
          );

          if (sent) {
            const notification = new AttendanceNotification();
            notification.userId = employee.id;
            notification.attendanceRecordId = record.id;
            notification.notificationType = 'clock_in_reminder';
            notification.emailSent = true;
            notification.minutesLate = minutesElapsed;
            await getRepository(AttendanceNotification).save(notification);
          }
        }
      }

      // === CHECK 2: CLOCK-OUT REMINDER (30+ min past expected, but < 3 hours) ===
      // Use company's working hours for today if available, otherwise use default clock-out time
      let companyClockOutTime = company?.clockOutTime || '17:00'; // Default 5 PM
      
      if (company?.workingHours) {
        const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const today = dayNames[checkInTime.getDay()];
        const todayHours = (company.workingHours as any)[today];
        if (todayHours && todayHours.enabled && todayHours.end) {
          companyClockOutTime = todayHours.end;
        }
      }
      
      const [outHour, outMin] = companyClockOutTime.split(':').map(Number);
      const expectedClockOut = new Date(checkInTime);
      expectedClockOut.setHours(outHour, outMin, 0, 0);

      const minutesPastClockOut = Math.floor(
        (now.getTime() - expectedClockOut.getTime()) / (1000 * 60)
      );
      const hoursPastClockOut = minutesPastClockOut / 60;

      if (
        minutesPastClockOut >= CLOCK_OUT_REMINDER_MINUTES &&
        hoursPastClockOut < IGNORE_AFTER_HOURS
      ) {
        const clockOutReminder = await getRepository(AttendanceNotification)
          .createQueryBuilder('notification')
          .where('notification.userId = :userId', { userId: employee.id })
          .andWhere('notification.attendanceRecordId = :recordId', { recordId: record.id })
          .andWhere('notification.notificationType = :type', { type: 'clock_out_reminder' })
          .getOne();

        if (!clockOutReminder) {
          console.log(
            `[ATTENDANCE_SCHEDULER] Sending clock-out reminder to ${employee.name} (${minutesPastClockOut} min late)`
          );

          const sent = await sendClockOutReminderEmail(
            employee.name,
            employee.email,
            Math.floor(hoursPastClockOut),
            companyClockOutTime
          );

          if (sent) {
            const notification = new AttendanceNotification();
            notification.userId = employee.id;
            notification.attendanceRecordId = record.id;
            notification.notificationType = 'clock_out_reminder';
            notification.emailSent = true;
            notification.minutesLate = minutesPastClockOut;
            await getRepository(AttendanceNotification).save(notification);
          }
        }
      } else if (hoursPastClockOut >= IGNORE_AFTER_HOURS) {
        console.log(
          `[ATTENDANCE_SCHEDULER] Ignoring ${employee.name} (${hoursPastClockOut.toFixed(1)} hrs past clock-out)`
        );
      }
    }

    console.log('[ATTENDANCE_SCHEDULER] Notification check completed');
  } catch (error) {
    console.error('[ATTENDANCE_SCHEDULER] Error during notification check:', error);
  }
};

// Run every 15 minutes
export const startAttendanceScheduler = () => {
  console.log('[ATTENDANCE_SCHEDULER] ⏰ Starting attendance notification scheduler');
  console.log('[ATTENDANCE_SCHEDULER] Scheduler runs every 15 minutes');
  
  // Run immediately on startup
  console.log('[ATTENDANCE_SCHEDULER] Running initial check...');
  checkAndSendAttendanceNotifications();
  
  // Then run every 15 minutes
  setInterval(() => {
    console.log('[ATTENDANCE_SCHEDULER] Running scheduled check...');
    checkAndSendAttendanceNotifications();
  }, 15 * 60 * 1000);
};
