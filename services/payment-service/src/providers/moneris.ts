import type { CheckoutInput, PaymentProvider, ProviderPayment, WebhookNotice } from './types.js';

/**
 * Moneris Checkout (MCO) adapter — placeholder with the same contract as
 * StripeProvider. Implement preload → hosted checkout → receipt verification
 * against Moneris' Gateway API when the business selects Moneris.
 */
export class MonerisProvider implements PaymentProvider {
  readonly name = 'moneris';
  constructor(private readonly storeId: string, private readonly apiToken: string) {}

  private notReady(): never {
    throw new Error('Moneris integration is not yet enabled. Set PAYMENT_PROVIDER=stripe or mock.');
  }
  async createCheckout(_i: CheckoutInput): Promise<{ providerRef: string; checkoutUrl: string }> { return this.notReady(); }
  async retrieve(_ref: string): Promise<ProviderPayment> { return this.notReady(); }
  async parseWebhook(): Promise<WebhookNotice | null> { return this.notReady(); }
  async refund(): Promise<{ refundRef: string; status: 'succeeded' | 'pending' | 'failed' }> { return this.notReady(); }
}
