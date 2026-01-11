import { Router } from 'express';
import bcrypt from 'bcrypt';
import { getRepository } from 'typeorm';
import { Company } from '../entity/Company';
import { User } from '../entity/User';
import { authenticateJWT } from '../middleware/auth';

const router = Router();

// Create a new company and its HR Manager (System Admin only)
router.post('/companies', authenticateJWT, async (req, res) => {
  try {
    const { companyName, hrName, hrEmail, hrPassword } = req.body;
    
    // Verify system admin role
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'system_admin') {
      return res.status(403).json({ message: 'Access denied. System admin only.' });
    }
    
    // Check if company already exists
    const companyRepo = getRepository(Company);
    const existing = await companyRepo.findOne({ where: { name: companyName } });
    if (existing) {
      return res.status(409).json({ message: 'Company already exists' });
    }
    
    // Create company
    const company = companyRepo.create({ name: companyName });
    await companyRepo.save(company);
    
    // Check if HR email already exists
    const userRepo = getRepository(User);
    const existingUser = await userRepo.findOne({ where: { email: hrEmail } });
    if (existingUser) {
      return res.status(409).json({ message: 'HR email already exists' });
    }
    
    // Create HR Manager
    const hashedPassword = await bcrypt.hash(hrPassword, 10);
    const hrManager = userRepo.create({
      email: hrEmail,
      password: hashedPassword,
      name: hrName,
      role: 'hr_manager',
      companyId: company.id,
      isTemporaryPassword: true,
      requirePasswordChange: true
    });
    await userRepo.save(hrManager);
    
    res.status(201).json({ 
      message: 'Company and HR Manager created successfully',
      company: {
        id: company.id,
        name: company.name
      },
      hrManager: {
        id: hrManager.id,
        email: hrManager.email,
        name: hrManager.name
      }
    });
  } catch (error) {
    console.error('Error creating company:', error);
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
    
    const companies = await getRepository(Company).find({
      relations: ['users'],
      order: { createdAt: 'DESC' }
    });
    
    res.json({ companies });
  } catch (error) {
    console.error('Error fetching companies:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
