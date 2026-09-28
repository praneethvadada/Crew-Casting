import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError, audit, clientIp, conflict, notFound, parse, requireAdmin, type AuthContext, type Db, type DbClient, type ServiceClient } from '@ccs/shared';
import { config } from '../config.js';

/**
 * Platform imagery and image rights. Every photograph on a public or brand
 * surface is a library entry carrying its rights record (owner, licence,
 * creator, restrictions, expiry, supporting document). Only images that are
 * active, within licence and — in production — not temporary placeholders are
 * ever served to the website.
 */

/** Named places on the website that show a photograph. Few, by design. */
export const SITE_SLOTS = [
  { key: 'home.hero', label: 'Homepage — opening photograph', hint: 'The one major cinematic photograph at the top of the homepage. Portrait (4:5) works best, at least 1600 px wide.' },
  { key: 'home.feature', label: 'Homepage — production photograph', hint: 'A real casting or production environment. Landscape, at least 2400 px wide.' },
  { key: 'home.closing', label: 'Homepage — closing photograph (optional)', hint: 'Optional. Without it, the homepage closes with typography only.' },
] as const;

export const ORIGINS = ['client_owned', 'commissioned', 'licensed_stock', 'generated', 'placeholder'] as const;

const hidePlaceholders = () => config.APP_ENV === 'production';

/** SQL for the URL an image may be served at, or NULL when it must not be shown. */
const servedUrl = (b: string) => `CASE WHEN ${b}.status = 'active'
  AND (${b}.license_expires_at IS NULL OR ${b}.license_expires_at >= current_date)
  AND (NOT ${b}.is_placeholder OR NOT $1::boolean)
  THEN COALESCE('/api/v1/media/public/assets/' || ${b}.asset_id::text, ${b}.source_url) END`;

/**
 * roles.cover_image_url and casting_requirements.cover_image_url hold the
 * resolved, servable URL of their library image (NULL when it may not be shown).
 * Re-run after any image or assignment change and on the lifecycle schedule so
 * licence expiry takes effect.
 */
export async function syncImageUrls(db: Db | DbClient) {
  const hide = hidePlaceholders();
  for (const table of ['roles', 'casting_requirements']) {
    await db.query(
      `UPDATE ${table} t SET cover_image_url = x.url
       FROM (SELECT t2.id, ${servedUrl('b')} AS url FROM ${table} t2 LEFT JOIN brand_images b ON b.id = t2.cover_image_id) x
       WHERE x.id = t.id AND t.cover_image_url IS DISTINCT FROM x.url`,
      [hide],
    );
  }
}

export async function assertUsableImage(db: Db | DbClient, id: string | null | undefined) {
  if (!id) return;
  const b = (await db.query(`SELECT status FROM brand_images WHERE id = $1`, [id])).rows[0];
  if (!b) throw notFound('Image');
  if (b.status !== 'active') throw new AppError('CONFLICT', 'This image is archived. Choose an active image from the library.');
}

const rawUrl = (b: any) => (b.asset_id ? `/api/v1/media/public/assets/${b.asset_id}` : b.source_url);

function issues(b: any): string[] {
  const out: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  if (b.is_placeholder) out.push('placeholder');
  else if (!b.origin || b.origin === 'placeholder' || !b.copyright_owner || !b.license_type) out.push('missing_rights');
  if (b.license_expires_at) {
    const exp = typeof b.license_expires_at === 'string' ? b.license_expires_at : new Date(b.license_expires_at).toISOString().slice(0, 10);
    if (exp < today) out.push('expired');
    else if (Date.parse(exp) - Date.now() < 60 * 86_400_000) out.push('expiring_soon');
  }
  if (!b.alt?.trim()) out.push('no_alt');
  return out;
}

function imageDto(b: any, usage: { type: string; id: string; name: string }[] = []) {
  const flags = issues(b);
  const shown = b.status === 'active' && !flags.includes('expired') && !(b.is_placeholder && hidePlaceholders());
  return {
    id: b.id, title: b.title, assetId: b.asset_id, sourceUrl: b.source_url, url: rawUrl(b), servedUrl: shown ? rawUrl(b) : null,
    alt: b.alt, origin: b.origin, copyrightOwner: b.copyright_owner, licenseSource: b.license_source, licenseType: b.license_type,
    creator: b.creator, usageRestrictions: b.usage_restrictions, licenseExpiresAt: b.license_expires_at, creditLine: b.credit_line,
    rightsDocumentAssetId: b.rights_document_asset_id, isPlaceholder: b.is_placeholder, status: b.status,
    createdAt: b.created_at, updatedAt: b.updated_at, issues: flags, usage,
  };
}

const text = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));
const imageInput = z.object({
  title: z.string().trim().min(1, 'Give the image a title').max(160),
  assetId: z.string().uuid().nullish(),
  sourceUrl: z.string().url().refine((v) => v.startsWith('https://'), 'Use an https:// address').nullish(),
  alt: z.string().trim().max(300).optional(),
  origin: z.enum(ORIGINS).nullish(),
  copyrightOwner: text(200),
  licenseSource: text(300),
  licenseType: text(200),
  creator: text(200),
  usageRestrictions: text(2000),
  licenseExpiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  creditLine: text(200),
  rightsDocumentAssetId: z.string().uuid().nullish(),
  isPlaceholder: z.boolean().optional(),
});

const COLS: Record<string, string> = {
  title: 'title', assetId: 'asset_id', sourceUrl: 'source_url', alt: 'alt', origin: 'origin', copyrightOwner: 'copyright_owner',
  licenseSource: 'license_source', licenseType: 'license_type', creator: 'creator', usageRestrictions: 'usage_restrictions',
  licenseExpiresAt: 'license_expires_at', creditLine: 'credit_line', rightsDocumentAssetId: 'rights_document_asset_id', isPlaceholder: 'is_placeholder',
};

/** A real (non-placeholder) image needs a rights record before it can be saved. */
function checkRights(m: Record<string, any>) {
  const fields: Record<string, string> = {};
  if (!m.asset_id && !m.source_url) fields.assetId = 'Upload the image file';
  if (m.is_placeholder) {
    if (m.origin && m.origin !== 'placeholder') fields.origin = 'Placeholders cannot have a licensed origin';
  } else {
    if (m.source_url) fields.sourceUrl = 'Licensed images must be uploaded, not linked. External links are only allowed for temporary placeholders.';
    if (!m.origin || m.origin === 'placeholder') fields.origin = 'Choose where the image comes from';
    if (!m.copyright_owner) fields.copyrightOwner = 'Enter the copyright owner';
    if (!m.license_type) fields.licenseType = 'Enter the licence type';
  }
  if (Object.keys(fields).length) throw new AppError('VALIDATION_FAILED', 'Complete the rights record for this image', { fields });
}

export function registerImageRoutes(app: FastifyInstance, db: Db, media: ServiceClient) {
  const log = (req: FastifyRequest, a: AuthContext, action: string, entityId: string, meta?: Record<string, unknown>) =>
    audit(db, { actorId: a.userId, actorRole: a.role, action, entityType: 'brand_image', entityId, ip: clientIp(req), requestId: req.id, meta });

  async function usageOf(ids: string[]) {
    const map = new Map<string, { type: string; id: string; name: string }[]>();
    if (!ids.length) return map;
    const rows = (await db.query(
      `SELECT cover_image_id AS image_id, 'role' AS type, id::text, name FROM roles WHERE cover_image_id = ANY($1::uuid[]) AND status <> 'archived'
       UNION ALL SELECT cover_image_id, 'casting_call', id::text, title FROM casting_requirements WHERE cover_image_id = ANY($1::uuid[]) AND status <> 'archived'
       UNION ALL SELECT image_id, 'site', key, key FROM site_image_slots WHERE image_id = ANY($1::uuid[])`,
      [ids],
    )).rows;
    const label = new Map<string, string>(SITE_SLOTS.map((s) => [s.key, s.label]));
    for (const r of rows) {
      const list = map.get(r.image_id) ?? [];
      list.push({ type: r.type, id: r.id, name: r.type === 'site' ? label.get(r.name) ?? r.name : r.name });
      map.set(r.image_id, list);
    }
    return map;
  }

  async function assertAsset(assetId: string | null | undefined, kind: 'image' | 'document') {
    if (!assetId) return;
    const { assets } = await media.post<{ assets: { id: string; category: string; status: string; context?: string }[] }>('/internal/assets/lookup', { ids: [assetId] });
    const a = assets[0];
    if (!a) throw new AppError('VALIDATION_FAILED', 'The uploaded file could not be found', { fields: { [kind === 'image' ? 'assetId' : 'rightsDocumentAssetId']: 'Upload the file again' } });
    if (kind === 'image' && (a.category !== 'image' || a.context !== 'site')) throw new AppError('VALIDATION_FAILED', 'Upload a photograph for the image library', { fields: { assetId: 'Must be an image uploaded to the library' } });
    if (['failed', 'rejected'].includes(a.status)) throw new AppError('VALIDATION_FAILED', 'The file could not be processed', { fields: { [kind === 'image' ? 'assetId' : 'rightsDocumentAssetId']: 'Upload a different file' } });
  }

  // ── Library ───────────────────────────────────────────────────────────────
  app.get('/admin/images', async (req) => {
    requireAdmin(req);
    const status = (req.query as any).status ?? 'active';
    const rows = (await db.query(`SELECT * FROM brand_images ${status === 'all' ? '' : 'WHERE status = $1'} ORDER BY updated_at DESC`, status === 'all' ? [] : [status])).rows;
    const usage = await usageOf(rows.map((r) => r.id));
    const items = rows.map((r) => imageDto(r, usage.get(r.id) ?? []));
    const active = items.filter((i) => i.status === 'active');
    const inUse = (i: (typeof items)[number]) => i.usage.length > 0;
    return {
      items,
      summary: {
        total: active.length,
        placeholdersInUse: active.filter((i) => inUse(i) && i.issues.includes('placeholder')).length,
        missingRights: active.filter((i) => i.issues.includes('missing_rights')).length,
        expiringSoon: active.filter((i) => i.issues.includes('expiring_soon')).length,
        expired: active.filter((i) => i.issues.includes('expired')).length,
        hidePlaceholders: hidePlaceholders(),
      },
    };
  });

  app.get('/admin/images/:id', async (req) => {
    requireAdmin(req);
    const b = (await db.query('SELECT * FROM brand_images WHERE id = $1', [(req.params as any).id])).rows[0];
    if (!b) throw notFound('Image');
    return { image: imageDto(b, (await usageOf([b.id])).get(b.id) ?? []) };
  });

  app.post('/admin/images', async (req, reply) => {
    const admin = requireAdmin(req);
    const b = parse(imageInput, req.body);
    const row: Record<string, any> = { alt: '', is_placeholder: false };
    for (const [k, col] of Object.entries(COLS)) if ((b as any)[k] !== undefined) row[col] = (b as any)[k];
    if (row.is_placeholder) row.origin = 'placeholder';
    checkRights(row);
    await assertAsset(row.asset_id, 'image');
    await assertAsset(row.rights_document_asset_id, 'document');
    const cols = Object.keys(row);
    const r = (await db.query(
      `INSERT INTO brand_images (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING *`,
      [...cols.map((c) => row[c]), admin.userId],
    )).rows[0];
    await log(req, admin, 'admin.image_created', r.id, { title: r.title, origin: r.origin, placeholder: r.is_placeholder });
    return reply.status(201).send({ image: imageDto(r) });
  });

  app.patch('/admin/images/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const b = parse(imageInput.partial(), req.body);
    const before = (await db.query('SELECT * FROM brand_images WHERE id = $1', [id])).rows[0];
    if (!before) throw notFound('Image');
    const next: Record<string, any> = { ...before };
    for (const [k, col] of Object.entries(COLS)) if ((b as any)[k] !== undefined) next[col] = (b as any)[k];
    if (next.is_placeholder) next.origin = 'placeholder';
    // A newly uploaded file replaces the external placeholder link.
    if (b.assetId && before.source_url) next.source_url = null;
    checkRights(next);
    if (b.assetId) await assertAsset(b.assetId, 'image');
    if (b.rightsDocumentAssetId) await assertAsset(b.rightsDocumentAssetId, 'document');
    const cols = Object.values(COLS);
    const r = (await db.query(
      `UPDATE brand_images SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, ...cols.map((c) => next[c] ?? (c === 'alt' ? '' : c === 'is_placeholder' ? false : null))],
    )).rows[0];
    await syncImageUrls(db);
    const changed = Object.keys(b).filter((k) => JSON.stringify(before[COLS[k]] ?? null) !== JSON.stringify(r[COLS[k]] ?? null));
    await log(req, admin, 'admin.image_updated', id, { changed });
    return { image: imageDto(r, (await usageOf([id])).get(id) ?? []) };
  });

  app.post('/admin/images/:id/archive', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const usage = (await usageOf([id])).get(id) ?? [];
    if (usage.length) throw conflict(`This image is in use (${usage.map((u) => u.name).join(', ')}). Replace it there first.`, { usage });
    const r = (await db.query(`UPDATE brand_images SET status = 'archived', updated_at = now() WHERE id = $1 RETURNING *`, [id])).rows[0];
    if (!r) throw notFound('Image');
    await log(req, admin, 'admin.image_archived', id);
    return { image: imageDto(r) };
  });

  app.post('/admin/images/:id/restore', async (req) => {
    const admin = requireAdmin(req);
    const r = (await db.query(`UPDATE brand_images SET status = 'active', updated_at = now() WHERE id = $1 RETURNING *`, [(req.params as any).id])).rows[0];
    if (!r) throw notFound('Image');
    await log(req, admin, 'admin.image_restored', r.id);
    return { image: imageDto(r) };
  });

  // ── Website slots ─────────────────────────────────────────────────────────
  app.get('/admin/site-images', async (req) => {
    requireAdmin(req);
    const rows = (await db.query(`SELECT s.key, b.* FROM site_image_slots s LEFT JOIN brand_images b ON b.id = s.image_id`)).rows;
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return {
      slots: SITE_SLOTS.map((s) => {
        const b = byKey.get(s.key);
        return { ...s, image: b?.id ? imageDto(b) : null };
      }),
    };
  });

  app.put('/admin/site-images/:key', async (req) => {
    const admin = requireAdmin(req);
    const { key } = req.params as { key: string };
    if (!SITE_SLOTS.some((s) => s.key === key)) throw notFound('Image slot');
    const { imageId } = parse(z.object({ imageId: z.string().uuid().nullable() }), req.body);
    await assertUsableImage(db, imageId);
    await db.query(
      `INSERT INTO site_image_slots (key, image_id, updated_by) VALUES ($1,$2,$3)
       ON CONFLICT (key) DO UPDATE SET image_id = $2, updated_by = $3, updated_at = now()`,
      [key, imageId, admin.userId],
    );
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.site_image_changed', entityType: 'site_image_slot', entityId: key, ip: clientIp(req), requestId: req.id, meta: { imageId } });
    return { ok: true };
  });

  /** Public: what each website slot shows right now (null = show the typographic fallback). */
  app.get('/site/images', async () => {
    const rows = (await db.query(
      `SELECT s.key, ${servedUrl('b')} AS url, b.alt, b.credit_line FROM site_image_slots s LEFT JOIN brand_images b ON b.id = s.image_id`,
      [hidePlaceholders()],
    )).rows;
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return {
      images: Object.fromEntries(SITE_SLOTS.map((s) => {
        const r = byKey.get(s.key);
        return [s.key, r?.url ? { url: r.url, alt: r.alt ?? '', credit: r.credit_line ?? null } : null];
      })),
    };
  });
}
