import { randomUUID } from 'node:crypto';
import type { Redis } from '@ccs/shared';
import type { CheckoutInput, PaymentProvider, ProviderPayment, WebhookNotice } from './types.js';

/**
 * Development-only provider that behaves like a hosted checkout: sessions live
 * in Redis and are completed from the in-app test checkout page, which then
 * triggers the same verification path a real webhook would. Disabled in production.
 */
export class MockProvider implements PaymentProvider {
  readonly name = 'mock';
  constructor(private readonly redis: Redis, private readonly webUrl: string) {}

  private key(ref: string) { return `mockpay:${ref}`; }

  async createCheckout(i: CheckoutInput) {
    const ref = `mock_cs_${randomUUID().replace(/-/g, '')}`;
    await this.redis.set(this.key(ref), JSON.stringify({ ...i, status: 'pending' }), 'EX', 24 * 3600);
    return { providerRef: ref, checkoutUrl: `${this.webUrl}/checkout/test?session=${ref}` };
  }

  async session(ref: string) {
    const raw = await this.redis.get(this.key(ref));
    return raw ? (JSON.parse(raw) as CheckoutInput & { status: string; paymentIntent?: string }) : null;
  }

  async complete(ref: string, outcome: 'succeeded' | 'failed') {
    const s = await this.session(ref);
    if (!s) return null;
    s.status = outcome;
    s.paymentIntent = `mock_pi_${randomUUID().slice(0, 8)}`;
    await this.redis.set(this.key(ref), JSON.stringify(s), 'KEEPTTL');
    return s;
  }

  async retrieve(ref: string): Promise<ProviderPayment> {
    const s = await this.session(ref);
    if (!s) return { status: 'cancelled', amountCents: 0, currency: 'CAD' };
    return {
      status: s.status as ProviderPayment['status'],
      amountCents: s.amountCents,
      currency: s.currency,
      providerPaymentId: s.paymentIntent,
      failureReason: s.status === 'failed' ? 'Card declined (test)' : undefined,
    };
  }

  async parseWebhook(raw: Buffer): Promise<WebhookNotice | null> {
    const b = JSON.parse(raw.toString('utf8'));
    return { eventId: b.eventId, type: b.type, providerRef: b.providerRef };
  }

  async refund(i: { amountCents: number }) {
    return { refundRef: `mock_re_${randomUUID().slice(0, 8)}_${i.amountCents}`, status: 'succeeded' as const };
  }
}
