import { readFileSync } from 'fs';
import { isIP } from 'net';
import { resolve } from 'path';
import { X509Certificate } from 'crypto';
import { checkServerIdentity, TlsOptions } from 'tls';
import { ConnectionOptions } from 'typeorm';

type TypeOrmPostgresOptions = Extract<ConnectionOptions, { type: 'postgres' }>;
type VerifiedTlsOptions = TlsOptions & {
  checkServerIdentity: typeof checkServerIdentity;
};
type TypeOrmPostgresOverrides = Omit<
  TypeOrmPostgresOptions,
  'type' | 'host' | 'port' | 'username' | 'password' | 'database' | 'url' | 'ssl'
>;

interface DatabaseAddress {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

function parseDatabaseUrl(value: string): DatabaseAddress {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL is invalid');
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL must use the postgres or postgresql scheme');
  }
  if (!url.hostname || !url.username || !url.password || !url.pathname || url.pathname === '/') {
    throw new Error('DATABASE_URL must include a host, database, username, and password');
  }
  if (url.hash) {
    throw new Error('DATABASE_URL fragments are not supported');
  }
  if (url.search) {
    const parameterNames = [...new Set(url.searchParams.keys())].join(', ');
    throw new Error(
      `DATABASE_URL query parameters are unsupported (${parameterNames}); ` +
      'configure TLS and connection behavior through documented environment variables'
    );
  }

  let username: string;
  let password: string;
  let database: string;
  try {
    username = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
    database = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new Error('DATABASE_URL contains invalid percent-encoding');
  }
  if (!username || !password || !database) {
    throw new Error('DATABASE_URL must include a host, database, username, and password');
  }

  return {
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port: url.port ? Number(url.port) : 5432,
    username,
    password,
    database
  };
}

function parseDatabaseAddress(env: NodeJS.ProcessEnv): DatabaseAddress {
  const urlValue = env.DATABASE_URL?.trim();
  const discreteValues = [
    env.DB_HOST,
    env.DB_PORT,
    env.DB_USERNAME,
    env.DB_PASSWORD,
    env.DB_NAME
  ];

  if (urlValue && discreteValues.some(value => value !== undefined && value !== '')) {
    throw new Error('Use DATABASE_URL or DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD/DB_NAME, not both');
  }
  if (urlValue) {
    return parseDatabaseUrl(urlValue);
  }

  const isProduction = env.NODE_ENV === 'production';
  const requiredNames = ['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD', 'DB_NAME'] as const;
  if (isProduction) {
    const missing = requiredNames.filter(name => !env[name]);
    if (missing.length) {
      throw new Error(`Production PostgreSQL configuration is missing ${missing.join(', ')}`);
    }
  }

  const host = env.DB_HOST || (isProduction ? '' : 'localhost');
  const portText = env.DB_PORT || '5432';
  const port = Number(portText);
  const username = env.DB_USERNAME || (isProduction ? '' : 'workflex');
  const password = env.DB_PASSWORD || (isProduction ? '' : 'workflexpass');
  const database = env.DB_NAME || (isProduction ? '' : 'workflex_dev');
  if (!host || !username || !password || !database || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PostgreSQL connection settings are incomplete or invalid');
  }

  return { host, port, username, password, database };
}

function loadTrustedCa(env: NodeJS.ProcessEnv): string[] {
  const caPath = env.DATABASE_SSL_CA_PATH?.trim();
  const caPem = env.DATABASE_SSL_CA_PEM?.trim();
  if (caPath && caPem) {
    throw new Error('Configure only one of DATABASE_SSL_CA_PATH or DATABASE_SSL_CA_PEM');
  }
  if (!caPath && !caPem) {
    throw new Error('Verified PostgreSQL TLS requires DATABASE_SSL_CA_PATH or DATABASE_SSL_CA_PEM');
  }

  let contents: string;
  if (caPath) {
    try {
      contents = readFileSync(resolve(caPath), 'utf8');
    } catch {
      throw new Error('Unable to read the configured PostgreSQL CA certificate');
    }
  } else if (caPem) {
    contents = caPem;
  } else {
    throw new Error('Verified PostgreSQL TLS requires DATABASE_SSL_CA_PATH or DATABASE_SSL_CA_PEM');
  }

  const certificates = contents.match(
    /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g
  );
  const remaining = contents.replace(
    /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g,
    ''
  ).trim();
  if (!certificates?.length || remaining) {
    throw new Error('PostgreSQL CA configuration must contain one or more PEM certificates only');
  }

  try {
    for (const certificate of certificates) {
      if (!new X509Certificate(certificate).ca) {
        throw new Error('Configured certificate is not a CA');
      }
    }
  } catch {
    throw new Error('PostgreSQL CA configuration contains an invalid or non-CA certificate');
  }
  return certificates;
}

function getTlsOptions(env: NodeJS.ProcessEnv, host: string): false | VerifiedTlsOptions {
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    throw new Error('NODE_TLS_REJECT_UNAUTHORIZED=0 is forbidden for PostgreSQL connections');
  }
  const conflictingPgTlsVariables = [
    'PGSSLMODE',
    'PGSSLROOTCERT',
    'PGSSLCERT',
    'PGSSLKEY',
    'PGSSLCRL'
  ].filter(name => env[name]);
  if (conflictingPgTlsVariables.length) {
    throw new Error(
      `Use DATABASE_SSL_MODE and DATABASE_SSL_CA_PATH instead of ${conflictingPgTlsVariables.join(', ')}`
    );
  }

  const isProduction = env.NODE_ENV === 'production';
  const configuredMode = env.DATABASE_SSL_MODE?.trim().toLowerCase();
  const mode = configuredMode || (isProduction ? '' : 'disable');
  if (mode !== 'verify-full' && mode !== 'disable') {
    throw new Error('DATABASE_SSL_MODE must be verify-full (production) or disable (non-production only)');
  }
  if (isProduction && mode !== 'verify-full') {
    throw new Error('Production PostgreSQL connections require DATABASE_SSL_MODE=verify-full');
  }
  if (mode === 'disable') {
    if (env.DATABASE_SSL_CA_PATH || env.DATABASE_SSL_CA_PEM) {
      throw new Error('A PostgreSQL CA is configured while DATABASE_SSL_MODE=disable');
    }
    return false;
  }

  return {
    ca: loadTrustedCa(env),
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
    ...(isIP(host) ? {} : { servername: host }),
    checkServerIdentity: (_serverName, certificate) => checkServerIdentity(host, certificate)
  };
}

export function getPostgresConnectionConfig(env: NodeJS.ProcessEnv = process.env) {
  const address = parseDatabaseAddress(env);
  return {
    type: 'postgres' as const,
    ...address,
    ssl: getTlsOptions(env, address.host)
  };
}

export function getTypeOrmPostgresOptions(
  overrides: TypeOrmPostgresOverrides,
  env: NodeJS.ProcessEnv = process.env
): TypeOrmPostgresOptions {
  return {
    ...overrides,
    ...getPostgresConnectionConfig(env)
  };
}

export function getNodePostgresOptions(env: NodeJS.ProcessEnv = process.env) {
  const { host, port, username, password, database, ssl } = getPostgresConnectionConfig(env);
  return { host, port, user: username, password, database, ssl };
}
