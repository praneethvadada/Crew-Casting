import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Queue } from 'bullmq';
import { z } from 'zod';
import {
  AppError, audit, badRequest, clientIp, forbidden, isAdmin, notFound, pagination, parse, requireAdmin, requireAuth,
  type AuthContext, type Db, type EventBus, type MediaCategory,
} from '@ccs/shared';
import { config } from './config.js';
import { CATEGORY_RULES, categorize, defaultClassification } from './rules.js';
import { PREFIX, getText, head, presignGet, presignUpload } from './storage.js';

type Audience = 'owner' | 'admin' | 'casting';
const MAX_ASSETS_PER_USER = 400;
/** Admin-uploaded platform imagery: auto-approved and publicly servable once ready. */
const PLATFORM_CONTEXTS = ['role', 'requirement', 'site'];

/** Who may see an asset. Restricted documents are never visible to casting audiences. */
function canView(a: any, viewer: AuthContext): boolean {
  if (a.status === 'deleted') return false;
  if (a.owner_user_id === viewer.userId) return true;
  if (isAdmin(viewer.role)) return true;
  if (PLATFORM_CONTEXTS.includes(a.context)) return a.status === 'ready';
  if (viewer.role === 'casting') return a.classification === 'public' && a.approved && a.status === 'ready';
  return false;
}

function allowedFor(a: any, audience: Audience) {
  if (a.status === 'deleted') return false;
  if (audience === 'casting') return a.classification === 'public' && a.approved && a.status === 'ready';
  return true;
}

async function signed(a: any) {
  const v = a.variants ?? {};
  const pick = (...names: string[]) => names.map((n) => v[n]).find(Boolean) as string | undefined;
  const out: Record<string, unknown> = {
    id: a.id, category: a.category, classification: a.classification, status: a.status, approved: a.approved, context: a.context,
    fieldKey: a.field_key, registrationId: a.registration_id, label: a.label, filename: a.original_filename, mimeType: a.declared_mime,
    extension: a.extension, sizeBytes: Number(a.size_bytes), width: a.width, height: a.height, durationSec: a.duration_sec ? Number(a.duration_sec) : null,
    error: a.error, sortOrder: a.sort_order, createdAt: a.created_at,
  };
  if (a.status !== 'ready') return out;
  if (a.category === 'image') {
    const variants: Record<string, string> = {};
    for (const [name, key] of [['thumb', pick('thumb')], ['small', pick('small', 'thumb')], ['medium', pick('medium', 'small', 'thumb')], ['large', pick('large', 'medium', 'small')]] as const) {
      if (key) variants[name] = await presignGet(key);
    }
    out.variants = variants;
    out.url = variants.large ?? variants.medium;
    out.thumbUrl = variants.thumb;
  } else if (a.category === 'video') {
    if (v.poster) out.posterUrl = await presignGet(v.poster);
    if (v.thumb) out.thumbUrl = await presignGet(v.thumb);
    if (v.hls) out.hlsUrl = `/api/v1/media/assets/${a.id}/hls/master.m3u8`;
    if (v.progressive) out.url = await presignGet(v.progressive, { contentType: a.declared_mime });
    out.renditions = v.renditions ?? [];
  } else {
    out.url = await presignGet(a.s3_key, { contentType: a.declared_mime });
    out.downloadUrl = await presignGet(a.s3_key, { downloadName: a.original_filename });
  }
  return out;
}

export function registerRoutes(app: FastifyInstance, db: Db, bus: EventBus, queue: Queue) {
  const load = async (id: string) => {
    const a = (await db.query('SELECT * FROM media_assets WHERE id = $1', [id])).rows[0];
    if (!a || a.status === 'deleted') throw notFound('File');
    return a;
  };

  async function logSensitiveAccess(req: FastifyRequest, viewer: AuthContext, a: any) {
    if (a.owner_user_id !== viewer.userId && a.classification !== 'public') {
      await audit(db, {
        actorId: viewer.userId, actorRole: viewer.role,
        action: a.classification === 'restricted' ? 'admin.restricted_document_viewed' : 'media.private_asset_viewed',
        entityType: 'media', entityId: a.id, subjectUserId: a.owner_user_id, ip: clientIp(req), requestId: req.id,
      });
    }
  }

  // ── Upload flow: request → direct browser PUT to S3 → complete ───────────
  app.post('/uploads', async (req, reply) => {
    const auth = requireAuth(req);
    const b = parse(z.object({
      filename: z.string().min(1).max(255),
      mimeType: z.string().min(3).max(120),
      sizeBytes: z.number().int().positive(),
      context: z.enum(['profile', 'registration', 'general', 'identity', 'role', 'requirement', 'site']).default('general'),
      registrationId: z.string().uuid().optional(),
      fieldKey: z.string().max(60).optional(),
      classification: z.enum(['public', 'private', 'restricted']).optional(),
      label: z.string().max(120).optional(),
    }), req.body);
    if (PLATFORM_CONTEXTS.includes(b.context) && !isAdmin(auth.role)) throw forbidden('Only administrators can upload platform images');

    const ext = (b.filename.split('.').pop() ?? '').toLowerCase();
    const category = categorize(ext, b.mimeType.toLowerCase());
    if (!category) throw badRequest('This file type is not supported', { accepted: Object.values(CATEGORY_RULES).flatMap((r) => r.ext) });
    const rules = CATEGORY_RULES[category];
    if (!rules.mime.includes(b.mimeType.toLowerCase()) && !(category === 'document' && b.mimeType === 'application/octet-stream')) {
      throw badRequest('The file type does not match its extension');
    }
    if (b.sizeBytes > rules.maxBytes) throw badRequest(`This ${category} is too large (maximum ${Math.round(rules.maxBytes / 1024 ** 2)} MB)`);

    const count = (await db.query(`SELECT count(*)::int AS n FROM media_assets WHERE owner_user_id = $1 AND status <> 'deleted'`, [auth.userId])).rows[0].n;
    if (count >= MAX_ASSETS_PER_USER) throw new AppError('CONFLICT', 'You have reached the maximum number of files. Remove unused files to upload more.');

    // Owners can make a file more private, never less (restricted stays restricted).
    const baseClass = defaultClassification(category, b.context);
    const classification = baseClass === 'restricted' ? 'restricted' : b.classification ?? baseClass;
    const id = (await db.query('SELECT gen_random_uuid() AS id')).rows[0].id as string;
    const key = `${PREFIX[classification]}/${auth.userId}/${id}/original.${ext}`;
    const a = (await db.query(
      `INSERT INTO media_assets (id, owner_user_id, context, registration_id, field_key, category, classification, s3_key, original_filename, extension, declared_mime, size_bytes, label, approved)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [id, auth.userId, b.context, b.registrationId ?? null, b.fieldKey ?? null, category, classification, key, b.filename, ext, b.mimeType, b.sizeBytes, b.label ?? null, PLATFORM_CONTEXTS.includes(b.context)],
    )).rows[0];
    const url = await presignUpload(key, b.mimeType, b.sizeBytes);
    return reply.status(201).send({ asset: await signed(a), upload: { method: 'PUT', url, headers: { 'Content-Type': b.mimeType }, expiresInSeconds: 900 } });
  });

  app.post('/uploads/:id/complete', async (req) => {
    const auth = requireAuth(req);
    const a = await load((req.params as any).id);
    if (a.owner_user_id !== auth.userId) throw notFound('File');
    if (a.status !== 'pending_upload') return { asset: await signed(a) };
    let size: number;
    try {
      size = Number((await head(a.s3_key)).ContentLength ?? 0);
    } catch {
      throw badRequest('The upload has not finished yet');
    }
    if (size !== Number(a.size_bytes)) throw badRequest('The uploaded file is incomplete. Please try again.');
    const u = (await db.query(`UPDATE media_assets SET status = 'processing', uploaded_at = now(), updated_at = now() WHERE id = $1 RETURNING *`, [a.id])).rows[0];
    await queue.add('process', { assetId: a.id }, { jobId: `process-${a.id}`, attempts: 3, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 500, removeOnFail: 1000 });
    await bus.publish('MediaUploaded', { assetId: a.id, userId: auth.userId, category: a.category });
    if (a.classification === 'restricted') await audit(db, { actorId: auth.userId, action: 'media.sensitive_document_uploaded', entityType: 'media', entityId: a.id, subjectUserId: auth.userId, ip: clientIp(req), requestId: req.id });
    return { asset: await signed(u) };
  });

  // ── Library ───────────────────────────────────────────────────────────────
  app.get('/me/assets', async (req) => {
    const auth = requireAuth(req);
    const q = req.query as Record<string, string>;
    const where = [`owner_user_id = $1`, `status NOT IN ('deleted','pending_upload')`];
    const params: unknown[] = [auth.userId];
    for (const [k, col] of [['context', 'context'], ['registrationId', 'registration_id'], ['category', 'category'], ['fieldKey', 'field_key']] as const) {
      if (q[k]) { params.push(q[k]); where.push(`${col} = $${params.length}`); }
    }
    const rows = (await db.query(`SELECT * FROM media_assets WHERE ${where.join(' AND ')} ORDER BY sort_order, created_at DESC LIMIT 500`, params)).rows;
    const usage = (await db.query(`SELECT coalesce(sum(size_bytes),0)::bigint AS bytes, count(*)::int AS n FROM media_assets WHERE owner_user_id = $1 AND status <> 'deleted'`, [auth.userId])).rows[0];
    return { items: await Promise.all(rows.map(signed)), usage: { bytes: Number(usage.bytes), files: usage.n, maxFiles: MAX_ASSETS_PER_USER } };
  });

  /** Batch metadata for rendering previews inside forms (owner/admin). */
  app.post('/assets/batch', async (req) => {
    const auth = requireAuth(req);
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(200) }), req.body);
    if (!ids.length) return { items: [] };
    const rows = (await db.query('SELECT * FROM media_assets WHERE id = ANY($1::uuid[])', [ids])).rows.filter((a) => canView(a, auth));
    return { items: await Promise.all(rows.map(signed)) };
  });

  app.get('/assets/:id', async (req) => {
    const auth = requireAuth(req);
    const a = await load((req.params as any).id);
    if (!canView(a, auth)) throw notFound('File');
    await logSensitiveAccess(req, auth, a);
    return { asset: await signed(a) };
  });

  app.patch('/assets/:id', async (req) => {
    const auth = requireAuth(req);
    const a = await load((req.params as any).id);
    if (a.owner_user_id !== auth.userId) throw notFound('File');
    const b = parse(z.object({ label: z.string().max(120).nullable().optional(), sortOrder: z.number().int().optional() }), req.body);
    const u = (await db.query(`UPDATE media_assets SET label = CASE WHEN $2::boolean THEN $3 ELSE label END, sort_order = COALESCE($4, sort_order), updated_at = now() WHERE id = $1 RETURNING *`,
      [a.id, b.label !== undefined, b.label ?? null, b.sortOrder ?? null])).rows[0];
    return { asset: await signed(u) };
  });

  app.post('/assets/reorder', async (req) => {
    const auth = requireAuth(req);
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(200) }), req.body);
    for (let i = 0; i < ids.length; i++) await db.query('UPDATE media_assets SET sort_order = $3 WHERE id = $1 AND owner_user_id = $2', [ids[i], auth.userId, i]);
    return { ok: true };
  });

  app.delete('/assets/:id', async (req) => {
    const auth = requireAuth(req);
    const a = await load((req.params as any).id);
    if (a.owner_user_id !== auth.userId && !isAdmin(auth.role)) throw notFound('File');
    await db.query(`UPDATE media_assets SET status = 'deleted', deleted_at = now(), updated_at = now() WHERE id = $1`, [a.id]);
    await queue.add('purge', { prefix: a.s3_key.replace(/original\.[^/]+$/, '') }, { delay: 60_000, attempts: 5, backoff: { type: 'exponential', delay: 30_000 }, removeOnComplete: true });
    await audit(db, { actorId: auth.userId, actorRole: auth.role, action: 'media.deleted', entityType: 'media', entityId: a.id, subjectUserId: a.owner_user_id, ip: clientIp(req), requestId: req.id });
    return { ok: true };
  });

  // ── Adaptive streaming (HLS). Segments are served via short-lived signed URLs. ──
  app.get('/assets/:id/hls/master.m3u8', async (req, reply) => {
    const auth = requireAuth(req);
    const a = await load((req.params as any).id);
    if (!canView(a, auth) || !a.variants?.hls) throw notFound('Video');
    reply.header('content-type', 'application/vnd.apple.mpegurl').header('cache-control', 'private, no-store');
    return getText(a.variants.hls);
  });

  app.get('/assets/:id/hls/:rendition/index.m3u8', async (req, reply) => {
    const auth = requireAuth(req);
    const { id, rendition } = req.params as { id: string; rendition: string };
    const a = await load(id);
    if (!canView(a, auth) || !(a.variants?.renditions ?? []).includes(rendition)) throw notFound('Video');
    const base = a.variants.hls.replace(/master\.m3u8$/, `${rendition}/`);
    const playlist = await getText(`${base}index.m3u8`);
    const lines = await Promise.all(playlist.split('\n').map(async (l) => (l && !l.startsWith('#') ? presignGet(`${base}${l.trim()}`, { ttl: 3 * 3600 }) : l)));
    reply.header('content-type', 'application/vnd.apple.mpegurl').header('cache-control', 'private, no-store');
    return lines.join('\n');
  });

  /** Platform imagery (role covers, casting call images) for public pages. */
  app.get('/public/assets/:id', async (req, reply) => {
    const a = (await db.query(`SELECT * FROM media_assets WHERE id = $1 AND context IN ('role','requirement','site') AND status = 'ready'`, [(req.params as any).id])).rows[0];
    if (!a) throw notFound('Image');
    const variant = ((req.query as any).variant ?? 'large') as string;
    const key = a.variants?.[variant] ?? a.variants?.large ?? a.variants?.medium ?? a.s3_key;
    reply.header('cache-control', 'public, max-age=300');
    return reply.redirect(await presignGet(key, { ttl: 900 }), 302);
  });

  // ── Admin ─────────────────────────────────────────────────────────────────
  app.get('/admin/assets', async (req) => {
    requireAdmin(req);
    const q = req.query as Record<string, string>;
    const { page, pageSize, offset } = pagination(q);
    const where = [`status <> 'deleted'`];
    const params: unknown[] = [];
    for (const [k, col] of [['userId', 'owner_user_id'], ['status', 'status'], ['category', 'category'], ['classification', 'classification']] as const) {
      if (q[k]) { params.push(q[k]); where.push(`${col} = $${params.length}`); }
    }
    if (q.approved) { params.push(q.approved === 'true'); where.push(`approved = $${params.length}`); }
    const w = where.join(' AND ');
    const total = (await db.query(`SELECT count(*)::int AS n FROM media_assets WHERE ${w}`, params)).rows[0].n;
    params.push(pageSize, offset);
    const rows = (await db.query(`SELECT * FROM media_assets WHERE ${w} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params)).rows;
    // Restricted documents are listed but not signed here; opening one is audited.
    const items = await Promise.all(rows.map(async (a) => (a.classification === 'restricted' ? { ...(await signed({ ...a, status: a.status === 'ready' ? 'locked' : a.status })), status: a.status, ownerUserId: a.owner_user_id } : { ...(await signed(a)), ownerUserId: a.owner_user_id })));
    return { items, total, page, pageSize };
  });

  app.post('/admin/assets/:id/moderate', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ action: z.enum(['approve', 'reject', 'unapprove']), note: z.string().max(500).optional() }), req.body);
    const a = await load((req.params as any).id);
    const u = (await db.query(
      `UPDATE media_assets SET approved = $2, status = CASE WHEN $3 THEN 'rejected' ELSE status END, moderation_note = $4, updated_at = now() WHERE id = $1 RETURNING *`,
      [a.id, b.action === 'approve', b.action === 'reject', b.note ?? null],
    )).rows[0];
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: `admin.media_${b.action}`, entityType: 'media', entityId: a.id, subjectUserId: a.owner_user_id, ip: clientIp(req), requestId: req.id, meta: { note: b.note } });
    if (b.action === 'reject') await bus.publish('MediaProcessingCompleted', { assetId: a.id, userId: a.owner_user_id, status: 'rejected', error: b.note ?? 'This file was removed by our moderation team.' });
    return { asset: await signed(u) };
  });

  app.get('/admin/stats', async (req) => {
    requireAdmin(req);
    const r = (await db.query(`SELECT category, count(*)::int AS n, coalesce(sum(size_bytes),0)::bigint AS bytes,
        count(*) FILTER (WHERE status IN ('failed','rejected'))::int AS failed, count(*) FILTER (WHERE status = 'processing')::int AS processing,
        count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS new7
      FROM media_assets WHERE status <> 'deleted' GROUP BY category`)).rows;
    const pending = (await db.query(`SELECT count(*)::int AS n FROM media_assets WHERE status = 'ready' AND NOT approved AND classification = 'public'`)).rows[0].n;
    return { byCategory: r, awaitingApproval: pending };
  });

  app.get('/admin/audit', async (req) => {
    requireAdmin(req);
    const rows = (await db.query('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200')).rows;
    return { items: rows };
  });

  // ── Internal ──────────────────────────────────────────────────────────────
  app.post('/internal/assets/lookup', async (req) => {
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(500) }), req.body);
    if (!ids.length) return { assets: [] };
    const rows = (await db.query(`SELECT * FROM media_assets WHERE id = ANY($1::uuid[]) AND status <> 'deleted'`, [ids])).rows;
    return {
      assets: rows.map((a) => ({
        id: a.id, ownerUserId: a.owner_user_id, category: a.category as MediaCategory, mimeType: a.declared_mime,
        sizeBytes: Number(a.size_bytes), extension: a.extension, status: a.status, classification: a.classification, context: a.context,
      })),
    };
  });

  app.post('/internal/assets/resolve', async (req) => {
    const b = parse(z.object({ ids: z.array(z.string().uuid()).max(500), audience: z.enum(['owner', 'admin', 'casting']), requesterId: z.string().uuid(), ownerId: z.string().uuid().optional() }), req.body);
    if (!b.ids.length) return { assets: [] };
    const rows = (await db.query(`SELECT * FROM media_assets WHERE id = ANY($1::uuid[]) ORDER BY sort_order, created_at`, [b.ids])).rows
      .filter((a) => (!b.ownerId || a.owner_user_id === b.ownerId) && allowedFor(a, b.audience));
    return { assets: await Promise.all(rows.map(signed)) };
  });
}
