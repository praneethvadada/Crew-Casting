import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, audit, badRequest, clientIp, conflict, notFound, pagination, parse, requireAdmin, requireAuth, requireRole, type AuthContext, type Db, type EventBus } from '@ccs/shared';
import { fieldIndex, projectForViewer, type FormSnapshot } from '@ccs/shared/form-engine';
import { versionSnapshot } from './forms-repo.js';
import { assertUsableImage, syncImageUrls } from './images.js';
import { collectMedia, type Clients } from './registrations.js';
import { effectiveStatus } from './lifecycle.js';

const ACTIVE = `g.status IN ('active','expiring_soon') AND (g.expires_at IS NULL OR g.expires_at > now())`;
const STAFF = ['admin', 'super_admin', 'casting'] as const;

interface ResolvedAsset { id: string; category: string; status: string; fieldKey?: string; url?: string; thumbUrl?: string; posterUrl?: string; hlsUrl?: string; variants?: Record<string, string>; filename?: string; mimeType?: string; width?: number; height?: number; durationSec?: number }

function requirementDto(r: any) {
  return {
    id: r.id, title: r.title, production: r.production, productionType: r.production_type, description: r.description,
    roleId: r.role_id, roleName: r.role_name, roleSlug: r.role_slug, locationCity: r.location_city, locationProvince: r.location_province,
    ageMin: r.age_min, ageMax: r.age_max, genders: r.genders, skills: r.skills, experienceLevel: r.experience_level,
    shootStart: r.shoot_start, shootEnd: r.shoot_end, shootDetails: r.shoot_details, compensation: r.compensation,
    additionalRequirements: r.additional_requirements, deadline: r.deadline, status: r.status, coverImageUrl: r.cover_image_url, coverImageId: r.cover_image_id,
    createdAt: r.created_at, publishedAt: r.published_at, applicationCount: r.application_count,
  };
}

const requirementInput = z.object({
  title: z.string().trim().min(2).max(160),
  production: z.string().trim().min(1).max(160),
  productionType: z.string().max(60).nullish(),
  description: z.string().max(8000).nullish(),
  roleId: z.string().uuid().nullish(),
  locationCity: z.string().max(80).nullish(),
  locationProvince: z.string().max(80).nullish(),
  ageMin: z.number().int().min(0).max(120).nullish(),
  ageMax: z.number().int().min(0).max(120).nullish(),
  genders: z.array(z.string()).max(10).optional(),
  skills: z.array(z.string().max(60)).max(30).optional(),
  experienceLevel: z.string().max(60).nullish(),
  shootStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  shootEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  shootDetails: z.string().max(4000).nullish(),
  compensation: z.string().max(400).nullish(),
  additionalRequirements: z.string().max(4000).nullish(),
  deadline: z.string().datetime().nullish(),
  coverImageId: z.string().uuid().nullish(),
});
const REQ_COLS: Record<string, string> = {
  title: 'title', production: 'production', productionType: 'production_type', description: 'description', roleId: 'role_id',
  locationCity: 'location_city', locationProvince: 'location_province', ageMin: 'age_min', ageMax: 'age_max', genders: 'genders',
  skills: 'skills', experienceLevel: 'experience_level', shootStart: 'shoot_start', shootEnd: 'shoot_end', shootDetails: 'shoot_details',
  compensation: 'compensation', additionalRequirements: 'additional_requirements', deadline: 'deadline', coverImageId: 'cover_image_id',
};

export function registerCastingRoutes(app: FastifyInstance, db: Db, bus: EventBus, c: Clients) {
  /**
   * Composes a casting profile: master profile + every active role registration,
   * projected for the viewer. Contact details, private and restricted fields and
   * sensitive documents never reach a casting audience.
   */
  async function composeProfile(userId: string, audience: 'owner' | 'admin' | 'casting', requester: AuthContext, preview = false) {
    const projection = preview ? 'casting' : audience;
    const { profiles, form: masterForm } = await c.account.post<{ profiles: any[]; form: FormSnapshot | null }>('/internal/profiles/batch', { userIds: [userId], viewer: projection });
    const profile = profiles[0];
    if (!profile) throw notFound('Profile');

    const regs = (await db.query(
      `SELECT g.*, r.name AS role_name, r.slug AS role_slug, r.cover_image_url, r.expiring_soon_days FROM registrations g JOIN roles r ON r.id = g.role_id
       WHERE g.user_id = $1 ${projection === 'casting' ? `AND ${ACTIVE}` : ''} ORDER BY g.activated_at NULLS LAST`, [userId],
    )).rows;

    const roles = [];
    const mediaIds = new Set<string>(masterForm ? collectMedia(masterForm, profile.data) : []);
    if (profile.headshotAssetId) mediaIds.add(profile.headshotAssetId);
    for (const g of regs) {
      const form = g.form_version_id ? await versionSnapshot(db, g.form_version_id) : null;
      const data = form ? projectForViewer(form, g.data, projection) : {};
      if (form) collectMedia(form, data).forEach((id) => mediaIds.add(id));
      roles.push({
        registrationId: g.id, roleId: g.role_id, roleName: g.role_name, roleSlug: g.role_slug, coverImageUrl: g.cover_image_url,
        status: effectiveStatus(g, g.expiring_soon_days), expiresAt: g.expires_at, activatedAt: g.activated_at,
        answers: form ? describeAnswers(form, data) : [],
      });
    }

    const { assets } = await c.media.post<{ assets: ResolvedAsset[] }>('/internal/assets/resolve', {
      ids: [...mediaIds], audience: projection, requesterId: requester.userId, ownerId: userId,
    });
    return {
      profile: { ...profile, answers: masterForm ? describeAnswers(masterForm, profile.data) : [] },
      roles,
      media: assets,
      audience: projection,
    };
  }

  app.get('/me/casting-profile', async (req) => {
    const auth = requireAuth(req);
    const preview = (req.query as any).as !== 'owner';
    return composeProfile(auth.userId, 'owner', auth, preview);
  });

  // ── Talent search (admin / casting professionals) ────────────────────────
  app.get('/admin/talent', async (req) => {
    const staff = requireRole(req, STAFF);
    const q = req.query as Record<string, string>;
    const { page, pageSize, offset } = pagination(q);
    const params: unknown[] = [];
    let roleFilter = '';
    if (q.roleId) { params.push(q.roleId); roleFilter = `AND g.role_id = $${params.length}`; }
    const regs = (await db.query(
      `SELECT g.user_id, array_agg(json_build_object('roleId', r.id, 'name', r.name, 'slug', r.slug, 'expiresAt', g.expires_at)) AS roles
       FROM registrations g JOIN roles r ON r.id = g.role_id WHERE ${ACTIVE} ${roleFilter} GROUP BY g.user_id`, params,
    )).rows;
    if (!regs.length) return { items: [], total: 0, page, pageSize };
    const { profiles } = await c.account.post<{ profiles: any[] }>('/internal/profiles/batch', { userIds: regs.map((r) => r.user_id), viewer: staff.role === 'casting' ? 'casting' : 'admin' });
    const text = (q.q ?? '').toLowerCase();
    const filtered = profiles.filter((p) =>
      (!text || `${p.name} ${p.city ?? ''}`.toLowerCase().includes(text)) &&
      (!q.city || (p.city ?? '').toLowerCase() === q.city.toLowerCase()) &&
      (!q.province || (p.province ?? '').toLowerCase() === q.province.toLowerCase()) &&
      (!q.gender || (p.gender ?? '').toLowerCase() === q.gender.toLowerCase()) &&
      (!q.ageMin || (p.age != null && p.age >= Number(q.ageMin))) &&
      (!q.ageMax || (p.age != null && p.age <= Number(q.ageMax))),
    );
    const byUser = new Map(regs.map((r) => [r.user_id, r.roles]));
    const pageItems = filtered.sort((a, b) => a.name.localeCompare(b.name)).slice(offset, offset + pageSize);
    const heads = pageItems.map((p) => p.headshotAssetId).filter(Boolean);
    const { assets } = heads.length
      ? await c.media.post<{ assets: ResolvedAsset[] }>('/internal/assets/resolve', { ids: heads, audience: 'casting', requesterId: staff.userId })
      : { assets: [] as ResolvedAsset[] };
    const headUrl = new Map(assets.map((a) => [a.id, a.variants?.medium ?? a.url]));
    return {
      items: pageItems.map((p) => ({ userId: p.userId, name: p.name, age: p.age, gender: p.gender, city: p.city, province: p.province, headshotUrl: headUrl.get(p.headshotAssetId) ?? null, roles: byUser.get(p.userId) ?? [] })),
      total: filtered.length, page, pageSize,
    };
  });

  app.get('/admin/talent/:userId', async (req) => {
    const staff = requireRole(req, STAFF);
    const { userId } = req.params as { userId: string };
    const audience = staff.role === 'casting' ? 'casting' : 'admin';
    if (audience === 'casting') {
      const active = await db.query(`SELECT 1 FROM registrations g WHERE g.user_id = $1 AND ${ACTIVE}`, [userId]);
      if (!active.rowCount) throw notFound('Talent profile');
    }
    const result = await composeProfile(userId, audience, staff);
    await audit(db, { actorId: staff.userId, actorRole: staff.role, action: 'casting.profile_accessed', entityType: 'profile', entityId: userId, subjectUserId: userId, ip: clientIp(req), requestId: req.id });
    return result;
  });

  // ── Casting requirements (admin) ──────────────────────────────────────────
  const REQ_SELECT = `SELECT q.*, r.name AS role_name, r.slug AS role_slug, (SELECT count(*)::int FROM applications a WHERE a.requirement_id = q.id AND a.status <> 'withdrawn') AS application_count
    FROM casting_requirements q LEFT JOIN roles r ON r.id = q.role_id`;

  app.get('/admin/requirements', async (req) => {
    requireRole(req, STAFF);
    const s = (req.query as any).status;
    const rows = (await db.query(`${REQ_SELECT} ${s ? 'WHERE q.status = $1' : ''} ORDER BY q.created_at DESC`, s ? [s] : [])).rows;
    return { items: rows.map(requirementDto) };
  });

  app.get('/admin/requirements/:id', async (req) => {
    requireRole(req, STAFF);
    const r = (await db.query(`${REQ_SELECT} WHERE q.id = $1`, [(req.params as any).id])).rows[0];
    if (!r) throw notFound('Casting requirement');
    const apps = (await db.query('SELECT * FROM applications WHERE requirement_id = $1 ORDER BY created_at DESC', [r.id])).rows;
    const { profiles } = apps.length ? await c.account.post<{ profiles: any[] }>('/internal/profiles/batch', { userIds: apps.map((a) => a.user_id), viewer: 'admin' }) : { profiles: [] };
    const byUser = new Map(profiles.map((p) => [p.userId, p]));
    return {
      requirement: requirementDto(r),
      applications: apps.map((a) => ({ id: a.id, userId: a.user_id, status: a.status, note: a.note, createdAt: a.created_at, name: byUser.get(a.user_id)?.name, city: byUser.get(a.user_id)?.city, age: byUser.get(a.user_id)?.age })),
    };
  });

  app.post('/admin/requirements', async (req, reply) => {
    const staff = requireRole(req, STAFF);
    const b = parse(requirementInput, req.body);
    await assertUsableImage(db, b.coverImageId);
    const cols = ['created_by'];
    const vals: unknown[] = [staff.userId];
    for (const [k, col] of Object.entries(REQ_COLS)) if ((b as any)[k] !== undefined) { cols.push(col); vals.push((b as any)[k]); }
    let r = (await db.query(`INSERT INTO casting_requirements (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`, vals)).rows[0];
    if (r.cover_image_id) { await syncImageUrls(db); r = (await db.query('SELECT * FROM casting_requirements WHERE id = $1', [r.id])).rows[0]; }
    await audit(db, { actorId: staff.userId, actorRole: staff.role, action: 'casting.requirement_created', entityType: 'requirement', entityId: r.id, ip: clientIp(req), requestId: req.id });
    return reply.status(201).send({ requirement: requirementDto(r) });
  });

  app.patch('/admin/requirements/:id', async (req) => {
    const staff = requireRole(req, STAFF);
    const b = parse(requirementInput.partial(), req.body);
    await assertUsableImage(db, b.coverImageId);
    const set: string[] = [];
    const vals: unknown[] = [(req.params as any).id];
    for (const [k, col] of Object.entries(REQ_COLS)) if ((b as any)[k] !== undefined) { vals.push((b as any)[k]); set.push(`${col} = $${vals.length}`); }
    if (!set.length) throw badRequest('Nothing to update');
    let r = (await db.query(`UPDATE casting_requirements SET ${set.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`, vals)).rows[0];
    if (!r) throw notFound('Casting requirement');
    if (b.coverImageId !== undefined) { await syncImageUrls(db); r = (await db.query('SELECT * FROM casting_requirements WHERE id = $1', [r.id])).rows[0]; }
    await audit(db, { actorId: staff.userId, actorRole: staff.role, action: 'casting.requirement_updated', entityType: 'requirement', entityId: r.id, ip: clientIp(req), requestId: req.id });
    return { requirement: requirementDto(r) };
  });

  /** Opening a requirement notifies every talent with an active registration for its role. */
  app.post('/admin/requirements/:id/status', async (req) => {
    const staff = requireRole(req, STAFF);
    const { status } = parse(z.object({ status: z.enum(['draft', 'open', 'closed', 'archived']) }), req.body);
    const before = (await db.query('SELECT status FROM casting_requirements WHERE id = $1', [(req.params as any).id])).rows[0];
    if (!before) throw notFound('Casting requirement');
    const r = (await db.query(`UPDATE casting_requirements SET status = $2, published_at = CASE WHEN $2 = 'open' THEN COALESCE(published_at, now()) ELSE published_at END, updated_at = now() WHERE id = $1 RETURNING *`, [(req.params as any).id, status])).rows[0];
    const full = (await db.query(`${REQ_SELECT} WHERE q.id = $1`, [r.id])).rows[0];
    if (status === 'open' && before.status !== 'open') {
      await bus.publish('CastingRequirementCreated', { requirementId: r.id, title: r.title, roleId: r.role_id, roleName: full.role_name });
      const targets = (await db.query(`SELECT DISTINCT g.user_id FROM registrations g WHERE ${ACTIVE} ${r.role_id ? 'AND g.role_id = $1' : ''}`, r.role_id ? [r.role_id] : [])).rows;
      for (const t of targets) {
        await bus.publish('NotificationRequested', {
          userId: t.user_id, type: 'opportunity', title: `New casting: ${r.title}`,
          body: `${r.production}${full.role_name ? ` is looking for a ${full.role_name}` : ' has a new casting call'}${r.location_city ? ` in ${r.location_city}` : ''}.`,
          link: `/studio/opportunities/${r.id}`, email: true,
        });
      }
    }
    await audit(db, { actorId: staff.userId, actorRole: staff.role, action: 'casting.requirement_status', entityType: 'requirement', entityId: r.id, ip: clientIp(req), requestId: req.id, meta: { status } });
    return { requirement: requirementDto(full) };
  });

  /** Suggested matches: active registrations for the role filtered by the requirement's criteria. */
  app.get('/admin/requirements/:id/matches', async (req) => {
    const staff = requireRole(req, STAFF);
    const r = (await db.query('SELECT * FROM casting_requirements WHERE id = $1', [(req.params as any).id])).rows[0];
    if (!r) throw notFound('Casting requirement');
    const regs = (await db.query(`SELECT DISTINCT g.user_id FROM registrations g WHERE ${ACTIVE} ${r.role_id ? 'AND g.role_id = $1' : ''}`, r.role_id ? [r.role_id] : [])).rows;
    if (!regs.length) return { items: [] };
    const { profiles } = await c.account.post<{ profiles: any[] }>('/internal/profiles/batch', { userIds: regs.map((x) => x.user_id), viewer: staff.role === 'casting' ? 'casting' : 'admin' });
    const scored = profiles.map((p) => {
      let score = 0; const reasons: string[] = [];
      if (r.age_min != null || r.age_max != null) {
        if (p.age != null && (r.age_min == null || p.age >= r.age_min) && (r.age_max == null || p.age <= r.age_max)) { score += 2; reasons.push('Age range'); }
        else return null;
      }
      if (r.genders?.length) {
        if (p.gender && r.genders.map((g: string) => g.toLowerCase()).includes(p.gender.toLowerCase())) { score += 1; reasons.push('Gender'); }
        else return null;
      }
      if (r.location_city && p.city?.toLowerCase() === r.location_city.toLowerCase()) { score += 2; reasons.push('Same city'); }
      else if (r.location_province && p.province?.toLowerCase() === r.location_province.toLowerCase()) { score += 1; reasons.push('Same province'); }
      const skills: string[] = Object.values(p.data ?? {}).flat().filter((v): v is string => typeof v === 'string').map((v) => v.toLowerCase());
      const matchedSkills = (r.skills ?? []).filter((s: string) => skills.includes(s.toLowerCase()));
      if (matchedSkills.length) { score += matchedSkills.length; reasons.push(`Skills: ${matchedSkills.join(', ')}`); }
      return { userId: p.userId, name: p.name, age: p.age, city: p.city, province: p.province, gender: p.gender, headshotAssetId: p.headshotAssetId, score, reasons };
    }).filter(Boolean) as any[];
    scored.sort((a, b) => b.score - a.score);
    const heads = scored.slice(0, 60).map((s) => s.headshotAssetId).filter(Boolean);
    const { assets } = heads.length ? await c.media.post<{ assets: ResolvedAsset[] }>('/internal/assets/resolve', { ids: heads, audience: 'casting', requesterId: staff.userId }) : { assets: [] as ResolvedAsset[] };
    const url = new Map(assets.map((a) => [a.id, a.variants?.medium ?? a.url]));
    return { items: scored.slice(0, 60).map((s) => ({ ...s, headshotUrl: url.get(s.headshotAssetId) ?? null })) };
  });

  app.patch('/admin/applications/:id', async (req) => {
    const staff = requireRole(req, STAFF);
    const { status } = parse(z.object({ status: z.enum(['submitted', 'shortlisted', 'declined']) }), req.body);
    const a = (await db.query(`UPDATE applications SET status = $2, updated_at = now() WHERE id = $1 RETURNING *`, [(req.params as any).id, status])).rows[0];
    if (!a) throw notFound('Application');
    await audit(db, { actorId: staff.userId, actorRole: staff.role, action: 'casting.application_status', entityType: 'application', entityId: a.id, subjectUserId: a.user_id, ip: clientIp(req), requestId: req.id, meta: { status } });
    return { application: a };
  });

  // ── Opportunities (talent) ────────────────────────────────────────────────
  /** Public teaser for the website: headline details only, no requirements detail. */
  app.get('/opportunities/featured', async () => {
    const rows = (await db.query(
      `${REQ_SELECT} WHERE q.status = 'open' AND (q.deadline IS NULL OR q.deadline > now()) ORDER BY q.published_at DESC NULLS LAST LIMIT 6`,
    )).rows;
    return {
      items: rows.map((r) => ({
        id: r.id, title: r.title, production: r.production, productionType: r.production_type, roleName: r.role_name, roleSlug: r.role_slug,
        locationCity: r.location_city, locationProvince: r.location_province, shootStart: r.shoot_start, shootEnd: r.shoot_end,
        deadline: r.deadline, coverImageUrl: r.cover_image_url,
      })),
    };
  });

  app.get('/opportunities', async (req) => {
    const auth = requireAuth(req);
    const myRoles = (await db.query(`SELECT g.role_id, g.id FROM registrations g WHERE g.user_id = $1 AND ${ACTIVE}`, [auth.userId])).rows;
    const roleIds = myRoles.map((r) => r.role_id);
    const rows = (await db.query(
      `${REQ_SELECT} WHERE q.status = 'open' AND (q.deadline IS NULL OR q.deadline > now()) ORDER BY (q.role_id = ANY($1::uuid[])) DESC NULLS LAST, q.deadline NULLS LAST`, [roleIds],
    )).rows;
    const applied = new Map((await db.query('SELECT requirement_id, status FROM applications WHERE user_id = $1', [auth.userId])).rows.map((a) => [a.requirement_id, a.status]));
    return {
      items: rows.map((r) => ({ ...requirementDto(r), applicationCount: undefined, eligible: !r.role_id || roleIds.includes(r.role_id), myApplication: applied.get(r.id) ?? null })),
    };
  });

  app.get('/opportunities/:id', async (req) => {
    const auth = requireAuth(req);
    const r = (await db.query(`${REQ_SELECT} WHERE q.id = $1 AND q.status IN ('open','closed')`, [(req.params as any).id])).rows[0];
    if (!r) throw notFound('Opportunity');
    const eligible = !r.role_id || (await db.query(`SELECT 1 FROM registrations g WHERE g.user_id = $1 AND g.role_id = $2 AND ${ACTIVE}`, [auth.userId, r.role_id])).rowCount! > 0;
    const app_ = (await db.query('SELECT status, note, created_at FROM applications WHERE requirement_id = $1 AND user_id = $2', [r.id, auth.userId])).rows[0];
    return { opportunity: { ...requirementDto(r), applicationCount: undefined }, eligible, myApplication: app_ ?? null };
  });

  app.post('/opportunities/:id/apply', async (req, reply) => {
    const auth = requireAuth(req);
    const { note } = parse(z.object({ note: z.string().max(2000).optional() }), req.body ?? {});
    const r = (await db.query(`SELECT * FROM casting_requirements WHERE id = $1 AND status = 'open' AND (deadline IS NULL OR deadline > now())`, [(req.params as any).id])).rows[0];
    if (!r) throw new AppError('CONFLICT', 'This casting call is no longer accepting submissions');
    let regId: string | null = null;
    if (r.role_id) {
      const g = (await db.query(`SELECT g.id FROM registrations g WHERE g.user_id = $1 AND g.role_id = $2 AND ${ACTIVE}`, [auth.userId, r.role_id])).rows[0];
      if (!g) throw new AppError('FORBIDDEN', 'An active registration for this role is required to submit');
      regId = g.id;
    }
    const existing = (await db.query('SELECT * FROM applications WHERE requirement_id = $1 AND user_id = $2', [r.id, auth.userId])).rows[0];
    if (existing && existing.status !== 'withdrawn') throw conflict('You have already submitted for this casting call');
    const a = existing
      ? (await db.query(`UPDATE applications SET status = 'submitted', note = $2, updated_at = now() WHERE id = $1 RETURNING *`, [existing.id, note ?? null])).rows[0]
      : (await db.query('INSERT INTO applications (requirement_id, user_id, registration_id, note) VALUES ($1,$2,$3,$4) RETURNING *', [r.id, auth.userId, regId, note ?? null])).rows[0];
    return reply.status(201).send({ application: a });
  });

  app.post('/opportunities/:id/withdraw', async (req) => {
    const auth = requireAuth(req);
    const r = await db.query(`UPDATE applications SET status = 'withdrawn', updated_at = now() WHERE requirement_id = $1 AND user_id = $2 RETURNING id`, [(req.params as any).id, auth.userId]);
    if (!r.rowCount) throw notFound('Submission');
    return { ok: true };
  });
}

/** Human-readable label/value pairs for rendering a profile without the form UI. */
export function describeAnswers(form: FormSnapshot, data: Record<string, unknown>) {
  const idx = fieldIndex(form);
  const out: { key: string; label: string; type: string; section: string; value: unknown; display: string }[] = [];
  for (const step of form.steps) for (const sec of step.sections) for (const f of sec.fields) {
    const v = data[f.key];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    const field = idx.get(f.key)!;
    const opt = (x: unknown) => field.options?.find((o) => o.value === x)?.label ?? String(x);
    let display: string;
    if (Array.isArray(v)) display = ['image', 'images', 'video', 'videos', 'pdf', 'pdfs', 'document', 'documents', 'media'].includes(f.type) ? `${v.length} file(s)` : v.map(opt).join(', ');
    else if (typeof v === 'boolean') display = v ? 'Yes' : 'No';
    else if (typeof v === 'object') {
      const o = v as Record<string, unknown>;
      display = f.type === 'date_range' ? `${o.start} – ${o.end}` : f.type === 'consent' ? 'Accepted' : f.type === 'signature' ? 'Signed' : Object.values(o).filter((x) => typeof x === 'string' && x).join(', ');
    } else if (f.type === 'height') display = `${v} cm`;
    else display = f.options?.length ? opt(v) : String(v);
    out.push({ key: f.key, label: f.label, type: f.type, section: sec.title, value: v, display });
  }
  return out;
}
