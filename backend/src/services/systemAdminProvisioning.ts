import bcrypt from 'bcrypt';
import { EntityManager, getConnection } from 'typeorm';
import { User } from '../entity/User';
import { getPasswordValidationError } from './passwordPolicy';

const PROVISION_LOCK_KEYS = [1464288345, 1];

export interface SystemAdminCredentials {
  email: string;
  name: string;
  password: string;
}

export async function createSystemAdmin(
  credentials: SystemAdminCredentials,
  managerOverride?: EntityManager
): Promise<User> {
  const email = credentials.email.trim().toLowerCase();
  const name = credentials.name.trim();
  const passwordError = getPasswordValidationError(credentials.password);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('A valid administrator email is required');
  }
  if (name.length < 2 || name.length > 120) {
    throw new Error('Administrator name must be between 2 and 120 characters');
  }
  if (passwordError) throw new Error(passwordError);

  if (managerOverride) {
    return createSystemAdminInManager(managerOverride, { email, name, password: credentials.password });
  }

  const connection = getConnection();
  const queryRunner = connection.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();
  try {
    await queryRunner.query('SELECT pg_advisory_xact_lock($1, $2)', PROVISION_LOCK_KEYS);
    const admin = await createSystemAdminInManager(queryRunner.manager, {
      email,
      name,
      password: credentials.password
    });
    await queryRunner.commitTransaction();
    return admin;
  } catch (error) {
    if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
    throw error;
  } finally {
    await queryRunner.release();
  }
}

async function createSystemAdminInManager(
  manager: EntityManager,
  credentials: SystemAdminCredentials
): Promise<User> {
  const existingAdmin = await manager.findOne(User, { where: { role: 'system_admin' } });
  if (existingAdmin) {
    throw new Error('A platform administrator already exists; use the documented recovery process');
  }

  const existingEmail = await manager.createQueryBuilder(User, 'user')
    .where('LOWER(user.email) = LOWER(:email)', { email: credentials.email })
    .getOne();
  if (existingEmail) throw new Error('The requested email is already in use');

  const user = manager.create(User, {
    email: credentials.email,
    name: credentials.name,
    password: await bcrypt.hash(credentials.password, 12),
    role: 'system_admin',
    companyId: undefined,
    isActive: true,
    isTemporaryPassword: false,
    requirePasswordChange: false,
    forcePasswordChange: false
  });
  return manager.save(user);
}
