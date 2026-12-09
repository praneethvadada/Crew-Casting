import { baseEnvSchema, loadConfig, serviceUrlSchema } from '@ccs/shared';
import { z } from 'zod';

export const config = loadConfig(
  baseEnvSchema.merge(serviceUrlSchema).extend({
    PORT: z.coerce.number().default(4000),
    JWT_PUBLIC_KEY_B64: z.string().min(1),
    JWT_ISSUER: z.string().default('https://api.canadacastingstudio.com'),
    JWT_AUDIENCE: z.string().default('ccs-platform'),
    CORS_ORIGINS: z.string().default('http://localhost:5173').transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
    /** Optional: visitors must enter this before the site opens. Empty = open. */
    SITE_PASSCODE: z.string().default(''),
    RATE_LIMIT_PER_MINUTE: z.coerce.number().default(300),
  }),
);
