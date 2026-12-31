import { Router } from 'express';
import bcrypt from 'bcrypt';
import { getConnection, getRepository, In } from 'typeorm';
import { randomBytes } from 'crypto';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { Company } from '../entity/Company';
import { User } from '../entity/User';
import { authenticateJWT } from '../middleware/auth';
import { PayrollSetting } from '../entity/PayrollSetting';
import { Holiday } from '../entity/Holiday';
import { PayrollDeductionConfig } from '../entity/PayrollDeductionConfig';
import { PayrollItem } from '../entity/PayrollItem';
import { Payslip } from '../entity/Payslip';
import { LeavePolicy } from '../entity/LeavePolicy';
import { PayrollRun } from '../entity/PayrollRun';
import { PayrollRunEmployeeOutcome } from '../entity/PayrollRunEmployeeOutcome';
import { PayrollRunEmployeeOutcomeArchive } from '../entity/PayrollRunEmployeeOutcomeArchive';
import { EmployeeSalaryStructure } from '../entity/EmployeeSalaryStructure';
import { EmployeeAllowance } from '../entity/EmployeeAllowance';
import { Notification } from '../entity/Notification';
import { CompanyBackup } from '../entity/CompanyBackup';
import { seedDefaultDepartments } from '../services/seedDepartments';
import { seedDefaultLeavePolicies } from '../services/seedLeavePolicies';
import { seedDefaultShiftCategories } from '../services/seedShiftCategories';
import { runAll2025Migrations } from '../services/migration2025Service';
import { PayrollDeductionService } from '../services/PayrollDeductionService';
import { revokeCompanySessions } from '../services/authSessionService';
import { changeAuthenticatedPassword, PasswordChangeError } from '../services/passwordResetService';
import { sendPasswordChangedEmail, sendPasswordResetEmail } from '../services/emailService';
import { invalidatePasswordResetToken, issuePasswordResetToken } from '../services/passwordResetService';
import { bootstrapCompanyPayrollAuthority, PayrollAuthorizationError } from '../services/payrollAuthorization';

const router = Router();

function toCompanyResponse(company: Company) {
  return {
    id: company.id,
    name: company.name,
    kraPin: company.kraPin,
    email: company.email,
    phone: company.phone,
    address: company.address,
    city: company.city,
    postalCode: company.postalCode,
    registrationNumber: company.registrationNumber,
    industry: company.industry,
    website: company.website,
    businessType: company.businessType,
    incorporationDate: company.incorporationDate,
    numberOfEmployees: company.numberOfEmployees,
    isActive: company.isActive,
    logo: company.logo,
    workingDays: company.workingDays,
    workingHours: company.workingHours,
    createdAt: company.createdAt,
    updatedAt: company.updatedAt
  };
}

async function sendInitialPasswordSetup(user: User): Promise<boolean> {
  const token = await issuePasswordResetToken(user.id);
  try {
    const frontendUrl = process.env.FRONTEND_URL || process.env.FRONTEND_APP_URL;
    if (!frontendUrl) throw new Error('Frontend URL is not configured');
    const parsedUrl = new URL(frontendUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('Frontend URL must use HTTP or HTTPS');
    }
    const resetUrl = `${parsedUrl.origin}/reset-password?token=${encodeURIComponent(token)}`;
    const sent = await sendPasswordResetEmail(user.name || '', user.email, resetUrl);
    if (!sent) await invalidatePasswordResetToken(token);
    return sent;
  } catch (error) {
    await invalidatePasswordResetToken(token);
    throw error;
  }
}

// Set up multer for logo uploads
const logoStoragePath = path.join(__dirname, '../../uploads/logos');
if (!fs.existsSync(logoStoragePath)) {
  fs.mkdirSync(logoStoragePath, { recursive: true });
}

const logoStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, logoStoragePath);
  },
  filename: (req, file, cb) => {
    const companyId = (req as any).params.companyId || 'temp';
    const ext = path.extname(file.originalname);
    cb(null, `company-${companyId}-${Date.now()}${ext}`);
  }
});

const logoUpload = multer({
  storage: logoStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, and WebP allowed.'));
    }
  }
});

// Create a new company and its HR Manager (System Admin only)
router.post('/companies', authenticateJWT, async (req, res) => {
  try {
    const { companyName, name, kraPin, email, phone, address, city, postalCode, hrName, hrEmail } = req.body;
    
    // Support both old format (name) and new format (companyName) for compatibility
    const actualCompanyName = companyName || name;
    if (!actualCompanyName || typeof actualCompanyName !== 'string') {
      return res.status(400).json({ message: 'Company name is required' });
    }
    if (Boolean(hrName) !== Boolean(hrEmail)) {
      return res.status(400).json({ message: 'Both HR name and email are required to provision the initial user' });
    }
    if (hrEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hrEmail)) {
      return res.status(400).json({ message: 'Invalid HR email format' });
    }
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const companyRepo = getRepository(Company);
    const userRepo = getRepository(User);
    
    // Check if company name already exists
    const existingByName = await companyRepo.findOne({ where: { name: actualCompanyName } });
    if (existingByName) {
      return res.status(409).json({ 
        message: `Company name "${actualCompanyName}" already exists (used by ${existingByName.name})`,
        field: 'name'
      });
    }
    
    // Check if email already exists
    if (email) {
      const existingByEmail = await companyRepo.findOne({ where: { email } });
      if (existingByEmail) {
        return res.status(409).json({ 
          message: `Email "${email}" is already registered to ${existingByEmail.name}`,
          field: 'email'
        });
      }
    }
    
    // Check if phone already exists
    if (phone) {
      const existingByPhone = await companyRepo.findOne({ where: { phone } });
      if (existingByPhone) {
        return res.status(409).json({ 
          message: `Phone number "${phone}" is already registered to ${existingByPhone.name}`,
          field: 'phone'
        });
      }
    }
    
    // Check if KRA PIN already exists
    if (kraPin) {
      const existingByKraPin = await companyRepo.findOne({ where: { kraPin } });
      if (existingByKraPin) {
        return res.status(409).json({ 
          message: `KRA PIN "${kraPin}" is already registered to ${existingByKraPin.name}`,
          field: 'kraPin'
        });
      }
    }
    
    // If HR details provided, validate HR email is acceptable
    // Note: Per-company uniqueness handled by database constraint
    if (hrEmail) {
      // Validate email format
      if (!hrEmail.includes('@')) {
        return res.status(400).json({ 
          message: `Invalid HR email format`,
          field: 'hrEmail'
        });
      }
    }
    
    const { company, hrManager } = await getConnection().transaction(async manager => {
      const newCompany = await manager.save(Company, {
        name: actualCompanyName,
        kraPin,
        email,
        phone,
        address,
        city,
        postalCode,
        workingHours: {
          monday: { start: '08:00', end: '17:00', enabled: true },
          tuesday: { start: '08:00', end: '17:00', enabled: true },
          wednesday: { start: '08:00', end: '17:00', enabled: true },
          thursday: { start: '08:00', end: '17:00', enabled: true },
          friday: { start: '08:00', end: '17:00', enabled: true },
          saturday: { start: '08:00', end: '17:00', enabled: false },
          sunday: { start: '08:00', end: '17:00', enabled: false }
        }
      });
      let initialHrManager: User | null = null;
      if (hrName && hrEmail) {
        const initialPassword = randomBytes(32).toString('base64url');
        initialHrManager = await manager.save(User, {
          name: hrName,
          email: hrEmail,
          password: await bcrypt.hash(initialPassword, 12),
          role: 'hr_manager',
          companyId: newCompany.id,
          requirePasswordChange: true,
          isTemporaryPassword: true,
          forcePasswordChange: true,
          grossSalary: req.body.hrSalary ? Number(req.body.hrSalary) : undefined
        });
        if (req.body.hrSalary && Number(req.body.hrSalary) > 0) {
          const grossSalary = Number(req.body.hrSalary);
          const deductionResult = await PayrollDeductionService.calculateDeductions(
            grossSalary,
            newCompany.id,
            manager
          );
          const netSalary = grossSalary - deductionResult.totalEmployeeDeductions;
          initialHrManager.basicSalary = grossSalary;
          initialHrManager.grossSalary = grossSalary;
          initialHrManager.netSalary = netSalary;
          initialHrManager.salaryType = 'GROSS';
          await manager.save(initialHrManager);
          await manager.save(EmployeeSalaryStructure, {
            employeeId: initialHrManager.id,
            companyId: newCompany.id,
            basicSalary: grossSalary,
            grossSalary,
            netSalary,
            salaryType: 'GROSS',
            totalAllowances: 0,
            totalDeductions: deductionResult.totalEmployeeDeductions,
            deductionBreakdown: deductionResult.breakdown.map((item: any) => ({
              name: item.name,
              amount: item.totalDeduction,
              employeeAmount: item.employeeDeduction,
              employerAmount: item.employerDeduction
            })),
            effectiveFrom: new Date(),
            isActive: true
          });
        }
      }
      await manager.save(PayrollSetting, {
        companyId: newCompany.id,
        payPeriod: 'MONTHLY',
        payDay: 25,
        currency: 'KES',
        taxYearStart: '01-01',
        payePersonalRelief: 2400,
        payeInsuranceReliefRate: 15,
        payeInsuranceReliefCap: 5000,
        nssfLowerEarningsLimit: 7000,
        nssfUpperEarningsLimit: 72000,
        nssfEmployeeRate: 6,
        nssfEmployerRate: 6,
        nssfMaxEmployeeDeduction: 4320,
        nssfMaxEmployerDeduction: 4320,
        shifRate: 2.75,
        housingLevyEmployeeRate: 1.5,
        housingLevyEmployerRate: 1.5
      });
      await seedDefaultDepartments(newCompany.id, manager);
      await seedDefaultLeavePolicies(newCompany.id, manager);
      await seedDefaultShiftCategories(newCompany.id, manager);
      return { company: newCompany, hrManager: initialHrManager };
    });
    
    let setupEmailSent: boolean | null = null;
    if (hrManager) {
      try {
        setupEmailSent = await sendInitialPasswordSetup(hrManager);
        if (!setupEmailSent) {
          console.error('[AUTH] Initial HR setup email delivery failed');
        }
      } catch (error) {
        setupEmailSent = false;
        console.error('[AUTH] Initial HR setup email delivery failed');
      }
    }
    
    res.status(201).json({ 
      message: 'Company created successfully',
      setupEmailSent,
      company: {
        id: company.id,
        name: company.name,
        kraPin: company.kraPin,
        email: company.email,
        phone: company.phone,
        address: company.address,
        city: company.city,
        postalCode: company.postalCode,
        createdAt: company.createdAt
      },
      ...(hrManager && {
        hrManager: {
          id: hrManager.id,
          name: hrManager.name,
          email: hrManager.email,
          role: hrManager.role
        }
      })
    });
  } catch (error) {
    console.error('[ADMIN] Company provisioning failed', error instanceof Error ? error.name : 'UnknownError');
    res.status(500).json({ message: 'Server error' });
  }
});

// Create HR Manager for a company (System Admin only)
router.post('/companies/:companyId/hr', authenticateJWT, async (req, res) => {
  try {
    const { name, email, phone, grossSalary } = req.body;
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const companyRepo = getRepository(Company);
    const userRepo = getRepository(User);
    
    // Check if company exists
    const company = await companyRepo.findOne({ where: { id: companyId } });
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }
    
    // Check if email already exists in this company
    const existingUser = await userRepo.findOne({ where: { email, companyId } });
    if (existingUser) {
      return res.status(409).json({ message: 'Email already exists in this company' });
    }
    
    const hrManager = await getConnection().transaction(async manager => {
      const initialPassword = randomBytes(32).toString('base64url');
      return manager.save(User, {
        name,
        email,
        phone,
        password: await bcrypt.hash(initialPassword, 12),
        role: 'hr_manager',
        companyId,
        requirePasswordChange: true,
        isTemporaryPassword: true,
        forcePasswordChange: true,
        grossSalary: grossSalary ? Number(grossSalary) : undefined
      });
    });

    // Create salary structure for unified employee directory
    // Every salaried leadership (including HR) must be in the Employee directory
    if (grossSalary && Number(grossSalary) > 0) {
      const deductionResult = await PayrollDeductionService.calculateDeductions(
        Number(grossSalary),
        companyId
      );

      // Create salary structure with basic salary = gross salary (no allowances for now)
      const salaryStructure = new EmployeeSalaryStructure();
      salaryStructure.employeeId = hrManager.id;
      salaryStructure.companyId = companyId;
      salaryStructure.basicSalary = Number(grossSalary);
      salaryStructure.grossSalary = Number(grossSalary);
      salaryStructure.netSalary = Number(grossSalary) - deductionResult.totalEmployeeDeductions;
      salaryStructure.salaryType = 'GROSS';
      salaryStructure.totalAllowances = 0;
      salaryStructure.totalDeductions = deductionResult.totalEmployeeDeductions;
      salaryStructure.deductionBreakdown = deductionResult.breakdown.map((d) => ({
        name: d.name,
        type: d.deductionType,
        amount: d.totalDeduction,
        employeeAmount: d.employeeDeduction,
        employerAmount: d.employerDeduction,
        appliedTo: d.appliedTo,
        rate: undefined
      }));
      salaryStructure.effectiveFrom = new Date();
      salaryStructure.isActive = true;

      const salaryStructureRepo = getRepository(EmployeeSalaryStructure);
      await salaryStructureRepo.save(salaryStructure);

      // Update HR Manager with calculated net salary
      hrManager.basicSalary = Number(grossSalary);
      hrManager.netSalary = Number(grossSalary) - deductionResult.totalEmployeeDeductions;
      hrManager.salaryType = 'GROSS';
      await userRepo.save(hrManager);
    }
    
    let setupEmailSent = false;
    try {
      setupEmailSent = await sendInitialPasswordSetup(hrManager);
      if (!setupEmailSent) {
        console.error('[AUTH] HR setup email delivery failed');
      }
    } catch (error) {
      setupEmailSent = false;
      console.error('[AUTH] HR setup email delivery failed');
    }

    res.status(201).json({ 
      message: 'HR Manager created successfully',
      setupEmailSent,
      user: {
        id: hrManager.id,
        name: hrManager.name,
        email: hrManager.email,
        phone: hrManager.phone,
        role: hrManager.role
      }
    });
  } catch (error) {
    console.error('[ADMIN] HR provisioning failed', error instanceof Error ? error.name : 'UnknownError');
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all companies (System Admin only)
router.get('/companies', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const showDeleted = req.query.includeDeleted === 'true';
    const companyRepo = getRepository(Company);
    
    const query = companyRepo.createQueryBuilder('company')
      .leftJoinAndSelect('company.users', 'users')
      .orderBy('company.createdAt', 'DESC');
    
    // By default, filter out soft-deleted companies
    if (!showDeleted) {
      query.where('company.isDeleted = FALSE');
    }
    
    const companies = await query.getMany();
    
    res.json({
      companies: companies.map(company => ({
        id: company.id,
        name: company.name,
        kraPin: company.kraPin,
        email: company.email,
        phone: company.phone,
        address: company.address,
        city: company.city,
        postalCode: company.postalCode,
        isActive: company.isActive,
        isDeleted: company.isDeleted,
        createdAt: company.createdAt,
        users: (company.users || []).map(user => ({
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          isActive: user.isActive
        }))
      })),
      includeDeleted: showDeleted,
      note: 'Use ?includeDeleted=true to view soft-deleted companies'
    });
  } catch (error) {
    console.error('Error fetching companies:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get a single company by ID (System Admin or HR Manager of that company)
router.get('/companies/:id', authenticateJWT, async (req, res) => {
  try {
    const companyIdParam = req.params.id;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Allow system admin or HR managers of the specific company
    if (requestUser.role !== 'system_admin' &&
        !(requestUser.role === 'hr_manager' && requestUser.companyId === companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }
    
    const company = await getRepository(Company).findOne({ 
      where: { id: companyId },
      relations: ['users']
    });
    
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }
    
    res.json({
      id: company.id,
      name: company.name,
      kraPin: company.kraPin,
      email: company.email,
      phone: company.phone,
      address: company.address,
      city: company.city,
      postalCode: company.postalCode,
      registrationNumber: company.registrationNumber,
      industry: company.industry,
      website: company.website,
      businessType: company.businessType,
      incorporationDate: company.incorporationDate,
      numberOfEmployees: company.numberOfEmployees,
      logo: company.logo,
      isActive: company.isActive,
      workingDays: company.workingDays,
      workingHours: company.workingHours,
      clockOutTime: company.clockOutTime,
      clockInTime: company.clockInTime,
      createdAt: company.createdAt,
      users: (company.users || []).map(user => ({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        employeeNumber: user.employeeNumber,
        phone: user.phone,
        position: user.position,
        designation: user.designation,
        departmentId: user.departmentId,
        isActive: user.isActive,
        createdAt: user.createdAt
      }))
    });
  } catch (error) {
    console.error('Error fetching company:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update company information (System Admin only)
router.put('/companies/:companyId', authenticateJWT, async (req, res) => {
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
      isActive,
      workingDays, 
      workingHours 
    } = req.body;
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: companyId } });
    
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    // Check for unique field conflicts (excluding current company)
    if (email && email !== company.email) {
      const existingEmail = await companyRepo.findOne({ where: { email } });
      if (existingEmail && existingEmail.id !== company.id) {
        return res.status(409).json({ 
          message: `Email "${email}" is already registered to ${existingEmail.name}`,
          field: 'email'
        });
      }
      company.email = email;
    }

    if (phone && phone !== company.phone) {
      const existingPhone = await companyRepo.findOne({ where: { phone } });
      if (existingPhone && existingPhone.id !== company.id) {
        return res.status(409).json({ 
          message: `Phone number "${phone}" is already registered to ${existingPhone.name}`,
          field: 'phone'
        });
      }
      company.phone = phone;
    }

    if (kraPin && kraPin !== company.kraPin) {
      const existingKraPin = await companyRepo.findOne({ where: { kraPin } });
      if (existingKraPin && existingKraPin.id !== company.id) {
        return res.status(409).json({ 
          message: `KRA PIN "${kraPin}" is already registered to ${existingKraPin.name}`,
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
    if (isActive !== undefined) company.isActive = isActive;
    if (workingDays !== undefined) company.workingDays = workingDays;
    if (workingHours !== undefined) company.workingHours = workingHours;
    
    await companyRepo.save(company);
    if (isActive === false) await revokeCompanySessions(company.id);
    
    res.json({ 
      message: 'Company updated successfully',
      company: toCompanyResponse(company)
    });
  } catch (error) {
    console.error('Error updating company:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Upload company logo (HR or System Admin)
router.post('/companies/:companyId/logo', authenticateJWT, logoUpload.single('logo'), async (req, res) => {
  try {
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    // Check access - HR of the company or system admin
    const isHR = requestUser.role === 'hr_manager' || requestUser.role === 'hr_officer';
    if (requestUser.role !== 'system_admin' && (!isHR || requestUser.companyId !== companyId)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'No file provided' });
    }

    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: companyId } });

    if (!company) {
      // Clean up file
      if (req.file.path) fs.unlinkSync(req.file.path);
      return res.status(404).json({ message: 'Company not found' });
    }

    // Delete old logo if exists
    if (company.logo && fs.existsSync(company.logo)) {
      try {
        fs.unlinkSync(company.logo);
      } catch (err) {
        console.error('Error deleting old logo:', err);
      }
    }

    // Store relative path for serving
    const relativePath = `/uploads/logos/${req.file.filename}`;
    company.logo = relativePath;

    await companyRepo.save(company);

    res.json({
      message: 'Logo uploaded successfully',
      logo: relativePath,
      company: toCompanyResponse(company)
    });
  } catch (error) {
    console.error('Error uploading logo:', error);
    if (req.file && req.file.path) {
      try {
        fs.unlinkSync(req.file.path);
      } catch (err) {
        console.error('Error cleaning up file:', err);
      }
    }
    res.status(500).json({ message: 'Server error', error: error instanceof Error ? error.message : 'Unknown error' });
  }
});

// Deactivate/Activate company (System Admin only)
router.patch('/companies/:companyId/status', authenticateJWT, async (req, res) => {
  try {
    const { isActive } = req.body;
    if (typeof isActive !== 'boolean') return res.status(400).json({ message: 'isActive must be a boolean' });
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: companyId } });
    
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }
    
    company.isActive = isActive;
    await companyRepo.save(company);
    if (!isActive) await revokeCompanySessions(company.id);
    
    res.json({ 
      message: `Company ${isActive ? 'activated' : 'deactivated'} successfully`,
      company: toCompanyResponse(company)
    });
  } catch (error) {
    console.error('Error updating company status:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Soft delete company (System Admin only) - keeps data for 6 months
router.delete('/companies/:companyId', authenticateJWT, async (req, res) => {
  try {
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: companyId } });

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    if (company.isDeleted) {
      return res.status(410).json({ message: 'Company is already deleted. Use permanent delete to remove.' });
    }

    // Soft delete: mark as deleted with timestamp
    company.isDeleted = true;
    company.deletedAt = new Date();
    company.deletedBy = requestUser.id;
    company.isActive = false; // Deactivate on soft delete

    await companyRepo.save(company);
    await revokeCompanySessions(company.id);

    res.json({ 
      message: 'Company soft-deleted successfully. Data will be permanently removed after 6 months.',
      company: {
        id: company.id,
        name: company.name,
        isDeleted: company.isDeleted,
        deletedAt: company.deletedAt
      }
    });
  } catch (error) {
    console.error('Error deleting company:', error);
    let errMsg = '';
    if (error instanceof Error) {
      errMsg = error.message;
    } else if (typeof error === 'object' && error && 'message' in error) {
      errMsg = (error as { message: string }).message;
    } else {
      errMsg = String(error);
    }
    res.status(500).json({ message: 'Server error', error: errMsg });
  }
});

// Restore a soft-deleted company (System Admin only)
router.post('/companies/:companyId/restore', authenticateJWT, async (req, res) => {
  try {
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: companyId } });

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    if (!company.isDeleted) {
      return res.status(400).json({ message: 'Company is not deleted. Cannot restore an active company.' });
    }

    // Restore: unmark as deleted
    company.isDeleted = false;
    company.deletedAt = undefined;
    company.deletedBy = undefined;
    company.isActive = true; // Reactivate on restore

    await companyRepo.save(company);

    res.json({ 
      message: 'Company restored successfully',
      company: {
        id: company.id,
        name: company.name,
        isDeleted: company.isDeleted,
        isActive: company.isActive
      }
    });
  } catch (error) {
    console.error('Error restoring company:', error);
    let errMsg = '';
    if (error instanceof Error) {
      errMsg = error.message;
    } else if (typeof error === 'object' && error && 'message' in error) {
      errMsg = (error as { message: string }).message;
    } else {
      errMsg = String(error);
    }
    res.status(500).json({ message: 'Server error', error: errMsg });
  }
});

// Permanently delete a company (after 6 months or immediate) - System Admin only
router.delete('/companies/:companyId/permanent', authenticateJWT, async (req, res) => {
  try {
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const deletionResult = await getConnection().transaction(async (manager) => {
      const companyRepo = manager.getRepository(Company);
      const company = await companyRepo.findOne({
        where: { id: companyId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!company) return { kind: 'not-found' as const };

      if (company.isDeleted && company.deletedAt) {
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
        if (company.deletedAt > sixMonthsAgo) {
          return {
            kind: 'retention' as const,
            deletedAt: company.deletedAt,
            canDeleteAt: new Date(company.deletedAt.getTime() + 6 * 30 * 24 * 60 * 60 * 1000),
          };
        }
      }

      const payrollHistoryCounts = [
        await manager.getRepository(PayrollRun).count({ where: { companyId } }),
        await manager.getRepository(PayrollItem).count({ where: { companyId } }),
        await manager.getRepository(Payslip).count({ where: { companyId } }),
        await manager.getRepository(PayrollRunEmployeeOutcome).createQueryBuilder('outcome')
          .innerJoin('outcome.payrollRun', 'run')
          .where('run.companyId = :companyId', { companyId })
          .getCount(),
        await manager.getRepository(PayrollRunEmployeeOutcomeArchive)
          .count({ where: { companyId } }),
      ];
      if (payrollHistoryCounts.some((count) => count > 0)) {
        return { kind: 'payroll-history' as const };
      }

      const users = await manager.getRepository(User).find({ where: { companyId } });
      const userIds = users.map((user) => user.id);
      if (userIds.length > 0) {
        await manager.getRepository(Notification).delete({ userId: In(userIds) });
      }

      await manager.getRepository(PayrollDeductionConfig).delete({ companyId });
      await manager.getRepository(Holiday).delete({ companyId });
      await manager.getRepository(LeavePolicy).delete({ companyId });
      await manager.getRepository(EmployeeAllowance).delete({ companyId });
      await manager.getRepository(EmployeeSalaryStructure).delete({ companyId });
      await manager.getRepository(PayrollSetting).delete({ companyId });
      if (users.length > 0) await manager.getRepository(User).remove(users);
      await companyRepo.remove(company);
      return { kind: 'deleted' as const, id: company.id, name: company.name };
    });

    if (deletionResult.kind === 'not-found') {
      return res.status(404).json({ message: 'Company not found' });
    }
    if (deletionResult.kind === 'retention') {
      return res.status(403).json({
        message: 'Company can only be permanently deleted 6 months after soft deletion',
        deletedAt: deletionResult.deletedAt,
        canDeleteAt: deletionResult.canDeleteAt,
      });
    }
    if (deletionResult.kind === 'payroll-history') {
      return res.status(409).json({
        message: 'Company payroll audit history must be retained; permanent deletion is blocked',
      });
    }

    res.json({ 
      message: 'Company permanently deleted with all associated data',
      companyId: deletionResult.id,
      companyName: deletionResult.name
    });
  } catch (error) {
    console.error('Error permanently deleting company:', error);
    let errMsg = '';
    if (error instanceof Error) {
      errMsg = error.message;
    } else if (typeof error === 'object' && error && 'message' in error) {
      errMsg = (error as { message: string }).message;
    } else {
      errMsg = String(error);
    }
    res.status(500).json({ message: 'Server error', error: errMsg });
  }
});

// Create manual backup for a company (System Admin only)
router.post('/companies/:companyId/backup', authenticateJWT, async (req, res) => {
  try {
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    const { description } = req.body;
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const companyRepo = getRepository(Company);
    const backupRepo = getRepository(CompanyBackup);

    const company = await companyRepo.findOne({ where: { id: companyId } });
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    // For now, create a backup record (in production, you'd generate a SQL dump)
    // Using exec to run pg_dump would require system packages
    const backup = backupRepo.create({
      companyId: company.id,
      companyName: company.name,
      backupType: 'manual',
      description: description || `Manual backup of ${company.name}`,
      createdByUserId: requestUser.id,
      sqlDump: JSON.stringify({
        timestamp: new Date().toISOString(),
        companyId: company.id,
        companyName: company.name,
        note: 'Backup structure stored. Full SQL dump would be generated by pg_dump in production.'
      })
    });

    const savedBackup = await backupRepo.save(backup);

    res.status(201).json({ 
      message: 'Backup created successfully',
      backup: {
        id: savedBackup.id,
        companyId: savedBackup.companyId,
        companyName: savedBackup.companyName,
        backupType: savedBackup.backupType,
        createdAt: savedBackup.createdAt
      }
    });
  } catch (error) {
    console.error('Error creating backup:', error);
    let errMsg = '';
    if (error instanceof Error) {
      errMsg = error.message;
    } else if (typeof error === 'object' && error && 'message' in error) {
      errMsg = (error as { message: string }).message;
    } else {
      errMsg = String(error);
    }
    res.status(500).json({ message: 'Server error', error: errMsg });
  }
});

// List all backups for a company (System Admin only)
router.get('/companies/:companyId/backups', authenticateJWT, async (req, res) => {
  try {
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const backupRepo = getRepository(CompanyBackup);
    const backups = await backupRepo.find({
      where: { companyId },
      order: { createdAt: 'DESC' }
    });

    res.json({ 
      companyId,
      backups: backups.map(b => ({
        id: b.id,
        companyId: b.companyId,
        backupType: b.backupType,
        description: b.description,
        createdAt: b.createdAt,
        isRestored: b.isRestored,
        restoredAt: b.restoredAt,
        size: b.size
      }))
    });
  } catch (error) {
    console.error('Error listing backups:', error);
    let errMsg = '';
    if (error instanceof Error) {
      errMsg = error.message;
    } else if (typeof error === 'object' && error && 'message' in error) {
      errMsg = (error as { message: string }).message;
    } else {
      errMsg = String(error);
    }
    res.status(500).json({ message: 'Server error', error: errMsg });
  }
});

// Delete a specific backup (System Admin only)
router.delete('/backups/:backupId', authenticateJWT, async (req, res) => {
  try {
    const backupIdParam = req.params.backupId;
    const backupId = parseInt(Array.isArray(backupIdParam) ? backupIdParam[0] : backupIdParam);
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    const backupRepo = getRepository(CompanyBackup);
    const backup = await backupRepo.findOne({ where: { id: backupId } });

    if (!backup) {
      return res.status(404).json({ message: 'Backup not found' });
    }

    await backupRepo.remove(backup);

    res.json({ 
      message: 'Backup deleted successfully',
      backupId: backup.id
    });
  } catch (error) {
    console.error('Error deleting backup:', error);
    let errMsg = '';
    if (error instanceof Error) {
      errMsg = error.message;
    } else if (typeof error === 'object' && error && 'message' in error) {
      errMsg = (error as { message: string }).message;
    } else {
      errMsg = String(error);
    }
    res.status(500).json({ message: 'Server error', error: errMsg });
  }
});

// Update admin profile (System Admin only)
router.put('/profile', authenticateJWT, async (req, res) => {
  try {
    const { name, email } = req.body;
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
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
    console.error('Error updating admin profile:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Change admin password (System Admin only)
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

router.post('/companies/:companyId/payroll-authority-bootstrap', authenticateJWT, async (req, res) => {
  const companyParam = req.params.companyId;
  const companyId = typeof companyParam === 'string' ? Number(companyParam) : NaN;
  const nominatedUserId = Number(req.body?.nominatedUserId);
  const initiatorUserId = Number((req as any).user?.id);
  const idempotencyKey = req.get('Idempotency-Key');
  if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
      !Number.isSafeInteger(nominatedUserId) || nominatedUserId <= 0 ||
      !Number.isSafeInteger(initiatorUserId) || initiatorUserId <= 0 ||
      !idempotencyKey) {
    return res.status(400).json({ message: 'Valid company, nominee, and Idempotency-Key are required' });
  }

  try {
    const result = await bootstrapCompanyPayrollAuthority(
      initiatorUserId,
      companyId,
      nominatedUserId,
      req.body?.provisioningReference,
      idempotencyKey,
    );
    return res.status(result.created ? 201 : 200).json({
      bootstrapId: result.bootstrap.id,
      companyId: result.bootstrap.companyId,
      initiatedByUserId: result.bootstrap.initiatedByUserId,
      nominatedUserId: result.bootstrap.nominatedUserId,
      initiatedAt: result.bootstrap.initiatedAt,
      permissions: result.grants.map(grant => grant.permission),
    });
  } catch (error) {
    if (error instanceof PayrollAuthorizationError) {
      return res.status(error.statusCode).json({ message: error.message, code: error.code });
    }
    console.error('[PAYROLL_AUTH] Company authority bootstrap failed', error);
    return res.status(500).json({ message: 'Payroll authority bootstrap failed' });
  }
});

// Run 2025 Kenya Finance Act migrations (System Admin only)
router.post('/migrate-2025-deductions', authenticateJWT, async (req, res) => {
  try {
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }

    console.log(`[MIGRATION] Starting 2025 deductions migration requested by user ${requestUser.email}...`);

    // Run all migrations
    const result = await runAll2025Migrations();

    console.log(`[MIGRATION] Migration completed successfully`);

    res.json({
      message: result.message,
      success: true,
      details: result.details,
      summary: {
        payrollSettingsUpdated: result.details.payrollSettings.updatedCount,
        payeConfigurationsUpdated: result.details.deductionTiers.payeUpdated,
        nssfConfigurationsUpdated: result.details.deductionTiers.nssfUpdated
      }
    });
  } catch (error) {
    console.error('[MIGRATION] Error running 2025 migrations:', error);
    res.status(500).json({ 
      message: 'Migration failed', 
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Query deduction configuration (System Admin only) - for debugging
router.get('/deduction-config', authenticateJWT, async (req, res) => {
  try {
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }

    const { PayrollDeductionConfig, DeductionType } = await import('../entity/PayrollDeductionConfig');
    const { DeductionTier } = await import('../entity/DeductionTier');
    
    // Query PayrollSettings
    const settingsRepo = getRepository(PayrollSetting);
    const settings = await settingsRepo.find();

    const payrollSettings = settings.map(s => ({
      companyId: s.companyId,
      nssfUpperEarningsLimit: s.nssfUpperEarningsLimit,
      nssfMaxEmployeeDeduction: s.nssfMaxEmployeeDeduction,
      nssfMaxEmployerDeduction: s.nssfMaxEmployerDeduction,
      shifRate: s.shifRate,
      housingLevyEmployeeRate: s.housingLevyEmployeeRate,
      payePersonalRelief: s.payePersonalRelief
    }));

    // Query PAYE Tiers
    const payeRepo = getRepository(PayrollDeductionConfig);
    const payeConfigs = await payeRepo.find({
      where: { deductionType: DeductionType.PAYE }
    });

    const payeTiers = [];
    for (const config of payeConfigs) {
      const tierRepo = getRepository(DeductionTier);
      const tiers = await tierRepo.createQueryBuilder('tier')
        .where('tier.deductionConfigId = :configId', { configId: config.id })
        .orderBy('tier.order', 'ASC')
        .getMany();

      payeTiers.push({
        companyId: config.companyId,
        configId: config.id,
        tiers: tiers.map(t => ({
          tierName: t.tierName,
          minAmount: t.minAmount,
          maxAmount: t.maxAmount,
          rate: t.rate,
          order: t.order
        }))
      });
    }

    // Query NSSF Tiers
    const nssfConfigs = await payeRepo.find({
      where: { deductionType: DeductionType.NSSF }
    });

    const nssfTiers = [];
    for (const config of nssfConfigs) {
      const tierRepo = getRepository(DeductionTier);
      const tiers = await tierRepo.createQueryBuilder('tier')
        .where('tier.deductionConfigId = :configId', { configId: config.id })
        .orderBy('tier.order', 'ASC')
        .getMany();

      nssfTiers.push({
        companyId: config.companyId,
        configId: config.id,
        tiers: tiers.map(t => ({
          tierName: t.tierName,
          minAmount: t.minAmount,
          maxAmount: t.maxAmount,
          rate: t.rate,
          order: t.order
        }))
      });
    }

    res.json({
      payrollSettings,
      payeTiers,
      nssfTiers
    });
  } catch (error) {
    console.error('[DEBUG] Error querying deduction config:', error);
    res.status(500).json({ 
      message: 'Query failed', 
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;
