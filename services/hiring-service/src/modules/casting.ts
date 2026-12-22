import type { FastifyInstance } from 'fastify';
import { audit, clientIp, notFound, pagination, requireAuth, requireRole, type AuthContext, type Db } from '@ccs/shared';
import { fieldIndex, projectForViewer, richTextToPlain, type FormSnapshot } from '@ccs/shared/form-engine';
import { versionSnapshot } from './forms-repo.js';
import { collectMedia, type Clients } from './registrations.js';
import { effectiveStatus } from './lifecycle.js';
import { loadCategories } from './talent-categories.js';
import { isRolesEnabled } from './admin.js';

const ACTIVE = `g.status IN ('active','expiring_soon') AND (g.expires_at IS NULL OR g.expires_at > now())`;
const STAFF = ['admin', 'super_admin', 'casting'] as const;

interface ResolvedAsset { id: string; category: string; status: string; fieldKey?: string; url?: string; thumbUrl?: string; posterUrl?: string; hlsUrl?: string; variants?: Record<string, string>; filename?: string; mimeType?: string; width?: number; height?: number; durationSec?: number }

/** Casting profiles and talent search. Productions browse profiles; the studio contacts talent via Messages. */
export function registerCastingRoutes(app: FastifyInstance, db: Db, c: Clients) {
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
    const catLabels = new Map((await loadCategories(db)).categories.map((x) => [x.slug, x.label]));
    profile.talentCategoryLabels = (profile.talentCategories ?? []).map((x: string) => catLabels.get(x) ?? x);

    const rolesOn = await isRolesEnabled(db);
    const regs = !rolesOn ? [] : (await db.query(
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
      profile: { ...profile, answers: masterForm ? describeAnswers(masterForm, profile.data, catLabels) : [] },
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
    const catLabels = new Map((await loadCategories(db)).categories.map((x) => [x.slug, x.label]));
    const itemOf = (p: any, roles: unknown[], headUrl: Map<string, string | undefined>) => ({
      userId: p.userId, castingVisible: p.castingVisible !== false, name: p.name, age: p.age, gender: p.gender, city: p.city, province: p.province,
      categories: (p.talentCategories ?? []).map((x: string) => ({ slug: x, label: catLabels.get(x) ?? x })),
      headshotUrl: headUrl.get(p.headshotAssetId) ?? null, roles,
    });
    const headshots = async (items: any[]) => {
      const heads = items.map((p) => p.headshotAssetId).filter(Boolean);
      const { assets } = heads.length
        ? await c.media.post<{ assets: ResolvedAsset[] }>('/internal/assets/resolve', { ids: heads, audience: 'casting', requesterId: staff.userId })
        : { assets: [] as ResolvedAsset[] };
      return new Map(assets.map((a) => [a.id, a.variants?.medium ?? a.url]));
    };

    // Casting roles off: talent are found by their Master Profile and categories, not by a role registration.
    if (!(await isRolesEnabled(db))) {
      const num = (v?: string) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Math.min(120, Math.max(0, Math.trunc(Number(v)))) : undefined);
      const found = await c.account.post<{ total: number; profiles: any[] }>('/internal/profiles/search', {
        viewer: staff.role === 'casting' ? 'casting' : 'admin',
        q: q.q || undefined, category: q.category || undefined, city: q.city || undefined, province: q.province || undefined, gender: q.gender || undefined,
        ageMin: num(q.ageMin), ageMax: num(q.ageMax), limit: pageSize, offset,
      });
      const headUrl = await headshots(found.profiles);
      return { items: found.profiles.map((p) => itemOf(p, [], headUrl)), total: found.total, page, pageSize };
    }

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
      // Talent who withdrew casting-visibility consent are hidden from casting professionals.
      (staff.role !== 'casting' || p.castingVisible !== false) &&
      (!text || `${p.name} ${p.city ?? ''}`.toLowerCase().includes(text)) &&
      (!q.city || (p.city ?? '').toLowerCase() === q.city.toLowerCase()) &&
      (!q.province || (p.province ?? '').toLowerCase() === q.province.toLowerCase()) &&
      (!q.gender || (p.gender ?? '').toLowerCase() === q.gender.toLowerCase()) &&
      (!q.category || (p.talentCategories ?? []).includes(q.category)) &&
      (!q.ageMin || (p.age != null && p.age >= Number(q.ageMin))) &&
      (!q.ageMax || (p.age != null && p.age <= Number(q.ageMax))),
    );
    const byUser = new Map(regs.map((r) => [r.user_id, r.roles]));
    const pageItems = filtered.sort((a, b) => a.name.localeCompare(b.name)).slice(offset, offset + pageSize);
    const headUrl = await headshots(pageItems);
    return { items: pageItems.map((p) => itemOf(p, byUser.get(p.userId) ?? [], headUrl)), total: filtered.length, page, pageSize };
  });

  app.get('/admin/talent/:userId', async (req) => {
    const staff = requireRole(req, STAFF);
    const { userId } = req.params as { userId: string };
    const audience = staff.role === 'casting' ? 'casting' : 'admin';
    const rolesOn = await isRolesEnabled(db);
    if (audience === 'casting' && rolesOn) {
      const active = await db.query(`SELECT 1 FROM registrations g WHERE g.user_id = $1 AND ${ACTIVE}`, [userId]);
      if (!active.rowCount) throw notFound('Talent profile');
    }
    const result = await composeProfile(userId, audience, staff);
    if (audience === 'casting' && (result.profile.castingVisible === false || (!rolesOn && !result.profile.completedAt))) throw notFound('Talent profile');
    await audit(db, { actorId: staff.userId, actorRole: staff.role, action: 'casting.profile_accessed', entityType: 'profile', entityId: userId, subjectUserId: userId, ip: clientIp(req), requestId: req.id });
    return result;
  });

}

/** Human-readable label/value pairs for rendering a profile without the form UI. */
export function describeAnswers(form: FormSnapshot, data: Record<string, unknown>, categoryLabels?: Map<string, string>) {
  const idx = fieldIndex(form);
  const out: { key: string; label: string; type: string; section: string; value: unknown; display: string }[] = [];
  for (const step of form.steps) for (const sec of step.sections) for (const f of sec.fields) {
    const v = data[f.key];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    const field = idx.get(f.key)!;
    const opt = (x: unknown) => (f.type === 'talent_category' ? categoryLabels?.get(String(x)) : undefined) ?? field.options?.find((o) => o.value === x)?.label ?? String(x);
    let display: string;
    if (Array.isArray(v)) display = ['image', 'images', 'video', 'videos', 'pdf', 'pdfs', 'document', 'documents', 'media'].includes(f.type) ? `${v.length} file(s)` : v.map(opt).join(', ');
    else if (typeof v === 'boolean') display = v ? 'Yes' : 'No';
    else if (typeof v === 'object') {
      const o = v as Record<string, unknown>;
      display = f.type === 'date_range' ? `${o.start} – ${o.end}` : f.type === 'consent' ? 'Accepted' : f.type === 'signature' ? 'Signed' : Object.values(o).filter((x) => typeof x === 'string' && x).join(', ');
    } else if (f.type === 'height') display = `${v} cm`;
    else if (f.type === 'rich_text') display = richTextToPlain(v);
    else display = f.options?.length ? opt(v) : String(v);
    out.push({ key: f.key, label: f.label, type: f.type, section: sec.title, value: v, display });
  }
  return out;
}
