import { withTx, type Db, type DbClient, type EventBus, type Logger } from '@ccs/shared';
import type { PaymentProvider } from './providers/index.js';

export async function logEvent(db: DbClient, paymentId: string, type: string, data: Record<string, unknown> = {}) {
  await db.query('INSERT INTO payment_events (payment_id, type, data) VALUES ($1,$2,$3)', [paymentId, type, data]);
}

/**
 * Reconciles a payment with the provider's authoritative state. This is the
 * ONLY path that marks a payment succeeded — webhooks, redirects and the
 * reconciliation job all funnel through here, and it is idempotent.
 */
export async function settle(db: Db, bus: EventBus, provider: PaymentProvider, log: Logger, paymentId: string, source: string) {
  const current = (await db.query('SELECT * FROM payments WHERE id = $1', [paymentId])).rows[0];
  if (!current || !current.provider_ref || !['created', 'pending'].includes(current.status)) return current;

  const remote = await provider.retrieve(current.provider_ref);
  if (remote.status === 'pending') return current;

  return withTx(db, async (tx) => {
    const p = (await tx.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId])).rows[0];
    if (!['created', 'pending'].includes(p.status)) return p; // settled concurrently

    if (remote.status === 'succeeded') {
      if (remote.amountCents !== p.total_cents || remote.currency.toUpperCase() !== p.currency.toUpperCase()) {
        await logEvent(tx, p.id, 'amount_mismatch', { expected: [p.total_cents, p.currency], received: [remote.amountCents, remote.currency], source });
        log.error({ paymentId: p.id }, 'payment amount mismatch — not settling');
        return p;
      }
      const seq = (await tx.query(`SELECT nextval('receipt_seq') AS n`)).rows[0].n;
      const receipt = `CCS-${new Date().getUTCFullYear()}-${String(seq).padStart(6, '0')}`;
      const u = (await tx.query(
        `UPDATE payments SET status = 'succeeded', provider_payment_id = $2, receipt_number = $3, succeeded_at = now(), updated_at = now() WHERE id = $1 RETURNING *`,
        [p.id, remote.providerPaymentId ?? null, receipt],
      )).rows[0];
      await logEvent(tx, p.id, 'succeeded', { source, providerPaymentId: remote.providerPaymentId });
      await bus.publish('PaymentSucceeded', {
        paymentId: u.id, registrationId: u.registration_id, userId: u.user_id, amountCents: u.total_cents,
        currency: u.currency, purpose: u.purpose, receiptNumber: receipt,
      });
      return u;
    }

    const status = remote.status === 'failed' ? 'failed' : 'cancelled';
    const u = (await tx.query(`UPDATE payments SET status = $2, failure_reason = $3, updated_at = now() WHERE id = $1 RETURNING *`, [p.id, status, remote.failureReason ?? null])).rows[0];
    await logEvent(tx, p.id, status, { source, reason: remote.failureReason });
    await bus.publish('PaymentFailed', { paymentId: u.id, registrationId: u.registration_id, userId: u.user_id, reason: remote.failureReason });
    return u;
  });
}

export function paymentDto(p: any) {
  return {
    id: p.id, userId: p.user_id, registrationId: p.registration_id, roleId: p.role_id, purpose: p.purpose, description: p.description,
    currency: p.currency, subtotalCents: p.subtotal_cents, discountCents: p.discount_cents, taxCents: p.tax_cents, totalCents: p.total_cents,
    refundedCents: p.refunded_cents, status: p.status, provider: p.provider, checkoutUrl: ['created', 'pending'].includes(p.status) ? p.checkout_url : null,
    receiptNumber: p.receipt_number, failureReason: p.failure_reason, createdAt: p.created_at, succeededAt: p.succeeded_at, metadata: p.metadata,
  };
}
