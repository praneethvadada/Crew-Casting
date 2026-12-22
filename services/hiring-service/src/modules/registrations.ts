import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AppError, addValidity, audit, badRequest, clientIp, formatValidity, notFound, pagination, parse, quote, requireAdmin, requireAuth,
  withTx, type AuthContext, type Db, type EventBus, type ServiceClient,
} from '@ccs/shared';
import { completion, validateSubmission, type FormSnapshot, type MediaInfo } from '@ccs/shared/form-engine';
import { publishedSnapshot, versionSnapshot } from './forms-repo.js';
import { activate, effectiveStatus, transition } from './lifecycle.js';
import { isMonetized, isRolesEnabled } from './admin.js';
import { publicRoleDto, roleDto } from './roles.js';
import { config } from '../config.js';

export interface Clients { account: ServiceClient; payment: ServiceClient; media: ServiceClient }

const EDITABLE = ['draft', 'form_completed', 'payment_pending', 'active', 'expiring_soon', 'expired'];
const MEDIA_TYPES = new Set(['image', 'images', 'video', 'videos', 'pdf', 'pdfs', 'document', 'documents', 'media']);

/** The talent's own view of a registration: with monetization off, no amounts. */
function ownDto(g: any, role: any, monetized: boolean) {
  const dto = registrationDto(g, role);
  if (monetized) return dto;
  return { ...dto, totalCents: null, currency: null, role: role ? publicRoleDto(role, false) : dto.role };
}

export function registrationDto(g: any, role?: any) {
  return {
    id: g.id,
    userId: g.user_id,
    roleId: g.role_id,
    status: effectiveStatus(g, role?.expiring_soon_days ?? g.expiring_soon_days ?? 30),
    storedStatus: g.status,
    formVersionId: g.form_version_id,
    data: g.data,
    completion: g.completion,
    submittedAt: g.submitted_at,
    currency: g.currency,
    totalCents: g.total_cents,
    validityValue: g.validity_value,
    validityUnit: g.validity_unit,
    validityLabel: g.validity_value ? formatValidity(g.validity_value, g.validity_unit) : null,
    paidAt: g.paid_at,
    startedAt: g.started_at,
    activatedAt: g.activated_at,
    expiresAt: g.expires_at,
    currentPaymentId: g.current_payment_id,
    verificationNote: g.verification_note,
    createdAt: g.created_at,
    updatedAt: g.updated_at,
    role: role ? roleDto(role) : g.role_name ? { id: g.role_id, name: g.role_name, slug: g.role_slug, coverImageUrl: g.cover_image_url } : undefined,
  };
}

export function collectMedia(form: FormSnapshot, data: Record<string, unknown>): string[] {
  const ids: string[] = [];
  for (const s of form.steps) for (const sec of s.sections) for (const f of sec.fields) {
    const v = data[f.key];
    if (MEDIA_TYPES.has(f.type) && Array.isArray(v)) ids.push(...v.filter((x): x is string => typeof x === 'string'));
  }
  return ids;
}

export function registerRegistrationRoutes(app: FastifyInstance, db: Db, bus: EventBus, c: Clients) {
  async function mediaMap(ids: string[], ownerId: string): Promise<Map<string, MediaInfo>> {
    if (!ids.length) return new Map();
    const { assets } = await c.media.post<{ assets: (MediaInfo & { ownerUserId: string })[] }>('/internal/assets/lookup', { ids });
    return new Map(assets.filter((a) => a.ownerUserId === ownerId).map((a) => [a.id, a]));
  }

  async function loadOwn(auth: AuthContext, id: string, lock = false) {
    const g = (await db.query(`SELECT * FROM registrations WHERE id = $1 AND user_id = $2 ${lock ? 'FOR UPDATE' : ''}`, [id, auth.userId])).rows[0];
    if (!g) throw notFound('Registration');
    const role = (await db.query('SELECT * FROM roles WHERE id = $1', [g.role_id])).rows[0];
    return { g, role };
  }

  /** Drafts follow the latest published form; submitted registrations keep the version they were completed on. */
  async function formFor(g: any, role: any): Promise<FormSnapshot> {
    if (g.status === 'draft' && role.form_id) {
      const latest = await publishedSnapshot(db, role.form_id);
      if (latest && latest.versionId !== g.form_version_id) {
        await db.query('UPDATE registrations SET form_version_id = $2 WHERE id = $1', [g.id, latest.versionId]);
        g.form_version_id = latest.versionId;
        return latest;
      }
    }
    if (!g.form_version_id) throw new AppError('UNPROCESSABLE', 'This role has no registration form yet');
    return versionSnapshot(db, g.form_version_id);
  }

  // ── Talent ────────────────────────────────────────────────────────────────
  app.get('/me/registrations', async (req) => {
    const auth = requireAuth(req);
    const rows = (await db.query(`SELECT g.* FROM registrations g WHERE g.user_id = $1 ORDER BY g.created_at`, [auth.userId])).rows;
    const roles = (await db.query('SELECT * FROM roles WHERE id = ANY($1::uuid[])', [rows.map((r) => r.role_id)])).rows;
    const byId = new Map(roles.map((r) => [r.id, r]));
    const monetized = await isMonetized(db);
    return { registrations: rows.map((g) => ownDto(g, byId.get(g.role_id), monetized)) };
  });

  app.post('/me/registrations', async (req, reply) => {
    const auth = requireAuth(req);
    if (!(await isRolesEnabled(db))) throw notFound('Casting role');
    const { roleId } = parse(z.object({ roleId: z.string().uuid() }), req.body);
    const role = (await db.query(`SELECT * FROM roles WHERE id = $1 AND status = 'published'`, [roleId])).rows[0];
    if (!role) throw notFound('Casting role');
    const form = role.form_id ? await publishedSnapshot(db, role.form_id) : null;
    if (!form) throw new AppError('UNPROCESSABLE', 'Registration for this role is not open yet');
    const existing = (await db.query('SELECT * FROM registrations WHERE user_id = $1 AND role_id = $2', [auth.userId, roleId])).rows[0];
    // Platform flow: the Master Profile must be complete before any role registration begins.
    if (!existing || existing.status === 'cancelled') {
      const { profiles } = await c.account.post<{ profiles: { completion: number }[] }>('/internal/profiles/batch', { userIds: [auth.userId], viewer: 'owner' });
      if (!profiles[0] || profiles[0].completion < 100) {
        throw new AppError('UNPROCESSABLE', 'Complete your Master Profile before registering for a casting role', { reason: 'profile_incomplete' });
      }
    }
    if (existing) {
      if (existing.status === 'cancelled') {
        const g = await transition(db, existing, 'draft', { actorId: auth.userId, note: 'Registration restarted', extraSql: 'form_version_id = $3', extraParams: [form.versionId] });
        return { registration: ownDto(g, role, await isMonetized(db)) };
      }
      return { registration: ownDto(existing, role, await isMonetized(db)) };
    }
    const g = (await db.query(
      `INSERT INTO registrations (user_id, role_id, form_version_id) VALUES ($1,$2,$3) RETURNING *`,
      [auth.userId, roleId, form.versionId],
    )).rows[0];
    await db.query(`INSERT INTO registration_events (registration_id, to_status, actor_id, note) VALUES ($1,'draft',$2,'Registration started')`, [g.id, auth.userId]);
    await bus.publish('RoleRegistrationStarted', { registrationId: g.id, userId: auth.userId, roleId });
    return reply.status(201).send({ registration: ownDto(g, role, await isMonetized(db)) });
  });

  app.get('/me/registrations/:id', async (req) => {
    const auth = requireAuth(req);
    const { g, role } = await loadOwn(auth, (req.params as any).id);
    const form = await formFor(g, role);
    const history = (await db.query('SELECT from_status, to_status, note, created_at FROM registration_events WHERE registration_id = $1 ORDER BY id', [g.id])).rows;
    const periods = (await db.query('SELECT starts_at, ends_at, amount_cents, currency, is_renewal FROM registration_periods WHERE registration_id = $1 ORDER BY starts_at', [g.id])).rows;
    return { registration: ownDto(g, role, await isMonetized(db)), form, history, periods };
  });

  app.put('/me/registrations/:id', async (req) => {
    const auth = requireAuth(req);
    const body = parse(z.object({ data: z.record(z.string(), z.unknown()), stepKey: z.string().optional() }), req.body);
    const { g, role } = await loadOwn(auth, (req.params as any).id);
    if (!EDITABLE.includes(g.status)) throw new AppError('CONFLICT', 'This registration cannot be edited right now');
    const form = await formFor(g, role);
    const merged = { ...g.data, ...body.data };
    const media = await mediaMap(collectMedia(form, merged), auth.userId);
    const ctx = { role: role.slug };
    const res = validateSubmission(form, merged, { mode: 'partial', stepKey: body.stepKey, media, context: ctx });
    const pct = completion(form, res.clean, ctx);
    const u = (await db.query('UPDATE registrations SET data = $2, completion = $3, updated_at = now() WHERE id = $1 RETURNING *', [g.id, res.clean, pct])).rows[0];
    return { registration: ownDto(u, role, await isMonetized(db)), errors: res.errors };
  });

  app.post('/me/registrations/:id/submit', async (req) => {
    const auth = requireAuth(req);
    const { g, role } = await loadOwn(auth, (req.params as any).id);
    if (!EDITABLE.includes(g.status)) throw new AppError('CONFLICT', 'This registration cannot be submitted right now');
    const form = await formFor(g, role);
    const media = await mediaMap(collectMedia(form, g.data), auth.userId);
    const res = validateSubmission(form, g.data, { mode: 'full', media, context: { role: role.slug } });
    if (!res.valid) throw new AppError('VALIDATION_FAILED', 'Please complete the highlighted information', { fields: res.errors });
    let u = (await db.query('UPDATE registrations SET completion = 100, submitted_at = now(), updated_at = now() WHERE id = $1 RETURNING *', [g.id])).rows[0];
    if (g.status === 'draft') u = await transition(db, u, 'form_completed', { actorId: auth.userId, note: 'Registration form completed' });
    return { registration: ownDto(u, role, await isMonetized(db)) };
  });

  /** Creates a payment for the role's *current* configured price and returns the checkout. */
  app.post('/me/registrations/:id/checkout', async (req) => {
    const auth = requireAuth(req);
    const { g, role } = await loadOwn(auth, (req.params as any).id);
    const status = effectiveStatus(g, role.expiring_soon_days);
    const renewal = ['active', 'expiring_soon', 'expired'].includes(status);
    if (!renewal && !['form_completed', 'payment_pending'].includes(g.status)) {
      throw new AppError('CONFLICT', 'Complete the registration form before payment');
    }
    if (renewal && status === 'active') throw badRequest('Renewal opens when your registration is close to expiry');
    if (role.status !== 'published') throw new AppError('CONFLICT', 'Registration for this role is currently closed');
    if (!(await isMonetized(db))) throw new AppError('CONFLICT', 'Payments are turned off. Activate your registration instead.');

    // The master profile must be complete before any registration can be paid for.
    const { profiles } = await c.account.post<{ profiles: { completion: number }[] }>('/internal/profiles/batch', { userIds: [auth.userId], viewer: 'owner' });
    if (!profiles[0] || profiles[0].completion < 100) {
      throw new AppError('UNPROCESSABLE', 'Please complete your Master Profile before registering', { reason: 'profile_incomplete' });
    }

    const q = quote({
      feeCents: role.fee_cents, renewalFeeCents: role.renewal_fee_cents, taxRateBps: role.tax_rate_bps,
      discountType: role.discount_type, discountValue: role.discount_value, discountEndsAt: role.discount_ends_at,
    }, { renewal });

    const { payment } = await c.payment.post<{ payment: { id: string; status: string; checkoutUrl: string | null } }>(
      '/internal/payments',
      {
        userId: auth.userId,
        registrationId: g.id,
        roleId: role.id,
        purpose: renewal ? 'registration_renewal' : 'registration',
        description: `${role.name} — ${renewal ? 'Renewal' : 'Registration'} (${formatValidity(role.validity_value, role.validity_unit)})`,
        currency: role.currency,
        subtotalCents: q.subtotalCents,
        discountCents: q.discountCents,
        taxCents: q.taxCents,
        totalCents: q.totalCents,
        customerEmail: auth.email,
        successUrl: `${config.PUBLIC_WEB_URL}/studio/registrations/${g.id}/activation`,
        cancelUrl: `${config.PUBLIC_WEB_URL}/studio/registrations/${g.id}/payment?cancelled=1`,
      },
      { auth, requestId: req.id },
    );

    // Snapshot exactly what is being paid for (price and validity).
    const snapshotSql = 'currency = $3, fee_cents = $4, discount_cents = $5, tax_cents = $6, total_cents = $7, validity_value = $8, validity_unit = $9, current_payment_id = $10, pending_is_renewal = $11';
    const params = [role.currency, q.subtotalCents, q.discountCents, q.taxCents, q.totalCents, role.validity_value, role.validity_unit, payment.id, renewal];
    if (!renewal && g.status === 'form_completed') {
      await transition(db, g, 'payment_pending', { actorId: auth.userId, note: 'Checkout started', extraSql: snapshotSql, extraParams: params });
    } else {
      await db.query(`UPDATE registrations SET ${snapshotSql.replace(/\$(\d+)/g, (_, n) => `$${Number(n) - 1}`)}, updated_at = now() WHERE id = $1`, [g.id, ...params]);
    }
    return { payment, quote: q };
  });

  /**
   * Activates or renews without a payment: when monetization is off, or the role's fee is 0.
   * Roles that require verification still go to review first.
   */
  app.post('/me/registrations/:id/activate-free', async (req) => {
    const auth = requireAuth(req);
    const { g, role } = await loadOwn(auth, (req.params as any).id);
    const monetized = await isMonetized(db);
    if (monetized && role.fee_cents !== 0) throw badRequest('This role requires payment');
    if (role.status !== 'published') throw new AppError('CONFLICT', 'Registration for this role is currently closed');

    // The master profile must be complete, exactly as for a paid registration.
    const { profiles } = await c.account.post<{ profiles: { completion: number }[] }>('/internal/profiles/batch', { userIds: [auth.userId], viewer: 'owner' });
    if (!profiles[0] || profiles[0].completion < 100) {
      throw new AppError('UNPROCESSABLE', 'Please complete your Master Profile before registering', { reason: 'profile_incomplete' });
    }

    await withTx(db, async (tx) => {
      const cur = (await tx.query('SELECT * FROM registrations WHERE id = $1 FOR UPDATE', [g.id])).rows[0];
      const status = effectiveStatus(cur, role.expiring_soon_days);
      const renewal = status === 'expiring_soon' || status === 'expired';
      const fresh = cur.status === 'form_completed' || (!monetized && cur.status === 'payment_pending');
      if (!renewal && !fresh) throw new AppError('CONFLICT', status === 'active' ? 'Renewal opens when your registration is close to expiry' : 'Complete the registration form first');

      const now = new Date();
      const snapshot = 'validity_value = $3, validity_unit = $4, total_cents = 0, currency = $5, current_payment_id = NULL, pending_is_renewal = false';
      const params = [role.validity_value, role.validity_unit, role.currency];

      if (renewal) {
        // Extend from the current expiry if it is still ahead, so no time is lost.
        const from = cur.expires_at && new Date(cur.expires_at) > now ? new Date(cur.expires_at) : now;
        const end = addValidity(from, role.validity_value, role.validity_unit);
        await transition(tx, cur, 'active', { actorId: auth.userId, note: 'Registration renewed', extraSql: `${snapshot}, expires_at = $6`, extraParams: [...params, end] });
        await bus.publish('RoleActivated', { registrationId: cur.id, userId: cur.user_id, roleId: role.id, roleName: role.name, expiresAt: end.toISOString() });
        return;
      }

      const pending = await transition(tx, cur, 'payment_pending', { extraSql: snapshot, extraParams: params });
      const paid = await transition(tx, pending, 'paid', { note: 'No fee required' });
      if (role.requires_verification) {
        await transition(tx, paid, 'under_verification', { note: 'Awaiting profile verification' });
        await bus.publish('RegistrationVerificationRequired', { registrationId: cur.id, userId: cur.user_id, roleName: role.name });
        return;
      }
      await activate(tx, bus, { ...paid, role_name: role.name }, now, addValidity(now, role.validity_value, role.validity_unit), auth.userId);
    });
    return { ok: true };
  });

  app.post('/me/registrations/:id/cancel', async (req) => {
    const auth = requireAuth(req);
    const { g, role } = await loadOwn(auth, (req.params as any).id);
    if (!['draft', 'form_completed', 'payment_pending'].includes(g.status)) throw new AppError('CONFLICT', 'Paid registrations cannot be cancelled here. Please contact support.');
    const u = await transition(db, g, 'cancelled', { actorId: auth.userId, note: 'Cancelled by user' });
    return { registration: ownDto(u, role, await isMonetized(db)) };
  });

  // ── Admin ─────────────────────────────────────────────────────────────────
  app.get('/admin/registrations', async (req) => {
    requireAdmin(req);
    const q = req.query as Record<string, string>;
    const { page, pageSize, offset } = pagination(q);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.status === 'expiring_soon') where.push(`g.status IN ('active','expiring_soon') AND g.expires_at < now() + (r.expiring_soon_days || ' days')::interval`);
    else if (q.status) { params.push(q.status); where.push(`g.status = $${params.length}`); }
    if (q.roleId) { params.push(q.roleId); where.push(`g.role_id = $${params.length}`); }
    if (q.userId) { params.push(q.userId); where.push(`g.user_id = $${params.length}`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (await db.query(`SELECT count(*)::int AS n FROM registrations g JOIN roles r ON r.id = g.role_id ${w}`, params)).rows[0].n;
    params.push(pageSize, offset);
    const rows = (await db.query(
      `SELECT g.*, r.name AS role_name, r.slug AS role_slug, r.cover_image_url, r.expiring_soon_days FROM registrations g JOIN roles r ON r.id = g.role_id ${w}
       ORDER BY g.updated_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params,
    )).rows;
    const users = rows.length ? (await c.account.post<{ profiles: any[] }>('/internal/profiles/batch', { userIds: [...new Set(rows.map((r) => r.user_id))], viewer: 'admin' })).profiles : [];
    const byUser = new Map(users.map((u) => [u.userId, u]));
    return {
      items: rows.map((g) => ({ ...registrationDto(g), data: undefined, user: byUser.get(g.user_id) ? { name: byUser.get(g.user_id).name, email: byUser.get(g.user_id).email, city: byUser.get(g.user_id).city } : null })),
      total, page, pageSize,
    };
  });

  app.get('/admin/registrations/:id', async (req) => {
    const admin = requireAdmin(req);
    const g = (await db.query('SELECT * FROM registrations WHERE id = $1', [(req.params as any).id])).rows[0];
    if (!g) throw notFound('Registration');
    const role = (await db.query('SELECT * FROM roles WHERE id = $1', [g.role_id])).rows[0];
    const form = g.form_version_id ? await versionSnapshot(db, g.form_version_id) : null;
    const history = (await db.query('SELECT * FROM registration_events WHERE registration_id = $1 ORDER BY id', [g.id])).rows;
    const periods = (await db.query('SELECT * FROM registration_periods WHERE registration_id = $1 ORDER BY starts_at', [g.id])).rows;
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.registration_viewed', entityType: 'registration', entityId: g.id, subjectUserId: g.user_id, ip: clientIp(req), requestId: req.id });
    return { registration: registrationDto(g, role), form, history, periods };
  });

  app.post('/admin/registrations/:id/verify', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ approve: z.boolean(), note: z.string().max(2000).optional() }), req.body);
    await withTx(db, async (tx) => {
      const g = (await tx.query('SELECT g.*, r.name AS role_name FROM registrations g JOIN roles r ON r.id = g.role_id WHERE g.id = $1 FOR UPDATE OF g', [(req.params as any).id])).rows[0];
      if (!g) throw notFound('Registration');
      if (g.status !== 'under_verification') throw badRequest('This registration is not awaiting verification');
      if (b.approve) {
        const now = new Date();
        const end = addValidity(now, g.validity_value, g.validity_unit);
        await tx.query('UPDATE registration_periods SET starts_at = $2, ends_at = $3 WHERE payment_id = $1', [g.current_payment_id, now, end]);
        await tx.query('UPDATE registrations SET verified_by = $2, verification_note = $3 WHERE id = $1', [g.id, admin.userId, b.note ?? null]);
        await activate(tx, bus, g, now, end, admin.userId, b.note ?? 'Verified by casting team');
      } else {
        await transition(tx, g, 'form_completed', { actorId: admin.userId, note: b.note ?? 'Additional information required', extraSql: 'verification_note = $3', extraParams: [b.note ?? null] });
        await bus.publish('NotificationRequested', { userId: g.user_id, type: 'registration', title: `Update needed for your ${g.role_name} registration`, body: b.note ?? 'Our casting team needs a little more information. Please review your registration.', link: `/studio/registrations/${g.id}`, email: true });
      }
      await audit(tx, { actorId: admin.userId, actorRole: admin.role, action: b.approve ? 'admin.registration_verified' : 'admin.registration_returned', entityType: 'registration', entityId: g.id, subjectUserId: g.user_id, ip: clientIp(req), requestId: req.id, meta: { note: b.note } });
    });
    return { ok: true };
  });

  app.post('/admin/registrations/:id/status', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ status: z.enum(['cancelled', 'active', 'expired']), note: z.string().min(3).max(2000), expiresAt: z.string().datetime().optional() }), req.body);
    const u = await withTx(db, async (tx) => {
      const g = (await tx.query('SELECT * FROM registrations WHERE id = $1 FOR UPDATE', [(req.params as any).id])).rows[0];
      if (!g) throw notFound('Registration');
      try {
        return b.status === 'active' && b.expiresAt
          ? await transition(tx, g, 'active', { actorId: admin.userId, note: b.note, extraSql: 'expires_at = $3', extraParams: [b.expiresAt] })
          : await transition(tx, g, b.status, { actorId: admin.userId, note: b.note });
      } catch {
        throw badRequest(`A registration cannot move from ${g.status} to ${b.status}`);
      }
    });
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.registration_status_changed', entityType: 'registration', entityId: u.id, subjectUserId: u.user_id, ip: clientIp(req), requestId: req.id, meta: b });
    return { registration: registrationDto(u) };
  });
}
