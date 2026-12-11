import { URL } from 'url';

const redactValues = (message: string, values: Array<string | undefined>): string =>
  values
    .filter((value): value is string => Boolean(value && value.length >= 3))
    .reduce((redacted, value) => redacted.split(value).join('[redacted]'), message);

export function getSafeStartupError(error: unknown): {
  name: string;
  code?: string;
  message: string;
} {
  const errorInfo = error instanceof Error
    ? error as Error & { code?: string }
    : { name: 'Error', message: String(error) };
  let message = errorInfo.message;
  const sensitiveValues = [
    process.env.DATABASE_URL,
    process.env.DB_HOST,
    process.env.DB_PORT,
    process.env.DB_USERNAME,
    process.env.DB_PASSWORD,
    process.env.DB_NAME
  ];

  if (process.env.DATABASE_URL) {
    try {
      const databaseUrl = new URL(process.env.DATABASE_URL);
      sensitiveValues.push(
        decodeURIComponent(databaseUrl.username),
        decodeURIComponent(databaseUrl.password),
        databaseUrl.hostname,
        databaseUrl.port,
        databaseUrl.pathname.slice(1)
      );
    } catch {
      // The full URL is redacted below even when it cannot be parsed.
    }
  }

  message = message.replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[redacted database URL]');
  message = message.replace(/(?:password|passwd|pwd)\s*[=:]\s*[^\s,;]+/gi, 'password=[redacted]');
  message = redactValues(message, sensitiveValues);

  return {
    name: errorInfo.name || 'Error',
    code: typeof errorInfo.code === 'string' ? errorInfo.code : undefined,
    message
  };
}

export function logStartupError(prefix: string, error: unknown): void {
  console.error(prefix, getSafeStartupError(error));
}
