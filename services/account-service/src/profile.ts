import {
  completion, validateSubmission, type FormData, type FormSnapshot, type MediaInfo,
} from '@ccs/shared/form-engine';
import type { AuthContext, Redis, ServiceClient } from '@ccs/shared';

export interface Clients { hiring: ServiceClient; media: ServiceClient; redis: Redis }

/** Published Master Profile form, cached briefly (forms change rarely). */
export async function masterForm(c: Clients): Promise<FormSnapshot | null> {
  const cached = await c.redis.get('cache:master-form');
  if (cached) return JSON.parse(cached);
  const { form } = await c.hiring.get<{ form: FormSnapshot | null }>('/internal/forms/master');
  if (form) await c.redis.set('cache:master-form', JSON.stringify(form), 'EX', 60);
  return form;
}

export async function mediaLookup(c: Clients, ids: string[], ownerId: string): Promise<Map<string, MediaInfo>> {
  if (!ids.length) return new Map();
  const { assets } = await c.media.post<{ assets: (MediaInfo & { ownerUserId: string })[] }>('/internal/assets/lookup', { ids });
  // Only the owner's own assets may be attached to their profile.
  return new Map(assets.filter((a) => a.ownerUserId === ownerId).map((a) => [a.id, a]));
}

export function collectMediaIds(form: FormSnapshot, data: FormData): string[] {
  const out: string[] = [];
  for (const s of form.steps) for (const sec of s.sections) for (const f of sec.fields) {
    const v = data[f.key];
    if (Array.isArray(v) && ['image', 'images', 'video', 'videos', 'pdf', 'pdfs', 'document', 'documents', 'media'].includes(f.type)) {
      out.push(...v.filter((x): x is string => typeof x === 'string'));
    }
  }
  return out;
}

/** Well-known master-profile keys projected into columns for search & display. */
export function projectColumns(data: FormData) {
  const loc = (data.location ?? {}) as Record<string, string>;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const headshot = Array.isArray(data.headshot) ? data.headshot[0] : Array.isArray(data.profile_photo) ? data.profile_photo[0] : null;
  return {
    first_name: str(data.first_name),
    last_name: str(data.last_name),
    display_name: str(data.stage_name),
    date_of_birth: str(data.date_of_birth),
    gender: str(data.gender),
    phone: str(data.phone),
    city: str(loc.city) ?? str(data.city),
    province: str(loc.province) ?? str(data.province),
    country: str(loc.country) ?? str(data.country),
    headshot_asset_id: typeof headshot === 'string' ? headshot : null,
    talent_categories: Array.isArray(data.talent_categories) ? data.talent_categories.filter((x): x is string => typeof x === 'string') : [],
  };
}

export async function validateProfile(
  c: Clients, auth: AuthContext, form: FormSnapshot, data: FormData, mode: 'partial' | 'full', stepKey?: string,
) {
  const media = await mediaLookup(c, collectMediaIds(form, data), auth.userId);
  const result = validateSubmission(form, data, { mode, stepKey, media });
  return { ...result, completion: completion(form, result.clean) };
}

export interface CategoryConfig { mode: 'single' | 'multiple'; categories: { slug: string; label: string; enabled: boolean }[] }

export async function categoryConfig(c: Clients): Promise<CategoryConfig> {
  return c.hiring.get<CategoryConfig>('/internal/talent-categories');
}

/** The chosen categories must exist and be enabled (ones the member already had stay allowed), and respect single/multiple. */
export function categoryProblem(cfg: CategoryConfig, chosen: string[], previous: string[]): string | null {
  if (cfg.mode === 'single' && chosen.length > 1) return 'Choose only one category';
  const allowed = new Set(cfg.categories.filter((x) => x.enabled).map((x) => x.slug));
  for (const s of previous) allowed.add(s);
  const known = new Set(cfg.categories.map((x) => x.slug));
  if (chosen.some((s) => !known.has(s) || !allowed.has(s))) return 'That category is not available';
  return null;
}
