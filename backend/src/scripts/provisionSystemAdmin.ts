import 'reflect-metadata';
import { createConnection } from 'typeorm';
import { createDatabaseConnectionOptions } from '../database';
import { createSystemAdmin } from '../services/systemAdminProvisioning';

async function provision(): Promise<void> {
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);
  const hasExplicitDatabaseSettings = Boolean(
    process.env.DB_HOST &&
    process.env.DB_NAME &&
    process.env.DB_USERNAME &&
    process.env.DB_PASSWORD
  );
  if (!hasDatabaseUrl && !hasExplicitDatabaseSettings) {
    throw new Error('Explicit database connection settings are required');
  }
  if (process.env.PROVISION_SYSTEM_ADMIN_CONFIRM !== 'CREATE_ONE_SYSTEM_ADMIN') {
    throw new Error('Set PROVISION_SYSTEM_ADMIN_CONFIRM=CREATE_ONE_SYSTEM_ADMIN to confirm provisioning');
  }

  const { PROVISION_ADMIN_EMAIL: email, PROVISION_ADMIN_NAME: name, PROVISION_ADMIN_PASSWORD: password } = process.env;
  if (!email || !name || !password) {
    throw new Error('PROVISION_ADMIN_EMAIL, PROVISION_ADMIN_NAME, and PROVISION_ADMIN_PASSWORD are required');
  }

  const connection = await createConnection({
    ...createDatabaseConnectionOptions(process.env),
    synchronize: false,
    logging: false
  });
  try {
    await createSystemAdmin({ email, name, password });
    console.log('System administrator provisioned.');
  } finally {
    await connection.close();
  }
}

provision().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown provisioning failure';
  console.error(`System administrator provisioning failed: ${message}`);
  process.exitCode = 1;
});
