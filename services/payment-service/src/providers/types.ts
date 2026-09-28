/**
 * Provider abstraction. Nothing outside src/providers knows which payment
 * gateway is in use. Stripe is the payment gateway; the abstraction also keeps
 * a mock provider for development and tests, without touching the Hiring
 * Service or the frontend.
 */
export type ProviderStatus = 'pending' | 'succeeded' | 'failed' | 'cancelled';

export interface CheckoutInput {
  paymentId: string;
  amountCents: number;
  currency: string;
  description: string;
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
}

export interface ProviderPayment {
  status: ProviderStatus;
  amountCents: number;
  currency: string;
  providerPaymentId?: string;
  failureReason?: string;
}

export interface WebhookNotice {
  eventId: string;
  type: string;
  /** Reference we stored at checkout creation (e.g. Stripe Checkout Session id). */
  providerRef: string;
}

export interface PaymentProvider {
  readonly name: string;
  createCheckout(input: CheckoutInput): Promise<{ providerRef: string; checkoutUrl: string }>;
  /** Authoritative server-side status lookup — the only thing we trust. */
  retrieve(providerRef: string): Promise<ProviderPayment>;
  /** Verifies the webhook signature; returns null for events we don't handle. */
  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<WebhookNotice | null>;
  refund(input: { providerRef: string; providerPaymentId?: string | null; amountCents: number; reason: string }): Promise<{ refundRef: string; status: 'succeeded' | 'pending' | 'failed' }>;
}
