import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, audit, badRequest, clientIp, notFound, pagination, parse, requireAdmin, requireAuth, withTx, type Db, type EventBus, type Logger } from '@ccs/shared';
import { config } from './config.js';
import { MockProvider, type PaymentProvider } from './providers/index.js';
import { logEvent, paymentDto, settle } from './payments.js';

export function registerRoutes(app: FastifyInstance, db: Db, bus: EventBus, provider: PaymentProvider, log: Logger) {
  const doSettle = (id: string, source: string) => settle(db, bus, provider, log, id, source);

  // ── Internal: create a payment for a registration (called by Hiring) ─────
  app.post('/internal/payments', async (req) => {
    const b = parse(z.object({
      userId: z.string().uuid(), registrationId: z.string().uuid().nullable(), roleId: z.string().uuid().nullable(),
      purpose: z.string().min(1), description: z.string().min(1).max(300), currency: z.string().length(3),
      subtotalCents: z.number().int().min(0), discountCents: z.number().int().min(0), taxCents: z.number().int().min(0), totalCents: z.number().int().min(1),
      customerEmail: z.string().email().optional(), successUrl: z.string().url(), cancelUrl: z.string().url(),
    }), req.body);
    if (b.subtotalCents - b.discountCents + b.taxCents !== b.totalCents) throw badRequest('Amounts do not add up');

    // Reuse an open checkout for the same registration and amount (idempotent retries / double clicks).
    const open = (await db.query(
      `SELECT * FROM payments WHERE registration_id = $1 AND status IN ('created','pending') AND total_cents = $2 AND currency = $3 AND purpose = $4 AND created_at > now() - interval '1 hour' ORDER BY created_at DESC LIMIT 1`,
      [b.registrationId, b.totalCents, b.currency, b.purpose],
    )).rows[0];
    if (open?.checkout_url) return { payment: paymentDto(open) };

    const p = await withTx(db, async (tx) => {
      if (b.registrationId) {
        await tx.query(`UPDATE payments SET status = 'cancelled', updated_at = now() WHERE registration_id = $1 AND status IN ('created','pending')`, [b.registrationId]);
      }
      return (await tx.query(
        `INSERT INTO payments (user_id, registration_id, role_id, purpose, description, currency, subtotal_cents, discount_cents, tax_cents, total_cents, provider, customer_email, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [b.userId, b.registrationId, b.roleId, b.purpose, b.description, b.currency.toUpperCase(), b.subtotalCents, b.discountCents, b.taxCents, b.totalCents, provider.name, b.customerEmail ?? null, { requestId: req.id }],
      )).rows[0];
    });
    try {
      const checkout = await provider.createCheckout({
        paymentId: p.id, amountCents: p.total_cents, currency: p.currency, description: p.description,
        customerEmail: b.customerEmail, successUrl: `${b.successUrl}?payment=${p.id}`, cancelUrl: b.cancelUrl,
      });
      const u = (await db.query(`UPDATE payments SET status = 'pending', provider_ref = $2, checkout_url = $3, updated_at = now() WHERE id = $1 RETURNING *`, [p.id, checkout.providerRef, checkout.checkoutUrl])).rows[0];
      await logEvent(db, p.id, 'checkout_created', { providerRef: checkout.providerRef });
      await bus.publish('PaymentCreated', { paymentId: p.id, registrationId: p.registration_id, userId: p.user_id });
      return { payment: paymentDto(u) };
    } catch (err) {
      await db.query(`UPDATE payments SET status = 'failed', failure_reason = $2, updated_at = now() WHERE id = $1`, [p.id, 'Could not start checkout']);
      await logEvent(db, p.id, 'checkout_error', { message: (err as Error).message });
      throw new AppError('UPSTREAM_UNAVAILABLE', 'The payment provider is unavailable. Please try again shortly.');
    }
  });

  // ── Provider webhooks (raw body for signature verification) ─────────────
  app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    scope.post('/webhooks/:provider', async (req, reply) => {
      const { provider: name } = req.params as { provider: string };
      if (name !== provider.name) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Unknown provider' } });
      let notice;
      try {
        notice = await provider.parseWebhook(req.body as Buffer, req.headers);
      } catch (err) {
        log.warn({ err }, 'webhook signature verification failed');
        return reply.status(400).send({ error: { code: 'BAD_REQUEST', message: 'Invalid signature' } });
      }
      if (!notice) return { received: true };
      const fresh = await db.query('INSERT INTO webhook_events (provider, event_id, type) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [name, notice.eventId, notice.type]);
      if (!fresh.rowCount) return { received: true, duplicate: true };
      const p = (await db.query('SELECT id FROM payments WHERE provider = $1 AND provider_ref = $2', [name, notice.providerRef])).rows[0];
      try {
        if (p) await doSettle(p.id, `webhook:${notice.type}`);
        await db.query('UPDATE webhook_events SET processed_at = now() WHERE provider = $1 AND event_id = $2', [name, notice.eventId]);
      } catch (err) {
        // Let the provider retry: forget the event so the retry is processed.
        await db.query('DELETE FROM webhook_events WHERE provider = $1 AND event_id = $2', [name, notice.eventId]);
        throw err;
      }
      return { received: true };
    });
  });

  // ── Development test checkout (mock provider only) ───────────────────────
  if (provider instanceof MockProvider && config.APP_ENV !== 'production') {
    app.get('/mock/sessions/:ref', async (req) => {
      const auth = requireAuth(req);
      const { ref } = req.params as { ref: string };
      const p = (await db.query('SELECT * FROM payments WHERE provider_ref = $1 AND user_id = $2', [ref, auth.userId])).rows[0];
      const s = await provider.session(ref);
      if (!p || !s) throw notFound('Checkout session');
      return { payment: paymentDto(p), session: { status: s.status, successUrl: s.successUrl, cancelUrl: s.cancelUrl } };
    });

    app.post('/mock/sessions/:ref/complete', async (req) => {
      const auth = requireAuth(req);
      const { ref } = req.params as { ref: string };
      const { outcome } = parse(z.object({ outcome: z.enum(['succeeded', 'failed']) }), req.body);
      const p = (await db.query('SELECT * FROM payments WHERE provider_ref = $1 AND user_id = $2', [ref, auth.userId])).rows[0];
      if (!p) throw notFound('Checkout session');
      await provider.complete(ref, outcome);
      // Simulates the provider calling our webhook endpoint.
      const eventId = `mock_evt_${p.id}_${outcome}`;
      const fresh = await db.query('INSERT INTO webhook_events (provider, event_id, type) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', ['mock', eventId, `checkout.${outcome}`]);
      if (fresh.rowCount) await doSettle(p.id, 'webhook:mock');
      const s = await provider.session(ref);
      return { redirectUrl: outcome === 'succeeded' ? `${s!.successUrl}` : s!.cancelUrl };
    });
  }

  // ── Talent ────────────────────────────────────────────────────────────────
  app.get('/me/payments', async (req) => {
    const auth = requireAuth(req);
    const rows = (await db.query(`SELECT * FROM payments WHERE user_id = $1 AND status <> 'created' ORDER BY created_at DESC`, [auth.userId])).rows;
    return { items: rows.map(paymentDto) };
  });

  /** Status polling after redirect. Also opportunistically reconciles with the provider. */
  app.get('/me/payments/:id', async (req) => {
    const auth = requireAuth(req);
    const { id } = req.params as { id: string };
    let p = (await db.query('SELECT * FROM payments WHERE id = $1 AND user_id = $2', [id, auth.userId])).rows[0];
    if (!p) throw notFound('Payment');
    if (p.status === 'pending') p = (await doSettle(p.id, 'poll')) ?? p;
    return { payment: paymentDto(p) };
  });

  app.get('/me/payments/:id/receipt', async (req) => {
    const auth = requireAuth(req);
    const p = (await db.query(`SELECT * FROM payments WHERE id = $1 AND user_id = $2 AND receipt_number IS NOT NULL`, [(req.params as any).id, auth.userId])).rows[0];
    if (!p) throw notFound('Receipt');
    return {
      receipt: {
        number: p.receipt_number, issuedAt: p.succeeded_at, description: p.description, currency: p.currency,
        subtotalCents: p.subtotal_cents, discountCents: p.discount_cents, taxCents: p.tax_cents, totalCents: p.total_cents,
        refundedCents: p.refunded_cents, customerEmail: p.customer_email, status: p.status,
        issuer: { name: 'Canada Casting Studio Inc.', country: 'Canada' },
      },
    };
  });

  // ── Admin ─────────────────────────────────────────────────────────────────
  app.get('/admin/payments', async (req) => {
    requireAdmin(req);
    const q = req.query as Record<string, string>;
    const { page, pageSize, offset } = pagination(q);
    const where: string[] = [`status <> 'created'`];
    const params: unknown[] = [];
    if (q.status) { params.push(q.status); where.push(`status = $${params.length}`); }
    if (q.userId) { params.push(q.userId); where.push(`user_id = $${params.length}`); }
    if (q.roleId) { params.push(q.roleId); where.push(`role_id = $${params.length}`); }
    if (q.q) { params.push(`%${q.q}%`); where.push(`(receipt_number ILIKE $${params.length} OR customer_email ILIKE $${params.length} OR provider_ref ILIKE $${params.length} OR provider_payment_id ILIKE $${params.length} OR id::text ILIKE $${params.length})`); }
    const w = `WHERE ${where.join(' AND ')}`;
    const total = (await db.query(`SELECT count(*)::int AS n FROM payments ${w}`, params)).rows[0].n;
    params.push(pageSize, offset);
    const rows = (await db.query(`SELECT * FROM payments ${w} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params)).rows;
    return { items: rows.map((p) => ({ ...paymentDto(p), providerRef: p.provider_ref, providerPaymentId: p.provider_payment_id, customerEmail: p.customer_email })), total, page, pageSize };
  });

  app.get('/admin/audit', async (req) => {
    requireAdmin(req);
    const rows = (await db.query('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200')).rows;
    return { items: rows };
  });

  app.get('/admin/payments/stats', async (req) => {
    requireAdmin(req);
    const [totals, byStatus, byRole, series] = await Promise.all([
      db.query(`SELECT currency, sum(total_cents - refunded_cents)::bigint AS net, sum(refunded_cents)::bigint AS refunded, sum(tax_cents)::bigint AS tax, count(*)::int AS n
                FROM payments WHERE status IN ('succeeded','partially_refunded','refunded') GROUP BY currency`),
      db.query(`SELECT status, count(*)::int AS n, coalesce(sum(total_cents),0)::bigint AS amount FROM payments WHERE status <> 'created' GROUP BY status`),
      db.query(`SELECT role_id, sum(total_cents - refunded_cents)::bigint AS net, count(*)::int AS n FROM payments WHERE status IN ('succeeded','partially_refunded') GROUP BY role_id`),
      db.query(`SELECT to_char(d, 'YYYY-MM-DD') AS day, coalesce((SELECT sum(total_cents)::bigint FROM payments WHERE status IN ('succeeded','partially_refunded','refunded') AND succeeded_at::date = d::date), 0) AS revenue
                FROM generate_series(now()::date - 29, now()::date, interval '1 day') d ORDER BY d`),
    ]);
    return { totals: totals.rows, byStatus: byStatus.rows, byRole: byRole.rows, series: series.rows };
  });

  app.get('/admin/payments/:id', async (req) => {
    const admin = requireAdmin(req);
    const p = (await db.query('SELECT * FROM payments WHERE id = $1', [(req.params as any).id])).rows[0];
    if (!p) throw notFound('Payment');
    const events = (await db.query('SELECT type, data, created_at FROM payment_events WHERE payment_id = $1 ORDER BY id', [p.id])).rows;
    const refunds = (await db.query('SELECT * FROM refunds WHERE payment_id = $1 ORDER BY created_at', [p.id])).rows;
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.payment_viewed', entityType: 'payment', entityId: p.id, subjectUserId: p.user_id, ip: clientIp(req), requestId: req.id });
    return { payment: { ...paymentDto(p), providerRef: p.provider_ref, providerPaymentId: p.provider_payment_id, customerEmail: p.customer_email }, events, refunds };
  });

  app.post('/admin/payments/:id/reconcile', async (req) => {
    requireAdmin(req);
    const p = await doSettle((req.params as any).id, 'admin_reconcile');
    if (!p) throw notFound('Payment');
    return { payment: paymentDto(p) };
  });

  app.post('/admin/payments/:id/refund', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ amountCents: z.number().int().positive().optional(), reason: z.string().trim().min(3).max(500) }), req.body);
    const result = await withTx(db, async (tx) => {
      const p = (await tx.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [(req.params as any).id])).rows[0];
      if (!p) throw notFound('Payment');
      if (!['succeeded', 'partially_refunded'].includes(p.status)) throw badRequest('Only successful payments can be refunded');
      const remaining = p.total_cents - p.refunded_cents;
      const amount = b.amountCents ?? remaining;
      if (amount > remaining) throw badRequest(`At most ${(remaining / 100).toFixed(2)} ${p.currency} can be refunded`);
      const r = await provider.refund({ providerRef: p.provider_ref, providerPaymentId: p.provider_payment_id, amountCents: amount, reason: b.reason });
      if (r.status === 'failed') throw new AppError('UPSTREAM_UNAVAILABLE', 'The provider rejected the refund');
      await tx.query('INSERT INTO refunds (payment_id, amount_cents, reason, status, provider_ref, created_by) VALUES ($1,$2,$3,$4,$5,$6)', [p.id, amount, b.reason, r.status, r.refundRef, admin.userId]);
      const refunded = p.refunded_cents + amount;
      const full = refunded >= p.total_cents;
      const u = (await tx.query(`UPDATE payments SET refunded_cents = $2, status = $3, updated_at = now() WHERE id = $1 RETURNING *`, [p.id, refunded, full ? 'refunded' : 'partially_refunded'])).rows[0];
      await logEvent(tx, p.id, 'refund', { amount, reason: b.reason, by: admin.userId, refundRef: r.refundRef });
      await audit(tx, { actorId: admin.userId, actorRole: admin.role, action: 'admin.payment_refunded', entityType: 'payment', entityId: p.id, subjectUserId: p.user_id, ip: clientIp(req), requestId: req.id, meta: { amount, reason: b.reason } });
      await bus.publish('PaymentRefunded', { paymentId: p.id, registrationId: p.registration_id, userId: p.user_id, amountCents: amount, full });
      return u;
    });
    return { payment: paymentDto(result) };
  });
}
