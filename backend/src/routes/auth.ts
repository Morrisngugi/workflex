
import { Router } from 'express';
import bcrypt from 'bcrypt';
import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { serializeEmployeeProfile } from '../services/employeeSerialization';
import { authenticateJWT } from '../middleware/auth';
import { sendPasswordChangedEmail, sendPasswordResetEmail } from '../services/emailService';
import {
  createUserSession,
  getLogoutSessionId,
  revokeSession,
  revokeSessionByRefreshToken,
  rotateRefreshToken
} from '../services/authSessionService';
import { changeAuthenticatedPassword, consumePasswordResetToken, invalidatePasswordResetToken, issuePasswordResetToken, PasswordChangeError, PasswordResetError } from '../services/passwordResetService';
import { getPasswordValidationError } from '../services/passwordPolicy';

const router = Router();
const REFRESH_COOKIE = 'workflex_refresh';
const GENERIC_RESET_MESSAGE = 'If an account exists for this email, password reset instructions will be sent.';
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

function setRefreshCookie(res: any, token: string): void {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: REFRESH_COOKIE_MAX_AGE
  });
}

function clearRefreshCookie(res: any): void {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth'
  });
}

function getCookie(req: any, name: string): string | undefined {
  const cookieHeader = req.headers?.cookie;
  if (typeof cookieHeader !== 'string') return undefined;
  for (const part of cookieHeader.split(';')) {
    const [key, ...valueParts] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(valueParts.join('='));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

async function notifyPasswordChanged(name: string, email: string): Promise<void> {
  try {
    await sendPasswordChangedEmail(name, email);
  } catch (error) {
    console.error('[AUTH] Password-change notification delivery failed');
  }
}

// Allow GET /login for browser access
router.get('/login', (req, res) => {
  res.status(200).json({ message: 'Use POST to login with email and password.' });
});

router.post('/register', async (req, res) => {
  return res.status(403).json({
    message: 'Self-service registration is unavailable. Request an invitation from your company administrator.'
  });
});

router.post('/login', async (req, res) => {
  const { email, password, companyId, clientType } = req.body;
  
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }
  
  const userRepo = getRepository(User);
  const emailMatches = await userRepo.createQueryBuilder('user')
    .addSelect('user.password')
    .leftJoinAndSelect('user.company', 'company')
    .where('LOWER(user.email) = LOWER(:email)', { email: email.trim() })
    .getMany();
  const passwordMatchedUsers = [];
  for (const candidate of emailMatches) {
    if (await bcrypt.compare(password, candidate.password)) passwordMatchedUsers.push(candidate);
  }

  const validUsers = passwordMatchedUsers.filter(candidate =>
    candidate.isActive &&
    (candidate.role === 'system_admin' ||
      Boolean(candidate.company && candidate.company.isActive && !candidate.company.isDeleted))
  );
  if (validUsers.length === 0) return res.status(401).json({ message: 'Invalid credentials' });

  let user: User | undefined;
  if (companyId !== undefined && companyId !== null && companyId !== '') {
    const selectedCompanyId = Number(companyId);
    if (!Number.isInteger(selectedCompanyId)) {
      return res.status(400).json({ message: 'Invalid company selection' });
    }
    user = validUsers.find(candidate => candidate.companyId === selectedCompanyId);
  } else {
    const systemAdmins = validUsers.filter(candidate => candidate.role === 'system_admin');
    if (systemAdmins.length === 1) {
      user = systemAdmins[0];
    } else if (validUsers.length === 1) {
      user = validUsers[0];
    } else {
      const companyUsers = validUsers.filter(candidate => candidate.companyId !== null && candidate.companyId !== undefined);
      if (companyUsers.length > 1) {
        return res.status(200).json({
          token: '',
          accessToken: '',
          user: { id: 0, email, name: null, phone: null, role: '', companyId: null, requirePasswordChange: false, isTemporaryPassword: false },
          message: 'Please select your company',
          companies: companyUsers.map(candidate => ({
            id: candidate.companyId,
            name: candidate.company?.name || 'Unknown',
            email: candidate.email,
            role: candidate.role
          }))
        });
      }
      user = companyUsers[0] || validUsers[0];
    }
  }

  if (!user) return res.status(401).json({ message: 'Invalid credentials' });

  // Check if user account is active
  if (user.isActive === false) {
    return res.status(403).json({ 
      message: 'Your account has been deactivated. Please contact your administrator for assistance.' 
    });
  }

  // Check if company is active (only for non-system admins)
  if (user.role !== 'system_admin' && (!user.companyId || !user.company || !user.company.isActive || user.company.isDeleted)) {
    return res.status(403).json({ 
      message: 'Your company account is currently inactive. Please contact the system administrator for assistance.' 
    });
  }

  let firstLogin = false;
  if ((user.requirePasswordChange || user.isTemporaryPassword) && !user.forcePasswordChange) {
    user.forcePasswordChange = true;
    await userRepo.save(user);
    firstLogin = true;
  }

  const session = await createUserSession(user.id, user.companyId ?? null);
  setRefreshCookie(res, session.refreshToken);
  const accessToken = session.accessToken;
  const forcePasswordChange = Boolean(user.forcePasswordChange || user.requirePasswordChange || user.isTemporaryPassword);
  res.json({ 
    token: accessToken,  // Use 'token' field for frontend compatibility
    accessToken,  // Also include accessToken for reference
    ...(clientType === 'mobile' ? { refreshToken: session.refreshToken } : {}),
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
      forcePasswordChange,
      annualLeaveBalance: user.annualLeaveBalance,
      sickLeaveBalance: user.sickLeaveBalance
    },
    requirePasswordChange: user.requirePasswordChange,
    isTemporaryPassword: user.isTemporaryPassword,
    forcePasswordChange,
    firstLogin
  });
});

router.post('/change-password', authenticateJWT, async (req, res) => {
  const requestUser = (req as any).user as { id: number; sessionId: string };
  if (!requestUser?.id || !requestUser.sessionId) return res.status(401).json({ message: 'Unauthorized' });
  try {
    const changedUser = await changeAuthenticatedPassword(
      requestUser.id,
      req.body.oldPassword,
      req.body.newPassword,
      requestUser.sessionId
    );
    await notifyPasswordChanged(changedUser.name, changedUser.email);
    return res.json({ message: 'Password changed successfully' });
  } catch (error) {
    if (error instanceof PasswordChangeError) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error('[AUTH] Password change failed');
    return res.status(500).json({ message: 'Password change failed' });
  }
});

router.post('/forgot-password', async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: 'A valid email address is required' });
  }

  try {
    const users = await getRepository(User).createQueryBuilder('user')
      .leftJoinAndSelect('user.company', 'company')
      .where('LOWER(user.email) = LOWER(:email)', { email })
      .getMany();

    for (const user of users) {
      if (!user.isActive || (user.role !== 'system_admin' && (!user.company || !user.company.isActive || user.company.isDeleted))) {
        continue;
      }
      const resetToken = await issuePasswordResetToken(user.id);
      const frontendUrl = process.env.FRONTEND_URL || process.env.FRONTEND_APP_URL;
      if (!frontendUrl) {
        await invalidatePasswordResetToken(resetToken);
        console.error('[AUTH] Password reset email could not be sent: frontend URL is not configured');
        continue;
      }
      const resetUrl = `${frontendUrl.replace(/\/+$/, '')}/reset-password?token=${encodeURIComponent(resetToken)}`;
      try {
        const sent = await sendPasswordResetEmail(user.name || '', user.email, resetUrl);
        if (sent) continue;
        await invalidatePasswordResetToken(resetToken);
        console.error('[AUTH] Password reset email delivery failed');
      } catch (error) {
        await invalidatePasswordResetToken(resetToken);
        console.error('[AUTH] Password reset email delivery failed');
      }
    }
  } catch (error) {
    console.error('[AUTH] Password reset processing failed');
  }

  return res.status(202).json({ message: GENERIC_RESET_MESSAGE });
});

router.post('/reset-password', async (req, res) => {
  const { token, newPassword } = req.body;
  if (typeof token !== 'string' || token.length < 40 || token.length > 128) {
    return res.status(400).json({ message: 'Reset token is invalid or expired' });
  }
  const passwordError = getPasswordValidationError(newPassword);
  if (passwordError) return res.status(400).json({ message: passwordError });

  try {
    await consumePasswordResetToken(token, newPassword);
    return res.json({ message: 'Password updated. You can now sign in with your new password.' });
  } catch (error) {
    if (error instanceof PasswordResetError) {
      return res.status(400).json({ message: 'Reset token is invalid or expired' });
    }
    console.error('[AUTH] Password reset completion failed');
    return res.status(500).json({ message: 'Password reset could not be completed' });
  }
});

router.post('/refresh', async (req, res) => {
  const { refreshToken: bodyRefreshToken, clientType } = req.body;
  const isMobileClient = clientType === 'mobile' && typeof bodyRefreshToken === 'string';
  const refreshToken = isMobileClient ? bodyRefreshToken : getCookie(req, REFRESH_COOKIE);
  if (!refreshToken) {
    return res.status(401).json({ message: 'Refresh token required' });
  }

  try {
    const session = await rotateRefreshToken(refreshToken);
    setRefreshCookie(res, session.refreshToken);
    res.json({
      token: session.accessToken,
      accessToken: session.accessToken,
      ...(isMobileClient ? { refreshToken: session.refreshToken } : {}),
      message: 'Token refreshed successfully'
    });
  } catch (error) {
    if (error instanceof Error && 'statusCode' in error && 'code' in error) {
      const sessionError = error as Error & { statusCode: number; code: string };
      clearRefreshCookie(res);
      return res.status(sessionError.statusCode).json({
        message: sessionError.message,
        code: sessionError.code
      });
    }
    console.error('[AUTH] Token rotation failed');
    return res.status(500).json({ message: 'Token refresh failed' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const authorization = req.headers.authorization;
    const bearerToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;
    const accessToken = bearerToken || getCookie(req, 'token') || getCookie(req, 'jwt');
    const sessionId = getLogoutSessionId(accessToken);

    if (sessionId) {
      await revokeSession(sessionId);
    } else {
      const refreshToken = getCookie(req, REFRESH_COOKIE);
      if (refreshToken) await revokeSessionByRefreshToken(refreshToken);
    }

    clearRefreshCookie(res);
    return res.status(204).end();
  } catch (error) {
    console.error('[AUTH] Logout session revocation failed');
    return res.status(500).json({ message: 'Logout failed' });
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
    return res.json(serializeEmployeeProfile(user));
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
