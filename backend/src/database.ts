import { ConnectionOptions } from 'typeorm';

export function createDatabaseConnectionOptions(
  environment: NodeJS.ProcessEnv = process.env
): ConnectionOptions {
  const isProduction = environment.NODE_ENV === 'production';
  const isCompiledMode = __filename.includes('dist');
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
    Object.assign(options, {
      host: url.hostname,
      port: parseInt(url.port || '5432', 10),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
      ssl: isProduction ? { rejectUnauthorized: false } : false
    });
  } else {
    Object.assign(options, {
      host: environment.DB_HOST || 'localhost',
      port: parseInt(environment.DB_PORT || '5432', 10),
      username: environment.DB_USERNAME || 'workflex',
      password: environment.DB_PASSWORD || 'workflexpass',
      database: environment.DB_NAME || (isProduction ? 'workflex' : 'workflex_dev')
    });
  }

  return options as ConnectionOptions;
}
