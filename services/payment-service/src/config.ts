import { baseEnvSchema, loadConfig } from '@ccs/shared';
import { z } from 'zod';

export const config = loadConfig(
  baseEnvSchema.extend({
    PORT: z.coerce.number().default(4004),
    DATABASE_URL: z.string().url(),
    // Stripe is the payment gateway. `mock` exists only for development and tests.
    PAYMENT_PROVIDER: z.enum(['mock', 'stripe']).default('mock'),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
  }),
);

if (config.APP_ENV === 'production' && config.PAYMENT_PROVIDER !== 'stripe') {
  // eslint-disable-next-line no-console
  console.error('Production payments must use Stripe (PAYMENT_PROVIDER=stripe).');
  process.exit(1);
}
if (config.PAYMENT_PROVIDER === 'stripe' && config.APP_ENV === 'production' && /^(sk|rk)_test_/.test(config.STRIPE_SECRET_KEY ?? '')) {
  // eslint-disable-next-line no-console
  console.error('A Stripe TEST key is configured in production. Use a live key (rk_live_… restricted key recommended, or sk_live_…).');
  process.exit(1);
}
