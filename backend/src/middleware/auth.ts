import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { getJwtSecret, getJwtVerifyOptions } from './jwtConfig';

export function authenticateJWT(req: Request, res: Response, next: NextFunction) {
  let token: string | undefined;
  // Try Authorization header first
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  }
  // If not in header, try cookie (commonly 'token' or 'jwt')
  if (!token && req.cookies) {
    token = req.cookies.token || req.cookies.jwt;
  }
  if (!token) return res.sendStatus(401);
  jwt.verify(token, getJwtSecret(), getJwtVerifyOptions(), async (err, user: any) => {
    if (err) {
      const message = err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token';
      const code = err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
      return res.status(401).json({ message, code });
    }
    
    try {
      if (!user || user.type !== 'access' || !Number.isInteger(user.id)) {
        return res.status(401).json({ message: 'Invalid access token', code: 'INVALID_TOKEN' });
      }

      const userRepo = getRepository(User);
      const dbUser = await userRepo.findOne({ 
        where: { id: user.id },
        relations: ['company']
      });
      
      if (!dbUser) {
        return res.status(401).json({ message: 'Invalid access token', code: 'INVALID_TOKEN' });
      }

      if (!dbUser.isActive) {
        return res.status(403).json({ message: 'Your account has been deactivated.', code: 'ACCOUNT_DEACTIVATED' });
      }
      if (!dbUser.isActivated) {
        return res.status(403).json({ message: 'Your account has not been activated.', code: 'ACCOUNT_NOT_ACTIVATED' });
      }

      const currentCompanyId = dbUser.companyId ?? null;
      const tokenCompanyId = user.companyId ?? null;
      if (currentCompanyId !== tokenCompanyId) {
        return res.status(401).json({ message: 'Account access has changed. Please sign in again.', code: 'TOKEN_CONTEXT_CHANGED' });
      }

      if (dbUser.role === 'system_admin') {
        if (currentCompanyId !== null) {
          return res.status(403).json({ message: 'Invalid platform administrator scope.' });
        }
      } else {
        if (!dbUser.company || dbUser.company.isActive === false || dbUser.company.isDeleted) {
          return res.status(403).json({ message: 'Your company account is inactive.', code: 'COMPANY_INACTIVE' });
        }
      }

      (req as any).user = {
        id: dbUser.id,
        role: dbUser.role,
        companyId: currentCompanyId,
        type: 'access'
      };
      next();
    } catch (error) {
      console.error('[AUTH] Failed to validate current user context:', error);
      res.status(500).json({ message: 'Server error' });
    }
  });
}
