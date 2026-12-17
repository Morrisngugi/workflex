import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { UserSession } from '../entity/UserSession';
import { getJwtSecret } from './jwtConfig';

interface AccessTokenClaims {
  id: number;
  companyId: number | null;
  sid: string;
  type: 'access';
}

const PASSWORD_CHANGE_ALLOWED_PATHS = new Set(['/change-password', '/logout']);

export async function authenticateJWT(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
  const cookieToken = (req as any).cookies?.token || (req as any).cookies?.jwt;
  const token = headerToken || cookieToken;
  if (!token || typeof token !== 'string') {
    res.sendStatus(401);
    return;
  }

  let claims: AccessTokenClaims;
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (
      typeof decoded === 'string' ||
      decoded.type !== 'access' ||
      !Number.isInteger(decoded.id) ||
      (decoded.companyId !== null && !Number.isInteger(decoded.companyId)) ||
      typeof decoded.sid !== 'string'
    ) {
      res.status(401).json({ message: 'Invalid access token', code: 'INVALID_TOKEN' });
      return;
    }
    claims = decoded as AccessTokenClaims;
  } catch (error) {
    const expired = error instanceof jwt.TokenExpiredError;
    res.status(401).json({
      message: expired ? 'Token expired' : 'Invalid token',
      code: expired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN'
    });
    return;
  }

  try {
    const sessionQuery = getRepository(UserSession)
      .createQueryBuilder('session')
      .where('session.id = :sessionId', { sessionId: claims.sid })
      .andWhere('session.userId = :userId', { userId: claims.id });
    if (claims.companyId === null) {
      sessionQuery.andWhere('session.companyId IS NULL');
    } else {
      sessionQuery.andWhere('session.companyId = :companyId', { companyId: claims.companyId });
    }
    const session = await sessionQuery.getOne();
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      res.status(401).json({ message: 'Session is no longer active', code: 'SESSION_INVALID' });
      return;
    }

    const user = await getRepository(User).findOne({
      where: { id: claims.id },
      relations: ['company']
    });
    if (!user || !user.isActive || (user.companyId ?? null) !== claims.companyId) {
      res.status(403).json({ message: 'Account is inactive or company membership changed', code: 'ACCOUNT_DEACTIVATED' });
      return;
    }
    if (user.role !== 'system_admin' && (!user.company || !user.company.isActive || user.company.isDeleted)) {
      res.status(403).json({ message: 'Company is inactive', code: 'COMPANY_INACTIVE' });
      return;
    }
    if (
      (user.forcePasswordChange || user.requirePasswordChange || user.isTemporaryPassword) &&
      !PASSWORD_CHANGE_ALLOWED_PATHS.has(req.path)
    ) {
      res.status(403).json({
        message: 'Change your password before continuing',
        code: 'PASSWORD_CHANGE_REQUIRED'
      });
      return;
    }

    (req as any).user = {
      id: user.id,
      role: user.role,
      companyId: user.companyId ?? null,
      sessionId: session.id,
      email: user.email,
      forcePasswordChange: Boolean(user.forcePasswordChange || user.requirePasswordChange || user.isTemporaryPassword)
    };
    next();
  } catch (error) {
    console.error('[AUTH] Failed to validate current account and session');
    res.status(500).json({ message: 'Authentication could not be completed' });
  }
}
