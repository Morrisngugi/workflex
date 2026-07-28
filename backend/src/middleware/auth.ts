import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getRepository } from 'typeorm';
import { User } from '../entity/User';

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
  jwt.verify(token, process.env.JWT_SECRET!, async (err, user: any) => {
    if (err) {
      const message = err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token';
      const code = err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
      return res.status(401).json({ message, code });
    }
    
    // Validate that the user exists and belongs to the company specified in the token
    try {
      const userRepo = getRepository(User);
      const dbUser = await userRepo.findOne({ 
        where: { 
          id: user.id,
          companyId: user.companyId  // CRITICAL: Verify user belongs to this company
        }
      });
      
      if (!dbUser) {
        console.warn(`[AUTH] Unauthorized company access: User ${user.id} tried to access company ${user.companyId}`);
        return res.status(403).json({ message: 'Access denied. User does not belong to this company.' });
      }
      
      (req as any).user = user;
      next();
    } catch (error) {
      console.error('[AUTH] Error validating user company context:', error);
      res.status(500).json({ message: 'Server error' });
    }
  });
}
