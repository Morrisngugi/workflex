import { Router } from 'express';
import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import { getRepository } from 'typeorm';
import { Company } from '../entity/Company';
import { validateClockInLocations } from '../services/attendanceGeofence';
import { User } from '../entity/User';
import { LeaveRequest } from '../entity/LeaveRequest';
import { LeavePolicy } from '../entity/LeavePolicy';
import { Notification } from '../entity/Notification';
import { AttendanceRecord } from '../entity/AttendanceRecord';
import { Holiday } from '../entity/Holiday';
import { Department } from '../entity/Department';
import { EmployeeAllowance, AllowanceType } from '../entity/EmployeeAllowance';
import { EmployeeSalaryStructure } from '../entity/EmployeeSalaryStructure';
import { authenticateJWT } from '../middleware/auth';
import { 
  requirePermission, 
  requireRole, 
  Permission,
  hasPermission,
  isExecutive,
  isManagement
} from '../middleware/permissions';
import {
  sendLeaveApprovedEmail,
  sendLeaveRejectedEmail,
  sendLeaveRecalledEmail,
  sendLeaveEditedEmail,
  sendPasswordResetEmail,
  sendPasswordChangedEmail
} from '../services/emailService';
import { invalidatePasswordResetToken, issuePasswordResetToken, PasswordChangeError, changeAuthenticatedPassword } from '../services/passwordResetService';
import { revokeUserSessions } from '../services/authSessionService';
import { PayrollDeductionService } from '../services/PayrollDeductionService';
import { PayslipPDFService } from '../services/PayslipPDFService';
import { PayslipService } from '../services/PayslipService';
import {
  InvalidAttendanceIntervalError,
  InvalidAttendanceTimestampError,
  calculateCheckInMetrics,
  calculateCompletedSessionMinutes,
  formatAttendanceMinutes,
  formatEATWallClockTimestamp,
  isValidTime,
  toEATWallClockDate
} from '../services/shiftAttendance';
import { Payslip } from '../entity/Payslip';
import axios from 'axios';
import PDFDocument from 'pdfkit';

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const router = Router();

const COMPANY_ROLES = [
  'ceo', 'managing_director', 'cfo', 'finance_manager', 'hr_manager',
  'hr_officer', 'accountant', 'payroll_officer', 'department_head', 'employee'
] as const;
const PRIVILEGED_COMPANY_ROLES = [
  'ceo', 'managing_director', 'cfo', 'finance_manager', 'hr_manager',
  'accountant', 'payroll_officer', 'department_head'
];

function canAssignCompanyRole(actorRole: string, assignedRole: string): boolean {
  if (assignedRole === 'system_admin' || !COMPANY_ROLES.includes(assignedRole as typeof COMPANY_ROLES[number])) {
    return false;
  }
  if (PRIVILEGED_COMPANY_ROLES.includes(assignedRole)) {
    return actorRole === 'ceo' || actorRole === 'managing_director';
  }
  if (assignedRole === 'hr_officer') return actorRole === 'ceo' || actorRole === 'managing_director' || actorRole === 'hr_manager';
  return assignedRole === 'employee';
}

async function emailPasswordResetLink(user: User, forceChange = false): Promise<boolean> {
  const token = await issuePasswordResetToken(user.id, forceChange);
  const configuredUrl = process.env.FRONTEND_URL || process.env.FRONTEND_APP_URL;
  if (!configuredUrl) {
    await invalidatePasswordResetToken(token);
    throw new Error('Frontend URL is not configured');
  }
  let frontendOrigin: string;
  try {
    const parsedUrl = new URL(configuredUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') throw new Error('Unsupported frontend URL');
    frontendOrigin = parsedUrl.origin;
  } catch {
    await invalidatePasswordResetToken(token);
    throw new Error('Frontend URL is invalid');
  }
  try {
    const sent = await sendPasswordResetEmail(
      user.name || '',
      user.email,
      `${frontendOrigin}/reset-password?token=${encodeURIComponent(token)}`
    );
    if (!sent) await invalidatePasswordResetToken(token);
    return sent;
  } catch (error) {
    await invalidatePasswordResetToken(token);
    throw error;
  }
}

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
    if (!Number.isFinite(eatTimestampStr.getTime())) {
      throw new InvalidAttendanceTimestampError();
    }
    return eatTimestampStr;
  }
  
  // Parse "2026-02-17T07:30:45Z" without any timezone interpretation
  const match = eatTimestampStr.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/);
  if (!match) {
    throw new InvalidAttendanceTimestampError();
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

// Update HR manager profile (HR Manager only)
router.put('/profile', authenticateJWT, async (req, res) => {
  try {
    const { name, email } = req.body;
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    const userRepo = getRepository(User);
    // Check if email already exists in this company (excluding current user)
    if (email && email !== requestUser.email) {
      const existingUser = await userRepo.findOne({ where: { email, companyId: requestUser.companyId } });
      if (existingUser) {
        return res.status(409).json({ message: 'Email already in use in this company' });
      }
      requestUser.email = email;
    }
    if (name) requestUser.name = name;
    await userRepo.save(requestUser);
    res.json({
      message: 'Profile updated successfully',
      user: {
        id: requestUser.id,
        name: requestUser.name,
        email: requestUser.email,
        role: requestUser.role
      }
    });
  } catch (error) {
    console.error('Error updating HR profile:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Change user password (All authenticated users)
router.post('/change-password', authenticateJWT, async (req, res) => {
  const identity = (req as any).user as { id: number; sessionId: string };
  if (!identity?.id || !identity.sessionId) return res.status(401).json({ message: 'Unauthorized' });
  try {
    const changedUser = await changeAuthenticatedPassword(identity.id, req.body.oldPassword, req.body.newPassword, identity.sessionId);
    try {
      await sendPasswordChangedEmail(changedUser.name, changedUser.email);
    } catch (error) {
      console.error('[AUTH] Password-change notification delivery failed');
    }
    return res.json({ message: 'Password changed successfully' });
  } catch (error) {
    if (error instanceof PasswordChangeError) return res.status(error.statusCode).json({ message: error.message });
    console.error('[AUTH] Password change failed');
    return res.status(500).json({ message: 'Password change failed' });
  }
});

// Configure multer for company logo upload with Cloudinary storage
const logoStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: (req: any, file: Express.Multer.File) => {
    const companyId = (req as any).user.companyId;
    return {
      folder: `workflex/logos`,
      public_id: `logo-${companyId}-${Date.now()}`,
      resource_type: 'auto'
    };
  }
});

const upload = multer({ 
  storage: logoStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req: any, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    const allowedTypes = /jpeg|jpg|png|gif|webp/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

// Get company information (HR Manager, Employee, and Executives read-only)
router.get('/company', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Allow HR managers, HR officers, employees, and all executives to read company info
    const allowedRoles = ['hr_manager', 'hr_officer', 'employee', 'ceo', 'managing_director', 'cfo', 'finance_manager', 'accountant', 'payroll_officer', 'department_head'];
    if (!allowedRoles.includes(requestUser.role)) {
      return res.status(403).json({ message: 'Access denied.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: requestUser.companyId } });
    
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }
    
    res.json({ company });
  } catch (error) {
    console.error('Error fetching company:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update company information (HR Manager only)
router.put('/company', authenticateJWT, async (req, res) => {
  try {
    const { 
      name, 
      email, 
      phone, 
      kraPin, 
      address, 
      city, 
      postalCode, 
      registrationNumber,
      industry,
      website,
      businessType,
      incorporationDate,
      numberOfEmployees,
      workingDays, 
      workingHours,
      clockInLocations // <-- Accept plural field from frontend
    } = req.body;
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Check permission - only system admins and HR managers can manage company
    if (!hasPermission(requestUser.role, Permission.MANAGE_COMPANY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    if (clockInLocations !== undefined) {
      const locationConfigurationError = validateClockInLocations(clockInLocations);
      if (locationConfigurationError) {
        return res.status(400).json({ message: locationConfigurationError });
      }
    }
    
    if (!requestUser.companyId && requestUser.role !== 'system_admin') {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: requestUser.companyId } });
    
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    // Check for unique field conflicts (excluding current company)
    if (email && email !== company.email) {
      const existingEmail = await companyRepo.findOne({ where: { email } });
      if (existingEmail && existingEmail.id !== company.id) {
        return res.status(409).json({ 
          message: `Email "${email}" is already registered to another company`,
          field: 'email'
        });
      }
      company.email = email;
    }

    if (phone && phone !== company.phone) {
      const existingPhone = await companyRepo.findOne({ where: { phone } });
      if (existingPhone && existingPhone.id !== company.id) {
        return res.status(409).json({ 
          message: `Phone number "${phone}" is already registered to another company`,
          field: 'phone'
        });
      }
      company.phone = phone;
    }

    if (kraPin && kraPin !== company.kraPin) {
      const existingKraPin = await companyRepo.findOne({ where: { kraPin } });
      if (existingKraPin && existingKraPin.id !== company.id) {
        return res.status(409).json({ 
          message: `KRA PIN "${kraPin}" is already registered to another company`,
          field: 'kraPin'
        });
      }
      company.kraPin = kraPin;
    }
    
    // Update other fields
    if (name !== undefined) company.name = name;
    if (address !== undefined) company.address = address;
    if (city !== undefined) company.city = city;
    if (postalCode !== undefined) company.postalCode = postalCode;
    if (registrationNumber !== undefined) company.registrationNumber = registrationNumber;
    if (industry !== undefined) company.industry = industry;
    if (website !== undefined) company.website = website;
    if (businessType !== undefined) company.businessType = businessType;
    if (incorporationDate !== undefined) company.incorporationDate = incorporationDate ? new Date(incorporationDate) : undefined;
    if (numberOfEmployees !== undefined) company.numberOfEmployees = numberOfEmployees;
    if (workingDays !== undefined) company.workingDays = workingDays;
    if (workingHours !== undefined) company.workingHours = workingHours;
    if (clockInLocations !== undefined) company.clockInLocations = clockInLocations;
    
    await companyRepo.save(company);
    
    res.json({ 
      message: 'Company updated successfully',
      company
    });
  } catch (error) {
    console.error('Error updating company:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Upload/Update company logo (HR Manager only)
router.post('/company/logo', authenticateJWT, upload.single('logo'), async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.MANAGE_COMPANY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId && requestUser.role !== 'system_admin') {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    console.log('File uploaded to Cloudinary:', {
      secure_url: (req.file as any).secure_url,
      path: (req.file as any).path,
      public_id: (req.file as any).public_id,
      filename: (req.file as any).filename
    });
    
    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: requestUser.companyId } });
    
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }
    
    // Use secure_url if available, otherwise construct URL from public_id
    let cloudinaryUrl = (req.file as any).secure_url;
    if (!cloudinaryUrl && (req.file as any).public_id) {
      // Construct URL manually: https://res.cloudinary.com/{cloud_name}/image/upload/{public_id}
      cloudinaryUrl = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/${(req.file as any).public_id}`;
      console.log('Constructed Cloudinary URL:', cloudinaryUrl);
    }
    
    if (!cloudinaryUrl) {
      return res.status(500).json({ message: 'Could not get Cloudinary URL for logo' });
    }

    console.log('Saving logo URL to database:', cloudinaryUrl);
    company.logo = cloudinaryUrl;
    await companyRepo.save(company);
    
    res.json({ 
      message: 'Logo uploaded successfully',
      logoUrl: company.logo
    });
  } catch (error) {
    console.error('Error uploading logo:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all holidays (default + company-specific) - All authenticated users
router.get('/holidays', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    const holidayRepo = getRepository(Holiday);
    const holidays = await holidayRepo.find({
      where: [
        { isDefault: true },
        { companyId: requestUser.companyId }
      ],
      order: { date: 'ASC' }
    });
    
    res.json({ holidays });
  } catch (error) {
    console.error('Error fetching holidays:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Add custom holiday (HR Manager only)
router.post('/holidays', authenticateJWT, async (req, res) => {
  try {
    const { name, date, isRecurring } = req.body;
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.MANAGE_DEPARTMENTS)) {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'HR Manager not associated with any company' });
    }
    
    const holidayRepo = getRepository(Holiday);
    const holiday = holidayRepo.create({
      name,
      date,
      isRecurring: isRecurring || false,
      isDefault: false,
      companyId: requestUser.companyId
    });
    
    await holidayRepo.save(holiday);
    
    res.json({ 
      message: 'Holiday added successfully',
      holiday
    });
  } catch (error) {
    console.error('Error adding holiday:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete custom holiday (HR Manager only)
router.delete('/holidays/:id', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.MANAGE_DEPARTMENTS)) {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
    }
    
    const holidayRepo = getRepository(Holiday);
    const holiday = await holidayRepo.findOne({ where: { id: parseInt(id) } });
    
    if (!holiday) {
      return res.status(404).json({ message: 'Holiday not found' });
    }
    
    if (holiday.isDefault) {
      return res.status(403).json({ message: 'Cannot delete default holidays' });
    }
    
    if (holiday.companyId !== requestUser.companyId) {
      return res.status(403).json({ message: 'Cannot delete holidays from other companies' });
    }
    
    await holidayRepo.remove(holiday);
    
    res.json({ message: 'Holiday deleted successfully' });
  } catch (error) {
    console.error('Error deleting holiday:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Today's attendance stats (Management and HR roles)
router.get('/attendance/today/stats', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Allow management and HR roles to view attendance
    if (!hasPermission(requestUser.role, Permission.VIEW_HR_REPORTS) && !isManagement(requestUser.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }

    const userRepo = getRepository(User);
    const attendanceRepo = getRepository(AttendanceRecord);
    const leaveRepo = getRepository(LeaveRequest);

    // All active employees in this company
    const totalEmployees = await userRepo.count({ where: { companyId: requestUser.companyId, isActive: true } });

    // Today boundaries in EAT timezone (not UTC)
    const eatNow = getCurrentTimeInEAT();
    const startOfDay = new Date(eatNow);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(eatNow);
    endOfDay.setHours(23, 59, 59, 999);
    const todayBusinessDate = `${eatNow.getFullYear()}-${String(eatNow.getMonth() + 1).padStart(2, '0')}-${String(eatNow.getDate()).padStart(2, '0')}`;

    // Present today: distinct users with a check-in today in this company
    const presentRows = await attendanceRepo.createQueryBuilder('a')
      .leftJoin(User, 'u', 'a.userId = u.id')
      .where('u.companyId = :companyId', { companyId: requestUser.companyId })
      .andWhere('(a.attendanceBusinessDate = :todayBusinessDate OR (a.attendanceBusinessDate IS NULL AND a.timestamp_in >= :startOfDay AND a.timestamp_in <= :endOfDay))', {
        todayBusinessDate,
        startOfDay,
        endOfDay
      })
      .select('DISTINCT a.userId', 'userId')
      .getRawMany();
    const present = presentRows.length;

    // On leave today (Approved)
    const onLeaveRows = await leaveRepo.createQueryBuilder('l')
      .leftJoin(User, 'u', 'l.employeeId = u.id')
      .where('u.companyId = :companyId', { companyId: requestUser.companyId })
      .andWhere('l.status = :status', { status: 'Approved' })
      .andWhere('l.start_date <= :endOfDay', { endOfDay })
      .andWhere('l.end_date >= :startOfDay', { startOfDay })
      .select('DISTINCT l.employeeId', 'employeeId')
      .getRawMany();
    const onLeave = onLeaveRows.length;

    const absent = Math.max(0, totalEmployees - present - onLeave);
    // Return numeric percentage as a string WITHOUT the % sign; frontend appends it
    const presentPercentage = totalEmployees > 0 ? String(Math.round((present / totalEmployees) * 100)) : '0';

    return res.json({ totalEmployees, present, absent, onLeave, presentPercentage });
  } catch (error) {
    console.error('Error fetching today attendance stats:', error);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Create employee (HR roles with CREATE_EMPLOYEE permission)
router.post('/employees', authenticateJWT, async (req, res) => {
  try {
    const { 
      name, email, phone,
      employeeNumber, departmentId,
      nationalId, kraPin,
      nssfNumber, nhifNumber,
      bankAccountNumber, bankAccountName, bankName,
      position, grossSalary,
      role, dateOfJoining
    } = req.body;
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.CREATE_EMPLOYEE)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }

    const assignedRole = role || 'employee';
    if (!COMPANY_ROLES.includes(assignedRole as typeof COMPANY_ROLES[number])) {
      return res.status(400).json({ message: 'Invalid company role' });
    }
    if (!canAssignCompanyRole(requestUser.role, assignedRole)) {
      return res.status(403).json({ message: 'You cannot assign this company role' });
    }
    
    // Validate department is provided
    if (!departmentId) {
      return res.status(400).json({ message: 'Department is required for every employee' });
    }
    
    // Verify department exists and belongs to the company
    const departmentRepo = getRepository(Department);
    const department = await departmentRepo.findOne({ 
      where: { id: departmentId, companyId: requestUser.companyId } 
    });
    if (!department) {
      return res.status(404).json({ message: 'Department not found or does not belong to your company' });
    }
    
    // Check if employee email already exists in this company
    const userRepo = getRepository(User);
    const existing = await userRepo.findOne({ where: { email, companyId: requestUser.companyId } });
    if (existing) {
      return res.status(409).json({ message: 'Email already exists in this company' });
    }
    
    // Check if employee number already exists
    if (employeeNumber) {
      const existingEmployeeNumber = await userRepo.findOne({ where: { employeeNumber } });
      if (existingEmployeeNumber) {
        return res.status(409).json({ message: 'Employee number already exists' });
      }
    }
    
    // Create employee
    const initialPassword = randomBytes(32).toString('base64url');
    const hashedPassword = await bcrypt.hash(initialPassword, 12);
    
    // Handle dateOfJoining - use provided date or default to today
    let joinDate = new Date();
    if (dateOfJoining) {
      const parsedDate = new Date(dateOfJoining);
      if (!isNaN(parsedDate.getTime())) {
        joinDate = parsedDate;
      }
    }
    
    const employee = userRepo.create({
      email,
      password: hashedPassword,
      name,
      phone,
      employeeNumber,
      nationalId,
      kraPin,
      nssfNumber,
      nhifNumber,
      bankAccountNumber,
      bankAccountName,
      bankName,
      position,
      departmentId,
      grossSalary,
      role: assignedRole,
      companyId: requestUser.companyId,
      isTemporaryPassword: true,
      requirePasswordChange: true,
      forcePasswordChange: true,
      dateOfJoining: joinDate
    });
    await userRepo.save(employee);

    // Save allowances if provided from frontend
    const { allowances: frontendAllowances } = req.body;
    if (frontendAllowances && Array.isArray(frontendAllowances) && frontendAllowances.length > 0) {
      const allowanceRepo = getRepository(EmployeeAllowance);
      for (const allowance of frontendAllowances) {
        const newAllowance = allowanceRepo.create({
          employeeId: employee.id,
          companyId: requestUser.companyId!,
          allowanceType: allowance.allowanceType,
          amount: Number(allowance.amount),
          customAllowanceName: allowance.customAllowanceName,
          description: allowance.description,
          isActive: true
        });
        await allowanceRepo.save(newAllowance);
      }
    }

    // If salary data provided, use the calculated values from frontend
    const { basicSalary: calcBasic, netSalary: calcNet, salaryType } = req.body;
    if (grossSalary && calcBasic !== undefined && calcNet !== undefined && salaryType) {
      const allowanceRepo = getRepository(EmployeeAllowance);
      const employeeAllowances = await allowanceRepo.find({
        where: { 
          employeeId: employee.id,
          companyId: requestUser.companyId,
          isActive: true
        }
      });
      
      const totalAllowances = employeeAllowances.reduce((sum, a) => sum + Number(a.amount), 0);
      
      const deductionResult = await PayrollDeductionService.calculateDeductions(
        Number(grossSalary),
        requestUser.companyId
      );
      
      // Save salary structure
      const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
      
      // Deactivate any previous salary structures
      await salaryStructureRepo
        .createQueryBuilder()
        .update(EmployeeSalaryStructure)
        .set({ isActive: false })
        .where('employeeId = :employeeId', { employeeId: employee.id })
        .execute();
      
      const salaryStructure = salaryStructureRepo.create({
        employeeId: employee.id,
        companyId: requestUser.companyId,
        basicSalary: Number(calcBasic),
        grossSalary: Number(grossSalary),
        netSalary: Number(calcNet),
        salaryType: salaryType,
        totalAllowances,
        allowanceBreakdown: employeeAllowances.map(a => ({
          allowanceType: a.allowanceType,
          amount: Number(a.amount),
          customAllowanceName: a.customAllowanceName
        })),
        totalDeductions: deductionResult.totalEmployeeDeductions,
        deductionBreakdown: deductionResult.breakdown,
        effectiveFrom: new Date(),
        isActive: true
      });
      await salaryStructureRepo.save(salaryStructure);
      
      // Update employee with calculated values
      employee.basicSalary = Number(calcBasic);
      employee.grossSalary = Number(grossSalary);
      employee.netSalary = Number(calcNet);
      employee.salaryType = salaryType;
      await userRepo.save(employee);
    }
    
    let setupEmailSent = false;
    try {
      setupEmailSent = await emailPasswordResetLink(employee);
      if (!setupEmailSent) console.error('[AUTH] Employee setup email delivery failed');
    } catch (error) {
      console.error('[AUTH] Employee setup email delivery failed');
    }
    
    res.status(201).json({ 
      message: 'Employee created successfully',
      setupEmailSent,
      employee: {
        id: employee.id,
        email: employee.email,
        name: employee.name,
        departmentId: employee.departmentId,
        phone: employee.phone,
        employeeNumber: employee.employeeNumber,
        dateOfJoining: employee.dateOfJoining,
        role: employee.role,
        grossSalary: employee.grossSalary
      }
    });
  } catch (error) {
    console.error('[HR] Employee provisioning failed', error instanceof Error ? error.name : 'UnknownError');
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all inactive employees in HR's company (MUST come before /employees/:id)
router.get('/employees/inactive', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.VIEW_ALL_EMPLOYEES)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    const employees = await getRepository(User)
      .createQueryBuilder('user')
      .where('user.companyId = :companyId', { companyId: requestUser.companyId })
      .andWhere('user.isActive = :isActive', { isActive: false })
      .orderBy('user.updatedAt', 'DESC')
      .getMany();
    
    // Remove password and other sensitive fields from response
    const sanitizedEmployees = employees.map(emp => {
      const { password, isTemporaryPassword, requirePasswordChange, ...rest } = emp as any;
      return rest;
    });
    
    res.json({ employees: sanitizedEmployees });
  } catch (error) {
    console.error('Error fetching inactive employees:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get single employee details by ID (MUST come after specific routes like /employees/inactive)
router.get('/employees/:id', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    const employeeId = parseInt(id);
    
    // Allow viewing own profile OR if user has VIEW_EMPLOYEE permission
    const canViewEmployee = hasPermission(requestUser.role, Permission.VIEW_EMPLOYEE) || 
                            hasPermission(requestUser.role, Permission.VIEW_ALL_EMPLOYEES);
    const isOwnProfile = requestUser.id === employeeId;
    
    if (!canViewEmployee && !isOwnProfile) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    const employee = await getRepository(User).findOne({
      where: { 
        id: parseInt(id), 
        companyId: requestUser.companyId
      }
    });
    
    if (!employee) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Calculate approved leave days taken
    const leaveRequestRepo = getRepository(LeaveRequest);
    const approvedLeaves = await leaveRequestRepo
      .createQueryBuilder('leave')
      .leftJoinAndSelect('leave.employee', 'employee')
      .where('employee.id = :employeeId', { employeeId: parseInt(id) })
      .andWhere('leave.status = :status', { status: 'Approved' })
      .getMany();
    
    let annualLeaveTaken = 0;
    let sickLeaveTaken = 0;
    
    approvedLeaves.forEach(leave => {
      const days = Math.ceil((new Date(leave.end_date).getTime() - new Date(leave.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
      if (leave.type.toLowerCase().includes('sick')) {
        sickLeaveTaken += days;
      } else {
        annualLeaveTaken += days;
      }
    });

    // Fetch employee allowances
    const allowanceRepo = getRepository(EmployeeAllowance);
    const allowances = await allowanceRepo.find({
      where: { 
        employeeId: parseInt(id),
        companyId: requestUser.companyId,
        isActive: true
      },
      order: { createdAt: 'DESC' }
    });

    // Fetch current salary structure
    const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
    const currentSalaryStructure = await salaryStructureRepo.findOne({
      where: { 
        employeeId: parseInt(id), 
        companyId: requestUser.companyId,
        isActive: true 
      },
      order: { createdAt: 'DESC' }
    });

    // Sanitize response - remove sensitive fields
    const { password, ...sanitizedEmployee } = employee as any;
    
    res.json({ 
      employee: {
        ...sanitizedEmployee,
        annualLeaveTaken,
        sickLeaveTaken,
        allowances,
        salaryStructure: currentSalaryStructure
      }
    });
  } catch (error) {
    console.error('Error fetching employee details:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update employee (HR roles with EDIT_EMPLOYEE permission)
router.put('/employees/:id', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const { 
      name, email, phone,
      employeeNumber, departmentId,
      nationalId, kraPin,
      nssfNumber, nhifNumber,
      bankAccountNumber, bankAccountName, bankName,
      position,
      grossSalary,
      role, dateOfJoining
    } = req.body;
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.EDIT_EMPLOYEE)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    const userRepo = getRepository(User);
    const employee = await userRepo.findOne({
      where: { 
        id: parseInt(id), 
        companyId: requestUser.companyId
      }
    });
    
    if (!employee) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    // Check if email is being changed and if new email already exists
    if (email && email !== employee.email) {
      const existing = await userRepo.findOne({ where: { email, companyId: requestUser.companyId } });
      if (existing) {
        return res.status(409).json({ message: 'Email already exists in this company' });
      }
      employee.email = email;
    }
    
    // Check if employee number is being changed and if new employee number already exists
    if (employeeNumber && employeeNumber !== employee.employeeNumber) {
      const existingEmployeeNumber = await userRepo.findOne({ where: { employeeNumber, companyId: requestUser.companyId } });
      if (existingEmployeeNumber) {
        return res.status(409).json({ message: 'Employee number already exists in this company' });
      }
      employee.employeeNumber = employeeNumber;
    }
    
    // Validate and update department if provided
    if (departmentId !== undefined) {
      const departmentRepo = getRepository(Department);
      const department = await departmentRepo.findOne({ 
        where: { id: departmentId, companyId: requestUser.companyId } 
      });
      if (!department) {
        return res.status(404).json({ message: 'Department not found or does not belong to your company' });
      }
      employee.departmentId = departmentId;
    }
    
    // Update basic fields
    if (name !== undefined) employee.name = name;
    if (phone !== undefined) employee.phone = phone;
    if (employeeNumber !== undefined) employee.employeeNumber = employeeNumber;
    if (role !== undefined) {
      if (!COMPANY_ROLES.includes(role as typeof COMPANY_ROLES[number])) {
        return res.status(400).json({ message: 'Invalid company role' });
      }
      if (!canAssignCompanyRole(requestUser.role, role)) {
        return res.status(403).json({ message: 'You cannot assign this company role' });
      }
      if (employee.role !== role) {
        employee.role = role;
        await revokeUserSessions(employee.id);
      }
    }
    
    // Update identification documents
    if (nationalId !== undefined) employee.nationalId = nationalId;
    if (kraPin !== undefined) employee.kraPin = kraPin;
    
    // Update financial & statutory documents
    if (nssfNumber !== undefined) employee.nssfNumber = nssfNumber;
    if (nhifNumber !== undefined) employee.nhifNumber = nhifNumber;
    if (bankAccountNumber !== undefined) employee.bankAccountNumber = bankAccountNumber;
    if (bankAccountName !== undefined) employee.bankAccountName = bankAccountName;
    if (bankName !== undefined) employee.bankName = bankName;
    
    // Update position
    if (position !== undefined) employee.position = position;
    
    // Update date of joining - handle null, undefined, and empty string
    if (dateOfJoining !== undefined && dateOfJoining !== null && dateOfJoining !== '') {
      const parsedDate = new Date(dateOfJoining);
      if (!isNaN(parsedDate.getTime())) {
        employee.dateOfJoining = parsedDate;
      }
    }
    
    // Update salary and calculate salary structure if grossSalary provided
    if (grossSalary !== undefined) {
      employee.grossSalary = grossSalary;
      
      // Calculate and save complete salary structure
      const allowanceRepo = getRepository(EmployeeAllowance);
      const employeeAllowances = await allowanceRepo.find({
        where: { 
          employeeId: employee.id,
          companyId: requestUser.companyId,
          isActive: true
        }
      });
      
      const totalAllowances = employeeAllowances.reduce((sum, a) => sum + Number(a.amount), 0);
      const basicSalary = Number(grossSalary) - totalAllowances;
      
      const deductionResult = await PayrollDeductionService.calculateDeductions(
        Number(grossSalary),
        requestUser.companyId
      );
      
      const netSalary = Number(grossSalary) - deductionResult.totalEmployeeDeductions;
      
      // Save salary structure
      const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
      
      // Deactivate any previous salary structures
      await salaryStructureRepo
        .createQueryBuilder()
        .update(EmployeeSalaryStructure)
        .set({ isActive: false })
        .where('employeeId = :employeeId', { employeeId: employee.id })
        .execute();
      
      const salaryStructure = salaryStructureRepo.create({
        employeeId: employee.id,
        companyId: requestUser.companyId,
        basicSalary,
        grossSalary: Number(grossSalary),
        netSalary,
        salaryType: 'GROSS',
        totalAllowances,
        allowanceBreakdown: employeeAllowances.map(a => ({
          allowanceType: a.allowanceType,
          amount: Number(a.amount),
          customAllowanceName: a.customAllowanceName
        })),
        totalDeductions: deductionResult.totalEmployeeDeductions,
        deductionBreakdown: deductionResult.breakdown,
        effectiveFrom: new Date(),
        isActive: true
      });
      await salaryStructureRepo.save(salaryStructure);
      
      // Update employee with calculated values
      employee.basicSalary = basicSalary;
      employee.netSalary = netSalary;
      employee.salaryType = 'GROSS';
    }
    
    await userRepo.save(employee);
    
    res.json({ 
      message: 'Employee updated successfully',
      employee: {
        id: employee.id,
        email: employee.email,
        name: employee.name,
        departmentId: employee.departmentId,
        phone: employee.phone,
        employeeNumber: employee.employeeNumber,
        dateOfJoining: employee.dateOfJoining,
        nationalId: employee.nationalId,
        kraPin: employee.kraPin,
        nssfNumber: employee.nssfNumber,
        basicSalary: employee.basicSalary,
        grossSalary: employee.grossSalary,
        netSalary: employee.netSalary,
        salaryType: employee.salaryType,
        nhifNumber: employee.nhifNumber,
        bankAccountNumber: employee.bankAccountNumber,
        bankAccountName: employee.bankAccountName,
        bankName: employee.bankName,
        position: employee.position,
        role: employee.role
      }
    });
  } catch (error) {
    console.error('Error updating employee:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Reset employee password (HR Manager only)
router.post('/employees/:id/reset-password', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.EDIT_EMPLOYEE)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    const userRepo = getRepository(User);
    const employee = await userRepo.findOne({
      where: { 
        id: parseInt(id), 
        companyId: requestUser.companyId
      }
    });
    
    if (!employee) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    const sent = await emailPasswordResetLink(employee, true);
    if (!sent) return res.status(503).json({ message: 'Password reset email could not be delivered. Please try again.' });
    return res.json({ message: 'Password reset instructions have been sent.' });
  } catch (error) {
    console.error('[AUTH] Employee password reset could not be completed');
    res.status(500).json({ message: 'Server error' });
  }
});

// Deactivate employee (soft delete) - CEO Super Admin & HR Manager
// CEO Super-Admin: Can deactivate anyone including HR managers
// HR Manager: Can deactivate all employees except CEO
router.patch('/employees/:id/deactivate', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.DEACTIVATE_EMPLOYEE)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    const userRepo = getRepository(User);
    const employee = await userRepo.findOne({
      where: { 
        id: parseInt(id), 
        companyId: requestUser.companyId
      }
    });
    
    if (!employee) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    // CEO Super-Admin Hierarchy Logic
    // CEO can deactivate anyone (Super-Admin privilege)
    const isCEO = requestUser.role === 'ceo';
    
    // HR managers cannot deactivate executive or HR users
    if (requestUser.role === 'hr_manager' && ['ceo', 'managing_director', 'hr_manager'].includes(employee.role)) {
      return res.status(403).json({ message: 'HR cannot deactivate executives or HR users.' });
    }

    // CEO and managing directors can deactivate any lower-ranked users if they have the permission
    employee.isActive = false;
    await userRepo.save(employee);
    await revokeUserSessions(employee.id);
    
    res.json({ message: 'Employee deactivated successfully' });
  } catch (error) {
    console.error('Error deactivating employee:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Reactivate employee - CEO Super Admin & HR Manager
// CEO Super-Admin: Can reactivate anyone including HR managers
// HR Manager: Can reactivate all employees except CEO
router.patch('/employees/:id/reactivate', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.DEACTIVATE_EMPLOYEE)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    const userRepo = getRepository(User);
    const employee = await userRepo.findOne({
      where: { 
        id: parseInt(id), 
        companyId: requestUser.companyId
      }
    });
    
    if (!employee) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    // CEO Super-Admin Hierarchy Logic
    // CEO can reactivate anyone (Super-Admin privilege)
    const isCEO = requestUser.role === 'ceo';
    
    // HR managers cannot reactivate executives or HR users
    if (requestUser.role === 'hr_manager' && ['ceo', 'managing_director', 'hr_manager'].includes(employee.role)) {
      return res.status(403).json({ message: 'HR cannot reactivate executives or HR users.' });
    }
    if (!isCEO && employee.role === 'ceo') {
      return res.status(403).json({ message: 'Cannot reactivate CEO. Only CEO can manage CEO status.' });
    }
    
    employee.isActive = true;
    await userRepo.save(employee);
    
    res.json({ message: 'Employee reactivated successfully' });
  } catch (error) {
    console.error('Error reactivating employee:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all active employees in HR's company
router.get('/employees', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Check permissions - department_head needs VIEW_DEPARTMENT_EMPLOYEES, others need VIEW_ALL_EMPLOYEES
    const hasDepartmentPermission = requestUser.role === 'department_head' && hasPermission(requestUser.role, Permission.VIEW_DEPARTMENT_EMPLOYEES);
    const hasAllEmployeesPermission = hasPermission(requestUser.role, Permission.VIEW_ALL_EMPLOYEES);
    
    if (!hasDepartmentPermission && !hasAllEmployeesPermission) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    let query = getRepository(User)
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.shiftCategory', 'shiftCategory')
      .where('user.companyId = :companyId', { companyId: requestUser.companyId })
      .andWhere('user.isActive = :isActive', { isActive: true });
    
    // Department heads can only see employees in their department
    if (requestUser.role === 'department_head') {
      query = query.andWhere('user.departmentId = :departmentId', { departmentId: requestUser.departmentId });
    }
    
    const employees = await query
      .orderBy('user.createdAt', 'DESC')
      .getMany();
    
    // Remove password and other sensitive fields from response
    const sanitizedEmployees = employees.map(emp => {
      const { password, isTemporaryPassword, requirePasswordChange, ...rest } = emp as any;
      return rest;
    });
    
    res.json({ employees: sanitizedEmployees });
  } catch (error) {
    console.error('Error fetching employees:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all leave requests for HR's company (filtered by user's role permissions)
router.get('/leave-requests', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.VIEW_LEAVE_REQUESTS)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    let query = getRepository(LeaveRequest)
      .createQueryBuilder('leave')
      .leftJoinAndSelect('leave.employee', 'employee')
      .where('employee.companyId = :companyId', { companyId: requestUser.companyId });
    
    // Department heads can only see leave requests from their department employees
    if (requestUser.role === 'department_head') {
      query = query.andWhere('employee.departmentId = :departmentId', { departmentId: requestUser.departmentId });
    }
    
    const leaveRequests = await query
      .orderBy('leave.createdAt', 'DESC')
      .getMany();
    
    const formattedRequests = leaveRequests.map(leave => {
      const requestedDays = Math.ceil((new Date(leave.end_date).getTime() - new Date(leave.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
      return {
        id: leave.id,
        employeeId: leave.employee.id,
        employeeName: leave.employee.name,
        leaveType: leave.type,
        startDate: leave.start_date.toISOString().split('T')[0],
        endDate: leave.end_date.toISOString().split('T')[0],
        days: requestedDays,
        reason: leave.reason,
        status: leave.status,
        approvedDays: leave.approvedDays ?? requestedDays,
        approvalReason: leave.approvalReason,
        createdAt: leave.createdAt
      };
    });
    
    res.json({ leaveRequests: formattedRequests });
  } catch (error) {
    console.error('Error fetching leave requests:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Approve or reject leave request - Management and HR roles
router.patch('/leave-requests/:id', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const { status, rejectionReason, approvedDays, approvalReason } = req.body;
    console.log(`[LEAVE_APPROVAL] User processing leave request ID ${id} - Status: ${status}, ApprovedDays: ${approvedDays}`);
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status. Must be Approved or Rejected.' });
    }
    
    const leaveRequestRepo = getRepository(LeaveRequest);
    const leaveRequest = await leaveRequestRepo.findOne({
      where: { id: parseInt(id) },
      relations: ['employee']
    });
    
    if (!leaveRequest) {
      return res.status(404).json({ message: 'Leave request not found' });
    }
    
    if (leaveRequest.employee.companyId !== requestUser.companyId) {
      return res.status(403).json({ message: 'Access denied to this leave request' });
    }
    
    // Check permissions based on user role and employee role
    const canApprove = hasPermission(requestUser.role, Permission.APPROVE_LEAVE);
    const canApproveDeptLeave = hasPermission(requestUser.role, Permission.APPROVE_DEPARTMENT_LEAVE);
    
    if (!canApprove && !canApproveDeptLeave) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions to approve leave.' });
    }
    
    // CEO, managing directors, and system admins can approve anyone's leave
    if (requestUser.role === 'ceo' || requestUser.role === 'managing_director' || requestUser.role === 'system_admin') {
      // Full approval rights
    } 
    // Department heads can only approve leaves from their department employees
    else if (requestUser.role === 'department_head') {
      // Ensure employee is in the same department
      if (leaveRequest.employee.departmentId !== requestUser.departmentId) {
        return res.status(403).json({ message: 'Access denied. You can only approve leave requests from your department employees.' });
      }
      // Department heads cannot approve leaves from other managers/HR/dept heads
      if (['ceo', 'managing_director', 'cfo', 'finance_manager', 'hr_manager', 'hr_officer', 'department_head'].includes(leaveRequest.employee.role)) {
        return res.status(403).json({ message: 'Access denied. Only CEO can approve leave requests from management.' });
      }
    }
    // HR and other managers can only approve leaves from regular employees
    else if (['hr_manager', 'hr_officer', 'finance_manager', 'payroll_officer', 'accountant'].includes(requestUser.role)) {
      // HR/managers cannot approve leaves from management roles (CEO, department heads, other managers)
      if (['ceo', 'managing_director', 'cfo', 'finance_manager', 'hr_manager', 'hr_officer', 'accountant', 'payroll_officer', 'department_head'].includes(leaveRequest.employee.role)) {
        return res.status(403).json({ message: 'Access denied. Only CEO can approve leave requests from management staff.' });
      }
    }
    else {
      // Other roles cannot approve leave
      return res.status(403).json({ message: 'Access denied. Insufficient permissions to approve leave.' });
    }
    
    leaveRequest.status = status as 'Approved' | 'Rejected';
    if (status === 'Rejected' && rejectionReason) {
      leaveRequest.reason = `${leaveRequest.reason} | Rejection: ${rejectionReason}`;
    }
    
    // Calculate total requested days
    const totalRequestedDays = Math.ceil((new Date(leaveRequest.end_date).getTime() - new Date(leaveRequest.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
    
    // Deduct from employee's leave balance if approved
    if (status === 'Approved') {
      // Use approvedDays if provided, otherwise use total requested days
      const daysToDeduct = approvedDays || totalRequestedDays;
      
      // Validate approvedDays is not greater than requested days
      if (approvedDays && approvedDays > totalRequestedDays) {
        return res.status(400).json({ message: 'Approved days cannot exceed requested days' });
      }
      
      leaveRequest.approvedDays = daysToDeduct;
      if (approvalReason) {
        leaveRequest.approvalReason = approvalReason;
      }
      
      const isSickLeave = leaveRequest.type.toLowerCase().includes('sick');
      
      const userRepo = getRepository(User);
      const employee = await userRepo.findOne({ where: { id: leaveRequest.employee.id } });
      
      if (employee) {
        if (isSickLeave) {
          employee.sickLeaveTaken = (employee.sickLeaveTaken || 0) + daysToDeduct;
        } else {
          employee.annualLeaveTaken = (employee.annualLeaveTaken || 0) + daysToDeduct;
        }
        await userRepo.save(employee);
      }
    }
    
    await leaveRequestRepo.save(leaveRequest);
    
    // Send email notifications
    const days = leaveRequest.approvedDays || totalRequestedDays;
    const startDateFormatted = new Date(leaveRequest.start_date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    const endDateFormatted = new Date(leaveRequest.end_date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    
    // Send email to employee
    if (status === 'Approved') {
      const sent = await sendLeaveApprovedEmail(
        leaveRequest.employee.name,
        leaveRequest.employee.email,
        leaveRequest.type,
        startDateFormatted,
        endDateFormatted,
        days
      );
      if (!sent) console.warn(`[LEAVE_APPROVAL] Failed to send approval email to ${leaveRequest.employee.email}`);
    } else if (status === 'Rejected') {
      const sent = await sendLeaveRejectedEmail(
        leaveRequest.employee.name,
        leaveRequest.employee.email,
        leaveRequest.type,
        startDateFormatted,
        endDateFormatted,
        rejectionReason || 'No reason provided'
      );
      if (!sent) console.warn(`[LEAVE_APPROVAL] Failed to send rejection email to ${leaveRequest.employee.email}`);
    }
    
    // Send notification email to all HR managers in company
    // Create notification for employee
    const notificationRepo = getRepository(Notification);
    const createdDate = new Date(leaveRequest.createdAt).toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    });
    
    const notification = notificationRepo.create({
      userId: leaveRequest.employee.id,
      title: `Leave Request ${leaveRequest.status}`,
      message: leaveRequest.status === 'Approved' 
        ? `Dear ${leaveRequest.employee.name}, your ${leaveRequest.type} request created on ${createdDate} has been approved.`
        : `Dear ${leaveRequest.employee.name}, your ${leaveRequest.type} request created on ${createdDate} has been rejected. Reason: ${rejectionReason || 'No reason provided'}.`,
      type: leaveRequest.status === 'Approved' ? 'success' : 'error',
      isRead: false,
      relatedId: leaveRequest.id,
      relatedType: 'leave_request'
    });
    await notificationRepo.save(notification);
    
    res.json({ 
      message: `Leave request ${status.toLowerCase()} successfully`,
      leaveRequest: {
        id: leaveRequest.id,
        status: leaveRequest.status
      }
    });
  } catch (error) {
    console.error('Error updating leave request:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Edit or recall approved leave - HR and Management roles
router.patch('/leave-requests/:id/edit-approval', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const { action, newApprovedDays, editReason } = req.body; // action: 'edit' or 'recall'
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    if (!['edit', 'recall'].includes(action)) {
      return res.status(400).json({ message: 'Invalid action. Must be edit or recall.' });
    }
    
    const leaveRequestRepo = getRepository(LeaveRequest);
    const leaveRequest = await leaveRequestRepo.findOne({
      where: { id: parseInt(id) },
      relations: ['employee']
    });
    
    if (!leaveRequest) {
      return res.status(404).json({ message: 'Leave request not found' });
    }
    
    if (leaveRequest.employee.companyId !== requestUser.companyId) {
      return res.status(403).json({ message: 'Access denied to this leave request' });
    }
    
    // Only allow editing approved leaves
    if (leaveRequest.status !== 'Approved') {
      return res.status(400).json({ message: 'Can only edit approved leave requests' });
    }
    
    // Check permissions
    const canApprove = hasPermission(requestUser.role, Permission.APPROVE_LEAVE);
    const canApproveDeptLeave = hasPermission(requestUser.role, Permission.APPROVE_DEPARTMENT_LEAVE);
    
    if (!canApprove && !canApproveDeptLeave) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions to edit leave.' });
    }
    
    // Similar role-based permission checks as approval
    if (requestUser.role === 'department_head') {
      if (leaveRequest.employee.departmentId !== requestUser.departmentId) {
        return res.status(403).json({ message: 'Access denied. You can only edit leave requests from your department employees.' });
      }
      if (['ceo', 'managing_director', 'cfo', 'finance_manager', 'hr_manager', 'hr_officer', 'department_head'].includes(leaveRequest.employee.role)) {
        return res.status(403).json({ message: 'Access denied. Only CEO can edit leave requests from management.' });
      }
    }
    
    const isSickLeave = leaveRequest.type.toLowerCase().includes('sick');
    const totalRequestedDays = Math.ceil((new Date(leaveRequest.end_date).getTime() - new Date(leaveRequest.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
    const currentApprovedDays = leaveRequest.approvedDays || totalRequestedDays;
    const userRepo = getRepository(User);
    const employee = await userRepo.findOne({ where: { id: leaveRequest.employee.id } });
    
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    
    if (action === 'recall') {
      // Terminate/recall the leave - refund all approved days
      const daysToRefund = currentApprovedDays;
      if (isSickLeave) {
        employee.sickLeaveTaken = Math.max(0, (employee.sickLeaveTaken || 0) - daysToRefund);
      } else {
        employee.annualLeaveTaken = Math.max(0, (employee.annualLeaveTaken || 0) - daysToRefund);
      }
      leaveRequest.status = 'Recalled';
      leaveRequest.approvalReason = editReason || 'Leave terminated by HR';
    } else if (action === 'edit') {
      // Edit approved days
      if (!newApprovedDays || newApprovedDays <= 0 || newApprovedDays > totalRequestedDays) {
        return res.status(400).json({ message: 'Invalid approved days. Must be between 1 and ' + totalRequestedDays });
      }
      
      const daysDifference = currentApprovedDays - newApprovedDays;
      
      if (daysDifference > 0) {
        // Refund the difference
        if (isSickLeave) {
          employee.sickLeaveTaken = Math.max(0, (employee.sickLeaveTaken || 0) - daysDifference);
        } else {
          employee.annualLeaveTaken = Math.max(0, (employee.annualLeaveTaken || 0) - daysDifference);
        }
      } else if (daysDifference < 0) {
        // Deduct additional days
        if (isSickLeave) {
          employee.sickLeaveTaken = (employee.sickLeaveTaken || 0) - daysDifference;
        } else {
          employee.annualLeaveTaken = (employee.annualLeaveTaken || 0) - daysDifference;
        }
      }
      
      leaveRequest.approvedDays = newApprovedDays;
      if (editReason) {
        leaveRequest.approvalReason = editReason;
      }
    }
    
    await userRepo.save(employee);
    await leaveRequestRepo.save(leaveRequest);
    
    // Send notifications
    const startDateFormatted = new Date(leaveRequest.start_date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    const endDateFormatted = new Date(leaveRequest.end_date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    
    // Send email notification
    if (action === 'recall') {
      const sent = await sendLeaveRecalledEmail(
        leaveRequest.employee.name,
        leaveRequest.employee.email,
        leaveRequest.type,
        startDateFormatted,
        endDateFormatted,
        editReason || 'Leave terminated'
      );
      if (!sent) console.warn(`[LEAVE_EDIT] Failed to send recall email to ${leaveRequest.employee.email}`);
    } else if (action === 'edit') {
      const sent = await sendLeaveEditedEmail(
        leaveRequest.employee.name,
        leaveRequest.employee.email,
        leaveRequest.type,
        startDateFormatted,
        endDateFormatted,
        currentApprovedDays,
        newApprovedDays,
        editReason
      );
      if (!sent) console.warn(`[LEAVE_EDIT] Failed to send edit email to ${leaveRequest.employee.email}`);
    }
    
    // Create in-app notification
    const notificationRepo = getRepository(Notification);
    const notification = notificationRepo.create({
      userId: leaveRequest.employee.id,
      title: action === 'recall' ? 'Leave Request Recalled' : 'Leave Request Updated',
      message: action === 'recall'
        ? `Your ${leaveRequest.type} leave for ${startDateFormatted} to ${endDateFormatted} has been recalled. Reason: ${editReason || 'Leave terminated'}`
        : `Your ${leaveRequest.type} leave has been updated. Approved days changed from ${currentApprovedDays} to ${newApprovedDays}. ${editReason ? 'Reason: ' + editReason : ''}`,
      type: 'info',
      isRead: false,
      relatedId: leaveRequest.id,
      relatedType: 'leave_request'
    });
    await notificationRepo.save(notification);
    
    res.json({ 
      message: action === 'recall' ? 'Leave recalled successfully' : 'Leave approval updated successfully',
      leaveRequest: {
        id: leaveRequest.id,
        status: leaveRequest.status,
        approvedDays: leaveRequest.approvedDays
      }
    });
  } catch (error) {
    console.error('Error editing leave request:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get today's attendance statistics (Management and HR roles)
router.get('/attendance/today/stats', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Allow management and HR roles to view attendance
    if (!hasPermission(requestUser.role, Permission.VIEW_HR_REPORTS) && !isManagement(requestUser.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    // Get all active users in the company
    const totalEmployees = await getRepository(User).count({
      where: { companyId: requestUser.companyId, isActive: true }
    });
    
    // Get today's attendance records (in EAT timezone)
    const today = new Date();
    
    // Convert to EAT timezone for consistent date calculations
    const eatFormatter = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: 'Africa/Nairobi'
    });
    
    const eatTimeString = eatFormatter.format(today);
    const [eatDate] = eatTimeString.split(', ');
    const [year, month, day] = eatDate.split('-').map(Number);
    
    // Create date range for today in EAT
    const startOfDay = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
    const endOfDay = new Date(Date.UTC(year, month - 1, day, 23, 59, 59));
    
    const attendanceRecords = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .leftJoinAndSelect('attendance.user', 'user')
      .where('user.companyId = :companyId', { companyId: requestUser.companyId })
      .andWhere('attendance.timestamp_in >= :startOfDay', { startOfDay })
      .andWhere('attendance.timestamp_in <= :endOfDay', { endOfDay })
      .getMany();
    
    // Count unique employees who checked in
    const presentEmployeeIds = new Set(attendanceRecords.map(record => record.user.id));
    const present = presentEmployeeIds.size;
    const absent = totalEmployees - present;
    
    const lateCount = attendanceRecords.filter(record => {
      if (record.shiftIsFlexible) return false;
      if (isValidTime(record.shiftStart) && isValidTime(record.shiftEnd)) {
        const metrics = calculateCheckInMetrics(toEATWallClockDate(record.timestamp_in), {
          startTime: record.shiftStart,
          endTime: record.shiftEnd,
          isFlexible: false,
          gracePeriodMinutes: record.shiftGracePeriodMinutes ?? (record.workShiftId ? 0 : 10)
        });
        return (metrics.lateMinutes || 0) > 0;
      }

      return Math.floor((record.hoursLateOrEarly || 0) * 60) > 10;
    }).length;
    
    res.json({
      total: totalEmployees,
      present,
      absent,
      late: lateCount,
      onTime: present - lateCount
    });
  } catch (error) {
    console.error('Error fetching attendance stats:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get employee attendance for a specific date (Management and HR roles)
router.get('/attendance', authenticateJWT, async (req, res) => {
  try {
    const { date } = req.query;
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Allow management and HR roles to view attendance
    if (!hasPermission(requestUser.role, Permission.VIEW_HR_REPORTS) && !isManagement(requestUser.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    // Get all active users in the company with their salary
    const employees = await getRepository(User).find({
      where: { companyId: requestUser.companyId, isActive: true },
      select: ['id', 'name', 'email', 'grossSalary', 'role']
    });
    
    // Create employee map for quick lookup
    const employeeMap = new Map(employees.map(emp => [emp.id, emp]));
    
    // Get attendance records for the specified date or today
    const targetDate = date ? new Date(`${date as string}T00:00:00`) : getCurrentTimeInEAT();
    if (Number.isNaN(targetDate.getTime())) {
      return res.status(400).json({ message: 'Invalid attendance date.' });
    }
    const targetBusinessDate = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`;
    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);
    
    const attendanceRecords = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .leftJoinAndSelect('attendance.user', 'user')
      .where('user.companyId = :companyId', { companyId: requestUser.companyId })
      .andWhere('(attendance.attendanceBusinessDate = :targetBusinessDate OR (attendance.attendanceBusinessDate IS NULL AND attendance.timestamp_in >= :startOfDay AND attendance.timestamp_in <= :endOfDay))', {
        targetBusinessDate,
        startOfDay,
        endOfDay
      })
      .orderBy('attendance.timestamp_in', 'ASC')
      .getMany();
    
    // Filter attendance records based on user role
    // CEO/executives can see all records; HR cannot see CEO/executive records
    let filteredRecords = attendanceRecords;
    if (!isExecutive(requestUser.role)) {
      // HR users cannot see executive/CEO attendance records
      filteredRecords = attendanceRecords.filter(record => !isExecutive(record.user.role));
    }

    const durationIssues: Array<{
      employeeId: number;
      attendanceId: number;
      reason: 'INVALID_TIMESTAMP' | 'INVALID_INTERVAL';
    }> = [];
    const employeesWithInvalidRecords = new Set<number>();
    const durationMinutesByRecordId = new Map<number, number>();
    const validAttendanceRecords: AttendanceRecord[] = [];

    for (const record of filteredRecords) {
      try {
        const checkIn = parseEATTimestampString(record.timestamp_in as any);
        const checkOut = record.timestamp_out
          ? parseEATTimestampString(record.timestamp_out as any)
          : null;
        if (checkOut) {
          durationMinutesByRecordId.set(
            record.id,
            calculateCompletedSessionMinutes(checkIn, checkOut)
          );
        }
        validAttendanceRecords.push(record);
      } catch (error) {
        if (!(error instanceof InvalidAttendanceTimestampError ||
              error instanceof InvalidAttendanceIntervalError)) {
          throw error;
        }
        const reason = error instanceof InvalidAttendanceIntervalError
          ? 'INVALID_INTERVAL'
          : 'INVALID_TIMESTAMP';
        const employeeId = record.user.id;
        durationIssues.push({ employeeId, attendanceId: record.id, reason });
        employeesWithInvalidRecords.add(employeeId);
        console.warn('[ATTENDANCE] Invalid HR report record excluded', {
          employeeId,
          attendanceId: record.id,
          reason
        });
      }
    }
    
    // Group records by employee and calculate first check-in, last check-out, and total hours
    const attendanceMap = new Map();
    
    validAttendanceRecords.forEach((record: AttendanceRecord) => {
      const userId = record.user.id;
      
      if (!attendanceMap.has(userId)) {
        attendanceMap.set(userId, {
          employeeId: userId,
          employeeName: record.user.name,
          employeeEmail: record.user.email,
          firstCheckIn: record.timestamp_in,
          lastCheckOut: record.timestamp_out,
          currentCheckIn: null,
          hasActiveCheckIn: false,
          records: []
        });
      }
      
      const empData = attendanceMap.get(userId);
      empData.records.push(record);
      if (!record.timestamp_out) {
        empData.hasActiveCheckIn = true;
        const currentCheckIn = parseEATTimestampString(record.timestamp_in as any);
        const existingCurrentCheckIn = empData.currentCheckIn
          ? parseEATTimestampString(empData.currentCheckIn as any)
          : null;
        if (!existingCurrentCheckIn || currentCheckIn > existingCurrentCheckIn) {
          empData.currentCheckIn = record.timestamp_in;
        }
      }
      
      // Update first check-in if this is earlier
      const currentCheckIn = parseEATTimestampString(record.timestamp_in as any);
      const existingCheckIn = parseEATTimestampString(empData.firstCheckIn as any);
      if (currentCheckIn < existingCheckIn) {
        empData.firstCheckIn = record.timestamp_in;
      }
      
      // Update last check-out if this is later
      if (record.timestamp_out) {
        if (!empData.lastCheckOut) {
          empData.lastCheckOut = record.timestamp_out;
        } else {
          const currentCheckOut = parseEATTimestampString(record.timestamp_out as any);
          const existingCheckOut = parseEATTimestampString(empData.lastCheckOut as any);
          if (currentCheckOut > existingCheckOut) {
            empData.lastCheckOut = record.timestamp_out;
          }
        }
      }
    });
    
    // Get company working hours for grace period calculation
    const company = await getRepository(Company).findOne({ 
      where: { id: requestUser.companyId } 
    });

    const getShiftMinutes = (dayHours: any): number => {
      if (!dayHours || !dayHours.enabled) return 0;
      let minutes = 0;
      if (dayHours.start && dayHours.end) {
        const [startH, startM] = dayHours.start.split(':').map(Number);
        const [endH, endM] = dayHours.end.split(':').map(Number);
        minutes += endH * 60 + endM - (startH * 60 + startM);
      }
      if (dayHours.start2 && dayHours.end2) {
        const [startH2, startM2] = dayHours.start2.split(':').map(Number);
        const [endH2, endM2] = dayHours.end2.split(':').map(Number);
        minutes += endH2 * 60 + endM2 - (startH2 * 60 + startM2);
      }
      return minutes;
    };

    const findShiftByCheckIn = (checkInTime: Date, dayHours: any, defaultStart = '09:00', defaultEnd = '17:00') => {
      const shifts = [] as Array<{ start: string; end: string }>;
      if (dayHours && dayHours.enabled) {
        if (dayHours.start && dayHours.end) shifts.push({ start: dayHours.start, end: dayHours.end });
        if (dayHours.start2 && dayHours.end2) shifts.push({ start: dayHours.start2, end: dayHours.end2 });
      }
      if (!shifts.length) {
        shifts.push({ start: defaultStart, end: defaultEnd });
      }

      const checkInMinutes = checkInTime.getHours() * 60 + checkInTime.getMinutes();
      let bestShift = shifts[0];
      let bestDistance = Number.MAX_SAFE_INTEGER;
      for (const shift of shifts) {
        const start = shift.start.split(':').map(Number);
        const end = shift.end.split(':').map(Number);
        const startMinutes = start[0] * 60 + start[1];
        const endMinutes = end[0] * 60 + end[1];
        if (checkInMinutes >= startMinutes && checkInMinutes <= endMinutes + 60) {
          return shift;
        }
        const distance = Math.abs(checkInMinutes - startMinutes);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestShift = shift;
        }
      }
      return bestShift;
    };

    // Calculate total working hours in the target month for daily earning calculation
    // This accounts for different hours on different days (e.g., Saturday 4hrs, weekdays 9hrs)
    const totalWorkingHoursInMonth = company?.workingDays && company?.workingHours ? (() => {
      const year = targetDate.getFullYear();
      const month = targetDate.getMonth();
      const firstDay = new Date(year, month, 1);
      const lastDay = new Date(year, month + 1, 0);
      let totalHours = 0;
      
      for (let d = new Date(firstDay); d <= lastDay; d.setDate(d.getDate() + 1)) {
        const dayName = d.toLocaleDateString('en-US', { weekday: 'long' });
        if (company.workingDays.includes(dayName)) {
          const dayKey = dayName.toLowerCase();
          const dayHours = (company.workingHours as any)[dayKey];
          const minutes = getShiftMinutes(dayHours);
          if (minutes > 0) {
            totalHours += minutes / 60;
          }
        }
      }
      return totalHours > 0 ? totalHours : 176; // Default to 22 days × 8 hours
    })() : 176; // Default to 22 days × 8 hours if not configured
    
    // Helper function to get working hours for a specific day of the week
    const getHoursForDay = (dayName: string): number => {
      if (company?.workingHours) {
        const dayKey = dayName.toLowerCase();
        const dayHours = (company.workingHours as any)[dayKey];
        const minutes = getShiftMinutes(dayHours);
        if (minutes > 0) {
          return minutes / 60;
        }
      }
      return 8; // Default to 8 hours if not configured
    };

    // Calculate total hours for each employee
    const attendanceData = Array.from(attendanceMap.values()).map((empData: any) => {
      let totalMinutes = 0;
      let hoursLateOrEarly = null;
      let hoursWorked = null;
      let statusDisplay = null;
      
      empData.records.forEach((record: AttendanceRecord) => {
        if (record.timestamp_out) {
          const checkIn = parseEATTimestampString(record.timestamp_in as any);
          const checkOut = parseEATTimestampString(record.timestamp_out as any);
          const recordMinutes = durationMinutesByRecordId.get(record.id);
          if (recordMinutes !== undefined) totalMinutes += recordMinutes;
        }
      });
      
      // Get hours late/early from the first check-in and calculate status display with grace period
      let lateMinutes: number | null = null;
      let earlyDepartureMinutes: number | null = null;
      let shiftCategory: string | null = null;
      let shiftName: string | null = null;
      let isFlexible = false;
      if (empData.records.length > 0) {
        hoursLateOrEarly = empData.records[0].hoursLateOrEarly;
        const firstRecord = empData.records[0] as AttendanceRecord;
        earlyDepartureMinutes = empData.records.reduce((sum: number, record: AttendanceRecord) =>
          sum + (record.earlyDepartureMinutes || 0), 0);
        shiftCategory = firstRecord.shiftCategoryName || null;
        shiftName = firstRecord.workShiftName || null;
        isFlexible = Boolean(firstRecord.shiftIsFlexible);
        
        // Calculate statusDisplay with grace period logic
        const checkInTime = parseEATTimestampString(empData.records[0].timestamp_in as any);
        const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const dayOfWeek = checkInTime.getDay();
        const dayName = dayNames[dayOfWeek];
        
        let startHour = 9, startMinute = 0; // Default: 9:00 AM
        
        // Use shift stored in attendance record if available (from check-in time)
        const record = empData.records[0];
        if (record.shiftStart) {
          const [confHour, confMin] = record.shiftStart.split(':').map(Number);
          startHour = confHour;
          startMinute = confMin;
        } else if (company && company.workingHours) {
          // Fall back to finding shift from company config if not stored
          const todayHours = (company.workingHours as any)[dayName];
          const shift = findShiftByCheckIn(checkInTime, todayHours, startHour.toString().padStart(2, '0') + ':' + String(startMinute).padStart(2, '0'));
          if (shift && shift.start) {
            const [confHour, confMin] = shift.start.split(':').map(Number);
            startHour = confHour;
            startMinute = confMin;
          }
        }
        
        const gracePeriodMinutes = firstRecord.workShiftId
          ? (firstRecord.shiftGracePeriodMinutes ?? 0)
          : 10;
        let scheduledStart = new Date(checkInTime);
        scheduledStart.setHours(startHour, startMinute, 0, 0);
        if (isValidTime(firstRecord.shiftStart) && isValidTime(firstRecord.shiftEnd)) {
          const metrics = calculateCheckInMetrics(checkInTime, {
            startTime: firstRecord.shiftStart,
            endTime: firstRecord.shiftEnd,
            isFlexible: Boolean(firstRecord.shiftIsFlexible),
            gracePeriodMinutes
          });
          if (metrics.scheduledStartTimestamp !== null) {
            scheduledStart = new Date(metrics.scheduledStartTimestamp);
            lateMinutes = metrics.lateMinutes;
          }
        }
        const diffMinutes = Math.trunc((checkInTime.getTime() - scheduledStart.getTime()) / 60000);
        if (!firstRecord.shiftIsFlexible) {
          hoursLateOrEarly = diffMinutes / 60;
          if (lateMinutes === null) {
            lateMinutes = diffMinutes > gracePeriodMinutes ? diffMinutes : 0;
          }
        }

        if (firstRecord.shiftIsFlexible) {
          statusDisplay = 'Flexible';
        } else if (diffMinutes > gracePeriodMinutes) {
          statusDisplay = `${formatAttendanceMinutes(diffMinutes)} late`;
        } else if (diffMinutes >= 0) {
          statusDisplay = 'On time';
        } else {
          statusDisplay = `${formatAttendanceMinutes(Math.abs(diffMinutes))} early`;
        }
        
      }

      hoursWorked = totalMinutes / 60;
      
      const totalHours = Math.floor(totalMinutes / 60);
      const remainingMinutes = Math.round(totalMinutes % 60);
      
      // Calculate daily earning based on hourly rate
      const employee = employeeMap.get(empData.employeeId);
      let dailyEarning = null;
      
      if (employee && employee.grossSalary && empData.lastCheckOut && empData.firstCheckIn) {
        // Calculate hourly rate based on total working hours in the month
        const hourlyRate = employee.grossSalary / totalWorkingHoursInMonth;
        const actualHoursWorked = totalMinutes / 60;
        
        // Get the max hours for the specific day this employee checked in
        const checkInDate = new Date(empData.firstCheckIn);
        const dayOfWeek = checkInDate.toLocaleDateString('en-US', { weekday: 'long' });
        const maxHoursForDay = getHoursForDay(dayOfWeek);
        
        // Cap hours at the day's maximum working hours (don't pay for overtime in daily rate)
        const cappedHours = Math.min(actualHoursWorked, maxHoursForDay);
        
        // Calculate earning: hourly rate × hours worked
        dailyEarning = hourlyRate * cappedHours;
      }
      
      return {
        employeeId: empData.employeeId,
        employeeName: empData.employeeName,
        employeeEmail: empData.employeeEmail,
        firstCheckIn: empData.firstCheckIn
          ? formatEATWallClockTimestamp(empData.firstCheckIn)
          : null,
        lastCheckOut: empData.lastCheckOut
          ? formatEATWallClockTimestamp(empData.lastCheckOut)
          : null,
        currentCheckIn: empData.currentCheckIn
          ? formatEATWallClockTimestamp(empData.currentCheckIn)
          : null,
        isCurrentlyCheckedIn: empData.hasActiveCheckIn,
        totalHours: `${totalHours}h ${remainingMinutes}m`,
        totalMinutes: Math.floor(totalMinutes),
        hoursLateOrEarly: hoursLateOrEarly,
        hoursWorked: hoursWorked,
        statusDisplay: statusDisplay,
        status: empData.hasActiveCheckIn ? 'Checked In' : 'Checked Out',
        dailyEarning: dailyEarning,
        shift: empData.records.length > 0 && empData.records[0].shiftStart && empData.records[0].shiftEnd 
          ? `${empData.records[0].shiftStart} - ${empData.records[0].shiftEnd}`
          : (empData.records[0]?.shiftIsFlexible ? 'Flexible' : null),
        shiftCategory,
        shiftName,
        isFlexible,
        lateMinutes,
        earlyDepartureMinutes
      };
    });
    
    // Add employees with no attendance as absent
    const presentEmployeeIds = new Set(attendanceData.map(a => a.employeeId));
    const absentEmployees = employees
      .filter(emp => !presentEmployeeIds.has(emp.id) && !employeesWithInvalidRecords.has(emp.id))
      .map(emp => ({
        employeeId: emp.id,
        employeeName: emp.name,
        employeeEmail: emp.email,
        firstCheckIn: null,
        lastCheckOut: null,
        currentCheckIn: null,
        isCurrentlyCheckedIn: false,
        totalHours: '0h 0m',
        totalMinutes: 0,
        hoursLateOrEarly: null,
        statusDisplay: 'Absent',
        status: 'Absent',
        dailyEarning: null,
        shift: null
      }));
    
    const allAttendance = [...attendanceData, ...absentEmployees];
    
    res.json({ 
      date: targetBusinessDate,
      attendance: allAttendance,
      summary: {
        present: attendanceData.length,
        absent: absentEmployees.length,
        invalidRecords: durationIssues.length,
        total: employees.length
      },
      durationIssues
    });
  } catch (error) {
    console.error('Error fetching attendance:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user notifications (All authenticated users)
router.get('/notifications', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const notifications = await getRepository(Notification)
      .createQueryBuilder('notification')
      .where('notification.userId = :userId', { userId: requestUser.id })
      .orderBy('notification.createdAt', 'DESC')
      .getMany();

    res.json({ notifications });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Mark notification as read (All authenticated users)
router.put('/notifications/:id/read', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    let notificationId = req.params.id;
    if (Array.isArray(notificationId)) notificationId = notificationId[0];
    const notificationIdNum = parseInt(notificationId);
    const notificationRepo = getRepository(Notification);
    
    const notification = await notificationRepo.findOne({ 
      where: { id: notificationIdNum, userId: requestUser.id } 
    });

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    notification.isRead = true;
    await notificationRepo.save(notification);

    res.json({ message: 'Notification marked as read' });
  } catch (error) {
    console.error('Error marking notification as read:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Mark all notifications as read (All authenticated users)
router.put('/notifications/read-all', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    await getRepository(Notification)
      .createQueryBuilder()
      .update()
      .set({ isRead: true })
      .where('userId = :userId AND isRead = :isRead', { userId: requestUser.id, isRead: false })
      .execute();

    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Error marking all notifications as read:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get payslip for an employee (HR Manager)
router.get('/payslips/:employeeId/:payslipId/download', authenticateJWT, async (req, res) => {
  try {
    const { employeeId, payslipId } = req.params;
    const userId = (req as any).user.id;

    const requestUser = await getRepository(User).findOne({ where: { id: userId } });
    if (!requestUser) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    // Check access: HR Managers can access any employee in their company, Employees can only access their own
    const employeeIdNum = Number(employeeId);
    if (requestUser.role === 'hr_manager') {
      // HR Manager can download any employee's payslip from their company
      const employee = await getRepository(User).findOne({
        where: { id: employeeIdNum, companyId: requestUser.companyId }
      });
      if (!employee) {
        return res.status(404).json({ message: 'Employee not found' });
      }
    } else if (requestUser.role === 'employee') {
      // Employee can only download their own payslips
      if (employeeIdNum !== userId) {
        return res.status(403).json({ message: 'Access denied. You can only download your own payslips.' });
      }
    } else {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const PayslipRepo = getRepository(Payslip);
    const payslip = await PayslipRepo.createQueryBuilder('payslip')
      .leftJoinAndSelect('payslip.employee', 'employee')
      .leftJoinAndSelect('payslip.company', 'company')
      .where('payslip.id = :payslipId', { payslipId: Number(payslipId) })
      .andWhere('payslip.employeeId = :employeeId', { employeeId: Number(employeeId) })
      .andWhere('payslip.companyId = :companyId', { companyId: requestUser.companyId })
      .getOne();

    if (!payslip) {
      return res.status(404).json({ message: 'Payslip not found' });
    }

    // Validate payslip has required data
    if (!payslip.employee || !payslip.company) {
      console.error('Payslip missing relations - employee or company', { payslipId, employeeId });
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
          if (fs.existsSync(logoPath)) {
            logoBuffer = fs.readFileSync(logoPath);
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

// ===== DEPARTMENT ENDPOINTS =====

// Get all departments for a company
router.get('/departments', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    const departmentRepository = getRepository(Department);
    
    const departments = await departmentRepository.find({
      where: { companyId: user.companyId },
      order: { name: 'ASC' }
    });
    
    res.json(departments);
  } catch (error) {
    console.error('Error fetching departments:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Get single department
router.get('/departments/:id', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const departmentRepository = getRepository(Department);
    
    const department = await departmentRepository.findOne({
      where: {
        id: parseInt(id),
        companyId: user.companyId
      }
    });
    
    if (!department) {
      return res.status(404).json({ message: 'Department not found' });
    }
    
    res.json(department);
  } catch (error) {
    console.error('Error fetching department:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Create new department
router.post('/departments', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    const { name, description, manager, budget } = req.body;
    
    if (!name) {
      return res.status(400).json({ message: 'Department name is required' });
    }
    
    const departmentRepository = getRepository(Department);
    
    // Check if department already exists
    const existing = await departmentRepository.findOne({
      where: { name, companyId: user.companyId }
    });
    
    if (existing) {
      return res.status(400).json({ message: 'Department with this name already exists' });
    }
    
    const department = departmentRepository.create({
      name,
      description,
      manager,
      budget,
      companyId: user.companyId
    });
    
    await departmentRepository.save(department);
    res.status(201).json(department);
  } catch (error) {
    console.error('Error creating department:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Update department
router.put('/departments/:id', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const { name, description, manager, budget } = req.body;
    
    const departmentRepository = getRepository(Department);
    
    const department = await departmentRepository.findOne({
      where: {
        id: parseInt(id),
        companyId: user.companyId
      }
    });
    
    if (!department) {
      return res.status(404).json({ message: 'Department not found' });
    }
    
    // Check if new name conflicts with another department
    if (name && name !== department.name) {
      const existing = await departmentRepository.findOne({
        where: { name, companyId: user.companyId }
      });
      if (existing) {
        return res.status(400).json({ message: 'Department with this name already exists' });
      }
    }
    
    if (name) department.name = name;
    if (description !== undefined) department.description = description;
    if (manager !== undefined) department.manager = manager;
    if (budget !== undefined) department.budget = budget;
    
    await departmentRepository.save(department);
    res.json(department);
  } catch (error) {
    console.error('Error updating department:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Delete department
router.delete('/departments/:id', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const departmentRepository = getRepository(Department);
    
    const department = await departmentRepository.findOne({
      where: {
        id: parseInt(id),
        companyId: user.companyId
      }
    });
    
    if (!department) {
      return res.status(404).json({ message: 'Department not found' });
    }
    
    // Check if any employees belong to this department
    const userRepository = getRepository(User);
    const employeeCount = await userRepository.count({
      where: { departmentId: department.id }
    });
    
    if (employeeCount > 0) {
      return res.status(400).json({ message: `Cannot delete department with ${employeeCount} employee(s)` });
    }
    
    await departmentRepository.remove(department);
    res.json({ message: 'Department deleted successfully' });
  } catch (error) {
    console.error('Error deleting department:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// ===== LEAVE POLICY ENDPOINTS =====

// Get all leave policies for a company
router.get('/leave-policies', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    
    // Allow HR managers, HR officers, and all executives to view/manage leave policies
    const allowedRoles = ['hr_manager', 'hr_officer', 'ceo', 'managing_director', 'cfo', 'finance_manager', 'department_head'];
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    const policyRepository = getRepository(LeavePolicy);
    const policies = await policyRepository.find({
      where: { companyId: user.companyId },
      order: { leaveType: 'ASC' }
    });
    
    res.json(policies);
  } catch (error) {
    console.error('Error fetching leave policies:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Get single leave policy
router.get('/leave-policies/:id', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    
    // Allow HR managers, HR officers, and all executives to view/manage leave policies
    const allowedRoles = ['hr_manager', 'hr_officer', 'ceo', 'managing_director', 'cfo', 'finance_manager', 'department_head'];
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    const policyRepository = getRepository(LeavePolicy);
    const policy = await policyRepository.findOne({
      where: {
        id: parseInt(id),
        companyId: user.companyId
      }
    });
    
    if (!policy) {
      return res.status(404).json({ message: 'Leave policy not found' });
    }
    
    res.json(policy);
  } catch (error) {
    console.error('Error fetching leave policy:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Create new leave policy
router.post('/leave-policies', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    const { leaveType, daysPerYear, description, accrualPeriod, isCarryoverAllowed, maxCarryoverDays, requiresApproval, canRequestPartial } = req.body;
    
    // Allow HR managers, HR officers, and all executives to create leave policies
    const allowedRoles = ['hr_manager', 'hr_officer', 'ceo', 'managing_director', 'cfo', 'finance_manager', 'department_head'];
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!leaveType || daysPerYear === undefined) {
      return res.status(400).json({ message: 'Leave type and days per year are required' });
    }
    
    const policyRepository = getRepository(LeavePolicy);
    
    // Check if policy already exists
    const existing = await policyRepository.findOne({
      where: { leaveType, companyId: user.companyId }
    });
    
    if (existing) {
      return res.status(400).json({ message: 'Leave policy for this type already exists' });
    }
    
    const policy = policyRepository.create({
      leaveType,
      daysPerYear,
      description,
      accrualPeriod: accrualPeriod || 'calendar_year',
      isCarryoverAllowed: isCarryoverAllowed || false,
      maxCarryoverDays: maxCarryoverDays || 0,
      requiresApproval: requiresApproval !== undefined ? requiresApproval : true,
      canRequestPartial: canRequestPartial || false,
      companyId: user.companyId
    });
    
    await policyRepository.save(policy);
    res.status(201).json(policy);
  } catch (error) {
    console.error('Error creating leave policy:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Update leave policy
router.put('/leave-policies/:id', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    
    const allowedRoles = ['hr_manager', 'hr_officer', 'ceo', 'managing_director', 'cfo', 'finance_manager', 'department_head'];
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    const { leaveType, daysPerYear, description, accrualPeriod, isCarryoverAllowed, maxCarryoverDays, requiresApproval, canRequestPartial, isActive } = req.body;
    
    const policyRepository = getRepository(LeavePolicy);
    const policy = await policyRepository.findOne({
      where: {
        id: parseInt(id),
        companyId: user.companyId
      }
    });
    
    if (!policy) {
      return res.status(404).json({ message: 'Leave policy not found' });
    }
    
    // Check if new leave type conflicts with another policy
    if (leaveType && leaveType !== policy.leaveType) {
      const existing = await policyRepository.findOne({
        where: { leaveType, companyId: user.companyId }
      });
      if (existing) {
        return res.status(400).json({ message: 'Leave policy for this type already exists' });
      }
    }
    
    if (leaveType !== undefined) policy.leaveType = leaveType;
    if (daysPerYear !== undefined) policy.daysPerYear = daysPerYear;
    if (description !== undefined) policy.description = description;
    if (accrualPeriod !== undefined) policy.accrualPeriod = accrualPeriod;
    if (isCarryoverAllowed !== undefined) policy.isCarryoverAllowed = isCarryoverAllowed;
    if (maxCarryoverDays !== undefined) policy.maxCarryoverDays = maxCarryoverDays;
    if (requiresApproval !== undefined) policy.requiresApproval = requiresApproval;
    if (canRequestPartial !== undefined) policy.canRequestPartial = canRequestPartial;
    if (isActive !== undefined) policy.isActive = isActive;
    
    await policyRepository.save(policy);
    res.json(policy);
  } catch (error) {
    console.error('Error updating leave policy:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Delete leave policy
router.delete('/leave-policies/:id', authenticateJWT, async (req, res) => {
  try {
    const user = (req as any).user;
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    
    const allowedRoles = ['hr_manager', 'hr_officer', 'ceo', 'managing_director', 'cfo', 'finance_manager', 'department_head'];
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    const policyRepository = getRepository(LeavePolicy);
    const policy = await policyRepository.findOne({
      where: {
        id: parseInt(id),
        companyId: user.companyId
      }
    });
    
    if (!policy) {
      return res.status(404).json({ message: 'Leave policy not found' });
    }
    
    await policyRepository.remove(policy);
    res.json({ message: 'Leave policy deleted successfully' });
  } catch (error) {
    console.error('Error deleting leave policy:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// ==================== EMPLOYEE ALLOWANCES MANAGEMENT ====================

// Get all allowance types
router.get('/allowances/types', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    // Allow management and HR roles to view allowance types
    if (!hasPermission(requestUser.role, Permission.VIEW_SALARY) && !hasPermission(requestUser.role, Permission.MANAGE_SALARY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    // Return all allowance types with user-friendly labels
    const allowanceTypes = [
      { value: AllowanceType.HOUSE, label: 'House Allowance' },
      { value: AllowanceType.TRANSPORT, label: 'Transport Allowance' },
      { value: AllowanceType.MEDICAL, label: 'Medical Allowance' },
      { value: AllowanceType.LEAVE, label: 'Leave Allowance' },
      { value: AllowanceType.LUNCH, label: 'Lunch Allowance' },
      { value: AllowanceType.AIRTIME, label: 'Airtime Allowance' },
      { value: AllowanceType.RISK, label: 'Risk Allowance' },
      { value: AllowanceType.ACTING, label: 'Acting Allowance' },
      { value: AllowanceType.HARDSHIP, label: 'Hardship Allowance' },
      { value: AllowanceType.OVERTIME, label: 'Overtime Allowance' },
      { value: AllowanceType.COMMUTER, label: 'Commuter Allowance' },
      { value: AllowanceType.ENTERTAINMENT, label: 'Entertainment Allowance' },
      { value: AllowanceType.UTILITY, label: 'Utility Allowance' },
      { value: AllowanceType.FUEL, label: 'Fuel Allowance' },
      { value: AllowanceType.CAR, label: 'Car Allowance' },
      { value: AllowanceType.TRAVEL, label: 'Travel Allowance' },
      { value: AllowanceType.EDUCATION, label: 'Education Allowance' },
      { value: AllowanceType.RESPONSIBILITY, label: 'Responsibility Allowance' },
      { value: AllowanceType.OTHER, label: 'Other Allowance' },
    ];

    res.json({ allowanceTypes });
  } catch (error) {
    console.error('Error fetching allowance types:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get employee allowances
router.get('/employees/:employeeId/allowances', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.VIEW_SALARY) && !hasPermission(requestUser.role, Permission.MANAGE_SALARY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    const { employeeId } = req.params;
    const allowanceRepo = getRepository(EmployeeAllowance);

    const allowances = await allowanceRepo.find({
      where: { 
        employeeId: Number(employeeId),
        companyId: requestUser.companyId 
      },
      order: { createdAt: 'DESC' }
    });

    res.json({ allowances });
  } catch (error) {
    console.error('Error fetching employee allowances:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Add allowance to employee
router.post('/employees/:employeeId/allowances', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.MANAGE_SALARY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    const { employeeId } = req.params;
    const { allowanceType, amount, customAllowanceName, description } = req.body;

    if (!allowanceType || !amount) {
      return res.status(400).json({ message: 'Allowance type and amount are required' });
    }

    if (allowanceType === AllowanceType.OTHER && !customAllowanceName) {
      return res.status(400).json({ message: 'Custom allowance name is required for OTHER type' });
    }

    // Check if employee exists and belongs to the same company
    const employee = await getRepository(User).findOne({ 
      where: { id: Number(employeeId), companyId: requestUser.companyId } 
    });

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const allowanceRepo = getRepository(EmployeeAllowance);
    const newAllowance = allowanceRepo.create({
      employeeId: Number(employeeId),
      companyId: requestUser.companyId!,
      allowanceType,
      amount: Number(amount),
      customAllowanceName,
      description,
      isActive: true
    });

    await allowanceRepo.save(newAllowance);

    res.status(201).json({ 
      message: 'Allowance added successfully',
      allowance: newAllowance 
    });
  } catch (error) {
    console.error('Error adding allowance:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update allowance
router.put('/allowances/:allowanceId', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.MANAGE_SALARY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    const { allowanceId } = req.params;
    const { amount, customAllowanceName, description, isActive } = req.body;

    const allowanceRepo = getRepository(EmployeeAllowance);
    const allowance = await allowanceRepo.findOne({
      where: { 
        id: Number(allowanceId),
        companyId: requestUser.companyId 
      }
    });

    if (!allowance) {
      return res.status(404).json({ message: 'Allowance not found' });
    }

    if (amount !== undefined) allowance.amount = Number(amount);
    if (customAllowanceName !== undefined) allowance.customAllowanceName = customAllowanceName;
    if (description !== undefined) allowance.description = description;
    if (isActive !== undefined) allowance.isActive = isActive;

    await allowanceRepo.save(allowance);

    res.json({ 
      message: 'Allowance updated successfully',
      allowance 
    });
  } catch (error) {
    console.error('Error updating allowance:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete allowance
router.delete('/allowances/:allowanceId', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.MANAGE_SALARY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    const { allowanceId } = req.params;
    const allowanceRepo = getRepository(EmployeeAllowance);
    
    const allowance = await allowanceRepo.findOne({
      where: { 
        id: Number(allowanceId),
        companyId: requestUser.companyId 
      }
    });

    if (!allowance) {
      return res.status(404).json({ message: 'Allowance not found' });
    }

    await allowanceRepo.remove(allowance);

    res.json({ message: 'Allowance deleted successfully' });
  } catch (error) {
    console.error('Error deleting allowance:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Calculate employee salary (gross/net with allowances and deductions)
router.post('/employees/:employeeId/calculate-salary', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.MANAGE_SALARY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    const { employeeId } = req.params;
    const { inputAmount, inputType, allowances, saveToDatabase } = req.body;
    // inputType: 'BASIC' | 'GROSS' | 'NET'
    // inputAmount: The salary amount entered by user
    // allowances: Array of {allowanceType, amount} (optional, can also fetch from DB)
    // saveToDatabase: Boolean flag to save the calculated structure to database

    if (!inputAmount || !inputType) {
      return res.status(400).json({ message: 'Input amount and input type are required' });
    }

    if (!['BASIC', 'GROSS', 'NET'].includes(inputType)) {
      return res.status(400).json({ message: 'Input type must be BASIC, GROSS, or NET' });
    }

    // Get employee allowances from DB or use provided allowances
    let employeeAllowances = allowances || [];
    
    if (!allowances || allowances.length === 0) {
      const allowanceRepo = getRepository(EmployeeAllowance);
      const dbAllowances = await allowanceRepo.find({
        where: { 
          employeeId: Number(employeeId),
          companyId: requestUser.companyId,
          isActive: true
        }
      });
      employeeAllowances = dbAllowances.map(a => ({ 
        allowanceType: a.allowanceType, 
        amount: Number(a.amount),
        customAllowanceName: a.customAllowanceName
      }));
    }

    // Calculate total allowances
    const totalAllowances = employeeAllowances.reduce((sum: number, a: any) => sum + Number(a.amount), 0);
    
    let calculatedBasicSalary: number;
    let calculatedGrossSalary: number;
    let calculatedNetSalary: number;
    let deductionBreakdown;
    let iterations = 0;

    // SCENARIO 1: User Enters BASIC
    if (inputType === 'BASIC') {
      calculatedBasicSalary = Number(inputAmount);
      calculatedGrossSalary = calculatedBasicSalary + totalAllowances;
      
      const deductionResult = await PayrollDeductionService.calculateDeductions(
        calculatedGrossSalary,
        requestUser.companyId!
      );
      
      calculatedNetSalary = calculatedGrossSalary - deductionResult.totalEmployeeDeductions;
      deductionBreakdown = deductionResult.breakdown;
      
      // Save to database if requested
      if (saveToDatabase) {
        const userRepo = getRepository(User);
        const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
        
        // Deactivate previous structures
        await salaryStructureRepo
          .createQueryBuilder()
          .update(EmployeeSalaryStructure)
          .set({ isActive: false })
          .where('employeeId = :employeeId', { employeeId: Number(employeeId) })
          .execute();
        
        // Save new structure
        const salaryStructure = salaryStructureRepo.create({
          employeeId: Number(employeeId),
          companyId: requestUser.companyId,
          basicSalary: Math.round(calculatedBasicSalary * 100) / 100,
          grossSalary: Math.round(calculatedGrossSalary * 100) / 100,
          netSalary: Math.round(calculatedNetSalary * 100) / 100,
          salaryType: 'BASIC',
          totalAllowances,
          allowanceBreakdown: employeeAllowances,
          totalDeductions: Math.round(deductionResult.totalEmployeeDeductions * 100) / 100,
          deductionBreakdown,
          effectiveFrom: new Date(),
          isActive: true
        });
        await salaryStructureRepo.save(salaryStructure);
        
        // Update employee record
        await userRepo.update(Number(employeeId), {
          basicSalary: Math.round(calculatedBasicSalary * 100) / 100,
          grossSalary: Math.round(calculatedGrossSalary * 100) / 100,
          netSalary: Math.round(calculatedNetSalary * 100) / 100,
          salaryType: 'BASIC'
        });
      }
      
      return res.json({
        inputType: 'BASIC',
        inputAmount: Number(inputAmount),
        basicSalary: Math.round(calculatedBasicSalary * 100) / 100,
        totalAllowances,
        allowanceBreakdown: employeeAllowances,
        grossSalary: Math.round(calculatedGrossSalary * 100) / 100,
        totalDeductions: Math.round(deductionResult.totalEmployeeDeductions * 100) / 100,
        netSalary: Math.round(calculatedNetSalary * 100) / 100,
        deductionBreakdown,
        message: 'Forward calculation: BASIC → GROSS → NET',
        saved: saveToDatabase || false
      });
    }
    
    // SCENARIO 2: User Enters GROSS
    if (inputType === 'GROSS') {
      calculatedGrossSalary = Number(inputAmount);
      calculatedBasicSalary = calculatedGrossSalary - totalAllowances;
      
      const deductionResult = await PayrollDeductionService.calculateDeductions(
        calculatedGrossSalary,
        requestUser.companyId!
      );
      
      calculatedNetSalary = calculatedGrossSalary - deductionResult.totalEmployeeDeductions;
      deductionBreakdown = deductionResult.breakdown;
      
      // Save to database if requested
      if (saveToDatabase) {
        const userRepo = getRepository(User);
        const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
        
        // Deactivate previous structures
        await salaryStructureRepo
          .createQueryBuilder()
          .update(EmployeeSalaryStructure)
          .set({ isActive: false })
          .where('employeeId = :employeeId', { employeeId: Number(employeeId) })
          .execute();
        
        // Save new structure
        const salaryStructure = salaryStructureRepo.create({
          employeeId: Number(employeeId),
          companyId: requestUser.companyId,
          basicSalary: Math.round(calculatedBasicSalary * 100) / 100,
          grossSalary: Math.round(calculatedGrossSalary * 100) / 100,
          netSalary: Math.round(calculatedNetSalary * 100) / 100,
          salaryType: 'GROSS',
          totalAllowances,
          allowanceBreakdown: employeeAllowances,
          totalDeductions: Math.round(deductionResult.totalEmployeeDeductions * 100) / 100,
          deductionBreakdown,
          effectiveFrom: new Date(),
          isActive: true
        });
        await salaryStructureRepo.save(salaryStructure);
        
        // Update employee record
        await userRepo.update(Number(employeeId), {
          basicSalary: Math.round(calculatedBasicSalary * 100) / 100,
          grossSalary: Math.round(calculatedGrossSalary * 100) / 100,
          netSalary: Math.round(calculatedNetSalary * 100) / 100,
          salaryType: 'GROSS'
        });
      }
      
      return res.json({
        inputType: 'GROSS',
        inputAmount: Number(inputAmount),
        basicSalary: Math.round(calculatedBasicSalary * 100) / 100,
        totalAllowances,
        allowanceBreakdown: employeeAllowances,
        grossSalary: Math.round(calculatedGrossSalary * 100) / 100,
        totalDeductions: Math.round(deductionResult.totalEmployeeDeductions * 100) / 100,
        netSalary: Math.round(calculatedNetSalary * 100) / 100,
        deductionBreakdown,
        message: 'Forward calculation: GROSS → BASIC & NET',
        saved: saveToDatabase || false
      });
    }
    
    // SCENARIO 3: User Enters NET (Reverse Calculation via Iteration)
    if (inputType === 'NET') {
      const targetNetSalary = Number(inputAmount);
      
      // Iterative approach to find the gross salary that yields the target net salary
      // Start with initial estimate: Net / 0.78 (assuming ~22% deductions)
      let estimatedGross = targetNetSalary / 0.78;
      const tolerance = 1; // KES 1 tolerance
      const maxIterations = 50;
      
      for (iterations = 0; iterations < maxIterations; iterations++) {
        const testDeductions = await PayrollDeductionService.calculateDeductions(
          estimatedGross,
          requestUser.companyId!
        );
        const testNet = estimatedGross - testDeductions.totalEmployeeDeductions;
        const difference = targetNetSalary - testNet;
        
        // Check if we've converged
        if (Math.abs(difference) < tolerance) {
          break;
        }
        
        // Adjust estimate using the difference
        // Since deductions increase with gross (progressive tax), we need a factor > 1.0
        // But not too large to avoid overshooting. Factor of 1.25 works well.
        const adjustmentFactor = Math.abs(difference) > 1000 ? 1.25 : 1.05;
        estimatedGross += difference * adjustmentFactor;
      }
      
      calculatedGrossSalary = estimatedGross;
      calculatedBasicSalary = calculatedGrossSalary - totalAllowances;
      calculatedNetSalary = targetNetSalary;
      
      // Recalculate final deductions with the converged gross
      const finalDeductions = await PayrollDeductionService.calculateDeductions(
        calculatedGrossSalary,
        requestUser.companyId!
      );
      
      // Save to database if requested
      if (saveToDatabase) {
        const userRepo = getRepository(User);
        const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
        
        // Deactivate previous structures
        await salaryStructureRepo
          .createQueryBuilder()
          .update(EmployeeSalaryStructure)
          .set({ isActive: false })
          .where('employeeId = :employeeId', { employeeId: Number(employeeId) })
          .execute();
        
        // Save new structure
        const salaryStructure = salaryStructureRepo.create({
          employeeId: Number(employeeId),
          companyId: requestUser.companyId,
          basicSalary: Math.round(calculatedBasicSalary * 100) / 100,
          grossSalary: Math.round(calculatedGrossSalary * 100) / 100,
          netSalary: Math.round(calculatedNetSalary * 100) / 100,
          salaryType: 'NET',
          totalAllowances,
          allowanceBreakdown: employeeAllowances,
          totalDeductions: Math.round(finalDeductions.totalEmployeeDeductions * 100) / 100,
          deductionBreakdown: finalDeductions.breakdown,
          effectiveFrom: new Date(),
          isActive: true
        });
        await salaryStructureRepo.save(salaryStructure);
        
        // Update employee record
        await userRepo.update(Number(employeeId), {
          basicSalary: Math.round(calculatedBasicSalary * 100) / 100,
          grossSalary: Math.round(calculatedGrossSalary * 100) / 100,
          netSalary: Math.round(calculatedNetSalary * 100) / 100,
          salaryType: 'NET'
        });
      }
      
      return res.json({
        inputType: 'NET',
        inputAmount: Number(inputAmount),
        basicSalary: Math.round(calculatedBasicSalary * 100) / 100,
        totalAllowances,
        allowanceBreakdown: employeeAllowances,
        grossSalary: Math.round(calculatedGrossSalary * 100) / 100,
        totalDeductions: Math.round(finalDeductions.totalEmployeeDeductions * 100) / 100,
        netSalary: Math.round(calculatedNetSalary * 100) / 100,
        deductionBreakdown: finalDeductions.breakdown,
        message: `Reverse calculation: NET → GROSS → BASIC (converged in ${iterations} iterations)`,
        iterations,
        saved: saveToDatabase || false
      });
    }
  } catch (error) {
    console.error('Error calculating salary:', error);
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Update employee salary with allowances
router.put('/employees/:employeeId/salary', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.MANAGE_SALARY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    const { employeeId } = req.params;
    const { basicSalary, grossSalary, netSalary, salaryType, totalAllowances, allowanceBreakdown, totalDeductions, deductionBreakdown } = req.body;

    const userRepo = getRepository(User);
    const employee = await userRepo.findOne({ 
      where: { id: Number(employeeId), companyId: requestUser.companyId } 
    });

    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Update employee record
    if (basicSalary !== undefined) employee.basicSalary = Number(basicSalary);
    if (grossSalary !== undefined) employee.grossSalary = Number(grossSalary);
    if (netSalary !== undefined) employee.netSalary = Number(netSalary);
    if (salaryType !== undefined) employee.salaryType = salaryType;

    await userRepo.save(employee);

    // Save complete salary structure if all required data is provided
    if (basicSalary !== undefined && grossSalary !== undefined && netSalary !== undefined) {
      const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
      
      // Deactivate any previous salary structures
      await salaryStructureRepo
        .createQueryBuilder()
        .update(EmployeeSalaryStructure)
        .set({ isActive: false })
        .where('employeeId = :employeeId', { employeeId: Number(employeeId) })
        .execute();
      
      const salaryStructure = salaryStructureRepo.create({
        employeeId: Number(employeeId),
        companyId: requestUser.companyId,
        basicSalary: Number(basicSalary),
        grossSalary: Number(grossSalary),
        netSalary: Number(netSalary),
        salaryType: salaryType || 'GROSS',
        totalAllowances: totalAllowances || 0,
        allowanceBreakdown: allowanceBreakdown || [],
        totalDeductions: totalDeductions || 0,
        deductionBreakdown: deductionBreakdown || [],
        effectiveFrom: new Date(),
        isActive: true
      });
      await salaryStructureRepo.save(salaryStructure);
    }

    res.json({ 
      message: 'Employee salary updated successfully',
      employee: {
        id: employee.id,
        name: employee.name,
        basicSalary: employee.basicSalary,
        grossSalary: employee.grossSalary,
        netSalary: employee.netSalary,
        salaryType: employee.salaryType
      }
    });
  } catch (error) {
    console.error('Error updating employee salary:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get employee's current salary structure
router.get('/employees/:employeeId/salary-structure', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.VIEW_SALARY) && !hasPermission(requestUser.role, Permission.MANAGE_SALARY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    const { employeeId } = req.params;
    
    const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
    const currentStructure = await salaryStructureRepo.findOne({
      where: { 
        employeeId: Number(employeeId), 
        companyId: requestUser.companyId,
        isActive: true 
      },
      order: { createdAt: 'DESC' }
    });

    if (!currentStructure) {
      return res.status(404).json({ message: 'No salary structure found for this employee' });
    }

    res.json({ salaryStructure: currentStructure });
  } catch (error) {
    console.error('Error fetching salary structure:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get employee's salary structure history
router.get('/employees/:employeeId/salary-structure/history', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.VIEW_SALARY) && !hasPermission(requestUser.role, Permission.MANAGE_SALARY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    const { employeeId } = req.params;
    
    const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
    const history = await salaryStructureRepo.find({
      where: { 
        employeeId: Number(employeeId), 
        companyId: requestUser.companyId 
      },
      order: { createdAt: 'DESC' }
    });

    res.json({ history });
  } catch (error) {
    console.error('Error fetching salary structure history:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
