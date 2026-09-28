import { baseEnvSchema, loadConfig } from '@ccs/shared';
import { z } from 'zod';

export const config = loadConfig(
  baseEnvSchema.extend({
    PORT: z.coerce.number().default(4004),
    DATABASE_URL: z.string().url(),
    PAYMENT_PROVIDER: z.enum(['mock', 'stripe', 'moneris']).default('mock'),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    MONERIS_STORE_ID: z.string().optional(),
    MONERIS_API_TOKEN: z.string().optional(),
  }),
);

if (config.PAYMENT_PROVIDER === 'mock' && config.APP_ENV === 'production') {
  // eslint-disable-next-line no-console
  console.error('The mock payment provider cannot be used in production.');
  process.exit(1);
}
