import { withTx, type Db, type EventBus, type Logger } from '@ccs/shared';
import { applyPayment, transition } from './modules/lifecycle.js';

async function once(db: Db, id: string, fn: () => Promise<void>) {
  const r = await db.query('INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
  if (!r.rowCount) return;
  try { await fn(); } catch (err) { await db.query('DELETE FROM processed_events WHERE event_id = $1', [id]); throw err; }
}

/**
 * Payment outcomes arrive only from the Payment Service after it verified them
 * with the provider server-side. The hiring service never trusts a client
 * claim that a payment succeeded.
 */
export function startConsumers(db: Db, bus: EventBus, log: Logger) {
  bus.subscribe('hiring', {
    PaymentSucceeded: async (e, env) => once(db, env.id, async () => {
      if (!e.registrationId) return;
      await withTx(db, (tx) => applyPayment(tx, bus, { paymentId: e.paymentId, registrationId: e.registrationId!, amountCents: e.amountCents, currency: e.currency }));
      log.info({ registrationId: e.registrationId, paymentId: e.paymentId }, 'payment applied to registration');
    }),
    PaymentFailed: async (e, env) => once(db, env.id, async () => {
      if (!e.registrationId) return;
      const g = (await db.query('SELECT * FROM registrations WHERE id = $1', [e.registrationId])).rows[0];
      if (g?.status === 'payment_pending' && g.current_payment_id === e.paymentId) {
        await transition(db, g, 'form_completed', { note: `Payment not completed${e.reason ? `: ${e.reason}` : ''}` });
      }
    }),
    PaymentRefunded: async (e, env) => once(db, env.id, async () => {
      if (!e.registrationId || !e.full) return;
      const g = (await db.query('SELECT * FROM registrations WHERE id = $1', [e.registrationId])).rows[0];
      if (g && ['active', 'expiring_soon', 'under_verification', 'paid'].includes(g.status)) {
        // A full refund ends the paid term that payment bought.
        await withTx(db, async (tx) => {
          await tx.query('DELETE FROM registration_periods WHERE payment_id = $1', [e.paymentId]);
          const last = (await tx.query('SELECT max(ends_at) AS e FROM registration_periods WHERE registration_id = $1', [g.id])).rows[0].e;
          if (last && new Date(last) > new Date()) await tx.query('UPDATE registrations SET expires_at = $2 WHERE id = $1', [g.id, last]);
          else await transition(tx, g, 'cancelled', { note: 'Payment refunded' });
        });
      }
    }),
  });
}
