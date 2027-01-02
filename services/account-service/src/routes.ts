import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AppError, audit, badRequest, clientIp, notFound, pagination, parse, requireAdmin, requireAuth, withTx,
  type Db, type EventBus,
} from '@ccs/shared';
import { projectForViewer } from '@ccs/shared/form-engine';
import { mailFailure, sendTemplate } from './mailer.js';
import { categoryConfig, categoryProblem, masterForm, projectColumns, validateProfile, type Clients } from './profile.js';

export interface Deps extends Clients { db: Db; bus: EventBus }

function profileDto(p: any) {
  if (!p) return null;
  return {
    userId: p.user_id,
    email: p.email,
    firstName: p.first_name,
    lastName: p.last_name,
    displayName: p.display_name,
    dateOfBirth: p.date_of_birth,
    gender: p.gender,
    phone: p.phone,
    city: p.city,
    province: p.province,
    country: p.country,
    headshotAssetId: p.headshot_asset_id,
    data: p.data,
    formVersionId: p.form_version_id,
    completion: p.completion,
    completedAt: p.completed_at,
    emailVerified: p.email_verified,
    memberNo: p.member_no,
    memberRoles: p.member_roles ?? [],
    talentCategories: p.talent_categories ?? [],
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

const age = (dob: string | null) => {
  if (!dob) return null;
  const d = new Date(`${dob}T00:00:00Z`);
  const n = new Date();
  let a = n.getUTCFullYear() - d.getUTCFullYear();
  if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) a--;
  return a;
};

export function registerRoutes(app: FastifyInstance, deps: Deps) {
  const { db, bus } = deps;

  const getProfile = async (userId: string) => (await db.query('SELECT * FROM profiles WHERE user_id = $1', [userId])).rows[0];

  // ── Master profile ────────────────────────────────────────────────────────
  app.get('/me/profile', async (req) => {
    const auth = requireAuth(req);
    const [p, form] = await Promise.all([getProfile(auth.userId), masterForm(deps)]);
    if (!p) throw notFound('Profile');
    return { profile: profileDto(p), form };
  });

  // How members describe themselves on their own profile page: Actor, Crew, or a
  // role of their own with a detailed description. This is separate from casting
  // role registrations (Principal Actor, Dancer…), which have their own flow.
  app.put('/me/member-roles', async (req) => {
    const auth = requireAuth(req);
    const body = parse(z.object({
      roles: z.array(z.object({
        label: z.string().trim().min(1).max(60),
        description: z.string().trim().max(1500).optional().default(''),
      })).max(6),
    }), req.body);
    const seen = new Set<string>();
    const roles = body.roles.filter((r) => { const k = r.label.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    const updated = (await db.query('UPDATE profiles SET member_roles = $2::jsonb, updated_at = now() WHERE user_id = $1 RETURNING *', [auth.userId, JSON.stringify(roles)])).rows[0];
    if (!updated) throw notFound('Profile');
    return { profile: profileDto(updated) };
  });

  app.put('/me/profile', async (req) => {
    const auth = requireAuth(req);
    const body = parse(z.object({ data: z.record(z.string(), z.unknown()), stepKey: z.string().optional() }), req.body);
    const form = await masterForm(deps);
    if (!form) throw new AppError('UNPROCESSABLE', 'The profile form is not yet published');
    const current = await getProfile(auth.userId);
    if (!current) throw notFound('Profile');

    const merged = { ...current.data, ...body.data };
    const result = await validateProfile(deps, auth, form, merged, 'partial', body.stepKey);
    const cols = projectColumns(result.clean);
    if (body.data.talent_categories !== undefined) {
      const problem = categoryProblem(await categoryConfig(deps), cols.talent_categories, current.talent_categories ?? []);
      if (problem) throw new AppError('VALIDATION_FAILED', problem, { fields: { talent_categories: problem } });
    }
    const updated = (
      await db.query(
        `UPDATE profiles SET data = $2, form_version_id = $3, completion = $4,
           first_name = COALESCE($5, first_name), last_name = COALESCE($6, last_name), display_name = $7,
           date_of_birth = $8, gender = $9, phone = $10, city = $11, province = $12, country = $13, headshot_asset_id = $14,
           talent_categories = $15,
           updated_at = now()
         WHERE user_id = $1 RETURNING *`,
        [auth.userId, result.clean, form.versionId, result.completion, cols.first_name, cols.last_name, cols.display_name,
          cols.date_of_birth, cols.gender, cols.phone, cols.city, cols.province, cols.country, cols.headshot_asset_id, cols.talent_categories],
      )
    ).rows[0];
    return { profile: profileDto(updated), errors: result.errors };
  });

  /** Final check of the whole profile; marks it complete when every required answer is valid. */
  app.post('/me/profile/submit', async (req) => {
    const auth = requireAuth(req);
    const form = await masterForm(deps);
    if (!form) throw new AppError('UNPROCESSABLE', 'The profile form is not yet published');
    const p = await getProfile(auth.userId);
    if (!p) throw notFound('Profile');
    const result = await validateProfile(deps, auth, form, p.data, 'full');
    if (!result.valid) throw new AppError('VALIDATION_FAILED', 'Please complete the highlighted information', { fields: result.errors });
    const updated = (
      await db.query(
        `UPDATE profiles SET completion = 100, completed_at = COALESCE(completed_at, now()), form_version_id = $2, updated_at = now() WHERE user_id = $1 RETURNING *`,
        [auth.userId, form.versionId],
      )
    ).rows[0];
    if (!p.completed_at) await bus.publish('ProfileCompleted', { userId: auth.userId });
    return { profile: profileDto(updated) };
  });

  // ── Consents & legal documents ────────────────────────────────────────────
  app.get('/legal', async () => {
    const rows = (await db.query(`SELECT DISTINCT ON (type) id, type, version, title, required, published_at FROM legal_documents WHERE status = 'published' ORDER BY type, published_at DESC`)).rows;
    return { documents: rows.map((r) => ({ id: r.id, type: r.type, version: r.version, title: r.title, required: r.required, publishedAt: r.published_at })) };
  });

  app.get('/legal/:type', async (req) => {
    const { type } = req.params as { type: string };
    const doc = (await db.query(`SELECT * FROM legal_documents WHERE type = $1 AND status = 'published' ORDER BY published_at DESC LIMIT 1`, [type])).rows[0];
    if (!doc) throw notFound('Document');
    return { document: { id: doc.id, type: doc.type, version: doc.version, title: doc.title, body: doc.body, publishedAt: doc.published_at } };
  });

  app.get('/me/consents', async (req) => {
    const auth = requireAuth(req);
    const consents = (await db.query('SELECT * FROM consents WHERE user_id = $1 ORDER BY accepted_at DESC', [auth.userId])).rows;
    const current = (await db.query(`SELECT DISTINCT ON (type) type, version, title, required FROM legal_documents WHERE status = 'published' ORDER BY type, published_at DESC`)).rows;
    const outstanding = current.filter((d) => d.required && !consents.some((c) => c.document_type === d.type && c.document_version === d.version && !c.withdrawn_at));
    return {
      consents: consents.map((c) => ({ id: c.id, documentType: c.document_type, documentVersion: c.document_version, consentType: c.consent_type, acceptedAt: c.accepted_at, withdrawnAt: c.withdrawn_at })),
      outstanding: outstanding.map((d) => ({ type: d.type, version: d.version, title: d.title })),
    };
  });

  app.post('/me/consents', async (req) => {
    const auth = requireAuth(req);
    const body = parse(z.object({ documentType: z.string(), documentVersion: z.string(), purpose: z.string().optional() }), req.body);
    const doc = (await db.query(`SELECT 1 FROM legal_documents WHERE type = $1 AND version = $2 AND status = 'published'`, [body.documentType, body.documentVersion])).rows[0];
    if (!doc) throw badRequest('Unknown document version');
    await db.query(`INSERT INTO consents (user_id, document_type, document_version, purpose, ip) VALUES ($1,$2,$3,$4,$5)`, [auth.userId, body.documentType, body.documentVersion, body.purpose ?? null, clientIp(req)]);
    await audit(db, { actorId: auth.userId, action: 'consent.accepted', entityType: 'legal_document', entityId: `${body.documentType}@${body.documentVersion}`, subjectUserId: auth.userId, ip: clientIp(req), requestId: req.id });
    return { ok: true };
  });

  app.post('/me/consents/:id/withdraw', async (req) => {
    const auth = requireAuth(req);
    const { id } = req.params as { id: string };
    const r = await db.query(`UPDATE consents SET withdrawn_at = now() WHERE id = $1 AND user_id = $2 AND withdrawn_at IS NULL RETURNING document_type`, [id, auth.userId]);
    if (!r.rowCount) throw notFound('Consent');
    await audit(db, { actorId: auth.userId, action: 'consent.withdrawn', entityType: 'consent', entityId: id, subjectUserId: auth.userId, ip: clientIp(req), requestId: req.id });
    return { ok: true };
  });

  // ── Notifications ─────────────────────────────────────────────────────────
  app.get('/me/notifications', async (req) => {
    const auth = requireAuth(req);
    const { pageSize, offset } = pagination(req.query as any);
    const rows = (await db.query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3', [auth.userId, pageSize, offset])).rows;
    const unread = (await db.query('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [auth.userId])).rows[0].n;
    return { items: rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, readAt: n.read_at, createdAt: n.created_at })), unread };
  });

  app.post('/me/notifications/:id/read', async (req) => {
    const auth = requireAuth(req);
    await db.query('UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL', [(req.params as any).id, auth.userId]);
    return { ok: true };
  });

  app.post('/me/notifications/read-all', async (req) => {
    const auth = requireAuth(req);
    await db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [auth.userId]);
    return { ok: true };
  });

  app.get('/me/notification-preferences', async (req) => {
    const auth = requireAuth(req);
    const r = (await db.query('INSERT INTO notification_preferences (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING *', [auth.userId])).rows[0];
    return { preferences: { emailOpportunities: r.email_opportunities, emailMessages: r.email_messages, emailRegistration: r.email_registration } };
  });

  app.put('/me/notification-preferences', async (req) => {
    const auth = requireAuth(req);
    const b = parse(z.object({ emailOpportunities: z.boolean(), emailMessages: z.boolean(), emailRegistration: z.boolean() }), req.body);
    await db.query(
      `INSERT INTO notification_preferences (user_id, email_opportunities, email_messages, email_registration) VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id) DO UPDATE SET email_opportunities = $2, email_messages = $3, email_registration = $4, updated_at = now()`,
      [auth.userId, b.emailOpportunities, b.emailMessages, b.emailRegistration],
    );
    return { ok: true };
  });

  // ── Privacy requests (PIPEDA access / correction / deletion) ──────────────
  app.get('/me/data-requests', async (req) => {
    const auth = requireAuth(req);
    const rows = (await db.query('SELECT * FROM data_requests WHERE user_id = $1 ORDER BY created_at DESC', [auth.userId])).rows;
    return { items: rows };
  });

  app.post('/me/data-requests', async (req, reply) => {
    const auth = requireAuth(req);
    const body = parse(z.object({ type: z.enum(['access', 'export', 'correction', 'deletion']), note: z.string().max(2000).optional() }), req.body);
    const open = await db.query(`SELECT 1 FROM data_requests WHERE user_id = $1 AND type = $2 AND status IN ('received','in_progress')`, [auth.userId, body.type]);
    if (open.rowCount) throw badRequest('You already have an open request of this type');
    const r = (await db.query('INSERT INTO data_requests (user_id, type, note) VALUES ($1,$2,$3) RETURNING *', [auth.userId, body.type, body.note ?? null])).rows[0];
    await audit(db, { actorId: auth.userId, action: `privacy.${body.type}_requested`, entityType: 'data_request', entityId: r.id, subjectUserId: auth.userId, ip: clientIp(req), requestId: req.id });
    return reply.status(201).send({ request: r });
  });

  /** Self-service export of the data this service holds about the user. */
  app.get('/me/data-export', async (req) => {
    const auth = requireAuth(req);
    const [p, consents, notifications] = await Promise.all([
      getProfile(auth.userId),
      db.query('SELECT document_type, document_version, accepted_at, withdrawn_at FROM consents WHERE user_id = $1', [auth.userId]),
      db.query('SELECT type, title, body, created_at FROM notifications WHERE user_id = $1', [auth.userId]),
    ]);
    await audit(db, { actorId: auth.userId, action: 'privacy.self_export', subjectUserId: auth.userId, ip: clientIp(req), requestId: req.id });
    return { exportedAt: new Date().toISOString(), profile: profileDto(p), consents: consents.rows, notifications: notifications.rows };
  });

  // ── Admin ─────────────────────────────────────────────────────────────────
  app.get('/admin/profiles/:userId', async (req) => {
    const admin = requireAdmin(req);
    const { userId } = req.params as { userId: string };
    const p = await getProfile(userId);
    if (!p) throw notFound('Profile');
    const consents = (await db.query('SELECT * FROM consents WHERE user_id = $1 ORDER BY accepted_at DESC', [userId])).rows;
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.profile_viewed', entityType: 'profile', entityId: userId, subjectUserId: userId, ip: clientIp(req), requestId: req.id });
    return { profile: profileDto(p), form: await masterForm(deps), consents };
  });

  app.get('/admin/stats', async (req) => {
    requireAdmin(req);
    const r = (await db.query(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE completed_at IS NOT NULL)::int AS completed,
      coalesce(round(avg(completion)),0)::int AS avg_completion,
      count(*) FILTER (WHERE completion < 50)::int AS under_half
      FROM profiles`)).rows[0];
    const openRequests = (await db.query(`SELECT count(*)::int AS n FROM data_requests WHERE status IN ('received','in_progress')`)).rows[0].n;
    // Completed Master Profiles per talent category (a person counts once for each category they chose).
    const byCategory = (await db.query(
      `SELECT c AS slug, count(*)::int AS n FROM profiles, unnest(talent_categories) AS c WHERE completed_at IS NOT NULL GROUP BY c ORDER BY n DESC`,
    )).rows;
    return { profiles: r, byCategory, openPrivacyRequests: openRequests };
  });

  app.get('/admin/legal', async (req) => {
    requireAdmin(req);
    return { documents: (await db.query('SELECT * FROM legal_documents ORDER BY type, created_at DESC')).rows };
  });

  app.post('/admin/legal', async (req, reply) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ type: z.string().regex(/^[a-z_]+$/), version: z.string().min(1).max(20), title: z.string().min(1), body: z.string().min(1), required: z.boolean().default(true) }), req.body);
    const r = (await db.query('INSERT INTO legal_documents (type, version, title, body, required, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [b.type, b.version, b.title, b.body, b.required, admin.userId])).rows[0];
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.legal_created', entityType: 'legal_document', entityId: r.id, ip: clientIp(req), requestId: req.id, meta: { type: b.type, version: b.version } });
    return reply.status(201).send({ document: r });
  });

  app.post('/admin/legal/:id/publish', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const doc = await withTx(db, async (tx) => {
      const d = (await tx.query(`SELECT * FROM legal_documents WHERE id = $1`, [id])).rows[0];
      if (!d) throw notFound('Document');
      await tx.query(`UPDATE legal_documents SET status = 'retired' WHERE type = $1 AND status = 'published'`, [d.type]);
      return (await tx.query(`UPDATE legal_documents SET status = 'published', published_at = now() WHERE id = $1 RETURNING *`, [id])).rows[0];
    });
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.legal_published', entityType: 'legal_document', entityId: id, ip: clientIp(req), requestId: req.id, meta: { type: doc.type, version: doc.version } });
    return { document: doc };
  });

  app.get('/admin/data-requests', async (req) => {
    requireAdmin(req);
    const rows = (await db.query(`SELECT d.*, p.first_name, p.last_name, p.email FROM data_requests d LEFT JOIN profiles p ON p.user_id = d.user_id ORDER BY (d.status IN ('received','in_progress')) DESC, d.created_at DESC LIMIT 200`)).rows;
    return { items: rows };
  });

  app.patch('/admin/data-requests/:id', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ status: z.enum(['in_progress', 'completed', 'rejected']), resolution: z.string().max(4000).optional() }), req.body);
    const r = (await db.query(
      `UPDATE data_requests SET status = $2, resolution = COALESCE($3, resolution), handled_by = $4, completed_at = CASE WHEN $2 IN ('completed','rejected') THEN now() END WHERE id = $1 RETURNING *`,
      [(req.params as any).id, b.status, b.resolution ?? null, admin.userId],
    )).rows[0];
    if (!r) throw notFound('Request');
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.privacy_request_updated', entityType: 'data_request', entityId: r.id, subjectUserId: r.user_id, ip: clientIp(req), requestId: req.id, meta: b });
    return { request: r };
  });

  /** Admin communication: in-app (and optional email) notice to users. */
  app.post('/admin/notifications/broadcast', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ userIds: z.array(z.string().uuid()).optional(), title: z.string().min(1).max(140), body: z.string().min(1).max(4000), link: z.string().max(300).optional(), email: z.boolean().default(false), audienceLabel: z.string().max(120).optional() }), req.body);
    const targets = b.userIds?.length ? b.userIds : (await db.query('SELECT user_id FROM profiles')).rows.map((r) => r.user_id as string);
    for (const userId of targets) await bus.publish('NotificationRequested', { userId, type: 'admin', title: b.title, body: b.body, link: b.link, email: b.email });
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.broadcast_sent', ip: clientIp(req), requestId: req.id, meta: { recipients: targets.length, title: b.title, body: b.body, link: b.link ?? null, email: b.email, audience: b.audienceLabel ?? (b.userIds?.length ? 'Selected people' : 'All talent') } });
    return { ok: true, recipients: targets.length };
  });

  app.get('/admin/audit', async (req) => {
    requireAdmin(req);
    const action = (req.query as Record<string, string>).action;
    const rows = (await db.query(
      `SELECT * FROM audit_logs ${action ? 'WHERE action = $1' : ''} ORDER BY id DESC LIMIT 200`, action ? [action] : [],
    )).rows;
    return { items: rows };
  });

  // ── Internal ──────────────────────────────────────────────────────────────
  /**
   * Sends one email now and says whether the mail server took it (used for verification
   * codes, so the page can show "not sent"). Other emails go through the EmailRequested event.
   */
  app.post('/internal/email/send', async (req) => {
    const b = parse(z.object({ to: z.string().email(), template: z.enum(['verify-email']), data: z.record(z.string(), z.unknown()) }), req.body);
    try {
      await sendTemplate(req.log, b.to, b.template, b.data);
    } catch (err) {
      const f = mailFailure(err, b.to);
      req.log.error({ err, template: b.template, reason: f.reason }, 'email not sent');
      throw new AppError(f.reason === 'email_rejected' ? 'UNPROCESSABLE' : 'UPSTREAM_UNAVAILABLE', f.message, { reason: f.reason });
    }
    return { sent: true };
  });

  app.get('/internal/legal/current', async () => {
    const rows = (await db.query(`SELECT DISTINCT ON (type) type, version, required FROM legal_documents WHERE status = 'published' ORDER BY type, published_at DESC`)).rows;
    return { documents: rows };
  });

  /** Summaries used by the hiring service to compose casting profiles and search. */
  app.post('/internal/profiles/batch', async (req) => {
    const b = parse(z.object({ userIds: z.array(z.string().uuid()).max(1000), viewer: z.enum(['owner', 'admin', 'casting']).default('casting') }), req.body);
    if (!b.userIds.length) return { profiles: [] };
    const rows = (await db.query('SELECT * FROM profiles WHERE user_id = ANY($1::uuid[])', [b.userIds])).rows;
    const form = await masterForm(deps);
    // Casting visibility follows the user's consent: withdrawing the Casting
    // Visibility Consent hides them from casting professionals until they accept again.
    const visibilityDoc = (await db.query(`SELECT 1 FROM legal_documents WHERE type = 'casting_visibility' AND status = 'published' LIMIT 1`)).rowCount;
    const withdrawn = new Set(visibilityDoc
      ? (await db.query(
        `SELECT u AS user_id FROM unnest($1::uuid[]) u WHERE NOT EXISTS (SELECT 1 FROM consents c WHERE c.user_id = u AND c.document_type = 'casting_visibility' AND c.withdrawn_at IS NULL)`,
        [b.userIds],
      )).rows.map((r) => r.user_id as string)
      : []);
    return { profiles: rows.map((p) => summary(p, b.viewer, form, withdrawn)), form };
  });

  /**
   * Talent search without role registrations: everyone whose Master Profile is complete,
   * filtered by category, place, gender and age. Casting viewers never see people who
   * withdrew their casting-visibility consent.
   */
  app.post('/internal/profiles/search', async (req) => {
    const b = parse(z.object({
      viewer: z.enum(['admin', 'casting']).default('casting'),
      q: z.string().max(100).optional(), category: z.string().max(60).optional(),
      city: z.string().max(80).optional(), province: z.string().max(80).optional(), gender: z.string().max(40).optional(),
      ageMin: z.number().int().min(0).max(120).optional(), ageMax: z.number().int().min(0).max(120).optional(),
      limit: z.number().int().min(1).max(100).default(24), offset: z.number().int().min(0).default(0),
    }), req.body);
    const visibilityDoc = (await db.query(`SELECT 1 FROM legal_documents WHERE type = 'casting_visibility' AND status = 'published' LIMIT 1`)).rowCount;
    const where: string[] = ['p.completed_at IS NOT NULL'];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('$$', `$${params.length}`)); };
    if (b.q?.trim()) add(`(p.first_name || ' ' || p.last_name || ' ' || coalesce(p.display_name,'') || ' ' || coalesce(p.city,'')) ILIKE $$`, `%${b.q.trim().replace(/[%_\\]/g, '')}%`);
    if (b.category) add('$$ = ANY(p.talent_categories)', b.category);
    if (b.city) add('lower(p.city) = lower($$)', b.city);
    if (b.province) add('lower(p.province) = lower($$)', b.province);
    if (b.gender) add('lower(p.gender) = lower($$)', b.gender);
    if (b.ageMin != null) add(`p.date_of_birth <= (current_date - ($$::int * interval '1 year'))::date`, b.ageMin);
    if (b.ageMax != null) add(`p.date_of_birth > (current_date - (($$::int + 1) * interval '1 year'))::date`, b.ageMax);
    if (b.viewer === 'casting' && visibilityDoc) {
      where.push(`EXISTS (SELECT 1 FROM consents c WHERE c.user_id = p.user_id AND c.document_type = 'casting_visibility' AND c.withdrawn_at IS NULL)`);
    }
    const w = where.join(' AND ');
    const total = (await db.query(`SELECT count(*)::int AS n FROM profiles p WHERE ${w}`, params)).rows[0].n as number;
    const rows = (await db.query(
      `SELECT p.* FROM profiles p WHERE ${w} ORDER BY lower(coalesce(nullif(p.display_name, ''), p.first_name || ' ' || p.last_name)), p.user_id LIMIT ${b.limit} OFFSET ${b.offset}`, params,
    )).rows;
    const ids = rows.map((r) => r.user_id as string);
    const withdrawn = new Set(visibilityDoc && ids.length
      ? (await db.query(
        `SELECT u AS user_id FROM unnest($1::uuid[]) u WHERE NOT EXISTS (SELECT 1 FROM consents c WHERE c.user_id = u AND c.document_type = 'casting_visibility' AND c.withdrawn_at IS NULL)`, [ids],
      )).rows.map((r) => r.user_id as string)
      : []);
    return { total, profiles: rows.map((p) => summary(p, b.viewer, null, withdrawn)) };
  });
}

/** What other services get to know about a profile. Contact details and restricted fields never leave for casting viewers. */
function summary(p: any, viewer: 'owner' | 'admin' | 'casting', form: import('@ccs/shared/form-engine').FormSnapshot | null, withdrawn: Set<string>) {
  return {
    castingVisible: !withdrawn.has(p.user_id),
    userId: p.user_id,
    name: p.display_name || `${p.first_name} ${p.last_name}`.trim(),
    firstName: p.first_name,
    lastName: p.last_name,
    age: age(p.date_of_birth),
    gender: p.gender,
    city: p.city,
    province: p.province,
    country: p.country,
    headshotAssetId: p.headshot_asset_id,
    talentCategories: p.talent_categories ?? [],
    completion: p.completion,
    completedAt: p.completed_at,
    email: viewer === 'casting' ? undefined : p.email,
    phone: viewer === 'casting' ? undefined : p.phone,
    data: form ? projectForViewer(form, p.data, viewer) : {},
  };
}
