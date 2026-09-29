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
    /**
     * Secure flag on the refresh cookie. `auto` = on in staging and production.
     * `false` exists only for a plain-HTTP staging preview (infra/preview); refused in production.
     */
    COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),
  }),
);

export const isProd = config.APP_ENV === 'production';
if (isProd && config.COOKIE_SECURE === 'false') {
  // eslint-disable-next-line no-console
  console.error('COOKIE_SECURE=false is not allowed in production');
  process.exit(1);
}
export const cookieSecure = config.COOKIE_SECURE === 'auto' ? isProd || config.APP_ENV === 'staging' : config.COOKIE_SECURE === 'true';
