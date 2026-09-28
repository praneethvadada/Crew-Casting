import type { Redis } from '@ccs/shared';
import { config } from '../config.js';
import { MockProvider } from './mock.js';
import { MonerisProvider } from './moneris.js';
import { StripeProvider } from './stripe.js';
import type { PaymentProvider } from './types.js';

export function createProvider(redis: Redis): PaymentProvider {
  switch (config.PAYMENT_PROVIDER) {
    case 'stripe':
      if (!config.STRIPE_SECRET_KEY || !config.STRIPE_WEBHOOK_SECRET) throw new Error('STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are required');
      return new StripeProvider(config.STRIPE_SECRET_KEY, config.STRIPE_WEBHOOK_SECRET);
    case 'moneris':
      return new MonerisProvider(config.MONERIS_STORE_ID ?? '', config.MONERIS_API_TOKEN ?? '');
    default:
      return new MockProvider(redis, config.PUBLIC_WEB_URL);
  }
}

export { MockProvider } from './mock.js';
export type * from './types.js';
