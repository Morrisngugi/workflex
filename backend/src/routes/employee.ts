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
import { PayslipPDFService } from '../services/PayslipPDFService';
import { PayslipService } from '../services/PayslipService';
import axios from 'axios';
import { existsSync, readFileSync } from 'fs';
import PDFDocument from 'pdfkit';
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
    console.log(`[LEAVE_REQUEST] New leave request from user ${(req as any).user.id} - Type: ${type}`);
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || (requestUser.role !== 'employee' && requestUser.role !== 'department_head')) {
      return res.status(403).json({ message: 'Access denied. Employee or department head only.' });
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

// Get employee's own leave requests (employee and department_head can view their own)
router.get('/leave-requests', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || (requestUser.role !== 'employee' && requestUser.role !== 'department_head')) {
      return res.status(403).json({ message: 'Access denied. Employee or department head only.' });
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
    if (!requestUser || !['employee', 'department_head', 'hr_manager', 'hr_officer'].includes(requestUser.role)) {
      return res.status(403).json({ message: 'Access denied.' });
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

const findShiftByCheckIn = (
  checkInTime: Date,
  shifts: Array<{ start: string; end: string }>
): { start: string; end: string } | null => {
  const checkInMinutes = checkInTime.getHours() * 60 + checkInTime.getMinutes();
  let best: { start: string; end: string } | null = null;
  let bestDistance = Number.MAX_SAFE_INTEGER;

  for (const shift of shifts) {
    const start = parseTimeToMinutes(shift.start);
    const end = parseTimeToMinutes(shift.end);
    if (checkInMinutes >= start && checkInMinutes <= end + 60) {
      return shift;
    }
    const distance = Math.abs(checkInMinutes - start);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = shift;
    }
  }

  return best;
};

const findShiftBySelection = (
  selectedStart: string | undefined,
  selectedEnd: string | undefined,
  shifts: Array<{ start: string; end: string }>
): { start: string; end: string } | null => {
  if (!selectedStart || !selectedEnd) {
    return null;
  }
  return shifts.find((shift) => shift.start === selectedStart && shift.end === selectedEnd) || null;
};

const getOpenShifts = (
  shifts: Array<{ start: string; end: string }>,
  currentDate: Date
): Array<{ start: string; end: string }> => {
  const currentMinutes = currentDate.getHours() * 60 + currentDate.getMinutes();
  return shifts.filter((shift) => {
    const startMinutes = parseTimeToMinutes(shift.start);
    const endMinutes = parseTimeToMinutes(shift.end);
    
    // Determine early check-in window (2 hours before shift start)
    const openWindowStart = startMinutes - 120;
    const closeWindowEnd = endMinutes + 30;
    
    // Check if this is an overnight shift (crosses midnight)
    const isOvernightShift = endMinutes < startMinutes;
    
    if (isOvernightShift) {
      // For overnight shifts: valid if currentMinutes >= openWindowStart OR currentMinutes <= closeWindowEnd
      return currentMinutes >= openWindowStart || currentMinutes <= closeWindowEnd;
    } else {
      // For day shifts: valid if within the window range
      return currentMinutes >= openWindowStart && currentMinutes <= closeWindowEnd;
    }
  });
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
  const dayConfig = workingHours && workingHours[dayLower] ? workingHours[dayLower] : null;
  const todayShifts = getDayShifts(dayConfig, isWorkingDay, clockInTime, clockOutTime);
  
  if (!todayShifts.length) {
    // Find next working day
    let nextWorkingDate = new Date(now);
    let daysChecked = 0;
    
    while (daysChecked < 7) {
      nextWorkingDate.setDate(nextWorkingDate.getDate() + 1);
      const nextDayName = nextWorkingDate.toLocaleDateString('en-US', { weekday: 'long' });
      const nextDayLower = nextDayName.toLowerCase();
      const nextIsWorkingDay = workingDays.includes(nextDayName);
      const nextDayConfig = workingHours && workingHours[nextDayLower] ? workingHours[nextDayLower] : null;
      const nextDayShifts = getDayShifts(nextDayConfig, nextIsWorkingDay, clockInTime, clockOutTime);
      
      if (nextDayShifts.length) {
        return {
          allowed: false,
          reason: `${dayName} is not a working day. Resume on ${nextDayName} at ${nextDayShifts[0].start}`
        };
      }
      daysChecked++;
    }

    return { allowed: false, reason: `${dayName} is not a working day` };
  }

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const windows = todayShifts.map((shift) => {
    const startMinutes = parseTimeToMinutes(shift.start);
    const endMinutes = parseTimeToMinutes(shift.end);
    
    // Determine early check-in window based on shift start time
    // Morning shift (starts before 12:00): 1 hour early
    // Evening/Night shift (starts at or after 12:00): 30 minutes early
    const isMorningShift = startMinutes < 720; // 720 = 12:00 in minutes
    const earlyCheckInMinutes = isMorningShift ? 60 : 30;
    
    // Check if this is an overnight shift (crosses midnight)
    const isOvernightShift = endMinutes < startMinutes;
    
    return {
      ...shift,
      startMinutes,
      endMinutes,
      isOvernightShift,
      openWindowStart: startMinutes - earlyCheckInMinutes,
      closeWindowEnd: endMinutes + 30,
    };
  });

  // Find current window - handle overnight shifts specially
  const currentWindow = windows.find(window => {
    if (window.isOvernightShift) {
      // For overnight shifts: valid if currentMinutes >= openWindowStart OR currentMinutes <= closeWindowEnd
      // This allows 4:30pm-5:30am to work properly
      return currentMinutes >= window.openWindowStart || currentMinutes <= window.closeWindowEnd;
    } else {
      // For day shifts: valid if within the window range
      return currentMinutes >= window.openWindowStart && currentMinutes <= window.closeWindowEnd;
    }
  });
  if (currentWindow) {
    return {
      allowed: true,
      reason: `Clock-in available • Work hours: ${currentWindow.start}-${currentWindow.end}`
    };
  }

  const nextWindow = windows.find(window => currentMinutes < window.openWindowStart);
  if (nextWindow) {
    const readyTimeStr = formatMinutesToTime(nextWindow.openWindowStart);
    const untilMinutes = nextWindow.openWindowStart - currentMinutes;
    const hoursUntil = Math.floor(untilMinutes / 60);
    const minutesUntil = untilMinutes % 60;
    const untilStr = hoursUntil > 0 ? `${hoursUntil}h ${minutesUntil}m` : `${minutesUntil}m`;

    return {
      allowed: false,
      reason: `Too early. Clock-in opens at ${readyTimeStr} (in ${untilStr})`
    };
  }

  // All shifts for today have passed, find the next working day
  let nextWorkingDate = new Date(now);
  let daysChecked = 0;
  
  while (daysChecked < 7) {
    nextWorkingDate.setDate(nextWorkingDate.getDate() + 1);
    const nextDayName = nextWorkingDate.toLocaleDateString('en-US', { weekday: 'long' });
    const nextDayLower = nextDayName.toLowerCase();
    const nextIsWorkingDay = workingDays.includes(nextDayName);
    const nextDayConfig = workingHours && workingHours[nextDayLower] ? workingHours[nextDayLower] : null;
    const nextDayShifts = getDayShifts(nextDayConfig, nextIsWorkingDay, clockInTime, clockOutTime);

    if (nextDayShifts.length) {
      return {
        allowed: false,
        reason: `Work session closed. Resume on ${nextDayName} at ${nextDayShifts[0].start}`
      };
    }
    daysChecked++;
  }

  return { allowed: false, reason: `${dayName} is not a working day` };
};

// Check if clock-in is allowed (GET)
// Everyone can now clock in/out. CEO and HR have optional attendance.
router.get('/check-in/is-allowed', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({
      where: { id: (req as any).user.id },
      relations: ['company']
    });

    if (!requestUser || !requestUser.company) {
      return res.status(403).json({ message: 'Access denied' });
    }

    // Everyone can clock in/out now. Mark CEO and HR as optional.
    const isOptional = ['ceo', 'hr_manager', 'hr_officer'].includes(requestUser.role);

    const company = requestUser.company;
    const clockInTime = company.clockInTime || '08:00';
    const clockOutTime = company.clockOutTime || '17:00';
    const workingDays = company.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const workingHours = company.workingHours;

    const currentTime = getCurrentTimeInEAT();
    const dayName = currentTime.toLocaleDateString('en-US', { weekday: 'long' });
    const dayLower = dayName.toLowerCase();
    const todayShifts = getDayShifts(
      workingHours && (workingHours as any)[dayLower] ? (workingHours as any)[dayLower] : null,
      workingDays.includes(dayName),
      clockInTime,
      clockOutTime
    );
    const openShifts = getOpenShifts(todayShifts, currentTime);
    const result = isClockInAllowed(clockInTime, clockOutTime, workingDays, workingHours, currentTime);

    // Check for clock-out reminder: show reminder 20 minutes past shift end
    let showClockOutReminder = false;
    const activeCheckIn = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .where('attendance.userId = :userId', { userId: requestUser.id })
      .andWhere('attendance.timestamp_out IS NULL')
      .orderBy('attendance.timestamp_in', 'DESC')
      .getOne();

    if (activeCheckIn && activeCheckIn.shiftEnd) {
      const [endHour, endMin] = activeCheckIn.shiftEnd.split(':').map(Number);
      const shiftEndTime = new Date(currentTime);
      shiftEndTime.setHours(endHour, endMin, 0, 0);
      
      // Check if current time is >= 20 minutes past shift end
      const twentyMinutesPastEnd = new Date(shiftEndTime.getTime() + 20 * 60 * 1000);
      if (currentTime >= twentyMinutesPastEnd) {
        showClockOutReminder = true;
      }
    }

    res.json({
      allowed: result.allowed,
      reason: result.reason,
      clockInTime,
      clockOutTime,
      workingDays,
      availableShifts: todayShifts,
      openShifts,
      requiresShiftSelection: todayShifts.length > 1,
      isOptionalAttendance: isOptional,
      showClockOutReminder
    });
  } catch (error) {
    console.error('Error checking clock-in availability:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Check in (Everyone can check-in)
// CEO and HR attendance is optional. All other roles have mandatory or standard attendance.
router.post('/check-in', authenticateJWT, async (req, res) => {
  try {
    const { latitude, longitude, shiftStart, shiftEnd } = req.body;
    
    const requestUser = await getRepository(User).findOne({ 
      where: { id: (req as any).user.id },
      relations: ['company']
    });
    
    // Allow all authenticated users to check-in
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    // Validate location if company has clock-in locations set (multi-location support)
    if (Array.isArray(requestUser.company?.clockInLocations) && requestUser.company.clockInLocations.length > 0) {
      if (typeof latitude !== 'number' || typeof longitude !== 'number') {
        return res.status(400).json({ message: 'Location coordinates are required for check-in' });
      }

      // Find any enabled location within allowed radius
      const R = 6371000; // Earth's radius in meters
      const locations = requestUser.company.clockInLocations.filter(loc => loc.enabled);
      let found = false;
      let closest = null;
      let minDistance = Infinity;
      for (const loc of locations) {
        const dLat = (latitude - loc.latitude) * Math.PI / 180;
        const dLon = (longitude - loc.longitude) * Math.PI / 180;
        const a = 
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(loc.latitude * Math.PI / 180) * Math.cos(latitude * Math.PI / 180) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distance = R * c;
        if (distance <= loc.radiusMeters) {
          found = true;
          break;
        }
        if (distance - loc.radiusMeters < minDistance) {
          minDistance = distance - loc.radiusMeters;
          closest = loc;
        }
      }
      if (!found) {
        return res.status(403).json({
          message: closest
            ? `You are ${Math.round(minDistance)}m outside the allowed clock-in location (${closest.name || 'Office'}). Please move closer to the office.`
            : 'You are outside the allowed clock-in locations. Please move closer to the office.',
          distance: closest ? Math.round(minDistance + closest.radiusMeters) : undefined,
          allowedRadius: closest ? closest.radiusMeters : undefined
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
    const company = requestUser.company;
    const clockInTime = company?.clockInTime || '08:00';
    const clockOutTime = company?.clockOutTime || '17:00';
    const workingDays = company?.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const workingHours = company?.workingHours;
    const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const todayKey = dayNames[eatTime.getDay()];
    const todayHours = workingHours ? (workingHours as any)[todayKey] : null;
    const isWorkingDay = workingDays.includes(todayKey.charAt(0).toUpperCase() + todayKey.slice(1));
    const todayShifts = getDayShifts(todayHours, isWorkingDay, clockInTime, clockOutTime);

    if (!todayShifts.length) {
      return res.status(400).json({ message: 'No shift schedule is configured for today. Please contact HR or your manager.' });
    }

    const checkInAvailability = isClockInAllowed(clockInTime, clockOutTime, workingDays, workingHours, eatTime);
    if (!checkInAvailability.allowed) {
      return res.status(400).json({ message: checkInAvailability.reason });
    }

    let selectedShift = findShiftBySelection(shiftStart, shiftEnd, todayShifts);
    
    // Auto-select shift for optional attendance or when no explicit selection made
    if (!selectedShift) {
      if (todayShifts.length === 1) {
        selectedShift = todayShifts[0];
      } else {
        // For multi-shift: auto-select based on current time
        // 1. First try to find an open shift (within early check-in window)
        const openShifts = getOpenShifts(todayShifts, eatTime);
        if (openShifts.length > 0) {
          selectedShift = openShifts[0];
        } else {
          // 2. If no open shift, find the latest shift that has already started
          const currentMinutes = eatTime.getHours() * 60 + eatTime.getMinutes();
          const shiftsAfterCurrentTime = todayShifts
            .map(shift => {
              const startMinutes = parseTimeToMinutes(shift.start);
              return { shift, startMinutes, diff: startMinutes - currentMinutes };
            })
            .filter(item => item.diff <= 0) // Shifts that have started or are starting now
            .sort((a, b) => b.diff - a.diff); // Sort by most recent start time
          
          if (shiftsAfterCurrentTime.length > 0) {
            selectedShift = shiftsAfterCurrentTime[0].shift;
          } else {
            // 3. If no shift has started yet, use the first shift of the day
            selectedShift = todayShifts[0];
          }
        }
      }
    }

    const isSelectedShiftOpen = getOpenShifts([selectedShift], eatTime).length > 0;
    if (!isSelectedShiftOpen && shiftStart && shiftEnd) {
      // Only reject if user explicitly selected a shift that's closed
      return res.status(400).json({ message: 'Selected shift is not open for check-in at this time.' });
    }

    let hoursLateOrEarly = null;
    let lateEarlyStatus: { type: 'late' | 'early' | 'ontime'; minutes: number; display: string } | null = null;

    if (selectedShift) {
      const [startHour, startMinute] = selectedShift.start.split(':').map(Number);
      const expectedStartTime = new Date(eatTime);
      expectedStartTime.setHours(startHour, startMinute, 0, 0);

      const diffMs = eatTime.getTime() - expectedStartTime.getTime();
      const diffMinutes = diffMs / (1000 * 60);
      hoursLateOrEarly = diffMs / (1000 * 60 * 60); // Convert to hours

      // Apply grace period: 10 minutes every day (when there's a working shift)
      const gracePeriodMinutes = 10;
      const adjustedDiffMinutes = diffMinutes - gracePeriodMinutes;

      if (adjustedDiffMinutes > 0) {
        const hours = Math.floor(adjustedDiffMinutes / 60);
        const mins = Math.floor(adjustedDiffMinutes % 60);
        const display = hours > 0
          ? `${hours}h ${mins}m late`
          : `${mins}m late`;
        lateEarlyStatus = { type: 'late', minutes: adjustedDiffMinutes, display };
      } else if (adjustedDiffMinutes < 0) {
        const absMinutes = Math.abs(adjustedDiffMinutes);
        const hours = Math.floor(absMinutes / 60);
        const mins = Math.floor(absMinutes % 60);
        const display = hours > 0
          ? `${hours}h ${mins}m early`
          : `${mins}m early`;
        lateEarlyStatus = { type: 'early', minutes: absMinutes, display };
      } else {
        lateEarlyStatus = { type: 'ontime', minutes: 0, display: 'On time' };
      }
    }

    const attendanceRepo = getRepository(AttendanceRecord);
    const attendance = attendanceRepo.create({
      user: requestUser,
      timestamp_in: eatTimestampString as any,
      status: 'present',
      shiftStart: selectedShift?.start,
      shiftEnd: selectedShift?.end,
      ...(hoursLateOrEarly !== null && { hoursLateOrEarly })
    });

    await attendanceRepo.save(attendance);
    
    res.json({ 
      message: 'Checked in successfully', 
      checkInTime: eatTimestampString,
      hoursLateOrEarly,
      lateEarlyStatus,
      shiftStart: selectedShift?.start,
      shiftEnd: selectedShift?.end
    });
  } catch (error) {
    console.error('Error checking in:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Check out (Everyone can check-out)
router.post('/check-out', authenticateJWT, async (req, res) => {
  try {
    const { latitude, longitude } = req.body;
    
    const requestUser = await getRepository(User).findOne({ 
      where: { id: (req as any).user.id },
      relations: ['company']
    });
    
    // Allow all authenticated users to check-out
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    // Validate location if company has clock-in locations set (multi-location support)
    if (Array.isArray(requestUser.company?.clockInLocations) && requestUser.company.clockInLocations.length > 0) {
      if (typeof latitude !== 'number' || typeof longitude !== 'number') {
        return res.status(400).json({ message: 'Location coordinates are required for check-out' });
      }

      // Find any enabled location within allowed radius
      const R = 6371000; // Earth's radius in meters
      const locations = requestUser.company.clockInLocations.filter(loc => loc.enabled);
      let found = false;
      let closest = null;
      let minDistance = Infinity;
      for (const loc of locations) {
        const dLat = (latitude - loc.latitude) * Math.PI / 180;
        const dLon = (longitude - loc.longitude) * Math.PI / 180;
        const a = 
          Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(loc.latitude * Math.PI / 180) * Math.cos(latitude * Math.PI / 180) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distance = R * c;
        if (distance <= loc.radiusMeters) {
          found = true;
          break;
        }
        if (distance - loc.radiusMeters < minDistance) {
          minDistance = distance - loc.radiusMeters;
          closest = loc;
        }
      }
      if (!found) {
        return res.status(403).json({
          message: closest
            ? `You are ${Math.round(minDistance)}m outside the allowed clock-in location (${closest.name || 'Office'}). Please move closer to the office.`
            : 'You are outside the allowed clock-in locations. Please move closer to the office.',
          distance: closest ? Math.round(minDistance + closest.radiusMeters) : undefined,
          allowedRadius: closest ? closest.radiusMeters : undefined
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
    
    let diffMs = checkOutTimeObj.getTime() - checkInTime.getTime();
    
    // Handle overnight shifts: if negative, add 24 hours
    if (diffMs < 0) {
      diffMs += 24 * 60 * 60 * 1000;
    }
    
    let hoursWorked = diffMs / (1000 * 60 * 60); // Convert to hours
    
    // Cap hours worked based on company's configured working hours for the day
    if (requestUser.company?.workingHours) {
        const dayOfWeek = checkInTime.getDay(); // 0 = Sunday, 1 = Monday, etc.
      const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const dayKey = dayNames[dayOfWeek];
      const dayConfig = (requestUser.company.workingHours as any)[dayKey];
      const workingDays = requestUser.company.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
      const isWorkingDay = workingDays.includes(dayKey.charAt(0).toUpperCase() + dayKey.slice(1));
      const shifts = getDayShifts(dayConfig, isWorkingDay, requestUser.company.clockInTime || '08:00', requestUser.company.clockOutTime || '17:00');

      if (shifts.length > 0) {
        let shiftToUse = null;
        if (attendanceRecord.shiftStart && attendanceRecord.shiftEnd) {
          shiftToUse = findShiftBySelection(attendanceRecord.shiftStart as any, attendanceRecord.shiftEnd as any, shifts);
        }
        if (!shiftToUse) {
          const matchedShift = findShiftByCheckIn(checkInTime, shifts);
          shiftToUse = matchedShift || shifts[0];
        }

        if (shiftToUse) {
          const [startHour, startMin] = shiftToUse.start.split(':').map(Number);
          const [endHour, endMin] = shiftToUse.end.split(':').map(Number);
          const startMinutes = startHour * 60 + startMin;
          const endMinutes = endHour * 60 + endMin;
          const maxHours = (endMinutes - startMinutes) / 60;

          if (hoursWorked > maxHours) {
            hoursWorked = maxHours;
          }
        }
      }
    }
    
    attendanceRecord.hoursWorked = hoursWorked;
    
    await getRepository(AttendanceRecord).save(attendanceRecord);
    
    // Calculate when clock-in will be available again
    const now = getCurrentTimeInEAT();
    const currentDayName = now.toLocaleDateString('en-US', { weekday: 'long' });
    const currentDayLower = currentDayName.toLowerCase();
    
    let nextClockInInfo = null;
    
    // Find the next working day
    let nextWorkingDate = new Date(now);
    let daysChecked = 0;
    let foundNextDay = false;
    
    const company = requestUser.company;
    const workingDays = company?.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const workingHours = company?.workingHours;
    const defaultClockInTime = company?.clockInTime || '08:00';
    
    while (daysChecked < 7 && !foundNextDay) {
      nextWorkingDate.setDate(nextWorkingDate.getDate() + 1);
      const nextDayName = nextWorkingDate.toLocaleDateString('en-US', { weekday: 'long' });
      const nextDayLower = nextDayName.toLowerCase();
      
      const isNextDayWorking = workingDays.includes(nextDayName) || 
        (workingHours && (workingHours as any)[nextDayLower] && (workingHours as any)[nextDayLower].enabled);
      
      if (isNextDayWorking) {
        // Get clock-in time for next working day
        let nextDayClockInTime = defaultClockInTime;
        if (workingHours && (workingHours as any)[nextDayLower] && (workingHours as any)[nextDayLower].enabled) {
          nextDayClockInTime = (workingHours as any)[nextDayLower].start || defaultClockInTime;
        }
        
        // Calculate 2 hours before clock-in time
        const [startHour, startMin] = nextDayClockInTime.split(':').map(Number);
        const clockInStartMinutes = (startHour * 60 + startMin) - 120;
        const availableHour = Math.floor(clockInStartMinutes / 60);
        const availableMin = clockInStartMinutes % 60;
        const availableTime = `${String(availableHour).padStart(2, '0')}:${String(availableMin).padStart(2, '0')}`;
        
        nextClockInInfo = {
          dayName: nextDayName,
          date: nextWorkingDate.toISOString().split('T')[0],
          workStartTime: nextDayClockInTime,
          availableFromTime: availableTime,
          message: `Clock-in opens on ${nextDayName} at ${availableTime}`
        };
        
        foundNextDay = true;
      }
      
      daysChecked++;
    }
    
    res.json({ 
      message: 'Checked out successfully', 
      timestamp: checkOutTimestampString,
      hoursWorked: hoursWorked,
      nextClockIn: nextClockInInfo
    });
  } catch (error) {
    console.error('Error checking out:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get weekly attendance stats (Employee, Department Head, and HR)
router.get('/attendance/weekly', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ 
      where: { id: (req as any).user.id },
      relations: ['company']
    });
    
    if (!requestUser || !['employee', 'department_head', 'hr_manager', 'hr_officer'].includes(requestUser.role)) {
      return res.status(403).json({ message: 'Access denied.' });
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

// Get attendance history (Employee, Department Head, and HR)
router.get('/attendance/history', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || !['employee', 'department_head', 'hr_manager', 'hr_officer'].includes(requestUser.role)) {
      return res.status(403).json({ message: 'Access denied.' });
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
          hoursLateOrEarly: record.hoursLateOrEarly, // Capture from first clock-in record
          shiftStart: record.shiftStart,
          shiftEnd: record.shiftEnd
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
        let duration = (checkOutParsed.getTime() - checkInDateParsed.getTime()) / (1000 * 60);
        
        // Cap duration based on company's configured working hours for the day
        if (company?.workingHours) {
          const dayOfWeek = checkInDateParsed.getDay(); // 0 = Sunday, 1 = Monday, etc.
          const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
          const dayKey = dayNames[dayOfWeek];
          const dayConfig = (company.workingHours as any)[dayKey];
          
          if (dayConfig && dayConfig.enabled && dayConfig.start && dayConfig.end) {
            // Calculate maximum allowed minutes from start and end time
            const [startHour, startMin] = dayConfig.start.split(':').map(Number);
            const [endHour, endMin] = dayConfig.end.split(':').map(Number);
            const startMinutes = startHour * 60 + startMin;
            const endMinutes = endHour * 60 + endMin;
            const maxMinutes = endMinutes - startMinutes;
            
            // Cap duration to maximum allowed minutes
            if (duration > maxMinutes) {
              duration = maxMinutes;
            }
          }
        }
        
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
        if (hoursLateOrEarly === null) {
          try {
            // Get day name from day of week (0 = Sunday, 1 = Monday, etc)
            const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
            const dayName = dayNames[dayOfWeek];
            
            let startHour = 9, startMin = 0; // Default: 9:00 AM
            
            // Try to use company-configured working hours if available
            if (company?.workingHours) {
              const dayHours = (company.workingHours as any)[dayName];
              if (dayHours && dayHours.enabled && dayHours.start) {
                const [confHour, confMin] = dayHours.start.split(':').map(Number);
                startHour = confHour;
                startMin = confMin;
              }
            }
            
            // Create a start time for the check-in date
            const startOfDay = new Date(checkInTime);
            startOfDay.setHours(startHour, startMin, 0, 0);
            
            // Calculate actual lateness from start time (not grace period)
            const diffMinutes = (checkInTime.getTime() - startOfDay.getTime()) / (1000 * 60);
            hoursLateOrEarly = diffMinutes / 60; // Convert to hours
          } catch (error) {
            console.error('Error calculating lateness:', error);
            hoursLateOrEarly = 0; // Default to on-time if calculation fails
          }
        }
        
        // Format lateness display string with grace period consideration
        let lateEarlyStatusDisplay = null;
        if (hoursLateOrEarly !== null && hoursLateOrEarly !== undefined) {
          // Determine grace period for this day (10 minutes every day when there's a working shift)
          const gracePeriodMinutes = 10;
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
          lateEarlyStatusDisplay,
          shift: dayData.shiftStart && dayData.shiftEnd 
            ? `${dayData.shiftStart} - ${dayData.shiftEnd}`
            : null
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
    const jwtCompanyId = (req as any).user.companyId;
    const requestUser = await getRepository(User).findOne({ 
      where: { 
        id: (req as any).user.id,
        companyId: jwtCompanyId  // Verify company context
      },
      relations: ['company']
    });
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

    // Check if email is being changed and if it's already taken in this company
    if (email && email !== requestUser.email) {
      const existingUser = await userRepo.findOne({ where: { email, companyId: requestUser.companyId } });
      if (existingUser && existingUser.id !== requestUser.id) {
        return res.status(400).json({ message: 'Email already in use in this company' });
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
    if (!requestUser || !['employee', 'department_head', 'hr_manager', 'hr_officer'].includes(requestUser.role)) {
      return res.status(403).json({ message: 'Access denied.' });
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
    if (!user || !['employee', 'department_head', 'hr_manager', 'hr_officer'].includes(user.role)) {
      return res.status(403).json({ message: 'Access denied.' });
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

    // Generate PDF using PayslipPDFService with new professional layout
    let logoBuffer: Buffer | null = null;
    if (payslip.company?.logo) {
      try {
        // Check if logo is a URL (Cloudinary or external)
        if (payslip.company.logo.startsWith('http://') || payslip.company.logo.startsWith('https://')) {
          // Fetch logo from URL
          // axios already imported at top
          const response = await axios.get(payslip.company.logo, { 
            responseType: 'arraybuffer',
            timeout: 10000,
            headers: {
              'User-Agent': 'Mozilla/5.0'
            }
          });
          logoBuffer = Buffer.from(response.data);
          console.log('✓ Logo fetched from URL for payslip download');
        } else {
          // Load logo from local file system
          const logoPath = payslip.company.logo.startsWith('/') 
            ? path.join(process.cwd(), payslip.company.logo.slice(1))
            : path.join(process.cwd(), payslip.company.logo);
          if (existsSync(logoPath)) {
            logoBuffer = readFileSync(logoPath);
            console.log('✓ Logo loaded from local file for payslip download');
          }
        }
      } catch (err) {
        console.error('✗ Logo load failed:', err);
      }
    }

    // PDFDocument already imported at top
    const doc = new PDFDocument({ margin: 0, size: 'A4' });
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

    // Extract dominant color from logo for branding
    let accentColor = '#111827'; // Default dark color
    if (logoBuffer) {
      try {
        accentColor = await PayslipService.extractDominantColor(logoBuffer);
        console.log('✓ Extracted dominant color for payslip download:', accentColor);
      } catch (err) {
        console.warn('Could not extract color, using default:', err);
      }
    }

    // Generate payslip using the reusable service
    PayslipPDFService.generatePayslip(doc, payslip, payslip.employee, payslip.company, logoBuffer, accentColor);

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