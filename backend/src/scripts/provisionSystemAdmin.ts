import 'reflect-metadata';
import dotenv from 'dotenv';
import { join } from 'path';
import { createConnection, ConnectionOptions } from 'typeorm';
import { provisionSystemAdmin } from '../services/seedAdmin';

function getConnectionOptions(): ConnectionOptions {
  const databaseUrl = process.env.DATABASE_URL;
  const commonOptions: ConnectionOptions = {
    type: 'postgres',
    synchronize: false,
    logging: false,
    entities: [join(__dirname, '../entity/**/*.js')]
  };

  if (databaseUrl) {
    const parsedUrl = new URL(databaseUrl);
    if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol) || !parsedUrl.hostname) {
      throw new Error('Invalid database configuration');
    }
    return { ...commonOptions, url: databaseUrl } as ConnectionOptions;
  }

  const { DB_HOST, DB_USERNAME, DB_PASSWORD, DB_NAME } = process.env;
  const port = process.env.DB_PORT ? Number(process.env.DB_PORT) : 5432;
  if (!DB_HOST || !DB_USERNAME || !DB_PASSWORD || !DB_NAME || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid database configuration');
  }

  return {
    ...commonOptions,
    host: DB_HOST,
    port,
    username: DB_USERNAME,
    password: DB_PASSWORD,
    database: DB_NAME
  };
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
