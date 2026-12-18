import { ConnectionOptions } from 'typeorm';
import { readFileSync } from 'fs';
import { isAbsolute } from 'path';

const certificateBegin = '-----BEGIN CERTIFICATE-----';
const certificateEnd = '-----END CERTIFICATE-----';

function resolveDatabaseCaCertificate(value?: string): string | undefined {
  if (!value) return undefined;

  const configuredValue = value.trim();
  const certificate = configuredValue.includes(certificateBegin)
    ? configuredValue
    : isAbsolute(configuredValue)
      ? readFileSync(configuredValue, 'utf8')
      : undefined;

  if (!certificate) {
    throw new Error(
      'DATABASE_CA_CERT must contain PEM certificate contents or an absolute path to a PEM certificate file'
    );
  }

  const normalizedCertificate = certificate
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
  if (
    !normalizedCertificate.includes(certificateBegin) ||
    !normalizedCertificate.includes(certificateEnd)
  ) {
    throw new Error('DATABASE_CA_CERT is not a valid PEM certificate');
  }
  return normalizedCertificate;
}

export function createDatabaseConnectionOptions(
  environment: NodeJS.ProcessEnv = process.env
): ConnectionOptions {
  const isProduction = environment.NODE_ENV === 'production';
  const isCompiledMode = __filename.includes('dist');
  const ca = isProduction ? resolveDatabaseCaCertificate(environment.DATABASE_CA_CERT) : undefined;
  if (isProduction && environment.DATABASE_REQUIRE_TLS_CA === 'true' && !ca) {
    throw new Error('DATABASE_CA_CERT is required when DATABASE_REQUIRE_TLS_CA=true');
  }
  const options: any = {
    type: 'postgres',
    synchronize: !isProduction,
    logging: !isProduction,
    entities: isCompiledMode
      ? ['dist/entity/**/*.js']
      : ['src/entity/**/*.ts', 'dist/entity/**/*.js'],
    migrations: isCompiledMode
      ? ['dist/migration/**/*.js']
      : ['src/migration/**/*.ts', 'dist/migration/**/*.js'],
    subscribers: isCompiledMode
      ? ['dist/subscriber/**/*.js']
      : ['src/subscriber/**/*.ts', 'dist/subscriber/**/*.js']
  };

  if (environment.DATABASE_URL) {
    const url = new URL(environment.DATABASE_URL);
    let ssl: any = false;
    if (isProduction) {
      ssl = {
        rejectUnauthorized: true,
        ...(ca ? { ca } : {})
      };
    }
    Object.assign(options, {
      host: url.hostname,
      port: parseInt(url.port || '5432', 10),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
      ssl
    });
  } else {
    Object.assign(options, {
      host: environment.DB_HOST || 'localhost',
      port: parseInt(environment.DB_PORT || '5432', 10),
      username: environment.DB_USERNAME || 'workflex',
      password: environment.DB_PASSWORD || 'workflexpass',
      database: environment.DB_NAME || (isProduction ? 'workflex' : 'workflex_dev'),
      ssl: isProduction
        ? {
            rejectUnauthorized: true,
            ...(ca ? { ca } : {})
          }
        : false
    });
  }

  return options as ConnectionOptions;
}

export function createPostgresClientConfig(environment: NodeJS.ProcessEnv = process.env): any {
  const typeOrmOptions: any = createDatabaseConnectionOptions(environment);
  if (environment.DATABASE_URL) {
    return {
      connectionString: environment.DATABASE_URL,
      ssl: typeOrmOptions.ssl
    };
  }
  return {
    host: typeOrmOptions.host,
    port: typeOrmOptions.port,
    user: typeOrmOptions.username,
    password: typeOrmOptions.password,
    database: typeOrmOptions.database,
    ssl: typeOrmOptions.ssl
  };
}
