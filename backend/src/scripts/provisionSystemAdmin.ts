import 'reflect-metadata';
import dotenv from 'dotenv';
import { join } from 'path';
import { createConnection } from 'typeorm';
import { getTypeOrmPostgresOptions } from '../config/postgres';
import { provisionSystemAdmin } from '../services/seedAdmin';

function getConnectionOptions() {
  return getTypeOrmPostgresOptions({
    synchronize: false,
    logging: false,
    entities: [join(__dirname, '../entity/**/*.js')]
  });
}

async function main(): Promise<void> {
  dotenv.config();

  const { SYSTEM_ADMIN_EMAIL, SYSTEM_ADMIN_NAME, SYSTEM_ADMIN_PASSWORD } = process.env;
  if (!SYSTEM_ADMIN_EMAIL || !SYSTEM_ADMIN_NAME || !SYSTEM_ADMIN_PASSWORD) {
    throw new Error('System administrator provisioning credentials are required');
  }

  const connection = await createConnection(getConnectionOptions());
  try {
    const result = await provisionSystemAdmin(connection, {
      email: SYSTEM_ADMIN_EMAIL,
      name: SYSTEM_ADMIN_NAME,
      password: SYSTEM_ADMIN_PASSWORD
    });

    if (result.status === 'created') {
      process.stdout.write('Initial system administrator provisioned.\n');
    } else {
      process.stdout.write('Provisioning refused: an administrator, account, or organization already exists.\n');
      process.exitCode = 1;
    }
  } finally {
    await connection.close();
  }
}

if (require.main === module) {
  main().catch(() => {
    process.stderr.write('System administrator provisioning failed. No credentials were printed.\n');
    process.exitCode = 1;
  });
}
