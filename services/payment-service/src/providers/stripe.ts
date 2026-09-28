import Stripe from 'stripe';
import type { CheckoutInput, PaymentProvider, ProviderPayment, WebhookNotice } from './types.js';

/** Stripe Checkout (hosted, PCI SAQ-A). Card data never touches our servers. */
export class StripeProvider implements PaymentProvider {
  readonly name = 'stripe';
  private readonly stripe: Stripe;

  constructor(secretKey: string, private readonly webhookSecret: string) {
    this.stripe = new Stripe(secretKey);
  }

  async createCheckout(i: CheckoutInput) {
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        // English or French automatically, for Canadian customers.
        locale: 'auto',
        submit_type: 'pay',
        // Abandoned checkouts expire (Stripe minimum 30 min); the expiry webhook releases the registration.
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
        customer_email: i.customerEmail,
        client_reference_id: i.paymentId,
        metadata: { paymentId: i.paymentId },
        payment_intent_data: { metadata: { paymentId: i.paymentId } },
        line_items: [{ quantity: 1, price_data: { currency: i.currency.toLowerCase(), unit_amount: i.amountCents, product_data: { name: i.description } } }],
        success_url: `${i.successUrl}${i.successUrl.includes('?') ? '&' : '?'}session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: i.cancelUrl,
      },
      { idempotencyKey: `checkout_${i.paymentId}` },
    );
    return { providerRef: session.id, checkoutUrl: session.url! };
  }

  async retrieve(ref: string): Promise<ProviderPayment> {
    const s = await this.stripe.checkout.sessions.retrieve(ref);
    const status: ProviderPayment['status'] =
      s.payment_status === 'paid' ? 'succeeded' : s.status === 'expired' ? 'cancelled' : 'pending';
    return {
      status,
      amountCents: s.amount_total ?? 0,
      currency: (s.currency ?? 'cad').toUpperCase(),
      providerPaymentId: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id,
    };
  }

  async parseWebhook(raw: Buffer, headers: Record<string, string | string[] | undefined>): Promise<WebhookNotice | null> {
    const sig = headers['stripe-signature'];
    if (typeof sig !== 'string') throw new Error('Missing Stripe signature');
    const event = this.stripe.webhooks.constructEvent(raw, sig, this.webhookSecret);
    const handled = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired'];
    if (!handled.includes(event.type)) return null;
    const session = event.data.object as Stripe.Checkout.Session;
    return { eventId: event.id, type: event.type, providerRef: session.id };
  }

  async refund(i: { providerPaymentId?: string | null; amountCents: number; reason: string }) {
    if (!i.providerPaymentId) throw new Error('Missing payment intent for refund');
    const r = await this.stripe.refunds.create({ payment_intent: i.providerPaymentId, amount: i.amountCents, metadata: { reason: i.reason } });
    return { refundRef: r.id, status: r.status === 'succeeded' ? ('succeeded' as const) : r.status === 'failed' ? ('failed' as const) : ('pending' as const) };
  }
}
