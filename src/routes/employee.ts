import { Router } from 'express';
import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { LeaveRequest } from '../entity/LeaveRequest';
import { AttendanceRecord } from '../entity/AttendanceRecord';
import { Company } from '../entity/Company';
import { Holiday } from '../entity/Holiday';
import { Notification } from '../entity/Notification';
import { Payslip } from '../entity/Payslip';
import { authenticateJWT } from '../middleware/auth';
import path from 'path';
import fs from 'fs';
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
      folder: `workpay/profiles`,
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
    
    // Create notification for HR managers in the same company
    if (requestUser.companyId) {
      const hrManagers = await getRepository(User).find({
        where: {
          companyId: requestUser.companyId,
          role: 'hr_manager'
        }
      });
      
      const notificationRepo = getRepository(Notification);
      const formatDate = (date: Date) => date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      
      for (const hrManager of hrManagers) {
        const notification = notificationRepo.create({
          userId: hrManager.id,
          user: hrManager,
          title: 'New Leave Request',
          message: `${requestUser.name} has requested ${type} from ${formatDate(start)} to ${formatDate(end)}`,
          type: 'info',
          isRead: false
        });
        await notificationRepo.save(notification);
      }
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

    const checkInTime = new Date();
    let hoursLateOrEarly = null;
    let lateEarlyStatus: { type: 'late' | 'early' | 'ontime', minutes: number, display: string } | null = null;

    // Calculate hours late or early based on company working hours (in EAT timezone)
    if (requestUser.company && requestUser.company.workingHours) {
      // Convert current UTC time to EAT (UTC+3)
      const eatTime = new Date(checkInTime.toLocaleString('en-US', { timeZone: 'Africa/Nairobi' }));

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
        const gracePeriodMinutes = (dayOfWeek === 6) ? 0 : 30; // 6 = Saturday
        
        // Calculate adjusted difference (after grace period)
        const adjustedDiffMinutes = diffMinutes - gracePeriodMinutes;
        
        if (adjustedDiffMinutes > 0) {
          // Late
          const hours = Math.floor(adjustedDiffMinutes / 60);
          const mins = Math.round(adjustedDiffMinutes % 60);
          const display = hours > 0 
            ? `${hours}h ${mins}m late`
            : `${mins}m late`;
          lateEarlyStatus = { type: 'late', minutes: adjustedDiffMinutes, display };
        } else if (adjustedDiffMinutes < 0) {
          // Early
          const absMinutes = Math.abs(adjustedDiffMinutes);
          const hours = Math.floor(absMinutes / 60);
          const mins = Math.round(absMinutes % 60);
          const display = hours > 0 
            ? `${hours}h ${mins}m early`
            : `${mins}m early`;
          lateEarlyStatus = { type: 'early', minutes: absMinutes, display };
        } else {
          lateEarlyStatus = { type: 'ontime', minutes: 0, display: 'On time' };
        }
      }
    }

    const attendanceRepo = getRepository(AttendanceRecord);
    const attendance = attendanceRepo.create({
      user: requestUser,
      timestamp_in: checkInTime,
      status: 'present',
      ...(hoursLateOrEarly !== null && { hoursLateOrEarly })
    });

    await attendanceRepo.save(attendance);
    
    res.json({ 
      message: 'Checked in successfully', 
      checkInTime: attendance.timestamp_in,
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

    const checkOutTime = new Date();
    attendanceRecord.timestamp_out = checkOutTime;
    
    // Calculate hours worked
    const checkInTime = new Date(attendanceRecord.timestamp_in);
    const diffMs = checkOutTime.getTime() - checkInTime.getTime();
    const hoursWorked = diffMs / (1000 * 60 * 60); // Convert to hours
    attendanceRecord.hoursWorked = hoursWorked;
    
    await getRepository(AttendanceRecord).save(attendanceRecord);
    
    res.json({ 
      message: 'Checked out successfully', 
      timestamp: attendanceRecord.timestamp_out,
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

    // Get start of current week (Monday)
    const now = new Date();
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
    
    // Calculate total working days in the week up to today
    const today = new Date();
    const endDate = today < weekEnd ? today : weekEnd;
    let totalWorkingDays = 0;
    for (let d = new Date(weekStart); d <= endDate; d.setDate(d.getDate() + 1)) {
      const dayName = d.toLocaleDateString('en-US', { weekday: 'long' });
      if (workingDays.includes(dayName)) {
        totalWorkingDays++;
      }
    }

    // Count unique dates for present days (multiple check-ins on same day = 1 day)
    const uniqueDates = new Set(
      attendanceRecords.map(record => 
        record.timestamp_in.toISOString().split('T')[0]
      )
    );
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
    console.log(`Fetching attendance history for user ${requestUser.id}, limit: ${limit}`);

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
    console.log(`[ATTENDANCE_HISTORY_V2] CompanyId: ${employee?.companyId}, Company: ${company?.name}`);
    console.log(`[ATTENDANCE_HISTORY_V2] WorkingHours type: ${typeof company?.workingHours}`);
    console.log(`[ATTENDANCE_HISTORY_V2] WorkingHours value: ${JSON.stringify(company?.workingHours)}`);
    
    // Group records by date and calculate total hours
    const groupedByDate = new Map<string, any>();
    
    attendanceRecords.forEach(record => {
      const date = record.timestamp_in.toISOString().split('T')[0];
      
      if (!groupedByDate.has(date)) {
        groupedByDate.set(date, {
          date,
          checkIns: [],
          totalMinutes: 0,
          status: record.status,
          firstCheckIn: record.timestamp_in,
          lastCheckOut: record.timestamp_out,
          hasActiveCheckIn: false,
          hoursLateOrEarly: record.hoursLateOrEarly // Capture from first record
        });
      }
      
      const dayData = groupedByDate.get(date);
      dayData.checkIns.push({
        checkIn: record.timestamp_in,
        checkOut: record.timestamp_out
      });
      
      // Track if there's an active check-in (no checkout)
      if (!record.timestamp_out) {
        dayData.hasActiveCheckIn = true;
      }
      
      // Calculate duration if checked out
      if (record.timestamp_out) {
        const duration = (record.timestamp_out.getTime() - record.timestamp_in.getTime()) / (1000 * 60);
        dayData.totalMinutes += duration;
        
        // Update last checkout if this is later
        if (!dayData.lastCheckOut || record.timestamp_out > dayData.lastCheckOut) {
          dayData.lastCheckOut = record.timestamp_out;
        }
      }
      
      // Update first check-in if this is earlier
      if (record.timestamp_in < dayData.firstCheckIn) {
        dayData.firstCheckIn = record.timestamp_in;
      }
    });

    // Convert to array and format
    const formattedRecords = Array.from(groupedByDate.values())
      .slice(0, Number(limit))
      .map((dayData, index) => {
        let hoursLateOrEarly = dayData.hoursLateOrEarly;
        
        // Calculate lateness if not already calculated
        if (hoursLateOrEarly === null && company?.workingHours) {
          try {
            const checkInTime = dayData.firstCheckIn;
            const dayOfWeek = checkInTime.getDay();
            console.log(`[DEBUG] Calculating lateness for ${dayData.date}: checkInTime=${checkInTime.toISOString()}, dayOfWeek=${dayOfWeek}, hasWorkingHours=${!!company.workingHours}`);
            
            // Get day name from day of week (0 = Sunday, 1 = Monday, etc)
            const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
            const dayName = dayNames[dayOfWeek] as keyof typeof company.workingHours;
            
            const dayHours = company.workingHours[dayName];
            console.log(`[DEBUG] Day: ${dayName}, DayHours: ${JSON.stringify(dayHours)}`);
            
            if (dayHours && dayHours.enabled && dayHours.start) {
              const [startHour, startMin] = dayHours.start.split(':').map(Number);
              
              // Create a start time for the check-in date
              const startOfDay = new Date(checkInTime);
              startOfDay.setHours(startHour, startMin, 0, 0);
              
              // Grace period: 30 min on weekdays, 0 on Saturday (6) and Sunday (0)
              let gracePeriodMinutes = 0;
              if (dayOfWeek !== 6 && dayOfWeek !== 0) { // Not Saturday or Sunday
                gracePeriodMinutes = 30;
              }
              
              const graceEndTime = new Date(startOfDay.getTime() + gracePeriodMinutes * 60 * 1000);
              const diffMinutes = (checkInTime.getTime() - graceEndTime.getTime()) / (1000 * 60);
              hoursLateOrEarly = diffMinutes / 60; // Convert to hours
              console.log(`[DEBUG] Calculated: startOfDay=${startOfDay.toISOString()}, graceEndTime=${graceEndTime.toISOString()}, diffMinutes=${diffMinutes}, hoursLateOrEarly=${hoursLateOrEarly}`);
            } else {
              console.log(`[DEBUG] No working hours configured for ${dayName}`);
            }
          } catch (error) {
            console.error('Error calculating lateness:', error);
            hoursLateOrEarly = null;
          }
        } else if (hoursLateOrEarly === null) {
          console.log(`[DEBUG] No calculation needed: hoursLateOrEarly=${hoursLateOrEarly}, hasWorkingHours=${!!company?.workingHours}`);
        }
        
        // Format lateness display string
        let lateEarlyStatusDisplay = null;
        if (hoursLateOrEarly !== null && hoursLateOrEarly !== undefined) {
          const hours = Math.floor(Math.abs(hoursLateOrEarly));
          const mins = Math.round((Math.abs(hoursLateOrEarly) % 1) * 60);
          
          if (hoursLateOrEarly > 0) {
            // Late
            lateEarlyStatusDisplay = hours > 0 
              ? `${hours}h ${mins}m late`
              : `${mins}m late`;
          } else if (hoursLateOrEarly < 0) {
            // Early
            lateEarlyStatusDisplay = hours > 0 
              ? `${hours}h ${mins}m early`
              : `${mins}m early`;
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
    console.log(`Sent ${formattedRecords.length} attendance records with lateEarlyStatusDisplay`);
  } catch (error) {
    console.error('Error fetching attendance history:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get employee profile
router.get('/profile', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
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

// Get notifications for employee
router.get('/notifications', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }

    const notificationRepo = getRepository(Notification);
    const notifications = await notificationRepo.find({
      where: { userId: requestUser.id },
      order: { createdAt: 'DESC' }
    });

    const unreadCount = notifications.filter(n => !n.isRead).length;

    res.json({ 
      notifications,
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
    
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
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
    
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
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
 * - Backend serves: https://workpay.onrender.com/uploads/profiles/{filename}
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
    
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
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
          console.log('Profile image uploaded successfully to Cloudinary:', requestUser.profileImageUrl);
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

    // Generate PDF dynamically
    const PDFDocument = require('pdfkit');
    const doc = new PDFDocument();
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

    // Add title
    doc.fontSize(20).font('Helvetica-Bold').text('PAYSLIP', { align: 'center' });
    doc.moveDown(0.5);

    // Company and employee info
    doc.fontSize(10).font('Helvetica');
    if (payslip.company) {
      doc.text(`Company: ${payslip.company.name}`, { align: 'left' });
    }
    doc.text(`Employee: ${payslip.employee?.name}`, { align: 'left' });
    doc.text(`Email: ${payslip.employee?.email}`, { align: 'left' });
    doc.moveDown(0.5);

    // Pay period
    doc.text(`Pay Period: ${payslip.payPeriodStart} to ${payslip.payPeriodEnd}`, { align: 'left' });
    doc.text(`Generated: ${new Date().toLocaleDateString()}`, { align: 'left' });
    doc.moveDown(1);

    // Salary breakdown
    doc.fontSize(12).font('Helvetica-Bold').text('SALARY BREAKDOWN');
    doc.fontSize(10).font('Helvetica');
    doc.moveDown(0.3);

    // Headers
    doc.text('Description', { continued: true, width: 250 });
    doc.text('Amount (KES)', { align: 'right' });
    doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
    doc.moveDown(0.3);

    // Gross salary
    doc.text('Gross Salary', { continued: true, width: 250 });
    doc.text(Number(payslip.grossSalary).toFixed(2), { align: 'right' });
    doc.moveDown(0.3);

    // Deductions
    if (payslip.deductions && payslip.deductions.length > 0) {
      doc.text('DEDUCTIONS:', { font: 'Helvetica-Bold' });
      payslip.deductions.forEach((deduction: any) => {
        doc.text(`  ${deduction.name} (${deduction.type})`, { continued: true, width: 250 });
        doc.text(`- ${Number(deduction.amount).toFixed(2)}`, { align: 'right' });
      });
      doc.moveDown(0.3);
    }

    // Total deductions
    doc.text('Total Deductions', { continued: true, width: 250 });
    doc.text(`- ${Number(payslip.totalDeductions).toFixed(2)}`, { align: 'right' });
    doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
    doc.moveDown(0.3);

    // Net salary
    doc.fontSize(12).font('Helvetica-Bold');
    doc.text('Net Salary', { continued: true, width: 250 });
    doc.text(Number(payslip.netSalary).toFixed(2), { align: 'right' });
    doc.moveDown(1);

    // Status
    doc.fontSize(10).font('Helvetica');
    doc.text(`Status: ${payslip.status}`);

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

// DEBUG ENDPOINT: Check raw attendance database
router.get('/debug/attendance-raw', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || (requestUser.role !== 'employee' && requestUser.role !== 'hr_manager')) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const userId = requestUser.role === 'hr_manager' ? 7 : requestUser.id; // Show Morris Ngugi's records
    console.log(`\n[DEBUG_RAW] Fetching raw attendance for userId ${userId}`);

    const records = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .where('attendance.userId = :userId', { userId })
      .orderBy('attendance.timestamp_in', 'DESC')
      .limit(10)
      .getMany();

    console.log(`[DEBUG_RAW] Found ${records.length} records`);
    records.forEach(r => {
      console.log(`[DEBUG_RAW] ID: ${r.id}, DateIn: ${r.timestamp_in?.toISOString()}, DateOut: ${r.timestamp_out?.toISOString()}, Status: ${r.status}, HoursLateOrEarly: ${r.hoursLateOrEarly}`);
    });

    res.json({
      debug: true,
      userId,
      totalRecords: records.length,
      records: records.map(r => ({
        id: r.id,
        checkIn: r.timestamp_in?.toISOString(),
        checkOut: r.timestamp_out?.toISOString(),
        status: r.status,
        hoursLateOrEarly: r.hoursLateOrEarly,
        hasValue: r.hoursLateOrEarly !== null && r.hoursLateOrEarly !== undefined
      }))
    });
  } catch (error) {
    console.error('[DEBUG_RAW] Error:', error);
    res.status(500).json({ message: String(error) });
  }
});

export default router;