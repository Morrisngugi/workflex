
import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { getConnection, getRepository } from 'typeorm';
import { User } from '../entity/User';
import { authenticateJWT } from '../middleware/auth';
import { getJwtSecret, getJwtSignOptions, getJwtVerifyOptions } from '../middleware/jwtConfig';
import { sendAccountActivationEmail, sendPasswordChangedEmail } from '../services/emailService';
import { createAccountActionUrl, createAccountToken, hashAccountToken, validateNewPassword } from '../services/accountTokens';

const router = Router();

// Allow GET /login for browser access
router.get('/login', (req, res) => {
  res.status(200).json({ message: 'Use POST to login with email and password.' });
});

router.post('/register', (_req, res) => {
  res.status(403).json({
    message: 'Public registration is disabled. Contact your organization administrator.'
  });
});

router.post('/login', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const password = req.body?.password;
  const companyId = req.body?.companyId;

  if (!email || typeof password !== 'string') {
    return res.status(400).json({ message: 'Email and password are required' });
  }
  
  const userRepo = getRepository(User);
  
  // If companyId is provided, search with both email and companyId
  let user;
  if (companyId) {
    const parsedCompanyId = Number(companyId);
    if (!Number.isInteger(parsedCompanyId) || parsedCompanyId <= 0) {
      return res.status(400).json({ message: 'Invalid company selection' });
    }
    user = await userRepo.createQueryBuilder('user')
      .leftJoinAndSelect('user.company', 'company')
      .where('LOWER(user.email) = LOWER(:email)', { email })
      .andWhere('user.companyId = :companyId', { companyId: parsedCompanyId })
      .getOne();
  } else {
    // If no companyId, find all users with this email across all companies
    const users = await userRepo.createQueryBuilder('user')
      .leftJoinAndSelect('user.company', 'company')
      .where('LOWER(user.email) = LOWER(:email)', { email })
      .getMany();
    
    if (users.length === 0) {
      return res.status(401).json({ message: 'Invalid credentials' });
    } else if (users.length > 1) {
      const matchingUsers = [];
      for (const candidate of users) {
        if (await bcrypt.compare(password, candidate.password)) {
          matchingUsers.push(candidate);
        }
      }
      if (matchingUsers.length === 0) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }
      if (matchingUsers.length === 1) {
        user = matchingUsers[0];
      } else {
      return res.status(200).json({ 
        token: '',
        accessToken: '',
        refreshToken: '',
        user: { id: 0, email, name: null, phone: null, role: '', companyId: null, requirePasswordChange: false, isTemporaryPassword: false },
        message: 'Please select your company',
        companies: matchingUsers.map(u => ({
          id: u.companyId,
          name: u.company?.name || 'Unknown',
          email: u.email,
          role: u.role
        }))
      });
      }
    } else {
      user = users[0];
    }
  }
  
  if (!user) return res.status(401).json({ message: 'Invalid credentials' });
  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.status(401).json({ message: 'Invalid credentials' });

  if (!user.isActivated) {
    return res.status(403).json({ message: 'Your account has not been activated.' });
  }

  // Check if user account is active
  if (user.isActive === false) {
    return res.status(403).json({ 
      message: 'Your account has been deactivated. Please contact your administrator for assistance.' 
    });
  }

  // Check if company is active (only for non-system admins)
  if (user.role !== 'system_admin' && user.company && user.company.isActive === false) {
    return res.status(403).json({ 
      message: 'Your company account is currently inactive. Please contact the system administrator for assistance.' 
    });
  }

  // On first successful login, set forcePasswordChange and clear requirePasswordChange/isTemporaryPassword
  // This forces user to change password before accessing other features
  let updated = false;
  if (user.requirePasswordChange || user.isTemporaryPassword) {
    user.requirePasswordChange = false;
    user.isTemporaryPassword = false;
    user.forcePasswordChange = true; // Force password change on first login
    await userRepo.save(user);
    updated = true;
  }
  
  // Issue access token (short-lived) and refresh token (long-lived)
  const accessToken = jwt.sign(
    { id: user.id, role: user.role, companyId: user.companyId, type: 'access' },
    getJwtSecret(),
    { ...getJwtSignOptions(), expiresIn: '1d' }
  );
  
  const refreshToken = jwt.sign(
    { id: user.id, role: user.role, companyId: user.companyId, type: 'refresh' },
    getJwtSecret(),
    { ...getJwtSignOptions(), expiresIn: '30d' }
  );
  
  res.json({ 
    token: accessToken,  // Use 'token' field for frontend compatibility
    accessToken,  // Also include accessToken for reference
    refreshToken,
    user: { 
      id: user.id, 
      email: user.email, 
      name: user.name, 
      phone: user.phone,
      role: user.role,
      companyId: user.companyId,
      companyName: user.company?.name,
      companyLogo: user.company?.logo,
      profileImageUrl: user.profileImageUrl,
      requirePasswordChange: user.requirePasswordChange,
      isTemporaryPassword: user.isTemporaryPassword,
      forcePasswordChange: user.forcePasswordChange,
      annualLeaveBalance: user.annualLeaveBalance,
      sickLeaveBalance: user.sickLeaveBalance
    },
    requirePasswordChange: user.requirePasswordChange,
    isTemporaryPassword: user.isTemporaryPassword,
    forcePasswordChange: user.forcePasswordChange,
    firstLogin: updated
  });
});

router.post('/change-password', authenticateJWT, async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  const requestUser = (req as any).user;
  
  if (!requestUser || !requestUser.id) {
    return res.status(401).json({ message: 'Unauthorized' });
  }
  
  const userRepo = getRepository(User);
  // Use authenticated user's ID instead of email lookup to avoid multi-company conflicts
  const user = await userRepo.findOne({ where: { id: requestUser.id } });
  
  if (!user) return res.status(404).json({ message: 'User not found' });
  
  const valid = await bcrypt.compare(oldPassword, user.password);
  if (!valid) return res.status(401).json({ message: 'Current password is incorrect' });
  
  const hashed = await bcrypt.hash(newPassword, 10);
  user.password = hashed;
  user.requirePasswordChange = false;
  user.isTemporaryPassword = false;
  user.forcePasswordChange = false; // Clear the forced password change flag
  
  await userRepo.save(user);

  // Send email notification for password change
  try {
    await sendPasswordChangedEmail(user.name, user.email);
  } catch (error) {
    console.error('Failed to send password change email:', error);
  }

  res.json({ message: 'Password changed successfully' });
});

// Public password reset (forgot password) - sends new temporary credentials if email matches any user
router.post('/forgot-password', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'A valid email is required' });
    }

    const users = await getRepository(User).createQueryBuilder('user')
      .where('LOWER(user.email) = LOWER(:email)', { email })
      .andWhere('user.isActive = true')
      .andWhere('user.isActivated = true')
      .getMany();

    for (const user of users) {
      await getConnection().manager.transaction(async manager => {
        const token = createAccountToken();
        user.accountTokenHash = token.tokenHash;
        user.accountTokenExpiresAt = token.expiresAt;
        user.accountTokenPurpose = 'password_reset';
        await manager.getRepository(User).save(user);
        const sent = await sendAccountActivationEmail(
          user.name,
          user.email,
          createAccountActionUrl(token.token, 'password_reset'),
          'password_reset'
        );
        if (!sent) {
          throw new Error('Password reset delivery failed');
        }
      });
    }

    return res.status(202).json({
      message: 'If an eligible account matches that email, password reset instructions will be sent.'
    });
  } catch (error) {
    console.error('Error processing password reset request');
    return res.status(500).json({ message: 'Unable to process password reset request' });
  }
});

router.post('/activate-account', async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    validateNewPassword(req.body?.password);
    if (!/^[a-f0-9]{64}$/.test(token)) {
      return res.status(400).json({ message: 'Invalid or expired account action link' });
    }

    const tokenHash = hashAccountToken(token);
    const updated = await getRepository(User).createQueryBuilder()
      .update(User)
      .set({
        password: await bcrypt.hash(req.body.password, 10),
        isActivated: true,
        isActive: true,
        forcePasswordChange: false,
        requirePasswordChange: false,
        isTemporaryPassword: false,
        accountTokenHash: null,
        accountTokenExpiresAt: null,
        accountTokenPurpose: null
      })
      .where('"accountTokenHash" = :tokenHash', { tokenHash })
      .andWhere('"accountTokenPurpose" = :purpose', { purpose: 'activation' })
      .andWhere('"accountTokenExpiresAt" > :now', { now: new Date() })
      .andWhere('"isActivated" = false')
      .returning('id')
      .execute();
    if (!updated.raw.length) {
      return res.status(400).json({ message: 'Invalid or expired account action link' });
    }
    return res.json({ message: 'Account activated. You can now sign in.' });
  } catch (error) {
    if (error instanceof Error && error.message === 'Password does not meet security requirements') {
      return res.status(400).json({ message: error.message });
    }
    console.error('Error activating account');
    return res.status(500).json({ message: 'Unable to activate account' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    validateNewPassword(req.body?.password);
    if (!/^[a-f0-9]{64}$/.test(token)) {
      return res.status(400).json({ message: 'Invalid or expired account action link' });
    }

    const tokenHash = hashAccountToken(token);
    const updated = await getRepository(User).createQueryBuilder()
      .update(User)
      .set({
        password: await bcrypt.hash(req.body.password, 10),
        forcePasswordChange: false,
        requirePasswordChange: false,
        isTemporaryPassword: false,
        accountTokenHash: null,
        accountTokenExpiresAt: null,
        accountTokenPurpose: null
      })
      .where('"accountTokenHash" = :tokenHash', { tokenHash })
      .andWhere('"accountTokenPurpose" = :purpose', { purpose: 'password_reset' })
      .andWhere('"accountTokenExpiresAt" > :now', { now: new Date() })
      .andWhere('"isActivated" = true')
      .andWhere('"isActive" = true')
      .returning('id')
      .execute();
    if (!updated.raw.length) {
      return res.status(400).json({ message: 'Invalid or expired account action link' });
    }
    return res.json({ message: 'Password reset successfully. You can now sign in.' });
  } catch (error) {
    if (error instanceof Error && error.message === 'Password does not meet security requirements') {
      return res.status(400).json({ message: error.message });
    }
    console.error('Error resetting password');
    return res.status(500).json({ message: 'Unable to reset password' });
  }
});

// Refresh token endpoint - Issues a new access token using the refresh token
router.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body;
  
  if (!refreshToken) {
    return res.status(401).json({ message: 'Refresh token required' });
  }
  
  try {
    // Verify the refresh token
    const decoded = jwt.verify(refreshToken, getJwtSecret(), getJwtVerifyOptions()) as any;
    
    // Ensure it's a refresh token, not an access token
    if (decoded.type !== 'refresh') {
      return res.status(403).json({ message: 'Invalid token type' });
    }
    
    // Get the user to check if still active
    const userRepo = getRepository(User);
    const user = await userRepo.findOne({
      where: { id: decoded.id },
      relations: ['company']
    });
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if ((user.companyId ?? null) !== (decoded.companyId ?? null)) {
      return res.status(401).json({ message: 'Account access has changed. Please sign in again.', code: 'TOKEN_CONTEXT_CHANGED' });
    }
    
    // Check if user is still active
    if (user.isActive === false) {
      return res.status(403).json({ 
        message: 'Your account has been deactivated',
        code: 'ACCOUNT_DEACTIVATED'
      });
    }
    if (!user.isActivated) {
      return res.status(403).json({
        message: 'Your account has not been activated.',
        code: 'ACCOUNT_NOT_ACTIVATED'
      });
    }
    
    // Check if company is still active
    if (user.role !== 'system_admin' && user.company && user.company.isActive === false) {
      return res.status(403).json({ 
        message: 'Your company account is currently inactive',
        code: 'COMPANY_INACTIVE'
      });
    }
    
    // Issue a new access token
    const refreshJwtSecret = getJwtSecret();
    const newAccessToken = jwt.sign(
      { id: user.id, role: user.role, companyId: user.companyId, type: 'access' },
      refreshJwtSecret,
      { ...getJwtSignOptions(), expiresIn: '1d' }
    );
    
    res.json({
      token: newAccessToken,  // Use 'token' field for frontend compatibility
      accessToken: newAccessToken,
      message: 'Token refreshed successfully'
    });
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        message: 'Refresh token has expired. Please log in again.',
        code: 'REFRESH_TOKEN_EXPIRED'
      });
    }
    return res.status(403).json({ 
      message: 'Invalid refresh token',
      code: 'INVALID_REFRESH_TOKEN'
    });
  }
});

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

// Check company status endpoint
router.get('/company-status', authenticateJWT, async (req, res) => {
  try {
    const claims = (req as any).user as { id: number; role: string; companyId?: number };
    if (!claims?.id) return res.status(401).json({ message: 'Unauthorized' });
    
    // System admins don't have companies, their accounts are always active
    if (claims.role === 'system_admin') {
      return res.json({ isActive: true });
    }
    
    const userRepo = getRepository(User);
    const user = await userRepo.findOne({ 
      where: { id: claims.id }, 
      relations: ['company'] 
    });
    
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    if (!user.company) {
      return res.status(404).json({ message: 'Company not found' });
    }
    
    // Return company active status
    return res.json({ 
      isActive: user.company.isActive,
      companyId: user.company.id,
      companyName: user.company.name
    });
  } catch (err) {
    console.error('Error checking company status:', err);
    return res.status(500).json({ message: 'Failed to check company status' });
  }
});

export default router;
