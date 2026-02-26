import { Router } from 'express';
import bcrypt from 'bcrypt';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import { getRepository } from 'typeorm';
import { Company } from '../entity/Company';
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
  sendLeaveRejectedEmail
} from '../services/emailService';
import { PayrollDeductionService } from '../services/PayrollDeductionService';

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const router = Router();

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

// Update HR manager profile (HR Manager only)
router.put('/profile', authenticateJWT, async (req, res) => {
  try {
    const { name, email } = req.body;
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    const userRepo = getRepository(User);
    // Check if email already exists (excluding current user)
    if (email && email !== requestUser.email) {
      const existingUser = await userRepo.findOne({ where: { email } });
      if (existingUser) {
        return res.status(409).json({ message: 'Email already in use' });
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
  try {
    const { oldPassword, newPassword } = req.body;
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    const userRepo = getRepository(User);
    // Check old password
    const isMatch = await bcrypt.compare(oldPassword, requestUser.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Old password is incorrect' });
    }
    // Update password
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    requestUser.password = hashedPassword;
    requestUser.isTemporaryPassword = false;
    requestUser.requirePasswordChange = false;
    await userRepo.save(requestUser);
    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Error changing HR password:', error);
    res.status(500).json({ message: 'Server error' });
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

// Get company information (HR Manager and Employee read-only)
router.get('/company', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Allow both HR managers and employees to read company info
    if (!['hr_manager', 'employee'].includes(requestUser.role)) {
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
      workingHours 
    } = req.body;
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Check permission - only system admins and HR managers can manage company
    if (!hasPermission(requestUser.role, Permission.MANAGE_COMPANY)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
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
    if (req.body.clockInLocation !== undefined) company.clockInLocation = req.body.clockInLocation;
    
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
    
    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: requestUser.companyId } });
    
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }
    
    const cloudinaryUrl = (req.file as any).secure_url || (req.file as any).path;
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

    // Present today: distinct users with a check-in today in this company
    const presentRows = await attendanceRepo.createQueryBuilder('a')
      .leftJoin(User, 'u', 'a.userId = u.id')
      .where('u.companyId = :companyId', { companyId: requestUser.companyId })
      .andWhere('a.timestamp_in >= :startOfDay', { startOfDay })
      .andWhere('a.timestamp_in <= :endOfDay', { endOfDay })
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
      name, email, password, phone,
      employeeNumber,
      nationalId, kraPin,
      nssfNumber, nhifNumber,
      bankAccountNumber, bankAccountName, bankName,
      position, department, grossSalary,
      role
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
    
    // Check if employee email already exists
    const userRepo = getRepository(User);
    const existing = await userRepo.findOne({ where: { email } });
    if (existing) {
      return res.status(409).json({ message: 'Email already exists' });
    }
    
    // Check if employee number already exists
    if (employeeNumber) {
      const existingEmployeeNumber = await userRepo.findOne({ where: { employeeNumber } });
      if (existingEmployeeNumber) {
        return res.status(409).json({ message: 'Employee number already exists' });
      }
    }
    
    // Create employee
    const hashedPassword = await bcrypt.hash(password, 10);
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
      department,
      grossSalary,
      role: role || 'employee', // Use role from request or default to 'employee'
      companyId: requestUser.companyId,
      isTemporaryPassword: true,
      requirePasswordChange: true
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
    
    res.status(201).json({ 
      message: 'Employee created successfully',
      employee: {
        id: employee.id,
        email: employee.email,
        name: employee.name,
        phone: employee.phone
      }
    });
  } catch (error) {
    console.error('Error creating employee:', error);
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
      employeeNumber,
      nationalId, kraPin,
      nssfNumber, nhifNumber,
      bankAccountNumber, bankAccountName, bankName,
      position, department,
      grossSalary,
      role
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
      const existing = await userRepo.findOne({ where: { email } });
      if (existing) {
        return res.status(409).json({ message: 'Email already exists' });
      }
      employee.email = email;
    }
    
    // Check if employee number is being changed and if new employee number already exists
    if (employeeNumber && employeeNumber !== employee.employeeNumber) {
      const existingEmployeeNumber = await userRepo.findOne({ where: { employeeNumber } });
      if (existingEmployeeNumber) {
        return res.status(409).json({ message: 'Employee number already exists' });
      }
      employee.employeeNumber = employeeNumber;
    }
    
    // Update basic fields
    if (name !== undefined) employee.name = name;
    if (phone !== undefined) employee.phone = phone;
    if (employeeNumber !== undefined) employee.employeeNumber = employeeNumber;
    if (role !== undefined) employee.role = role;
    
    // Update identification documents
    if (nationalId !== undefined) employee.nationalId = nationalId;
    if (kraPin !== undefined) employee.kraPin = kraPin;
    
    // Update financial & statutory documents
    if (nssfNumber !== undefined) employee.nssfNumber = nssfNumber;
    if (nhifNumber !== undefined) employee.nhifNumber = nhifNumber;
    if (bankAccountNumber !== undefined) employee.bankAccountNumber = bankAccountNumber;
    if (bankAccountName !== undefined) employee.bankAccountName = bankAccountName;
    if (bankName !== undefined) employee.bankName = bankName;
    
    // Update position and department
    if (position !== undefined) employee.position = position;
    if (department !== undefined) employee.department = department;
    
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
        phone: employee.phone,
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
        department: employee.department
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
    
    // Generate default password (employee's name + 123)
    const defaultPassword = `${employee.name.replace(/\s+/g, '')}123`;
    const hashedPassword = await bcrypt.hash(defaultPassword, 10);
    
    employee.password = hashedPassword;
    employee.isTemporaryPassword = true;
    employee.requirePasswordChange = true;
    
    await userRepo.save(employee);
    
    res.json({ 
      message: 'Password reset successfully',
      temporaryPassword: defaultPassword
    });
  } catch (error) {
    console.error('Error resetting password:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Deactivate employee (soft delete) - HR Manager only
router.patch('/employees/:id/deactivate', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.DEACTIVATE_EMPLOYEE)) {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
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
    
    employee.isActive = false;
    await userRepo.save(employee);
    
    res.json({ message: 'Employee deactivated successfully' });
  } catch (error) {
    console.error('Error deactivating employee:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Reactivate employee - HR Manager only
router.patch('/employees/:id/reactivate', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.DEACTIVATE_EMPLOYEE)) {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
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
    
    if (!hasPermission(requestUser.role, Permission.VIEW_ALL_EMPLOYEES)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'User not associated with any company' });
    }
    
    const employees = await getRepository(User)
      .createQueryBuilder('user')
      .where('user.companyId = :companyId', { companyId: requestUser.companyId })
      .andWhere('user.isActive = :isActive', { isActive: true })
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

// Get all leave requests for HR's company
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
    
    const leaveRequests = await getRepository(LeaveRequest)
      .createQueryBuilder('leave')
      .leftJoinAndSelect('leave.employee', 'employee')
      .where('employee.companyId = :companyId', { companyId: requestUser.companyId })
      .orderBy('leave.createdAt', 'DESC')
      .getMany();
    
    const formattedRequests = leaveRequests.map(leave => ({
      id: leave.id,
      employeeId: leave.employee.id,
      employeeName: leave.employee.name,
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

// Approve or reject leave request - Management and HR roles
router.patch('/leave-requests/:id', authenticateJWT, async (req, res) => {
  try {
    let { id } = req.params;
    if (Array.isArray(id)) id = id[0];
    const { status, rejectionReason } = req.body;
    console.log(`[LEAVE_APPROVAL] User processing leave request ID ${id} - Status: ${status}`);
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    if (!hasPermission(requestUser.role, Permission.APPROVE_LEAVE)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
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
    
    leaveRequest.status = status as 'Approved' | 'Rejected';
    if (status === 'Rejected' && rejectionReason) {
      leaveRequest.reason = `${leaveRequest.reason} | Rejection: ${rejectionReason}`;
    }
    
    // Deduct from employee's leave balance if approved
    if (status === 'Approved') {
      const days = Math.ceil((new Date(leaveRequest.end_date).getTime() - new Date(leaveRequest.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
      const isSickLeave = leaveRequest.type.toLowerCase().includes('sick');
      
      const userRepo = getRepository(User);
      const employee = await userRepo.findOne({ where: { id: leaveRequest.employee.id } });
      
      if (employee) {
        if (isSickLeave) {
          employee.sickLeaveTaken = (employee.sickLeaveTaken || 0) + days;
        } else {
          employee.annualLeaveTaken = (employee.annualLeaveTaken || 0) + days;
        }
        await userRepo.save(employee);
      }
    }
    
    await leaveRequestRepo.save(leaveRequest);
    
    // Send email notifications
    const days = Math.ceil((new Date(leaveRequest.end_date).getTime() - new Date(leaveRequest.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1;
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
    
    // Count late arrivals (hoursLateOrEarly > 0)
    const lateCount = attendanceRecords.filter(record => 
      record.hoursLateOrEarly && record.hoursLateOrEarly > 0
    ).length;
    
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
      select: ['id', 'name', 'email', 'grossSalary']
    });
    
    // Create employee map for quick lookup
    const employeeMap = new Map(employees.map(emp => [emp.id, emp]));
    
    // Get attendance records for the specified date or today
    const targetDate = date ? new Date(date as string) : new Date();
    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);
    
    const attendanceRecords = await getRepository(AttendanceRecord)
      .createQueryBuilder('attendance')
      .leftJoinAndSelect('attendance.user', 'user')
      .where('user.companyId = :companyId', { companyId: requestUser.companyId })
      .andWhere('attendance.timestamp_in >= :startOfDay', { startOfDay })
      .andWhere('attendance.timestamp_in <= :endOfDay', { endOfDay })
      .orderBy('attendance.timestamp_in', 'ASC')
      .getMany();
    
    // Group records by employee and calculate first check-in, last check-out, and total hours
    const attendanceMap = new Map();
    
    attendanceRecords.forEach((record: AttendanceRecord) => {
      const userId = record.user.id;
      
      if (!attendanceMap.has(userId)) {
        attendanceMap.set(userId, {
          employeeId: userId,
          employeeName: record.user.name,
          employeeEmail: record.user.email,
          firstCheckIn: record.timestamp_in,
          lastCheckOut: record.timestamp_out,
          records: []
        });
      }
      
      const empData = attendanceMap.get(userId);
      empData.records.push(record);
      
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
          // Get hours for this specific day
          const dayKey = dayName.toLowerCase();
          const dayHours = (company.workingHours as any)[dayKey];
          if (dayHours && dayHours.enabled && dayHours.start && dayHours.end) {
            const [startH, startM] = dayHours.start.split(':').map(Number);
            const [endH, endM] = dayHours.end.split(':').map(Number);
            const hours = (endH * 60 + endM - startH * 60 - startM) / 60;
            totalHours += hours;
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
        if (dayHours && dayHours.enabled && dayHours.start && dayHours.end) {
          const [startH, startM] = dayHours.start.split(':').map(Number);
          const [endH, endM] = dayHours.end.split(':').map(Number);
          return (endH * 60 + endM - startH * 60 - startM) / 60;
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
          const diffMs = checkOut.getTime() - checkIn.getTime();
          totalMinutes += diffMs / (1000 * 60);
        }
      });
      
      // Get hours late/early from the first check-in and calculate status display with grace period
      if (empData.records.length > 0) {
        hoursLateOrEarly = empData.records[0].hoursLateOrEarly;
        
        // Calculate statusDisplay with grace period logic
        // If hoursLateOrEarly is null but working hours exist, calculate it retroactively
        if (company && company.workingHours) {
          const checkInTime = parseEATTimestampString(empData.records[0].timestamp_in as any);
          const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
          const dayOfWeek = checkInTime.getDay();
          const dayName = dayNames[dayOfWeek];
          const todayHours = (company.workingHours as any)[dayName];
          
          if (todayHours && todayHours.enabled && todayHours.start) {
            // Calculate hoursLateOrEarly if not already set
            if (hoursLateOrEarly === null || hoursLateOrEarly === undefined) {
              const [startHour, startMinute] = todayHours.start.split(':').map(Number);
              const expectedStart = new Date(checkInTime);
              expectedStart.setHours(startHour, startMinute, 0, 0);
              const diffMs = checkInTime.getTime() - expectedStart.getTime();
              hoursLateOrEarly = diffMs / (1000 * 60 * 60); // Convert to hours
            }
            
            // Calculate statusDisplay
            const [startHour, startMinute] = todayHours.start.split(':').map(Number);
            const expectedStart = new Date(checkInTime);
            expectedStart.setHours(startHour, startMinute, 0, 0);
            const diffMs = checkInTime.getTime() - expectedStart.getTime();
            const diffMinutes = diffMs / (1000 * 60);
            
            // Apply grace period: 30 mins for weekdays (Mon-Fri), 0 mins for Saturday/Sunday
            const gracePeriodMinutes = (dayOfWeek === 6 || dayOfWeek === 0) ? 0 : 30;
            const adjustedDiffMinutes = diffMinutes - gracePeriodMinutes;
            
            if (adjustedDiffMinutes > 0) {
              // Late - display actual lateness (not grace-adjusted)
              const hours = Math.floor(diffMinutes / 60);
              const mins = Math.floor(Math.abs(diffMinutes) % 60);
              statusDisplay = hours > 0 
                ? `${hours}h ${mins}m late`
                : `${mins}m late`;
            } else if (adjustedDiffMinutes < 0 && diffMinutes < 0) {
              // Early - came before start time (not within grace period)
              const absMinutes = Math.abs(diffMinutes);
              const hours = Math.floor(absMinutes / 60);
              const mins = Math.floor(absMinutes % 60);
              statusDisplay = hours > 0 
                ? `${hours}h ${mins}m early`
                : `${mins}m early`;
            } else {
              // Within grace period or exactly on time - On time
              statusDisplay = 'On time';
            }
          }
        }
        
        // If checked out, use the hoursWorked from the last record
        if (empData.lastCheckOut && empData.records[empData.records.length - 1].hoursWorked) {
          hoursWorked = empData.records[empData.records.length - 1].hoursWorked;
        }
      }
      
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
        firstCheckIn: empData.firstCheckIn,
        lastCheckOut: empData.lastCheckOut,
        totalHours: `${totalHours}h ${remainingMinutes}m`,
        totalMinutes: Math.floor(totalMinutes),
        hoursLateOrEarly: hoursLateOrEarly,
        hoursWorked: hoursWorked,
        statusDisplay: statusDisplay,
        status: empData.lastCheckOut ? 'Checked Out' : 'Checked In',
        dailyEarning: dailyEarning
      };
    });
    
    // Add employees with no attendance as absent
    const presentEmployeeIds = new Set(attendanceData.map(a => a.employeeId));
    const absentEmployees = employees
      .filter(emp => !presentEmployeeIds.has(emp.id))
      .map(emp => ({
        employeeId: emp.id,
        employeeName: emp.name,
        employeeEmail: emp.email,
        firstCheckIn: null,
        lastCheckOut: null,
        totalHours: '0h 0m',
        totalMinutes: 0,
        status: 'Absent'
      }));
    
    const allAttendance = [...attendanceData, ...absentEmployees];
    
    res.json({ 
      date: targetDate.toISOString().split('T')[0],
      attendance: allAttendance,
      summary: {
        present: attendanceData.length,
        absent: absentEmployees.length,
        total: employees.length
      }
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

    const { Payslip } = require('../entity/Payslip');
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
    
    if (user.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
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
    
    if (user.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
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
    
    if (user.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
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
    
    if (user.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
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
    
    if (user.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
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
