import { pino, type Logger } from 'pino';

export function createLogger(service: string, level = process.env.LOG_LEVEL ?? 'info'): Logger {
  return pino({
    level,
    base: { service, env: process.env.APP_ENV ?? 'development' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-internal-key"]',
        '*.password',
        '*.passwordHash',
        '*.token',
        '*.refreshToken',
        '*.code',
      ],
      censor: '[redacted]',
    },
  });
}

export type { Logger };
