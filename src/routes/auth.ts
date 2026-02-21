
import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { getRepository } from 'typeorm';
import { ILike } from 'typeorm';
import { User } from '../entity/User';
import { authenticateJWT } from '../middleware/auth';

const router = Router();

// Middleware to add CORS headers to all auth routes
router.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', 'https://frontend-production-1b84a.up.railway.app');
  res.header('Access-Control-Allow-Credentials', 'false');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  next();
});

// Allow GET /login for browser access
router.get('/login', (req, res) => {
  res.header('Access-Control-Allow-Origin', 'https://frontend-production-1b84a.up.railway.app');
  res.header('Access-Control-Allow-Credentials', 'false');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  res.status(200).json({ message: 'Use POST to login with email and password.' });
});

router.post('/register', async (req, res) => {
  const { email, password, name, role, companyId } = req.body;
  const userRepo = getRepository(User);
  const existing = await userRepo.findOne({ where: { email: ILike(email.trim()) } });
  if (existing) return res.status(409).json({ message: 'Email already exists' });
  const hashed = await bcrypt.hash(password, 10);
  const user = userRepo.create({ 
    email: email.trim(), 
    password: hashed, 
    name, 
    role,
    companyId,
    isTemporaryPassword: true,
    requirePasswordChange: true
  });
  await userRepo.save(user);
  res.status(201).json({ message: 'User registered' });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  
  if (!email || !password) {
    res.header('Access-Control-Allow-Origin', 'https://frontend-production-1b84a.up.railway.app');
    res.header('Access-Control-Allow-Credentials', 'false');
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    return res.status(400).json({ message: 'Email and password are required' });
  }
  
  const userRepo = getRepository(User);
  const user = await userRepo.findOne({ 
    where: { email: ILike(email.trim()) },
    relations: ['company']
  });
  if (!user) {
    res.header('Access-Control-Allow-Origin', 'https://frontend-production-1b84a.up.railway.app');
    res.header('Access-Control-Allow-Credentials', 'false');
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    res.header('Access-Control-Allow-Origin', 'https://frontend-production-1b84a.up.railway.app');
    res.header('Access-Control-Allow-Credentials', 'false');
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  // Check if company is active (only for non-system admins)
  if (user.role !== 'system_admin' && user.company && user.company.isActive === false) {
    res.header('Access-Control-Allow-Origin', 'https://frontend-production-1b84a.up.railway.app');
    res.header('Access-Control-Allow-Credentials', 'false');
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    return res.status(403).json({ 
      message: 'Your company account is currently inactive. Please contact the system administrator for assistance.' 
    });
  }

  // On first successful login, clear requirePasswordChange and isTemporaryPassword
  let updated = false;
  if (user.requirePasswordChange || user.isTemporaryPassword) {
    user.requirePasswordChange = false;
    user.isTemporaryPassword = false;
    await userRepo.save(user);
    updated = true;
  }
  const token = jwt.sign({ id: user.id, role: user.role, companyId: user.companyId }, process.env.JWT_SECRET!, { expiresIn: '1d' });
  res.header('Access-Control-Allow-Origin', 'https://frontend-production-1b84a.up.railway.app');
  res.header('Access-Control-Allow-Credentials', 'false');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  res.json({ 
    token, 
    user: { 
      id: user.id, 
      email: user.email, 
      name: user.name, 
      phone: user.phone,
      role: user.role,
      companyId: user.companyId,
      companyName: user.company?.name,
      companyLogo: user.company?.logo,
      requirePasswordChange: false,
      isTemporaryPassword: false,
      annualLeaveBalance: user.annualLeaveBalance,
      sickLeaveBalance: user.sickLeaveBalance
    },
    requirePasswordChange: false,
    isTemporaryPassword: false,
    firstLogin: updated
  });
});

router.post('/change-password', async (req, res) => {
  const { email, oldPassword, newPassword } = req.body;
  const userRepo = getRepository(User);
  const user = await userRepo.findOne({ where: { email: ILike(email.trim()) } });
  
  if (!user) return res.status(404).json({ message: 'User not found' });
  
  const valid = await bcrypt.compare(oldPassword, user.password);
  if (!valid) return res.status(401).json({ message: 'Current password is incorrect' });
  
  const hashed = await bcrypt.hash(newPassword, 10);
  user.password = hashed;
  user.requirePasswordChange = false;
  user.isTemporaryPassword = false;
  
  await userRepo.save(user);
  res.json({ message: 'Password changed successfully' });
});

export default router;
 
// Authenticated profile endpoint
router.get('/profile', authenticateJWT, async (req, res) => {
  try {
    const claims = (req as any).user as { id: number };
    if (!claims?.id) return res.status(401).json({ message: 'Unauthorized' });
    const userRepo = getRepository(User);
    const user = await userRepo.findOne({ where: { id: claims.id }, relations: ['company'] });
    if (!user) return res.status(404).json({ message: 'User not found' });
    const {
      password: _pw,
      ...safe
    } = user as any;
    return res.json(safe);
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load profile' });
  }
});
