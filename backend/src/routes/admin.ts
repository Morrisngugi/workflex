import { Router } from 'express';
import bcrypt from 'bcrypt';
import { getConnection, getRepository, In } from 'typeorm';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { Company } from '../entity/Company';
import { PayrollSetting } from '../entity/PayrollSetting';
import { User } from '../entity/User';
import { authenticateJWT } from '../middleware/auth';
import { hasPermission, Permission } from '../middleware/permissions';
import { Holiday } from '../entity/Holiday';
import { PayrollDeductionConfig } from '../entity/PayrollDeductionConfig';
import { PayrollItem } from '../entity/PayrollItem';
import { Payslip } from '../entity/Payslip';
import { LeavePolicy } from '../entity/LeavePolicy';
import { PayrollRun } from '../entity/PayrollRun';
import { EmployeeSalaryStructure } from '../entity/EmployeeSalaryStructure';
import { EmployeeAllowance } from '../entity/EmployeeAllowance';
import { Notification } from '../entity/Notification';
import { CompanyBackup } from '../entity/CompanyBackup';
import { runAll2025Migrations } from '../services/migration2025Service';
import { createCompanyWithInitialLeadership, inviteCompanyUser } from '../services/companyOnboarding';

const router = Router();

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

// Create a company and its initial leadership (System Admin only)
router.post('/companies', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    const body = req.body || {};
    if (Object.prototype.hasOwnProperty.call(body, 'hrPassword')) {
      return res.status(400).json({ message: 'Initial accounts must use secure invitation links.' });
    }

    const initialUsers = body.initialUsers || {
      ceo: body.ceo,
      managing_director: body.managing_director,
      hr_manager: body.hr_manager || {
        name: body.hrName,
        email: body.hrEmail,
        phone: body.hrPhone
      }
    };
    const result = await createCompanyWithInitialLeadership(getConnection(), {
      company: {
        name: body.companyName || body.name,
        email: body.email,
        phone: body.phone,
        kraPin: body.kraPin,
        address: body.address,
        city: body.city,
        postalCode: body.postalCode
      },
      initialUsers
    });

    return res.status(201).json({
      message: 'Company created and initial leadership invitations sent.',
      company: {
        id: result.company.id,
        name: result.company.name,
        kraPin: result.company.kraPin,
        email: result.company.email,
        phone: result.company.phone,
        address: result.company.address,
        city: result.company.city,
        postalCode: result.company.postalCode,
        createdAt: result.company.createdAt
      },
      users: result.users,
      invitationsSent: true
    });
  } catch (error) {
    console.error('Error creating company onboarding records:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Create HR Manager for a company (System Admin only)
router.post('/companies/:companyId/hr', authenticateJWT, async (req, res) => {
  try {
    const { name, email, phone, grossSalary } = req.body || {};
    const companyIdParam = req.params.companyId;
    const companyId = parseInt(Array.isArray(companyIdParam) ? companyIdParam[0] : companyIdParam);
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    const user = await inviteCompanyUser(
      getConnection(),
      companyId,
      { name, email, phone },
      'hr_manager',
      undefined,
      grossSalary === undefined ? undefined : Number(grossSalary)
    );
    res.status(201).json({
      message: 'HR Manager invitation sent.',
      user,
      invitationSent: true
    });
  } catch (error) {
    console.error('Error sending HR Manager invitation:', error);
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
      .orderBy('company.createdAt', 'DESC');
    
    // By default, filter out soft-deleted companies
    if (!showDeleted) {
      query.where('company.isDeleted = FALSE');
    }
    
    const companies = await query.getMany();
    
    res.json({ 
      companies,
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
    
    const isPlatformAdmin = requestUser.role === 'system_admin';
    const hasCompanyScope = requestUser.companyId === companyId &&
      hasPermission(requestUser.role, Permission.VIEW_COMPANY_INFO);
    if (!isPlatformAdmin && !hasCompanyScope) {
      return res.status(403).json({ message: 'Access denied' });
    }
    
    const company = await getRepository(Company).findOne({ 
      where: { id: companyId }
    });
    
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }
    
    res.json(company);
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
    
    res.json({ 
      message: 'Company updated successfully',
      company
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
      company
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
    
    res.json({ 
      message: `Company ${isActive ? 'activated' : 'deactivated'} successfully`,
      company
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
    
    const companyRepo = getRepository(Company);
    const userRepo = getRepository(User);
    const payrollSettingRepo = getRepository(PayrollSetting);
    const holidayRepo = getRepository(Holiday);
    const payrollDeductionConfigRepo = getRepository(PayrollDeductionConfig);
    const payrollItemRepo = getRepository(PayrollItem);
    const payslipRepo = getRepository(Payslip);
    const leavePolicyRepo = getRepository(LeavePolicy);
    const payrollRunRepo = getRepository(PayrollRun);
    const employeeSalaryStructureRepo = getRepository(EmployeeSalaryStructure);
    const employeeAllowanceRepo = getRepository(EmployeeAllowance);
    const notificationRepo = getRepository(Notification);

    const company = await companyRepo.findOne({ 
      where: { id: companyId },
      relations: ['users']
    });

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    // Check if company has been soft-deleted for less than 6 months
    if (company.isDeleted && company.deletedAt) {
      const sixMonthsAgo = new Date();
      sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
      
      if (company.deletedAt > sixMonthsAgo) {
        return res.status(403).json({ 
          message: 'Company can only be permanently deleted 6 months after soft deletion',
          deletedAt: company.deletedAt,
          canDeleteAt: new Date(company.deletedAt.getTime() + 6 * 30 * 24 * 60 * 60 * 1000)
        });
      }
    }

    // Hard delete: remove all data
    await payslipRepo.delete({ companyId });
    await payrollItemRepo.delete({ companyId });
    await payrollRunRepo.delete({ companyId });
    await payrollDeductionConfigRepo.delete({ companyId });
    await holidayRepo.delete({ companyId });
    await leavePolicyRepo.delete({ companyId });
    await employeeAllowanceRepo.delete({ companyId });
    await employeeSalaryStructureRepo.delete({ companyId });
    await payrollSettingRepo.delete({ companyId });

    if (company.users && company.users.length > 0) {
      const userIds = company.users.map(u => u.id);
      await notificationRepo.delete({ userId: In(userIds) });
    }

    if (company.users && company.users.length > 0) {
      await userRepo.remove(company.users);
    }

    await companyRepo.remove(company);

    res.json({ 
      message: 'Company permanently deleted with all associated data',
      companyId: company.id,
      companyName: company.name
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
  try {
    const { oldPassword, newPassword } = req.body;
    
    // Get the authenticated user from JWT
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    // Verify old password
    const isValid = await bcrypt.compare(oldPassword, requestUser.password);
    if (!isValid) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }
    
    // Hash and update new password, clear password change flags
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    requestUser.password = hashedPassword;
    requestUser.requirePasswordChange = false;
    requestUser.isTemporaryPassword = false;
    requestUser.forcePasswordChange = false; // Clear forced password change flag
    
    await getRepository(User).save(requestUser);
    
    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Error changing password:', error);
    res.status(500).json({ message: 'Server error' });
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
