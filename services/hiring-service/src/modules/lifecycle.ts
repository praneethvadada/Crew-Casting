import { addValidity, type DbClient, type EventBus, type RegistrationStatus } from '@ccs/shared';

/** Allowed status transitions. Anything else is a programming error. */
const TRANSITIONS: Record<RegistrationStatus, RegistrationStatus[]> = {
  draft: ['form_completed', 'cancelled'],
  form_completed: ['draft', 'payment_pending', 'cancelled'],
  payment_pending: ['form_completed', 'paid', 'cancelled'],
  paid: ['under_verification', 'active'],
  under_verification: ['active', 'cancelled', 'form_completed'],
  active: ['expiring_soon', 'expired', 'cancelled', 'under_verification'],
  expiring_soon: ['active', 'expired', 'cancelled'],
  expired: ['active', 'cancelled', 'form_completed'],
  cancelled: ['draft'],
};

export async function transition(
  db: DbClient,
  reg: { id: string; status: RegistrationStatus },
  to: RegistrationStatus,
  o: { actorId?: string | null; note?: string; meta?: Record<string, unknown>; extraSql?: string; extraParams?: unknown[] } = {},
) {
  if (reg.status !== to && !TRANSITIONS[reg.status].includes(to)) {
    throw new Error(`Illegal registration transition ${reg.status} → ${to}`);
  }
  const extra = o.extraSql ? `, ${o.extraSql}` : '';
  const row = (await db.query(
    `UPDATE registrations SET status = $2, updated_at = now()${extra} WHERE id = $1 RETURNING *`,
    [reg.id, to, ...(o.extraParams ?? [])],
  )).rows[0];
  if (reg.status !== to || o.note) {
    await db.query(
      `INSERT INTO registration_events (registration_id, from_status, to_status, actor_id, note, meta) VALUES ($1,$2,$3,$4,$5,$6)`,
      [reg.id, reg.status, to, o.actorId ?? null, o.note ?? null, o.meta ?? {}],
    );
  }
  return row;
}

/** Status shown to users: 'active' becomes 'expiring_soon' inside the warning window even before the job runs. */
export function effectiveStatus(r: { status: string; expires_at: Date | null }, expiringSoonDays = 30): string {
  if ((r.status === 'active' || r.status === 'expiring_soon') && r.expires_at) {
    const ms = new Date(r.expires_at).getTime() - Date.now();
    if (ms <= 0) return 'expired';
    if (ms <= expiringSoonDays * 86_400_000) return 'expiring_soon';
    return 'active';
  }
  return r.status;
}

/**
 * Applies a verified successful payment to a registration. Idempotent per
 * payment (registration_periods.payment_id is unique).
 */
export async function applyPayment(
  tx: DbClient,
  bus: EventBus,
  p: { paymentId: string; registrationId: string; amountCents: number; currency: string },
) {
  const reg = (await tx.query(
    `SELECT g.*, r.name AS role_name, r.requires_verification FROM registrations g JOIN roles r ON r.id = g.role_id WHERE g.id = $1 FOR UPDATE OF g`,
    [p.registrationId],
  )).rows[0];
  if (!reg) throw new Error(`Registration ${p.registrationId} not found for payment ${p.paymentId}`);
  const already = await tx.query('SELECT 1 FROM registration_periods WHERE payment_id = $1', [p.paymentId]);
  if (already.rowCount) return;

  const now = new Date();
  const isRenewal = ['active', 'expiring_soon', 'expired'].includes(reg.status) || reg.pending_is_renewal;
  // Renewals extend from the current expiry if still valid, so no paid time is lost.
  const start = isRenewal && reg.expires_at && new Date(reg.expires_at) > now ? new Date(reg.expires_at) : now;
  const end = addValidity(start, reg.validity_value, reg.validity_unit);

  await tx.query(
    `INSERT INTO registration_periods (registration_id, payment_id, starts_at, ends_at, amount_cents, currency, is_renewal) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [reg.id, p.paymentId, start, end, p.amountCents, p.currency, isRenewal],
  );

  if (isRenewal && ['active', 'expiring_soon', 'expired'].includes(reg.status)) {
    await transition(tx, reg, 'active', {
      note: 'Registration renewed', meta: { paymentId: p.paymentId },
      extraSql: 'expires_at = $3, paid_at = now(), pending_is_renewal = false, current_payment_id = $4, activated_at = COALESCE(activated_at, now())',
      extraParams: [end, p.paymentId],
    });
    await bus.publish('RoleActivated', { registrationId: reg.id, userId: reg.user_id, roleId: reg.role_id, roleName: reg.role_name, expiresAt: end.toISOString() });
    return;
  }

  const paid = await transition(tx, reg, 'paid', {
    meta: { paymentId: p.paymentId },
    extraSql: 'paid_at = now(), current_payment_id = $3, pending_is_renewal = false',
    extraParams: [p.paymentId],
  });
  if (reg.requires_verification) {
    // Validity starts when the registration is activated after verification.
    await transition(tx, paid, 'under_verification', { note: 'Awaiting profile verification' });
    await tx.query('DELETE FROM registration_periods WHERE payment_id = $1', [p.paymentId]);
    await tx.query(
      `INSERT INTO registration_periods (registration_id, payment_id, starts_at, ends_at, amount_cents, currency, is_renewal) VALUES ($1,$2,$3,$3,$4,$5,false)`,
      [reg.id, p.paymentId, now, p.amountCents, p.currency],
    );
    await bus.publish('RegistrationVerificationRequired', { registrationId: reg.id, userId: reg.user_id, roleName: reg.role_name });
    return;
  }
  await activate(tx, bus, { ...paid, role_name: reg.role_name }, start, end, null);
}

export async function activate(tx: DbClient, bus: EventBus, reg: any, start: Date, end: Date, actorId: string | null, note?: string) {
  await transition(tx, reg, 'active', {
    actorId, note,
    extraSql: 'started_at = COALESCE(started_at, $3), activated_at = now(), expires_at = $4',
    extraParams: [start, end],
  });
  await bus.publish('RoleActivated', { registrationId: reg.id, userId: reg.user_id, roleId: reg.role_id, roleName: reg.role_name, expiresAt: end.toISOString() });
}
