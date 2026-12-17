import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { getConnection } from 'typeorm';
import { PasswordResetToken } from '../entity/PasswordResetToken';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import { RefreshToken } from '../entity/RefreshToken';
import { UserSession } from '../entity/UserSession';
import { hashOpaqueToken, createOpaqueToken } from './authSessionService';
import { getPasswordValidationError } from './passwordPolicy';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

export class PasswordResetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PasswordResetError';
  }
}

export class PasswordChangeError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = 'PasswordChangeError';
  }
}

export async function changeAuthenticatedPassword(
  userId: number,
  oldPassword: string,
  newPassword: string,
  currentSessionId: string
): Promise<{ name: string; email: string }> {
  const validationError = getPasswordValidationError(newPassword);
  if (validationError) throw new PasswordChangeError(validationError, 400);
  if (typeof oldPassword !== 'string' || oldPassword.length === 0) {
    throw new PasswordChangeError('Current password is required', 400);
  }

  const connection = getConnection();
  const queryRunner = connection.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const user = await queryRunner.manager
      .getRepository(User)
      .createQueryBuilder('user')
      .addSelect('user.password')
      .setLock('pessimistic_write')
      .where('user.id = :userId', { userId })
      .getOne();
    if (!user) throw new PasswordChangeError('User not found', 404);
    if (!await bcrypt.compare(oldPassword, user.password)) {
      throw new PasswordChangeError('Current password is incorrect', 401);
    }

    user.password = await bcrypt.hash(newPassword, 12);
    user.isTemporaryPassword = false;
    user.requirePasswordChange = false;
    user.forcePasswordChange = false;
    await queryRunner.manager.save(user);

    const now = new Date();
    await queryRunner.manager.createQueryBuilder()
      .update(UserSession)
      .set({ revokedAt: now })
      .where('"userId" = :userId AND "id" <> :currentSessionId AND "revokedAt" IS NULL', {
        userId,
        currentSessionId
      })
      .execute();
    await queryRunner.manager.query(
      `UPDATE "refresh_token" SET "revokedAt" = $1
       WHERE "revokedAt" IS NULL
         AND "sessionId" IN (
           SELECT "id" FROM "user_session"
           WHERE "userId" = $2 AND "id" <> $3
         )`,
      [now, userId, currentSessionId]
    );

    await queryRunner.commitTransaction();
    return { name: user.name || '', email: user.email };
  } catch (error) {
    if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
    throw error;
  } finally {
    await queryRunner.release();
  }
}

export async function issuePasswordResetToken(userId: number, forceChange = false): Promise<string> {
  const connection = getConnection();
  const queryRunner = connection.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const user = await queryRunner.manager
      .getRepository(User)
      .createQueryBuilder('user')
      .setLock('pessimistic_write')
      .where('user.id = :userId', { userId })
      .getOne();

    const company = user?.companyId == null
      ? null
      : await queryRunner.manager.findOne(Company, { where: { id: user.companyId } });
    if (!user || !user.isActive || (user.role !== 'system_admin' && (!company || !company.isActive || company.isDeleted))) {
      throw new PasswordResetError('Account is unavailable for password setup');
    }

    const now = new Date();
    if (forceChange) {
      user.isTemporaryPassword = true;
      user.requirePasswordChange = true;
      user.forcePasswordChange = true;
      await queryRunner.manager.save(user);
      await queryRunner.manager.createQueryBuilder()
        .update(UserSession)
        .set({ revokedAt: now })
        .where('"userId" = :userId AND "revokedAt" IS NULL', { userId })
        .execute();
      await queryRunner.manager.query(
        `UPDATE "refresh_token" SET "revokedAt" = $1
         WHERE "revokedAt" IS NULL
           AND "sessionId" IN (SELECT "id" FROM "user_session" WHERE "userId" = $2)`,
        [now, userId]
      );
    }
    await queryRunner.manager.createQueryBuilder()
      .update(PasswordResetToken)
      .set({ invalidatedAt: now })
      .where('"userId" = :userId AND "consumedAt" IS NULL AND "invalidatedAt" IS NULL', { userId })
      .execute();

    const token = createOpaqueToken();
    await queryRunner.manager.save(PasswordResetToken, {
      id: randomUUID(),
      userId,
      tokenHash: hashOpaqueToken(token),
      expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS),
      consumedAt: null,
      invalidatedAt: null
    });
    await queryRunner.commitTransaction();
    return token;
  } catch (error) {
    if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
    throw error;
  } finally {
    await queryRunner.release();
  }
}

export async function invalidatePasswordResetToken(token: string): Promise<void> {
  await getConnection().getRepository(PasswordResetToken).update(
    { tokenHash: hashOpaqueToken(token) },
    { invalidatedAt: new Date() }
  );
}

export async function consumePasswordResetToken(token: string, newPassword: string): Promise<void> {
  const connection = getConnection();
  const queryRunner = connection.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const storedToken = await queryRunner.manager
      .getRepository(PasswordResetToken)
      .createQueryBuilder('resetToken')
      .setLock('pessimistic_write')
      .where('resetToken.tokenHash = :tokenHash', { tokenHash: hashOpaqueToken(token) })
      .andWhere('resetToken.consumedAt IS NULL')
      .andWhere('resetToken.invalidatedAt IS NULL')
      .andWhere('resetToken.expiresAt > :now', { now: new Date() })
      .getOne();
    if (!storedToken) throw new PasswordResetError('Reset token is invalid or expired');

    const user = await queryRunner.manager
      .getRepository(User)
      .createQueryBuilder('user')
      .setLock('pessimistic_write')
      .where('user.id = :userId', { userId: storedToken.userId })
      .getOne();
    const company = user?.companyId == null
      ? null
      : await queryRunner.manager.findOne(Company, { where: { id: user.companyId } });
    if (!user || !user.isActive || (user.role !== 'system_admin' && (!company || !company.isActive || company.isDeleted))) {
      throw new PasswordResetError('Account is unavailable for password reset');
    }

    user.password = await bcrypt.hash(newPassword, 12);
    user.isTemporaryPassword = false;
    user.requirePasswordChange = false;
    user.forcePasswordChange = false;
    await queryRunner.manager.save(user);

    const now = new Date();
    storedToken.consumedAt = now;
    await queryRunner.manager.save(storedToken);
    await queryRunner.manager.createQueryBuilder()
      .update(PasswordResetToken)
      .set({ invalidatedAt: now })
      .where('"userId" = :userId AND "id" <> :tokenId AND "consumedAt" IS NULL AND "invalidatedAt" IS NULL', {
        userId: user.id,
        tokenId: storedToken.id
      })
      .execute();
    await queryRunner.manager.createQueryBuilder()
      .update(UserSession)
      .set({ revokedAt: now })
      .where('"userId" = :userId AND "revokedAt" IS NULL', { userId: user.id })
      .execute();
    await queryRunner.manager.query(
      `UPDATE "refresh_token" SET "revokedAt" = $1
       WHERE "revokedAt" IS NULL
         AND "sessionId" IN (SELECT "id" FROM "user_session" WHERE "userId" = $2)`,
      [now, user.id]
    );

    await queryRunner.commitTransaction();
  } catch (error) {
    if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
    throw error;
  } finally {
    await queryRunner.release();
  }
}
