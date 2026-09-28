import { baseEnvSchema, loadConfig, serviceUrlSchema } from '@ccs/shared';
import { z } from 'zod';

export const config = loadConfig(
  baseEnvSchema.merge(serviceUrlSchema).extend({
    PORT: z.coerce.number().default(4001),
    DATABASE_URL: z.string().url(),
    JWT_PRIVATE_KEY_B64: z.string().min(1),
    JWT_PUBLIC_KEY_B64: z.string().min(1),
    JWT_ISSUER: z.string().default('https://api.canadacastingstudio.com'),
    JWT_AUDIENCE: z.string().default('ccs-platform'),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
    SEED_ADMIN_EMAIL: z.string().email().optional(),
    SEED_ADMIN_PASSWORD: z.string().optional(),
  }),
);

export const isProd = config.APP_ENV === 'production';
