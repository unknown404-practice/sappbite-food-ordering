import pino, { type DestinationStream, type Logger } from 'pino';

export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

export function createLogger(level: LogLevel = 'info', destination?: DestinationStream): Logger {
  const options: pino.LoggerOptions = {
    level,
    base: {
      service: 'sappbite-api',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        "req.headers['x-forwarded-for']",
        'password',
        'passwordHash',
        'accessToken',
        'refreshToken',
        'refreshTokenHash',
        'token',
        'email',
        'phone',
        'deliveryAddress',
        'mongodbUri',
        'MONGODB_URI',
        'JWT_ACCESS_SECRET',
        'REFRESH_TOKEN_SECRET',
        'SEED_ADMIN_PASSWORD',
        'seedAdminPassword',
        'secret',
        '*.password',
        '*.passwordHash',
        '*.accessToken',
        '*.refreshToken',
        '*.refreshTokenHash',
        '*.token',
        '*.email',
        '*.phone',
        '*.deliveryAddress',
        '*.mongodbUri',
        '*.MONGODB_URI',
        '*.secret',
        '*.*.password',
        '*.*.passwordHash',
        '*.*.accessToken',
        '*.*.refreshToken',
        '*.*.refreshTokenHash',
        '*.*.token',
        '*.*.email',
        '*.*.phone',
        '*.*.deliveryAddress',
        '*.*.mongodbUri',
        '*.*.MONGODB_URI',
        '*.*.secret',
      ],
      censor: '[REDACTED]',
    },
  };

  return destination ? pino(options, destination) : pino(options);
}
