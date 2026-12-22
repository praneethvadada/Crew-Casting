import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, audit, badRequest, clientIp, conflict, formatValidity, notFound, parse, quote, requireAdmin, type Db, type EventBus } from '@ccs/shared';
import { isMonetized, isRolesEnabled } from './admin.js';
import { j, publishedSnapshot, slugKey } from './forms-repo.js';
import { assertUsableImage, syncImageUrls } from './images.js';

const NO_PRICE = { subtotalCents: 0, discountCents: 0, taxCents: 0, totalCents: 0 };

/** What non-admin callers see: with monetization off, no amount leaves the server. */
export function publicRoleDto(r: any, monetized: boolean) {
  const dto = roleDto(r);
  if (monetized) return dto;
  return { ...dto, feeCents: 0, renewalFeeCents: null, taxRateBps: 0, discountType: 'none', discountValue: 0, discountEndsAt: null, quote: NO_PRICE, renewalQuote: NO_PRICE };
}

export function roleDto(r: any) {
  const pricing = {
    feeCents: r.fee_cents, renewalFeeCents: r.renewal_fee_cents, taxRateBps: r.tax_rate_bps,
    discountType: r.discount_type, discountValue: r.discount_value, discountEndsAt: r.discount_ends_at,
  };
  return {
    id: r.id,
    slug: r.slug,
    icon: r.icon ?? 'mask',
    name: r.name,
    tagline: r.tagline,
    description: r.description,
    coverImageUrl: r.cover_image_url,
    coverImageId: r.cover_image_id,
    imageAssetId: r.image_asset_id,
    status: r.status,
    visibility: r.visibility,
    requiresVerification: r.requires_verification,
    sortOrder: r.sort_order,
    formId: r.form_id,
    requirements: r.requirements ?? [],
    currency: r.currency,
    ...pricing,
    taxLabel: r.tax_label,
    validityValue: r.validity_value,
    validityUnit: r.validity_unit,
    validityLabel: formatValidity(r.validity_value, r.validity_unit),
    expiringSoonDays: r.expiring_soon_days,
    quote: quote(pricing),
    renewalQuote: quote(pricing, { renewal: true }),
    publishedAt: r.published_at,
    updatedAt: r.updated_at,
  };
}

const roleInput = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().regex(/^[a-z0-9-]+$/).max(80).optional(),
  /** Outline icon shown on the role's card (a name from the web app's icon set). */
  icon: z.string().regex(/^[A-Za-z]+$/).max(30).optional(),
  tagline: z.string().max(160).nullish(),
  description: z.string().max(5000).nullish(),
  /** Cover photograph from the image library (rights-tracked). */
  coverImageId: z.string().uuid().nullish(),
  imageAssetId: z.string().uuid().nullish(),
  visibility: z.enum(['public', 'hidden']).optional(),
  requiresVerification: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  formId: z.string().uuid().nullish(),
  requirements: z.array(z.string().max(200)).max(30).optional(),
  currency: z.string().length(3).toUpperCase().optional(),
  feeCents: z.number().int().min(0).max(10_000_000).optional(),
  renewalFeeCents: z.number().int().min(0).max(10_000_000).nullish(),
  taxRateBps: z.number().int().min(0).max(5000).optional(),
  taxLabel: z.string().max(40).nullish(),
  discountType: z.enum(['none', 'percent', 'fixed']).optional(),
  discountValue: z.number().int().min(0).optional(),
  discountEndsAt: z.string().datetime().nullish(),
  validityValue: z.number().int().positive().max(3650).optional(),
  validityUnit: z.enum(['day', 'month', 'year']).optional(),
  expiringSoonDays: z.number().int().min(1).max(365).optional(),
});

const COLS: Record<string, [string, boolean?]> = {
  name: ['name'], slug: ['slug'], icon: ['icon'], tagline: ['tagline'], description: ['description'], coverImageId: ['cover_image_id'],
  imageAssetId: ['image_asset_id'], visibility: ['visibility'], requiresVerification: ['requires_verification'], sortOrder: ['sort_order'],
  formId: ['form_id'], requirements: ['requirements', true], currency: ['currency'], feeCents: ['fee_cents'], renewalFeeCents: ['renewal_fee_cents'],
  taxRateBps: ['tax_rate_bps'], taxLabel: ['tax_label'], discountType: ['discount_type'], discountValue: ['discount_value'],
  discountEndsAt: ['discount_ends_at'], validityValue: ['validity_value'], validityUnit: ['validity_unit'], expiringSoonDays: ['expiring_soon_days'],
};

export function registerRoleRoutes(app: FastifyInstance, db: Db, bus: EventBus) {
  // ── Public ────────────────────────────────────────────────────────────────
  app.get('/roles', async (req) => {
    if (!(await isRolesEnabled(db))) return { roles: [] };
    const rows = (await db.query(`SELECT * FROM roles WHERE status = 'published' AND visibility = 'public' ORDER BY sort_order, name`)).rows;
    let mine: Record<string, any> = {};
    if (req.auth) {
      const regs = (await db.query('SELECT id, role_id, status, expires_at FROM registrations WHERE user_id = $1', [req.auth.userId])).rows;
      mine = Object.fromEntries(regs.map((r) => [r.role_id, { id: r.id, status: r.status, expiresAt: r.expires_at }]));
    }
    const monetized = await isMonetized(db);
    return { roles: rows.map((r) => ({ ...publicRoleDto(r, monetized), myRegistration: mine[r.id] ?? null })) };
  });

  app.get('/roles/:slug', async (req) => {
    if (!(await isRolesEnabled(db))) throw notFound('Casting role');
    const { slug } = req.params as { slug: string };
    const r = (await db.query(`SELECT * FROM roles WHERE slug = $1 AND status = 'published'`, [slug])).rows[0];
    if (!r) throw notFound('Casting role');
    const form = r.form_id ? await publishedSnapshot(db, r.form_id) : null;
    const reg = req.auth ? (await db.query('SELECT id, status, expires_at FROM registrations WHERE user_id = $1 AND role_id = $2', [req.auth.userId, r.id])).rows[0] : null;
    const stepTitles = form?.steps.filter((s) => s.enabled).map((s) => s.title) ?? [];
    return { role: publicRoleDto(r, await isMonetized(db)), formOutline: stepTitles, myRegistration: reg ? { id: reg.id, status: reg.status, expiresAt: reg.expires_at } : null };
  });

  /** What a role asks for: its published form outline including media requirements. */
  app.get('/roles/:slug/requirements', async (req) => {
    if (!(await isRolesEnabled(db))) throw notFound('Casting role');
    const { slug } = req.params as { slug: string };
    const r = (await db.query(`SELECT * FROM roles WHERE slug = $1 AND status = 'published'`, [slug])).rows[0];
    if (!r) throw notFound('Casting role');
    const form = r.form_id ? await publishedSnapshot(db, r.form_id) : null;
    return {
      role: publicRoleDto(r, await isMonetized(db)),
      steps: (form?.steps ?? []).filter((s) => s.enabled).map((s) => ({
        title: s.title,
        description: s.description,
        fields: s.sections.filter((sec) => sec.enabled).flatMap((sec) => sec.fields.filter((f) => f.enabled && !['heading', 'note'].includes(f.type)))
          .map((f) => ({ label: f.label, type: f.type, required: f.required, media: f.media, conditional: !!f.conditions?.rules?.length })),
      })),
    };
  });

  // ── Admin ─────────────────────────────────────────────────────────────────
  app.get('/admin/roles', async (req) => {
    requireAdmin(req);
    const rows = (await db.query(`
      SELECT r.*, f.name AS form_name,
        (SELECT count(*)::int FROM registrations g WHERE g.role_id = r.id AND g.status IN ('active','expiring_soon')) AS active_count,
        (SELECT count(*)::int FROM registrations g WHERE g.role_id = r.id) AS registration_count,
        EXISTS (SELECT 1 FROM form_versions v WHERE v.form_id = r.form_id AND v.status = 'published') AS form_published
      FROM roles r LEFT JOIN forms f ON f.id = r.form_id
      WHERE r.status <> 'archived' OR $1::boolean
      ORDER BY r.sort_order, r.name`, [(req.query as any).includeArchived === 'true'])).rows;
    return { roles: rows.map((r) => ({ ...roleDto(r), formName: r.form_name, formPublished: r.form_published, activeCount: r.active_count, registrationCount: r.registration_count })) };
  });

  app.get('/admin/roles/:id', async (req) => {
    requireAdmin(req);
    const r = (await db.query('SELECT * FROM roles WHERE id = $1', [(req.params as any).id])).rows[0];
    if (!r) throw notFound('Role');
    const stats = (await db.query(`SELECT status, count(*)::int AS n FROM registrations WHERE role_id = $1 GROUP BY status`, [r.id])).rows;
    return { role: roleDto(r), stats };
  });

  app.post('/admin/roles', async (req, reply) => {
    const admin = requireAdmin(req);
    const b = parse(roleInput, req.body);
    const slug = b.slug ?? slugKey(b.name).replace(/_/g, '-');
    if ((await db.query('SELECT 1 FROM roles WHERE slug = $1', [slug])).rowCount) throw conflict(`A role with the address “${slug}” already exists`);
    await assertUsableImage(db, b.coverImageId);
    const cols = ['slug'];
    const vals: unknown[] = [slug];
    for (const [k, [col, json]] of Object.entries(COLS)) {
      if (k === 'slug' || (b as any)[k] === undefined) continue;
      cols.push(col);
      vals.push(json ? j((b as any)[k]) : (b as any)[k]);
    }
    let r = (await db.query(`INSERT INTO roles (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`, vals)).rows[0];
    if (r.cover_image_id) { await syncImageUrls(db); r = (await db.query('SELECT * FROM roles WHERE id = $1', [r.id])).rows[0]; }
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.role_created', entityType: 'role', entityId: r.id, ip: clientIp(req), requestId: req.id, meta: b });
    await bus.publish('RoleCreated', { roleId: r.id, name: r.name });
    return reply.status(201).send({ role: roleDto(r) });
  });

  app.patch('/admin/roles/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const b = parse(roleInput.partial(), req.body);
    const before = (await db.query('SELECT * FROM roles WHERE id = $1', [id])).rows[0];
    if (!before) throw notFound('Role');
    if (b.slug && b.slug !== before.slug && (await db.query('SELECT 1 FROM roles WHERE slug = $1', [b.slug])).rowCount) throw conflict('That address is already used by another role');
    await assertUsableImage(db, b.coverImageId);
    const set: string[] = [];
    const vals: unknown[] = [id];
    for (const [k, [col, json]] of Object.entries(COLS)) {
      if ((b as any)[k] === undefined) continue;
      vals.push(json ? j((b as any)[k]) : (b as any)[k]);
      set.push(`${col} = $${vals.length}`);
    }
    if (!set.length) return { role: roleDto(before) };
    let r = (await db.query(`UPDATE roles SET ${set.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`, vals)).rows[0];
    if (b.coverImageId !== undefined) { await syncImageUrls(db); r = (await db.query('SELECT * FROM roles WHERE id = $1', [id])).rows[0]; }
    // Record price/validity changes explicitly — they are business-critical.
    const changed = Object.fromEntries(Object.keys(b).filter((k) => JSON.stringify((roleDto(before) as any)[k]) !== JSON.stringify((b as any)[k])).map((k) => [k, { from: (roleDto(before) as any)[k], to: (b as any)[k] }]));
    const pricingKeys = ['feeCents', 'renewalFeeCents', 'taxRateBps', 'discountType', 'discountValue', 'discountEndsAt', 'validityValue', 'validityUnit', 'currency'];
    const action = Object.keys(changed).some((k) => pricingKeys.includes(k)) ? 'admin.role_pricing_changed' : 'admin.role_updated';
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action, entityType: 'role', entityId: id, ip: clientIp(req), requestId: req.id, meta: { changed } });
    return { role: roleDto(r) };
  });

  app.post('/admin/roles/:id/publish', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const r = (await db.query('SELECT * FROM roles WHERE id = $1', [id])).rows[0];
    if (!r) throw notFound('Role');
    if (!r.form_id) throw badRequest('Attach a registration form before publishing this role');
    if (!(await publishedSnapshot(db, r.form_id))) throw new AppError('UNPROCESSABLE', 'The attached registration form must be published first');
    const u = (await db.query(`UPDATE roles SET status = 'published', published_at = COALESCE(published_at, now()), updated_at = now() WHERE id = $1 RETURNING *`, [id])).rows[0];
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.role_published', entityType: 'role', entityId: id, ip: clientIp(req), requestId: req.id });
    await bus.publish('RolePublished', { roleId: id, name: u.name, slug: u.slug });
    return { role: roleDto(u) };
  });

  app.post('/admin/roles/:id/unpublish', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const u = (await db.query(`UPDATE roles SET status = 'draft', updated_at = now() WHERE id = $1 RETURNING *`, [id])).rows[0];
    if (!u) throw notFound('Role');
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.role_unpublished', entityType: 'role', entityId: id, ip: clientIp(req), requestId: req.id });
    return { role: roleDto(u) };
  });

  /** Roles are never hard-deleted once used: registrations reference them. */
  app.post('/admin/roles/:id/archive', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const u = (await db.query(`UPDATE roles SET status = 'archived', updated_at = now() WHERE id = $1 RETURNING *`, [id])).rows[0];
    if (!u) throw notFound('Role');
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.role_archived', entityType: 'role', entityId: id, ip: clientIp(req), requestId: req.id });
    return { role: roleDto(u) };
  });

  app.put('/admin/roles/order', async (req) => {
    requireAdmin(req);
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()) }), req.body);
    for (let i = 0; i < ids.length; i++) await db.query('UPDATE roles SET sort_order = $2 WHERE id = $1', [ids[i], i]);
    return { ok: true };
  });
}
