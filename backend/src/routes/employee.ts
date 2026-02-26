import { Router } from 'express';
import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { LeaveRequest } from '../entity/LeaveRequest';
import { LeavePolicy } from '../entity/LeavePolicy';
import { AttendanceRecord } from '../entity/AttendanceRecord';
import { Company } from '../entity/Company';
import { Holiday } from '../entity/Holiday';
import { Notification } from '../entity/Notification';
import { Payslip } from '../entity/Payslip';
import { authenticateJWT } from '../middleware/auth';
import { 
  sendLeaveApplicationEmail,
  sendLeaveApprovedEmail,
  sendLeaveRejectedEmail
} from '../services/emailService';
import path from 'path';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';

const router = Router();

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

// Configure multer with Cloudinary storage
const profileImageStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: (req: any, file: Express.Multer.File) => {
    const userId = (req as any).user.id;
    return {
      folder: `workflex/profiles`,
      public_id: `profile-${userId}-${Date.now()}`,
      resource_type: 'auto'
    };
  }
});

const uploadProfileImage = multer({ 
  storage: profileImageStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req: any, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    const allowedTypes = /jpeg|jpg|png|gif/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = /^image\//.test(file.mimetype);
    if (extname && mimetype) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

// Create leave request (Employee only)
router.post('/leave-requests', authenticateJWT, async (req, res) => {
  try {
    const { type, startDate, endDate, reason } = req.body;
    console.log(`[LEAVE_REQUEST] New leave request from employee ${(req as any).user.id} - Type: ${type}`);
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }
    
    if (!type || !startDate || !endDate || !reason) {
      return res.status(400).json({ message: 'Missing required fields' });
    }
    
    // Validate dates
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (end < start) {
      return res.status(400).json({ message: 'End date must be after start date' });
    }
    
    const leaveRequestRepo = getRepository(LeaveRequest);
    const leaveRequest = leaveRequestRepo.create({
      employee: requestUser,
      type,
      start_date: start,
      end_date: end,
      reason,
      status: 'Pending'
    });
    
    await leaveRequestRepo.save(leaveRequest);
    console.log(`[LEAVE_REQUEST] Leave request saved with ID: ${leaveRequest.id}`);
    
    // Create notification for HR managers in the same company
    if (requestUser.companyId) {
      console.log(`[LEAVE_REQUEST] Employee company ID: ${requestUser.companyId}, looking for HR managers...`);
      const hrManagers = await getRepository(User).find({
        where: {
          companyId: requestUser.companyId,
          role: 'hr_manager'
        }
      });
      console.log(`[LEAVE_REQUEST] Found ${hrManagers.length} HR manager(s) in company`);
      
      const notificationRepo = getRepository(Notification);
      const formatDate = (date: Date) => date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      const days = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      
      for (const hrManager of hrManagers) {
        console.log(`[LEAVE_REQUEST] Processing HR manager: ${hrManager.email}`);
        const notification = notificationRepo.create({
          userId: hrManager.id,
          user: hrManager,
          title: 'New Leave Request',
          message: `${requestUser.name} has requested ${type} from ${formatDate(start)} to ${formatDate(end)}`,
          type: 'info',
          isRead: false,
          relatedId: leaveRequest.id,
          relatedType: 'leave_request'
        });
        await notificationRepo.save(notification);
        console.log(`[LEAVE_REQUEST] Notification created for ${hrManager.email}`);
        
        // Send email to HR manager
        console.log(`[LEAVE_REQUEST] Attempting to send email to ${hrManager.email}...`);
        const emailSent = await sendLeaveApplicationEmail(
          requestUser.name,
          hrManager.email,
          type,
          formatDate(start),
          formatDate(end),
          days,
          reason
        );
        if (emailSent) {
          console.log(`[LEAVE_REQUEST] ✅ Email sent successfully to ${hrManager.email}`);
        } else {
          console.warn(`[LEAVE_REQUEST] ❌ Failed to send leave application email to ${hrManager.email}`);
        }
      }
    } else {
      console.log(`[LEAVE_REQUEST] No company ID for user - skipping email notifications`);
    }
    
    res.status(201).json({ 
      message: 'Leave request submitted successfully',
      leaveRequest: {
        id: leaveRequest.id,
        type: leaveRequest.type,
        startDate: leaveRequest.start_date,
        endDate: leaveRequest.end_date,
        status: leaveRequest.status
      }
    });
  } catch (error) {
    console.error('Error creating leave request:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get employee's own leave requests
router.get('/leave-requests', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }
    
    const leaveRequests = await getRepository(LeaveRequest)
      .createQueryBuilder('leave')
      .where('leave.employeeId = :employeeId', { employeeId: requestUser.id })
      .orderBy('leave.createdAt', 'DESC')
      .getMany();
    
    const formattedRequests = leaveRequests.map(leave => ({
      id: leave.id,
      leaveType: leave.type,
      startDate: leave.start_date.toISOString().split('T')[0],
      endDate: leave.end_date.toISOString().split('T')[0],
      days: Math.ceil((new Date(leave.end_date).getTime() - new Date(leave.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1,
      reason: leave.reason,
      status: leave.status,
      createdAt: leave.createdAt
    }));
    
    res.json({ leaveRequests: formattedRequests });
  } catch (error) {
    console.error('Error fetching leave requests:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get employee leave balance
router.get('/leave-balance', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }

    const leaveRequests = await getRepository(LeaveRequest)
      .createQueryBuilder('leave')
      .where('leave.employeeId = :employeeId', { employeeId: requestUser.id })
      .getMany();

    // Calculate used leaves
    const approvedLeaves = leaveRequests.filter(leave => leave.status === 'Approved');
    const pendingLeaves = leaveRequests.filter(leave => leave.status === 'Pending');

    const annualLeavesUsed = approvedLeaves
      .filter(leave => !leave.type.toLowerCase().includes('sick'))
      .reduce((sum, leave) => {
        const days = Math.ceil((new Date(leave.end_date).getTime() - new Date(leave.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
        return sum + days;
      }, 0);

    const sickLeavesUsed = approvedLeaves
      .filter(leave => leave.type.toLowerCase().includes('sick'))
      .reduce((sum, leave) => {
        const days = Math.ceil((new Date(leave.end_date).getTime() - new Date(leave.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
        return sum + days;
      }, 0);

    const annualLeavesPending = pendingLeaves
      .filter(leave => !leave.type.toLowerCase().includes('sick'))
      .reduce((sum, leave) => {
        const days = Math.ceil((new Date(leave.end_date).getTime() - new Date(leave.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
        return sum + days;
      }, 0);

    const sickLeavesPending = pendingLeaves
      .filter(leave => leave.type.toLowerCase().includes('sick'))
      .reduce((sum, leave) => {
        const days = Math.ceil((new Date(leave.end_date).getTime() - new Date(leave.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
        return sum + days;
      }, 0);

    res.json({
      annualLeaveBalance: requestUser.annualLeaveBalance,
      sickLeaveBalance: requestUser.sickLeaveBalance,
      annualLeavesUsed,
      sickLeavesUsed,
      annualLeavesPending,
      sickLeavesPending,
      annualLeavesAvailable: requestUser.annualLeaveBalance - annualLeavesUsed,
      sickLeavesAvailable: requestUser.sickLeaveBalance - sickLeavesUsed
    });
  } catch (error) {
    console.error('Error fetching leave balance:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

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

// Helper function to check if clock-in is allowed
const isClockInAllowed = (
  clockInTime: string,
  clockOutTime: string,
  workingDays: string[],
  workingHours?: any,
  currentDate?: Date
): { allowed: boolean; reason: string } => {
  // Use EAT timezone for all time calculations
  const now = currentDate || getCurrentTimeInEAT();
  const dayName = now.toLocaleDateString('en-US', { weekday: 'long' });
  const dayLower = dayName.toLowerCase();

  // Check if today is a working day OR has specific working hours configured
  const isWorkingDay = workingDays.includes(dayName);
  const hasWorkingHours = workingHours && workingHours[dayLower] && workingHours[dayLower].enabled;
  
  if (!isWorkingDay && !hasWorkingHours) {
    // Find next working day
    let nextWorkingDate = new Date(now);
    let daysChecked = 0;
    let nextDayName = '';
    let nextDayLower = '';
    
    while (daysChecked < 7) {
      nextWorkingDate.setDate(nextWorkingDate.getDate() + 1);
      nextDayName = nextWorkingDate.toLocaleDateString('en-US', { weekday: 'long' });
      nextDayLower = nextDayName.toLowerCase();
      
      if (workingDays.includes(nextDayName) || (workingHours && workingHours[nextDayLower] && workingHours[nextDayLower].enabled)) {
        // Use custom working hours for next day if available, otherwise use default
        let nextDayClockInTime = clockInTime;
        if (workingHours && workingHours[nextDayLower] && workingHours[nextDayLower].enabled && workingHours[nextDayLower].start) {
          nextDayClockInTime = workingHours[nextDayLower].start;
        }
        
        return {
          allowed: false,
          reason: `${dayName} is not a working day. Resume on ${nextDayName} at ${nextDayClockInTime}`
        };
      }
      daysChecked++;
    }
    
    // Fallback (should not reach here if workingDays is configured)
    return { allowed: false, reason: `${dayName} is not a working day` };
  }

  // Use custom working hours if available, otherwise use default clock times
  let effectiveClockInTime = clockInTime;
  let effectiveClockOutTime = clockOutTime;
  
  if (hasWorkingHours) {
    effectiveClockInTime = workingHours[dayLower].start || clockInTime;
    effectiveClockOutTime = workingHours[dayLower].end || clockOutTime;
  }

  const [inHour, inMin] = effectiveClockInTime.split(':').map(Number);
  const [outHour, outMin] = effectiveClockOutTime.split(':').map(Number);

  // Calculate times in minutes
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const clockInMinutes = inHour * 60 + inMin;
  const clockOutMinutes = outHour * 60 + outMin;
  const clockInStartMinutes = clockInMinutes - 120; // 2 hours before clock-in
  const clockOutBlockMinutes = clockOutMinutes + 30; // 30 minutes after clock-out

  // Disabled: 30 min after clock-out until 2 hrs before next clock-in
  if (currentMinutes >= clockOutBlockMinutes) {
    const nextDayClockInStart = clockInStartMinutes + 1440; // Next day, 2 hrs before clock-in
    if (currentMinutes < nextDayClockInStart) {
      const nextDayStartHour = Math.floor(clockInStartMinutes / 60);
      const nextDayStartMin = clockInStartMinutes % 60;
      const timeStr = `${String(nextDayStartHour).padStart(2, '0')}:${String(nextDayStartMin).padStart(2, '0')}`;
      
      // Calculate tomorrow's day name
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowDayName = tomorrow.toLocaleDateString('en-US', { weekday: 'long' });
      
      return {
        allowed: false,
        reason: `Work session closed. Clock-in opens tomorrow at ${timeStr} (${tomorrowDayName})`
      };
    }
  }

  // Enabled: 2 hours before clock-in until 30 min after clock-out
  if (currentMinutes >= clockInStartMinutes && currentMinutes <= clockOutBlockMinutes) {
    const clockOutTimeStr = `${String(outHour).padStart(2, '0')}:${String(outMin).padStart(2, '0')}`;
    return { 
      allowed: true, 
      reason: `Clock-in available • Work hours: ${effectiveClockInTime}-${clockOutTimeStr}` 
    };
  }

  // Before 2 hours before clock-in
  const clockInStartHour = Math.floor(clockInStartMinutes / 60);
  const clockInStartMin = clockInStartMinutes % 60;
  const readyTimeStr = `${String(clockInStartHour).padStart(2, '0')}:${String(clockInStartMin).padStart(2, '0')}`;
  const hoursUntil = Math.floor((clockInStartMinutes - currentMinutes) / 60);
  const minutesUntil = (clockInStartMinutes - currentMinutes) % 60;
  const untilStr = hoursUntil > 0 
    ? `${hoursUntil}h ${minutesUntil}m`
    : `${minutesUntil}m`;
  
  return {
    allowed: false,
    reason: `Too early. Clock-in opens at ${readyTimeStr} (in ${untilStr})`
  };
};

// Check if clock-in is allowed (GET)
router.get('/check-in/is-allowed', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({
      where: { id: (req as any).user.id },
      relations: ['company']
    });

    if (!requestUser || requestUser.role !== 'employee' || !requestUser.company) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const company = requestUser.company;
    const clockInTime = company.clockInTime || '08:00';
    const clockOutTime = company.clockOutTime || '17:00';
    const workingDays = company.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const workingHours = company.workingHours;

    const result = isClockInAllowed(clockInTime, clockOutTime, workingDays, workingHours);

    res.json({
      allowed: result.allowed,
      reason: result.reason,
      clockInTime,
      clockOutTime,
      workingDays
    });
  } catch (error) {
    console.error('Error checking clock-in availability:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Check in (Employee only)
router.post('/check-in', authenticateJWT, async (req, res) => {
  try {
    const { latitude, longitude } = req.body;
    
    const requestUser = await getRepository(User).findOne({ 
      where: { id: (req as any).user.id },
      relations: ['company']
    });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }

    // Validate location if company has a clock-in location set
    if (requestUser.company?.clockInLocation) {
      if (typeof latitude !== 'number' || typeof longitude !== 'number') {
        return res.status(400).json({ message: 'Location coordinates are required for check-in' });
      }

      // Calculate distance between employee's location and company's clock-in location
      const { latitude: companyLat, longitude: companyLon, radiusMeters } = requestUser.company.clockInLocation;
      const R = 6371000; // Earth's radius in meters
      const dLat = (latitude - companyLat) * Math.PI / 180;
      const dLon = (longitude - companyLon) * Math.PI / 180;
      const a = 
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(companyLat * Math.PI / 180) * Math.cos(latitude * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const distance = R * c; // Distance in meters

      if (distance > radiusMeters) {
        return res.status(403).json({ 
          message: `You are ${Math.round(distance - radiusMeters)}m outside the allowed clock-in location. Please move closer to the office.`,
          distance: Math.round(distance),
          allowedRadius: radiusMeters
        });
      }
    }

    // Check if there's an active check-in (not checked out yet)
    const activeCheckIn = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .where('attendance.userId = :userId', { userId: requestUser.id })
      .andWhere('attendance.timestamp_out IS NULL')
      .orderBy('attendance.timestamp_in', 'DESC')
      .getOne();

    if (activeCheckIn) {
      return res.status(400).json({ message: 'Already checked in. Please check out first before checking in again' });
    }

    // Get current time in EAT (all times must be in EAT for consistency)
    const eatTime = getCurrentTimeInEAT();
    const eatTimestampString = getEATTimestampString();
    
    let hoursLateOrEarly = null;
    let lateEarlyStatus: { type: 'late' | 'early' | 'ontime', minutes: number, display: string } | null = null;

    // Calculate hours late or early based on company working hours (in EAT timezone)
    if (requestUser.company && requestUser.company.workingHours) {
      const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const today = dayNames[eatTime.getDay()];
      const todayHours = (requestUser.company.workingHours as any)[today];

      if (todayHours && todayHours.enabled && todayHours.start) {
        const [startHour, startMinute] = todayHours.start.split(':').map(Number);
        // Create expected start time in EAT
        const expectedStartTime = new Date(eatTime);
        expectedStartTime.setHours(startHour, startMinute, 0, 0);

        const diffMs = eatTime.getTime() - expectedStartTime.getTime();
        const diffMinutes = diffMs / (1000 * 60);
        hoursLateOrEarly = diffMs / (1000 * 60 * 60); // Convert to hours
        
        // Apply grace period: 30 mins for weekdays (Mon-Fri), 0 mins for Saturday
        const dayOfWeek = eatTime.getDay();
        const gracePeriodMinutes = (dayOfWeek === 6 || dayOfWeek === 0) ? 0 : 30; // 6 = Saturday, 0 = Sunday
        
        // Calculate adjusted difference (after grace period) - used to determine if late/early/ontime
        const adjustedDiffMinutes = diffMinutes - gracePeriodMinutes;
        
        if (adjustedDiffMinutes > 0) {
          // Late - display actual lateness (not grace-adjusted)
          const hours = Math.floor(diffMinutes / 60);
          const mins = Math.floor(diffMinutes % 60);
          const display = hours > 0 
            ? `${hours}h ${mins}m late`
            : `${mins}m late`;
          lateEarlyStatus = { type: 'late', minutes: diffMinutes, display };
        } else if (adjustedDiffMinutes < 0) {
          // Early - display actual earliness (not grace-adjusted)
          const absMinutes = Math.abs(diffMinutes);
          const hours = Math.floor(absMinutes / 60);
          const mins = Math.floor(absMinutes % 60);
          const display = hours > 0 
            ? `${hours}h ${mins}m early`
            : `${mins}m early`;
          lateEarlyStatus = { type: 'early', minutes: absMinutes, display };
        } else {
          // Within grace period - On time
          lateEarlyStatus = { type: 'ontime', minutes: 0, display: 'On time' };
        }
      }
    }

    const attendanceRepo = getRepository(AttendanceRecord);
    const attendance = attendanceRepo.create({
      user: requestUser,
      timestamp_in: eatTimestampString as any,
      status: 'present',
      ...(hoursLateOrEarly !== null && { hoursLateOrEarly })
    });

    await attendanceRepo.save(attendance);
    
    res.json({ 
      message: 'Checked in successfully', 
      checkInTime: eatTimestampString,
      hoursLateOrEarly: hoursLateOrEarly,
      lateEarlyStatus: lateEarlyStatus
    });
  } catch (error) {
    console.error('Error checking in:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Check out (Employee only)
router.post('/check-out', authenticateJWT, async (req, res) => {
  try {
    const { latitude, longitude } = req.body;
    
    const requestUser = await getRepository(User).findOne({ 
      where: { id: (req as any).user.id },
      relations: ['company']
    });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }

    // Validate location if company has a clock-in location set
    if (requestUser.company?.clockInLocation) {
      if (typeof latitude !== 'number' || typeof longitude !== 'number') {
        return res.status(400).json({ message: 'Location coordinates are required for check-out' });
      }

      // Calculate distance between employee's location and company's clock-in location
      const { latitude: companyLat, longitude: companyLon, radiusMeters } = requestUser.company.clockInLocation;
      const R = 6371000; // Earth's radius in meters
      const dLat = (latitude - companyLat) * Math.PI / 180;
      const dLon = (longitude - companyLon) * Math.PI / 180;
      const a = 
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(companyLat * Math.PI / 180) * Math.cos(latitude * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const distance = R * c; // Distance in meters

      if (distance > radiusMeters) {
        return res.status(403).json({ 
          message: `You are ${Math.round(distance - radiusMeters)}m outside the allowed clock-in location. Please move closer to the office.`,
          distance: Math.round(distance),
          allowedRadius: radiusMeters
        });
      }
    }
    
    // Find the latest check-in record without a checkout
    const attendanceRecord = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .where('attendance.userId = :userId', { userId: requestUser.id })
      .andWhere('attendance.timestamp_out IS NULL')
      .orderBy('attendance.timestamp_in', 'DESC')
      .getOne();

    if (!attendanceRecord) {
      return res.status(400).json({ message: 'Not checked in. Please check in first before checking out' });
    }

    const checkOutTime = getCurrentTimeInEAT();
    const checkOutTimestampString = getEATTimestampString();
    attendanceRecord.timestamp_out = checkOutTimestampString as any;
    
    // Calculate hours worked from the stored timestamps
    // Both times are stored in EAT format - parse WITHOUT conversion
    const checkInTime = parseEATTimestampString(attendanceRecord.timestamp_in as any);
    const checkOutTimeObj = parseEATTimestampString(checkOutTimestampString);
    
    const diffMs = checkOutTimeObj.getTime() - checkInTime.getTime();
    const hoursWorked = diffMs / (1000 * 60 * 60); // Convert to hours
    attendanceRecord.hoursWorked = hoursWorked;
    
    await getRepository(AttendanceRecord).save(attendanceRecord);
    
    res.json({ 
      message: 'Checked out successfully', 
      timestamp: checkOutTimestampString,
      hoursWorked: hoursWorked
    });
  } catch (error) {
    console.error('Error checking out:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get weekly attendance stats (Employee only)
router.get('/attendance/weekly', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ 
      where: { id: (req as any).user.id },
      relations: ['company']
    });
    
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }

    // Get start of current week (Monday) - using EAT timezone
    const now = getCurrentTimeInEAT();
    const dayOfWeek = now.getDay();
    const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek; // If Sunday, go back 6 days, else go to Monday
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() + diff);
    weekStart.setHours(0, 0, 0, 0);

    // Get end of current week (Sunday)
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    // Get attendance records for this week
    const attendanceRecords = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .where('attendance.userId = :userId', { userId: requestUser.id })
      .andWhere('attendance.timestamp_in >= :weekStart', { weekStart })
      .andWhere('attendance.timestamp_in <= :weekEnd', { weekEnd })
      .getMany();

    // Get approved leaves for this week
    const leaveRecords = await getRepository(LeaveRequest)
      .createQueryBuilder('leave')
      .where('leave.employeeId = :employeeId', { employeeId: requestUser.id })
      .andWhere('leave.status = :status', { status: 'Approved' })
      .andWhere('leave.start_date <= :weekEnd', { weekEnd })
      .andWhere('leave.end_date >= :weekStart', { weekStart })
      .getMany();

    // Count leave days in this week
    let leaveDays = 0;
    leaveRecords.forEach(leave => {
      const leaveStart = new Date(Math.max(leave.start_date.getTime(), weekStart.getTime()));
      const leaveEnd = new Date(Math.min(leave.end_date.getTime(), weekEnd.getTime()));
      const days = Math.ceil((leaveEnd.getTime() - leaveStart.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      leaveDays += days;
    });

    // Get company working days
    const company = await getRepository(Company).findOne({ where: { id: requestUser.companyId } });
    const workingDays = company?.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    
    // Calculate total working days in the week up to today (in EAT)
    const today = getCurrentTimeInEAT();
    const endDate = today < weekEnd ? today : weekEnd;
    let totalWorkingDays = 0;
    let currentDate = new Date(weekStart);
    while (currentDate <= endDate) {
      const dayName = currentDate.toLocaleDateString('en-US', { weekday: 'long' });
      if (workingDays.includes(dayName)) {
        totalWorkingDays++;
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }

    // Count unique dates for present days (account for both check-in and check-out dates)
    // This handles overnight shifts where check-out is on a different day than check-in
    const uniqueDates = new Set<string>();
    attendanceRecords.forEach(record => {
      const checkInDate = parseEATTimestampString(record.timestamp_in as any);
      uniqueDates.add(checkInDate.toISOString().split('T')[0]);
      if (record.timestamp_out) {
        const checkOutDate = parseEATTimestampString(record.timestamp_out as any);
        uniqueDates.add(checkOutDate.toISOString().split('T')[0]);
      }
    });
    const presentDays = uniqueDates.size;
    const absentDays = Math.max(0, totalWorkingDays - presentDays - leaveDays);

    res.json({
      presentDays,
      absentDays,
      leaveDays,
      totalWorkingDays,
      workingDays
    });
  } catch (error) {
    console.error('Error fetching weekly attendance:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get attendance history (Employee only)
router.get('/attendance/history', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }

    const { limit = 30 } = req.query;

    const attendanceRecords = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .where('attendance.userId = :userId', { userId: requestUser.id })
      .orderBy('attendance.timestamp_in', 'DESC')
      .getMany();

    // Get company info to calculate lateness
    const employee = await getRepository(User).findOne({ 
      where: { id: requestUser.id },
      relations: ['company']
    });
    
    const company = employee?.company;
    
    // Group records by date and calculate total hours
    const groupedByDate = new Map<string, any>();
    
    attendanceRecords.forEach(record => {
      const checkInDateParsed = parseEATTimestampString(record.timestamp_in as any);
      const date = checkInDateParsed.toISOString().split('T')[0];
      
      if (!groupedByDate.has(date)) {
        groupedByDate.set(date, {
          date,
          checkIns: [],
          totalMinutes: 0,
          status: record.status,
          firstCheckIn: checkInDateParsed,
          lastCheckOut: record.timestamp_out ? parseEATTimestampString(record.timestamp_out as any) : null,
          hasActiveCheckIn: false,
          hoursLateOrEarly: record.hoursLateOrEarly // Capture from first clock-in record
        });
      }
      
      const dayData = groupedByDate.get(date);
      dayData.checkIns.push({
        checkIn: checkInDateParsed,
        checkOut: record.timestamp_out ? parseEATTimestampString(record.timestamp_out as any) : null
      });
      
      // Track if there's an active check-in (no checkout)
      if (!record.timestamp_out) {
        dayData.hasActiveCheckIn = true;
      }
      
      // Calculate duration if checked out
      if (record.timestamp_out) {
        const checkOutParsed = parseEATTimestampString(record.timestamp_out as any);
        const duration = (checkOutParsed.getTime() - checkInDateParsed.getTime()) / (1000 * 60);
        dayData.totalMinutes += duration;
        
        // Update last checkout if this is later
        if (!dayData.lastCheckOut || checkOutParsed > dayData.lastCheckOut) {
          dayData.lastCheckOut = checkOutParsed;
        }
      }
      
      // Update first check-in if this is EARLIER (pick the earliest clock-in of the day for lateness)
      if (checkInDateParsed < dayData.firstCheckIn) {
        dayData.firstCheckIn = checkInDateParsed;
        // Use the hoursLateOrEarly from the FIRST clock-in of the day
        dayData.hoursLateOrEarly = record.hoursLateOrEarly;
      }
    });

    // Convert to array and format
    const formattedRecords = Array.from(groupedByDate.values())
      .slice(0, Number(limit))
      .map((dayData, index) => {
        let hoursLateOrEarly = dayData.hoursLateOrEarly;
        const checkInTime = dayData.firstCheckIn;
        const dayOfWeek = checkInTime.getDay();
        
        // Calculate lateness if not already calculated
        if (hoursLateOrEarly === null && company?.workingHours) {
          try {
            // Get day name from day of week (0 = Sunday, 1 = Monday, etc)
            const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
            const dayName = dayNames[dayOfWeek] as keyof typeof company.workingHours;
            
            const dayHours = company.workingHours[dayName];
            
            if (dayHours && dayHours.enabled && dayHours.start) {
              const [startHour, startMin] = dayHours.start.split(':').map(Number);
              
              // Create a start time for the check-in date
              const startOfDay = new Date(checkInTime);
              startOfDay.setHours(startHour, startMin, 0, 0);
              
              // Calculate actual lateness from start time (not grace period)
              const diffMinutes = (checkInTime.getTime() - startOfDay.getTime()) / (1000 * 60);
              hoursLateOrEarly = diffMinutes / 60; // Convert to hours
            }
          } catch (error) {
            console.error('Error calculating lateness:', error);
            hoursLateOrEarly = null;
          }
        }
        
        // Format lateness display string with grace period consideration
        let lateEarlyStatusDisplay = null;
        if (hoursLateOrEarly !== null && hoursLateOrEarly !== undefined) {
          // Determine grace period for this day
          const gracePeriodMinutes = (dayOfWeek !== 6 && dayOfWeek !== 0) ? 30 : 0;
          const gracePeriodHours = gracePeriodMinutes / 60;
          
          // Calculate hours and minutes from actual lateness
          const hours = Math.floor(Math.abs(hoursLateOrEarly));
          const mins = Math.floor((Math.abs(hoursLateOrEarly) % 1) * 60);
          
          if (hoursLateOrEarly > gracePeriodHours) {
            // Late beyond grace period - show actual lateness
            lateEarlyStatusDisplay = hours > 0 
              ? `${hours}h ${mins}m late`
              : `${mins}m late`;
          } else if (hoursLateOrEarly > 0) {
            // Late but within grace period - show "On time"
            lateEarlyStatusDisplay = 'On time';
          } else if (hoursLateOrEarly < 0) {
            // Early (negative means before start time)
            lateEarlyStatusDisplay = hours > 0 
              ? `${hours}h ${mins}m early`
              : `${mins}m early`;
          } else {
            // Exactly on time
            lateEarlyStatusDisplay = 'On time';
          }
        }
        
        return {
          id: index + 1,
          date: dayData.date,
          checkIn: dayData.firstCheckIn.toISOString(),
          checkOut: dayData.lastCheckOut ? dayData.lastCheckOut.toISOString() : null,
          totalHours: Math.floor(dayData.totalMinutes / 60),
          totalMinutes: Math.round(dayData.totalMinutes % 60),
          status: dayData.status,
          isCurrentlyCheckedIn: dayData.hasActiveCheckIn,
          hoursLateOrEarly,
          lateEarlyStatusDisplay
        };
      });

    res.json({ attendanceRecords: formattedRecords });
  } catch (error) {
    console.error('Error fetching attendance history:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user profile (works for any authenticated user: employee, hr_manager, admin, etc.)
router.get('/profile', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    res.json({
      user: {
        id: requestUser.id,
        name: requestUser.name,
        email: requestUser.email,
        phone: requestUser.phone,
        profileImageUrl: requestUser.profileImageUrl,
        role: requestUser.role,
        companyId: requestUser.companyId,
        annualLeaveBalance: requestUser.annualLeaveBalance,
        sickLeaveBalance: requestUser.sickLeaveBalance
      }
    });
  } catch (error) {
    console.error('Error fetching profile:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get notifications for authenticated user
router.get('/notifications', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const notificationRepo = getRepository(Notification);
    const notifications = await notificationRepo.find({
      where: { userId: requestUser.id },
      order: { createdAt: 'DESC' }
    });

    const unreadCount = notifications.filter(n => !n.isRead).length;

    // Remove type field from response - only needed for styling, not display
    const notificationsWithoutType = notifications.map(({ type, ...rest }) => rest);

    res.json({ 
      notifications: notificationsWithoutType,
      unreadCount
    });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Mark notification as read
router.put('/notifications/:id/read', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const notificationRepo = getRepository(Notification);
    const notification = await notificationRepo.findOne({ where: { id: parseInt(id) } });

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    if (notification.userId !== requestUser.id) {
      return res.status(403).json({ message: 'Access denied to this notification' });
    }

    notification.isRead = true;
    await notificationRepo.save(notification);

    res.json({ message: 'Notification marked as read' });
  } catch (error) {
    console.error('Error marking notification as read:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Mark all notifications as read
router.put('/notifications/read-all', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const notificationRepo = getRepository(Notification);
    await notificationRepo.update(
      { userId: requestUser.id, isRead: false },
      { isRead: true }
    );

    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Error marking notifications as read:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * Update employee profile with optional image upload
 * 
 * URL STORAGE STRATEGY (Critical for multi-platform accessibility):
 * - Images are stored as RELATIVE PATHS: /uploads/profiles/{filename}
 * - This ensures URLs are accessible from:
 *   1. Web Frontend: Uses getImageBaseUrl() to prepend the base URL
 *   2. Android App: Uses UrlBuilder.getProfileImageUrl() to construct full URL
 *   3. Different deployment environments (local dev, staging, production)
 * 
 * Full URL Construction:
 * - Backend serves: {BASE_URL}/uploads/profiles/{filename}
 * - Web/Android builds URL dynamically based on environment config
 * - Relative path + (API_URL - /api suffix) = Full image URL
 */
// Update employee profile
router.put('/profile', authenticateJWT, (req, res, next) => {
  uploadProfileImage.single('profileImage')(req, res, (err: any) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ message: 'File size exceeds 5MB limit' });
      }
      console.error('Multer error:', err);
      return res.status(400).json({ message: 'File upload error: ' + err.message });
    } else if (err) {
      console.error('File upload error:', err);
      return res.status(400).json({ message: 'File upload error: ' + err.message });
    }
    next();
  });
}, async (req, res) => {
  try {
    const { name, email, phone } = req.body;
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const userRepo = getRepository(User);

    // Check if email is being changed and if it's already taken by another user
    if (email && email !== requestUser.email) {
      const existingUser = await userRepo.findOne({ where: { email } });
      if (existingUser && existingUser.id !== requestUser.id) {
        return res.status(400).json({ message: 'Email already in use' });
      }
      requestUser.email = email;
    }

    if (name !== undefined) requestUser.name = name;
    if (phone !== undefined) requestUser.phone = phone;

    // Handle profile image upload
    if (req.file) {
      try {
        // Cloudinary returns the full URL in req.file.path or req.file.secure_url
        // Store the Cloudinary URL directly (it's permanently accessible)
        const cloudinaryUrl = (req.file as any).secure_url || (req.file as any).path;
        if (cloudinaryUrl) {
          requestUser.profileImageUrl = cloudinaryUrl;
        } else {
          console.error('No Cloudinary URL in upload response');
          return res.status(500).json({ message: 'Failed to get image URL from cloud storage' });
        }
      } catch (uploadErr) {
        console.error('Error handling profile image upload:', uploadErr);
        return res.status(500).json({ message: 'Failed to process image upload' });
      }
    }

    await userRepo.save(requestUser);

    res.json({ 
      message: 'Profile updated successfully',
      user: {
        id: requestUser.id,
        name: requestUser.name,
        email: requestUser.email,
        phone: requestUser.phone,
        profileImageUrl: requestUser.profileImageUrl,
        role: requestUser.role
      }
    });
  } catch (error) {
    console.error('Error updating profile:', error);
    const errorMessage = error instanceof Error ? error.message : 'Server error';
    res.status(500).json({ message: 'Failed to update profile: ' + errorMessage });
  }
});

// Get my payslips (Employee)
router.get('/my-payslips', authenticateJWT, async (req, res) => {
  try {
    const userId = (req as any).user.id;

    const requestUser = await getRepository(User).findOne({ where: { id: userId } });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }

    const payslipRepo = getRepository(Payslip);
    const payslips = await payslipRepo.find({
      where: { employeeId: userId },
      order: { createdAt: 'DESC' },
    });

    res.json({ payslips, count: payslips.length });
  } catch (error) {
    console.error('Error fetching employee payslips:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Download my payslip PDF (Employee)
router.get('/payslips/:payslipId/download', authenticateJWT, async (req, res) => {
  try {
    const { payslipId } = req.params;
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user || user.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }

    const payslip = await getRepository(Payslip).findOne({
      relations: ['employee', 'company'],
      where: { id: Number(payslipId), employeeId: userId },
    });

    if (!payslip) {
      return res.status(404).json({ message: 'Payslip not found or access denied' });
    }

    // Validate payslip has required data
    if (!payslip.employee || !payslip.company) {
      console.error('Payslip missing relations - employee or company', { payslipId, userId });
      return res.status(500).json({ message: 'Payslip data incomplete' });
    }

    // Generate PDF dynamically using WorkFlex branding
    const PDFDocument = require('pdfkit');
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    let responseStarted = false;

    // Set response headers
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="payslip_${payslip.id}.pdf"`);

    // Handle any errors during PDF generation
    doc.on('error', (err: any) => {
      console.error('PDF generation error:', err);
      if (!responseStarted) {
        res.status(500).json({ message: 'Failed to generate PDF' });
      }
    });

    res.on('error', (err: any) => {
      console.error('Response error during PDF download:', err);
      doc.end();
    });

    // Pipe the PDF to the response
    responseStarted = true;
    doc.pipe(res);

    const leftCol = 40;
    const rightCol = 300;
    const earningsColWidth = 250;

    // ========== GOLD TOP BORDER (WorkFlex Brand) ==========
    doc.rect(0, 0, doc.page.width, 15).fill('#FFC20E');
    doc.rect(0, 15, doc.page.width, 20).fill('#1a1a1a');

    // ========== HEADER SECTION ==========
    doc.moveDown(0.5);
    doc.fontSize(18).font('Helvetica-Bold').fillColor('white')
       .text(payslip.company?.name || 'Company Name', 40, 22, { align: 'left' });
    
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                        'July', 'August', 'September', 'October', 'November', 'December'];
    const payPeriodStart = new Date(payslip.payPeriodStart);
    const periodText = `${monthNames[payPeriodStart.getMonth()]} ${payPeriodStart.getFullYear()}`;
    doc.fontSize(12).font('Helvetica-Bold').fillColor('#FFC20E')
       .text(`PAYSLIP FOR ${periodText.toUpperCase()}`, 40, 22, { align: 'center' });

    doc.moveDown(0.8);
    doc.y = 50;

    // ========== EMPLOYEE DETAILS GRID ==========
    const startY = doc.y;
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#374151')
       .text('EMPLOYEE INFORMATION', leftCol, startY);
    
    doc.moveDown(0.5);
    const detailsY = doc.y;
    
    doc.fontSize(8).font('Helvetica').fillColor('#6b7280');
    doc.text('Employee Name:', leftCol, detailsY);
    doc.text('Employee Number:', leftCol, detailsY + 12);
    doc.text('Email:', leftCol, detailsY + 24);
    doc.text('Bank Account:', leftCol, detailsY + 36);
    
    doc.font('Helvetica-Bold').fillColor('black');
    doc.text(payslip.employee?.name || 'N/A', leftCol + 100, detailsY);
    doc.text(payslip.employee?.employeeNumber || 'N/A', leftCol + 100, detailsY + 12);
    doc.text(payslip.employee?.email || 'N/A', leftCol + 100, detailsY + 24);
    doc.text('N/A', leftCol + 100, detailsY + 36);

    doc.font('Helvetica').fillColor('#6b7280');
    doc.text('KRA PIN:', rightCol, detailsY);
    doc.text('Bank:', rightCol, detailsY + 12);
    doc.text('Account No:', rightCol, detailsY + 24);
    doc.text('Pay Period:', rightCol, detailsY + 36);
    
    doc.font('Helvetica-Bold').fillColor('black');
    doc.text('N/A', rightCol + 70, detailsY);
    doc.text('N/A', rightCol + 70, detailsY + 12);
    doc.text('N/A', rightCol + 70, detailsY + 24);
    doc.text(periodText, rightCol + 70, detailsY + 36);

    doc.y = detailsY + 55;
    doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#FFC20E');
    doc.moveDown(1.2);

    // ========== FINANCIAL CORE: 2-COLUMN SPLIT ==========
    const financeStartY = doc.y;
    
    // LEFT COLUMN: EARNINGS
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
       .text('EARNINGS', leftCol, financeStartY);
    
    doc.moveDown(0.5);
    let earningsY = doc.y;
    
    doc.rect(leftCol, earningsY, earningsColWidth, 15).fill('#f9fafb');
    doc.fontSize(7).font('Helvetica-Bold').fillColor('#6b7280')
       .text('Description', leftCol + 5, earningsY + 4)
       .text('Amount (KES)', leftCol + 170, earningsY + 4, { align: 'right', width: 70 });
    
    earningsY += 18;
    const basicSalary = payslip.basicSalary || 0;
    doc.fontSize(8).font('Helvetica').fillColor('black')
       .text('Basic Salary', leftCol + 5, earningsY)
       .font('Courier').text(basicSalary.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                             leftCol + 170, earningsY, { align: 'right', width: 70 });
    earningsY += 12;
    
    if (payslip.allowances && payslip.allowances.length > 0) {
      for (const allowance of payslip.allowances) {
        const allowanceName = (allowance as any).customAllowanceName || (allowance as any).allowanceType || 'Allowance';
        const allowanceAmount = (allowance as any).amount || 0;
        doc.font('Helvetica').text(allowanceName, leftCol + 5, earningsY);
        doc.font('Courier').text(Number(allowanceAmount).toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                 leftCol + 170, earningsY, { align: 'right', width: 70 });
        earningsY += 12;
      }
    }
    
    doc.moveTo(leftCol, earningsY).lineTo(leftCol + earningsColWidth, earningsY).stroke('#d1d5db');
    earningsY += 5;
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
       .text('GROSS SALARY', leftCol + 5, earningsY)
       .font('Courier-Bold').text((payslip.grossSalary || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                  leftCol + 170, earningsY, { align: 'right', width: 70 });
    
    // RIGHT COLUMN: STATUTORY DEDUCTIONS
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
       .text('STATUTORY DEDUCTIONS', rightCol, financeStartY);
    
    let deductionsY = financeStartY + 18;
    doc.rect(rightCol, deductionsY, earningsColWidth, 15).fill('#f9fafb');
    doc.fontSize(7).font('Helvetica-Bold').fillColor('#6b7280')
       .text('Description', rightCol + 5, deductionsY + 4)
       .text('Amount (KES)', rightCol + 170, deductionsY + 4, { align: 'right', width: 70 });
    
    deductionsY += 18;
    const payeDeduction = payslip.deductions?.find((d: any) => d.type === 'PAYE');
    const otherDeductions = payslip.deductions?.filter((d: any) => d.type !== 'PAYE') || [];
    
    otherDeductions.forEach((deduction: any) => {
      doc.fontSize(8).font('Helvetica').fillColor('black')
         .text(deduction.name, rightCol + 5, deductionsY);
      doc.font('Courier').text(Number(deduction.amount || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                               rightCol + 170, deductionsY, { align: 'right', width: 70 });
      deductionsY += 12;
    });

    const taxableIncome = (payslip.grossSalary || 0) - otherDeductions.reduce((sum: number, d: any) => sum + (d.amount || 0), 0);
    doc.moveTo(rightCol, deductionsY).lineTo(rightCol + earningsColWidth, deductionsY).stroke('#d1d5db');
    deductionsY += 5;
    doc.fontSize(8).font('Helvetica-Bold').fillColor('#374151')
       .text('TAXABLE INCOME', rightCol + 5, deductionsY)
       .font('Courier-Bold').text(taxableIncome.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                  rightCol + 170, deductionsY, { align: 'right', width: 70 });
    
    const maxColumnY = Math.max(earningsY + 25, deductionsY + 20);
    doc.y = maxColumnY;
    doc.moveDown(1);

    // ========== PAYE TAX CALCULATION BLOCK ==========
    if (payeDeduction) {
      doc.moveDown(0.5);
      const taxBlockY = doc.y;
      
      doc.rect(leftCol, taxBlockY, doc.page.width - 80, 18).fillAndStroke('#FFFAE6', '#FFC20E');
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
         .text('PAYE TAX CALCULATION (2025 Kenya Finance Act)', leftCol + 10, taxBlockY + 4);
      
      let taxTableY = taxBlockY + 22;
      doc.rect(leftCol, taxTableY, doc.page.width - 80, 12).fill('#f3f4f6');
      doc.fontSize(7).font('Helvetica-Bold').fillColor('#6b7280')
         .text('Tax Band', leftCol + 5, taxTableY + 2, { width: 110 })
         .text('Amount (KES)', leftCol + 120, taxTableY + 2, { width: 60 })
         .text('Rate', leftCol + 185, taxTableY + 2, { width: 35 })
         .text('Tax (KES)', leftCol + 225, taxTableY + 2, { width: 70 });
      
      taxTableY += 14;
      const taxBands = [
        { range: '0 - 24,000', rate: 10 },
        { range: '24,001 - 32,333', rate: 25 },
        { range: '32,334 - 500,000', rate: 30 }
      ];
      
      doc.fontSize(7).font('Helvetica').fillColor('#1a1a1a');
      taxBands.forEach((band) => {
        doc.text(band.range, leftCol + 5, taxTableY, { width: 110 });
        doc.text('—', leftCol + 120, taxTableY, { width: 60 });
        doc.text(`${band.rate}%`, leftCol + 185, taxTableY, { width: 35 });
        doc.text('—', leftCol + 225, taxTableY, { width: 70 });
        taxTableY += 10;
      });
      
      doc.moveTo(leftCol, taxTableY).lineTo(doc.page.width - 40, taxTableY).stroke('#e5e7eb');
      taxTableY += 3;
      
      doc.fontSize(8).font('Helvetica').fillColor('#1a1a1a')
         .text('  PAYE Before Relief', leftCol + 5, taxTableY);
      const payeBeforeRelief = (payeDeduction.amount || 0) + 2400;
      doc.font('Courier').text(payeBeforeRelief.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                               leftCol + 225, taxTableY, { align: 'right', width: 70 });
      taxTableY += 10;
      
      doc.fontSize(8).font('Helvetica').fillColor('#1a1a1a')
         .text('  Less: Personal Relief', leftCol + 5, taxTableY);
      doc.font('Courier').text('2,400.00', leftCol + 225, taxTableY, { align: 'right', width: 70 });
      taxTableY += 12;
      
      doc.moveTo(leftCol, taxTableY - 2).lineTo(doc.page.width - 40, taxTableY - 2).stroke('#1a1a1a');
      const payeAmount = payeDeduction.amount || 0;
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#FFC20E')
         .text('PAYE TAX DUE', leftCol + 5, taxTableY);
      doc.font('Courier-Bold').text(payeAmount.toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                    leftCol + 225, taxTableY, { align: 'right', width: 70 });
      
      doc.y = taxTableY + 15;
    }

    doc.moveDown(1);

    // ========== TOTAL DEDUCTIONS & NET PAY ==========
    doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#FFC20E');
    doc.moveDown(0.8);
    
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#dc2626')
       .text('TOTAL DEDUCTIONS', leftCol, doc.y)
       .font('Courier-Bold').text((payslip.totalDeductions || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 }), 
                                  doc.page.width - 200, doc.y, { align: 'right', width: 150 });
    
    doc.moveDown(1.2);
    
    doc.moveTo(leftCol, doc.y - 12).lineTo(doc.page.width - 40, doc.y - 12).stroke('#FFC20E');
    doc.moveTo(leftCol, doc.y - 9).lineTo(doc.page.width - 40, doc.y - 9).stroke('#FFC20E');
    doc.rect(leftCol, doc.y - 5, doc.page.width - 80, 35).fill('#FFFAE6');
    doc.fontSize(14).font('Helvetica-Bold').fillColor('#1a1a1a')
       .text('NET PAY', leftCol + 10, doc.y)
       .fontSize(18).font('Courier-Bold').fillColor('#FFC20E').text(`KES ${(payslip.netSalary || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 })}`, 
                                                doc.page.width - 250, doc.y, { align: 'right', width: 200 });
    
    doc.moveDown(2.5);

    // ========== FOOTER: STAMP AREA & COMPANY CONTACT INFO ==========
    doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#FFC20E');
    doc.moveDown(0.8);
    
    const stampAreaY = doc.y;
    doc.rect(leftCol, stampAreaY, 140, 40).stroke('#d1d5db');
    doc.fontSize(7).font('Helvetica').fillColor('#9ca3af')
       .text('AUTHORIZED STAMP', leftCol + 5, stampAreaY + 15, { align: 'center', width: 130 });
    
    doc.fontSize(8).font('Helvetica-Bold').fillColor('#FFC20E')
       .text('✓ AUTHORIZED', doc.page.width - 200, stampAreaY + 5);
    doc.fontSize(6).font('Helvetica').fillColor('#9ca3af')
       .text('WorkFlex Payroll System', doc.page.width - 200, stampAreaY + 18)
       .text(`Generated: ${new Date().toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}`, 
             doc.page.width - 200, stampAreaY + 28);
    
    const footerStartY = doc.page.height - 40;
    doc.y = footerStartY;
    doc.moveTo(leftCol, doc.y).lineTo(doc.page.width - 40, doc.y).stroke('#FFC20E');
    doc.moveDown(0.4);
    
    doc.fontSize(7).font('Helvetica').fillColor('#6b7280')
       .text(`${payslip.company?.name} | Phone: ${payslip.company?.phone || 'N/A'} | Email: ${payslip.company?.email || 'N/A'}`, 
             leftCol, doc.y, { align: 'center', width: doc.page.width - 80 });
    doc.text(`${payslip.company?.address || 'N/A'} | Website: ${payslip.company?.website || 'www.workflex.co.ke'}`, 
             leftCol, doc.y, { align: 'center', width: doc.page.width - 80 });
    
    doc.fontSize(6).font('Helvetica').fillColor('#9ca3af')
       .text('This is a computer-generated payslip. Document Reference: PAY-' + payslip.id, 
             leftCol, doc.y, { align: 'center', width: doc.page.width - 80 });

    // Finalize the PDF
    doc.end();
  } catch (error) {
    console.error('Error downloading payslip:', error);
    if (!res.headersSent) {
      res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
    }
  }
});

  // Upcoming holidays (Employee view-only)
  router.get('/holidays/upcoming', authenticateJWT, async (req, res) => {
    try {
      const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
      if (!requestUser || requestUser.role !== 'employee') {
        return res.status(403).json({ message: 'Access denied. Employee only.' });
      }

      // Today in business timezone (EAT) formatted as YYYY-MM-DD
      const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });

      const holidayRepo = getRepository(Holiday);
      let query = holidayRepo.createQueryBuilder('holiday')
        .where('holiday.date >= :today', { today: todayStr })
        .orderBy('holiday.date', 'ASC');

      // Show company-specific and default holidays; if no company, show default only
      if (requestUser.companyId) {
        query = query.andWhere('(holiday.isDefault = :isDefault OR holiday.companyId = :companyId)', {
          isDefault: true,
          companyId: requestUser.companyId,
        });
      } else {
        query = query.andWhere('holiday.isDefault = :isDefault', { isDefault: true });
      }

      const holidays = await query.getMany();

      // Return minimal fields for view-only
      const result = holidays.map(h => ({
        id: h.id,
        name: h.name,
        date: h.date,
        isRecurring: !!h.isRecurring,
        createdAt: h.createdAt,
        updatedAt: h.updatedAt,
      }));

      res.json(result);
    } catch (error) {
      console.error('Error fetching upcoming holidays:', error);
      res.status(500).json({ message: 'Server error' });
    }
  });

// Get leave policies for employee's company
router.get('/leave-policies', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }

    const policyRepository = getRepository(LeavePolicy);
    const policies = await policyRepository.find({
      where: { companyId: requestUser.companyId, isActive: true },
      order: { leaveType: 'ASC' }
    });

    res.json(policies);
  } catch (error) {
    console.error('Error fetching leave policies:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;