import pino, { type Logger } from 'pino';

export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

export function createLogger(level: LogLevel = 'info'): Logger {
  return pino({
    level,
    base: {
      service: 'sappbite-api',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        '*.password',
        '*.passwordHash',
        '*.refreshToken',
        '*.refreshTokenHash',
        '*.token',
        '*.mongodbUri',
        '*.MONGODB_URI',
        '*.secret',
      ],
      censor: '[REDACTED]',
    },
  });
}
