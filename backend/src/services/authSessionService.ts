import { createHash, randomBytes, randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import { EntityManager, getConnection } from 'typeorm';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import { UserSession } from '../entity/UserSession';
import { RefreshToken } from '../entity/RefreshToken';
import { getJwtSecret } from '../middleware/jwtConfig';

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REFRESH_TOKEN_BYTES = 32;

export class SessionError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string
  ) {
    super(message);
    this.name = 'SessionError';
  }
}

export function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function createOpaqueToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

export function getLogoutSessionId(accessToken?: string): string | null {
  if (!accessToken) return null;

  try {
    const decoded = jwt.verify(accessToken, getJwtSecret(), {
      algorithms: ['HS256'],
      ignoreExpiration: true
    });
    if (typeof decoded === 'string' || decoded.type !== 'access' || typeof decoded.sid !== 'string') {
      return null;
    }
    return decoded.sid;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return null;
    throw error;
  }
}

function signAccessToken(userId: number, companyId: number | null, sessionId: string): string {
  return jwt.sign({ id: userId, companyId, sid: sessionId, type: 'access' }, getJwtSecret(), {
    expiresIn: ACCESS_TOKEN_TTL
  });
}

export async function createUserSession(userId: number, companyId: number | null): Promise<{
  sessionId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}> {
  const connection = getConnection();
  const queryRunner = connection.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + REFRESH_SESSION_TTL_MS);
    const sessionId = randomUUID();
    const refreshToken = createOpaqueToken();

    await queryRunner.manager.save(UserSession, {
      id: sessionId,
      userId,
      companyId,
      expiresAt,
      revokedAt: null
    });
    await queryRunner.manager.save(RefreshToken, {
      id: randomUUID(),
      sessionId,
      tokenHash: hashOpaqueToken(refreshToken),
      expiresAt,
      consumedAt: null,
      revokedAt: null
    });
    await queryRunner.commitTransaction();

    return {
      sessionId,
      accessToken: signAccessToken(userId, companyId, sessionId),
      refreshToken,
      expiresAt
    };
  } catch (error) {
    if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
    throw error;
  } finally {
    await queryRunner.release();
  }
}

async function revokeSessionInTransaction(manager: EntityManager, sessionId: string): Promise<void> {
  const now = new Date();
  await manager.update(UserSession, { id: sessionId }, { revokedAt: now });
  await manager.update(RefreshToken, { sessionId }, { revokedAt: now });
}

export async function rotateRefreshToken(rawToken: string): Promise<{
  sessionId: string;
  accessToken: string;
  refreshToken: string;
}> {
  const connection = getConnection();
  const queryRunner = connection.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();
  let sessionId: string | undefined;

  try {
    const tokenHash = hashOpaqueToken(rawToken);
    const storedToken = await queryRunner.manager
      .getRepository(RefreshToken)
      .createQueryBuilder('refreshToken')
      .setLock('pessimistic_write')
      .where('refreshToken.tokenHash = :tokenHash', { tokenHash })
      .getOne();

    if (!storedToken) {
      throw new SessionError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    sessionId = storedToken.sessionId;
    const session = await queryRunner.manager
      .getRepository(UserSession)
      .createQueryBuilder('session')
      .setLock('pessimistic_write')
      .where('session.id = :sessionId', { sessionId })
      .getOne();

    if (!session) {
      throw new SessionError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    const now = new Date();
    if (storedToken.consumedAt) {
      await revokeSessionInTransaction(queryRunner.manager, sessionId);
      await queryRunner.commitTransaction();
      throw new SessionError('Refresh token reuse detected', 401, 'REFRESH_TOKEN_REUSED');
    }
    if (storedToken.revokedAt || session.revokedAt || session.expiresAt <= now || storedToken.expiresAt <= now) {
      throw new SessionError('Refresh token expired or revoked', 401, 'INVALID_REFRESH_TOKEN');
    }

    const user = await queryRunner.manager
      .getRepository(User)
      .createQueryBuilder('user')
      .setLock('pessimistic_write')
      .where('user.id = :userId', { userId: session.userId })
      .getOne();
    if (!user || !user.isActive || (user.companyId ?? null) !== session.companyId) {
      await revokeSessionInTransaction(queryRunner.manager, sessionId);
      await queryRunner.commitTransaction();
      throw new SessionError('Account or company membership is inactive', 403, 'ACCOUNT_DEACTIVATED');
    }
    const company = user.companyId === null || user.companyId === undefined
      ? null
      : await queryRunner.manager.findOne(Company, { where: { id: user.companyId } });
    if (user.role !== 'system_admin' && (!user.companyId || !company || !company.isActive || company.isDeleted)) {
      await revokeSessionInTransaction(queryRunner.manager, sessionId);
      await queryRunner.commitTransaction();
      throw new SessionError('Company is inactive', 403, 'COMPANY_INACTIVE');
    }

    const newRefreshToken = createOpaqueToken();
    storedToken.consumedAt = now;
    await queryRunner.manager.save(storedToken);
    await queryRunner.manager.save(RefreshToken, {
      id: randomUUID(),
      sessionId,
      tokenHash: hashOpaqueToken(newRefreshToken),
      expiresAt: session.expiresAt,
      consumedAt: null,
      revokedAt: null
    });
    await queryRunner.commitTransaction();

    return {
      sessionId,
      accessToken: signAccessToken(user.id, user.companyId ?? null, sessionId),
      refreshToken: newRefreshToken
    };
  } catch (error) {
    if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
    throw error;
  } finally {
    await queryRunner.release();
  }
}

export async function revokeUserSessions(userId: number, exceptSessionId?: string): Promise<void> {
  const now = new Date();
  const connection = getConnection();
  await connection.transaction(async manager => {
    const sessionsQuery = manager.createQueryBuilder()
      .update(UserSession)
      .set({ revokedAt: now })
      .where('"userId" = :userId', { userId })
      .andWhere('"revokedAt" IS NULL');
    if (exceptSessionId) {
      sessionsQuery.andWhere('"id" <> :exceptSessionId', { exceptSessionId });
    }
    await sessionsQuery.execute();

    const tokensQuery = manager.createQueryBuilder()
      .update(RefreshToken)
      .set({ revokedAt: now })
      .where(`"sessionId" IN (
        SELECT "id" FROM "user_session" WHERE "userId" = :userId
      )`, { userId })
      .andWhere('"revokedAt" IS NULL');
    if (exceptSessionId) {
      tokensQuery.andWhere('"sessionId" <> :exceptSessionId', { exceptSessionId });
    }
    await tokensQuery.execute();
  });
}

export async function revokeCompanySessions(companyId: number): Promise<void> {
  const now = new Date();
  const connection = getConnection();
  await connection.transaction(async manager => {
    await manager.query(
      `UPDATE "user_session" SET "revokedAt" = $1
       WHERE "revokedAt" IS NULL
         AND "userId" IN (SELECT "id" FROM "user" WHERE "companyId" = $2)`,
      [now, companyId]
    );
    await manager.query(
      `UPDATE "refresh_token" SET "revokedAt" = $1
       WHERE "revokedAt" IS NULL
         AND "sessionId" IN (
           SELECT s."id" FROM "user_session" s
           JOIN "user" u ON u."id" = s."userId"
           WHERE u."companyId" = $2
         )`,
      [now, companyId]
    );
  });
}

export async function revokeSession(sessionId: string): Promise<void> {
  const connection = getConnection();
  await connection.transaction(manager => revokeSessionInTransaction(manager, sessionId));
}

export async function revokeSessionByRefreshToken(rawToken: string): Promise<void> {
  const connection = getConnection();
  await connection.transaction(async manager => {
    const refreshToken = await manager.findOne(RefreshToken, {
      where: { tokenHash: hashOpaqueToken(rawToken) }
    });
    if (refreshToken) {
      await revokeSessionInTransaction(manager, refreshToken.sessionId);
    }
  });
}
