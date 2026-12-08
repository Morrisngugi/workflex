import bcrypt from 'bcrypt';
import { Connection, EntityManager, ILike } from 'typeorm';
import { Company } from '../entity/Company';
import { User } from '../entity/User';

const SYSTEM_ADMIN_LOCK_KEY = [1463897172, 1];
const BCRYPT_MIN_PASSWORD_BYTES = 14;
const BCRYPT_MAX_PASSWORD_BYTES = 72;

export interface SystemAdminCredentials {
  email: string;
  name: string;
  password: string;
}

export type SystemAdminProvisioningResult =
  | { status: 'created' }
  | { status: 'administrator_exists' }
  | { status: 'email_in_use' }
  | { status: 'database_not_pristine' };

function validateCredentials(credentials: SystemAdminCredentials): SystemAdminCredentials {
  if (!credentials || typeof credentials !== 'object') {
    throw new Error('Invalid system administrator provisioning credentials');
  }

  const email = typeof credentials.email === 'string' ? credentials.email.trim().toLowerCase() : '';
  const name = typeof credentials.name === 'string' ? credentials.name.trim() : '';
  const password = typeof credentials.password === 'string' ? credentials.password : '';

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    name.length === 0 ||
    name.length > 100 ||
    /[\u0000-\u001f\u007f]/.test(name) ||
    Buffer.byteLength(password, 'utf8') < BCRYPT_MIN_PASSWORD_BYTES ||
    Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_PASSWORD_BYTES ||
    /[\u0000-\u001f\u007f]/.test(password)
  ) {
    throw new Error('Invalid system administrator provisioning credentials');
  }

  return { email, name, password };
}

async function provisionWithinTransaction(
  manager: EntityManager,
  credentials: SystemAdminCredentials
): Promise<SystemAdminProvisioningResult> {
  // Serialize all bootstrap attempts until the transaction commits or rolls back.
  await manager.query('SELECT pg_advisory_xact_lock($1, $2)', SYSTEM_ADMIN_LOCK_KEY);

  const users = manager.getRepository(User);
  const administrator = await users.findOne({ where: { role: 'system_admin' } });
  if (administrator) {
    return { status: 'administrator_exists' };
  }

  const emailInUse = await users.findOne({ where: { email: ILike(credentials.email) } });
  if (emailInUse) {
    return { status: 'email_in_use' };
  }

  const [userCount, companyCount] = await Promise.all([
    users.count(),
    manager.getRepository(Company).count()
  ]);
  if (userCount > 0 || companyCount > 0) {
    return { status: 'database_not_pristine' };
  }

  const passwordHash = await bcrypt.hash(credentials.password, 10);
  const user = users.create({
    email: credentials.email,
    name: credentials.name,
    password: passwordHash,
    role: 'system_admin',
    isActive: true,
    isTemporaryPassword: false,
    requirePasswordChange: false,
    forcePasswordChange: false
  });

  await users.save(user);
  return { status: 'created' };
}

/**
 * Provision the first system administrator. Must be called explicitly with a
 * connected TypeORM connection; the database advisory lock serializes attempts.
 */
export async function provisionSystemAdmin(
  connection: Pick<Connection, 'manager'>,
  input: SystemAdminCredentials
): Promise<SystemAdminProvisioningResult> {
  const credentials = validateCredentials(input);

  try {
    return await connection.manager.transaction((manager) => provisionWithinTransaction(manager, credentials));
  } catch {
    throw new Error('System administrator provisioning failed');
  }
}
