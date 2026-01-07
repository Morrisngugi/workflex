import { Router } from 'express';
import bcrypt from 'bcrypt';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { getRepository } from 'typeorm';
import { Company } from '../entity/Company';
import { User } from '../entity/User';
import { authenticateJWT } from '../middleware/auth';

const router = Router();

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '../../uploads/logos');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer for logo upload
const storage = multer.diskStorage({
  destination: (req: any, file: Express.Multer.File, cb: (error: Error | null, destination: string) => void) => {
    cb(null, uploadsDir);
  },
  filename: (req: any, file: Express.Multer.File, cb: (error: Error | null, filename: string) => void) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'company-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req: any, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    const allowedTypes = /jpeg|jpg|png|gif/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

// Upload/Update company logo (HR Manager only)
router.post('/company/logo', authenticateJWT, upload.single('logo'), async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'HR Manager not associated with any company' });
    }
    
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }
    
    const companyRepo = getRepository(Company);
    const company = await companyRepo.findOne({ where: { id: requestUser.companyId } });
    
    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }
    
    company.logo = `/uploads/logos/${req.file.filename}`;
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

// Create employee (HR Manager only)
router.post('/employees', authenticateJWT, async (req, res) => {
  try {
    const { name, email, password } = req.body;
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'HR Manager not associated with any company' });
    }
    
    // Check if employee email already exists
    const userRepo = getRepository(User);
    const existing = await userRepo.findOne({ where: { email } });
    if (existing) {
      return res.status(409).json({ message: 'Email already exists' });
    }
    
    // Create employee
    const hashedPassword = await bcrypt.hash(password, 10);
    const employee = userRepo.create({
      email,
      password: hashedPassword,
      name,
      role: 'employee',
      companyId: requestUser.companyId,
      isTemporaryPassword: true,
      requirePasswordChange: true
    });
    await userRepo.save(employee);
    
    res.status(201).json({ 
      message: 'Employee created successfully',
      employee: {
        id: employee.id,
        email: employee.email,
        name: employee.name
      }
    });
  } catch (error) {
    console.error('Error creating employee:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all employees in HR's company
router.get('/employees', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Access denied. HR Manager only.' });
    }
    
    if (!requestUser.companyId) {
      return res.status(400).json({ message: 'HR Manager not associated with any company' });
    }
    
    const employees = await getRepository(User).find({
      where: { companyId: requestUser.companyId, role: 'employee' },
      select: ['id', 'email', 'name', 'createdAt'],
      order: { createdAt: 'DESC' }
    });
    
    res.json({ employees });
  } catch (error) {
    console.error('Error fetching employees:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
