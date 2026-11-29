import type { Params } from 'nestjs-pino';
import type { RequestWithId } from '../middleware/request-id.middleware';

const SENSITIVE_KEYS = new Set([
  'password',
  'newpassword',
  'currentpassword',
  'passwordhash',
  'token',
  'resettoken',
  'bootstraptoken',
  'sessiontoken',
  'authorization',
  'cookie',
  'set-cookie',
  'secret',
  'otp',
  'pin',
  'accountnumber',
]);

export function redactSensitiveObject(value: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      result[key] = '[REDACTED]';
    } else if (Array.isArray(entry)) {
      result[key] = entry.map((item: unknown) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? redactSensitiveObject(item as Record<string, unknown>)
          : item,
      );
    } else if (entry && typeof entry === 'object') {
      result[key] = redactSensitiveObject(entry as Record<string, unknown>);
    } else {
      result[key] = entry;
    }
  }
  return result;
}

export const PINO_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-bootstrap-token"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.passwordHash',
  '*.token',
  '*.resetToken',
  '*.bootstrapToken',
  '*.secret',
  '*.otp',
  '*.pin',
  '*.accountNumber',
];

export function createLoggerConfig(level: string, nodeEnv: string): Params {
  return {
    pinoHttp: {
      level: nodeEnv === 'test' ? 'silent' : level,
      redact: {
        paths: PINO_REDACT_PATHS,
        censor: '[REDACTED]',
      },
      customProps: (req) => ({
        requestId: (req as RequestWithId).requestId,
      }),
      serializers: {
        req(req: { id?: unknown; method?: string; url?: string }) {
          return {
            id: req.id,
            method: req.method,
            url: req.url,
          };
        },
      },
    },
  };
}
