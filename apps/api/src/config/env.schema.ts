import { z } from 'zod';

const booleanFromEnv = z.union([z.boolean(), z.string()]).transform((val) => {
  if (typeof val === 'boolean') return val;
  return val.toLowerCase() === 'true';
});

const envRawSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (url) => url.startsWith('postgresql://') || url.startsWith('postgres://'),
      'DATABASE_URL must be a PostgreSQL connection string',
    ),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters long'),
  SESSION_COOKIE_NAME: z.string().min(1).default('jute_session'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(12),
  CORS_ORIGINS: z
    .string()
    .min(1, 'CORS_ORIGINS is required')
    .refine(
      (origins) => !origins.split(',').some((o) => o.trim() === '*'),
      'Wildcard (*) CORS origin is prohibited',
    ),
  OWNER_BOOTSTRAP_TOKEN: z
    .string()
    .optional()
    .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined))
    .refine(
      (val) => val === undefined || val.length >= 32,
      'OWNER_BOOTSTRAP_TOKEN must be at least 32 characters when provided',
    ),
  SWAGGER_ENABLED: booleanFromEnv.optional(),
  TRUST_PROXY: booleanFromEnv.default(false),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'staging' | 'production';
  API_PORT: number;
  DATABASE_URL: string;
  SESSION_SECRET: string;
  SESSION_COOKIE_NAME: string;
  SESSION_TTL_HOURS: number;
  CORS_ORIGINS: string;
  CORS_ORIGINS_LIST: string[];
  OWNER_BOOTSTRAP_TOKEN?: string;
  SWAGGER_ENABLED: boolean;
  TRUST_PROXY: boolean;
  LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
}

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const parsed = envRawSchema.parse(raw);
  const origins = parsed.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.length === 0) {
    throw new Error('CORS_ORIGINS must specify at least one allowed origin');
  }

  return {
    ...parsed,
    CORS_ORIGINS_LIST: origins,
    SWAGGER_ENABLED: parsed.SWAGGER_ENABLED ?? parsed.NODE_ENV === 'development',
  };
}
