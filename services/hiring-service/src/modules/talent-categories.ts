import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { audit, badRequest, clientIp, parse, requireAdmin, requireAuth, withTx, type Db, type DbClient } from '@ccs/shared';
import { buildSnapshot, ensureDraft, lintSnapshot, publishedSnapshot, draftVersionId } from './forms-repo.js';

export type CategoryMode = 'single' | 'multiple';
export interface Category { slug: string; label: string; enabled: boolean; sortOrder: number }

export async function loadCategories(db: Db | DbClient): Promise<{ mode: CategoryMode; categories: Category[] }> {
  const rows = (await db.query('SELECT slug, label, enabled, sort_order FROM talent_categories ORDER BY sort_order, label')).rows;
  const m = (await db.query(`SELECT value FROM settings WHERE key = 'talentCategoryMode'`)).rows[0]?.value;
  return {
    mode: m === 'single' ? 'single' : 'multiple',
    categories: rows.map((r) => ({ slug: r.slug, label: r.label, enabled: r.enabled, sortOrder: r.sort_order })),
  };
}

const toSlug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'category';

export function registerTalentCategoryRoutes(app: FastifyInstance, db: Db) {
  /** What a member sees in the Master Profile: enabled categories and whether one or many may be chosen. */
  app.get('/talent-categories', async (req) => {
    requireAuth(req);
    const { mode, categories } = await loadCategories(db);
    return { mode, categories: categories.filter((c) => c.enabled).map((c) => ({ slug: c.slug, label: c.label })) };
  });

  /** Everything, for other services (validation, labels). */
  app.get('/internal/talent-categories', async () => loadCategories(db));

  app.get('/admin/talent-categories', async (req) => {
    requireAdmin(req);
    return loadCategories(db);
  });

  app.put('/admin/talent-categories', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({
      mode: z.enum(['single', 'multiple']),
      categories: z.array(z.object({ slug: z.string().max(60).optional(), label: z.string().trim().min(1).max(60), enabled: z.boolean() })).min(1).max(40),
    }), req.body);
    const labels = b.categories.map((c) => c.label.toLowerCase());
    if (new Set(labels).size !== labels.length) throw badRequest('Two categories have the same name');
    if (!b.categories.some((c) => c.enabled)) throw badRequest('Keep at least one category enabled');
    await withTx(db, async (tx) => {
      const taken = new Set((await tx.query('SELECT slug FROM talent_categories')).rows.map((r) => r.slug as string));
      for (const [i, c] of b.categories.entries()) {
        if (c.slug && taken.has(c.slug)) {
          await tx.query('UPDATE talent_categories SET label = $2, enabled = $3, sort_order = $4 WHERE slug = $1', [c.slug, c.label, c.enabled, i]);
        } else {
          let slug = toSlug(c.label); let n = 2;
          while (taken.has(slug)) slug = `${toSlug(c.label)}-${n++}`;
          taken.add(slug);
          await tx.query('INSERT INTO talent_categories (slug, label, enabled, sort_order) VALUES ($1,$2,$3,$4)', [slug, c.label, c.enabled, i]);
        }
      }
      await tx.query(`INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('talentCategoryMode', $1::jsonb, $2, now())
                      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [JSON.stringify(b.mode), admin.userId]);
    });
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.talent_categories_changed', ip: clientIp(req), requestId: req.id, meta: { mode: b.mode, count: b.categories.length } });
    return loadCategories(db);
  });
}

/**
 * One-time: makes sure the published Master Profile asks for the talent category.
 * New installs get it from the seed; existing ones get it here, published as a new
 * form version. A flag stops it from being re-added if an admin later removes it.
 */
export async function ensureTalentCategoryField(db: Db, log: { info: (o: object, m: string) => void }) {
  const FLAG = 'migration.talentCategoryField';
  if ((await db.query('SELECT 1 FROM settings WHERE key = $1', [FLAG])).rowCount) return;
  const setFlag = () => db.query(`INSERT INTO settings (key, value) VALUES ($1, 'true') ON CONFLICT (key) DO NOTHING`, [FLAG]);
  const form = (await db.query(`SELECT id FROM forms WHERE kind = 'master_profile' AND archived_at IS NULL ORDER BY created_at LIMIT 1`)).rows[0];
  if (!form) return;
  const published = await publishedSnapshot(db, form.id);
  if (!published) return;
  const has = published.steps.some((s) => s.sections.some((x) => x.fields.some((f) => f.type === 'talent_category')));
  if (has) { await setFlag(); return; }
  if (await draftVersionId(db, form.id)) { log.info({}, 'talent category field not added: the Master Profile form has unpublished draft changes'); return; }
  await withTx(db, async (tx) => {
    const draftId = await ensureDraft(tx, form.id);
    const step = (await tx.query('SELECT id FROM form_steps WHERE version_id = $1 ORDER BY position LIMIT 1', [draftId])).rows[0];
    if (!step) return;
    await tx.query('UPDATE form_sections SET position = position + 1 WHERE step_id = $1 AND position >= 1', [step.id]);
    const sec = (await tx.query(
      `INSERT INTO form_sections (step_id, version_id, key, title, description, position) VALUES ($1,$2,'talent_categories','Your category',$3,1) RETURNING id`,
      [step.id, draftId, 'Casting teams search by category, so choose the kinds of work you do.'],
    )).rows[0];
    await tx.query(
      `INSERT INTO form_fields (section_id, version_id, key, type, label, description, required, validation, options, media, visibility, width, config, position)
       VALUES ($1,$2,'talent_categories','talent_category','Categories',$3,true,'{}','[]','{}','public','full','{}',0)`,
      [sec.id, draftId, 'Choose the categories that describe your work.'],
    );
    const snapshot = await buildSnapshot(tx, draftId);
    const problems = lintSnapshot(snapshot);
    if (problems.length) throw new Error(`Could not publish talent category field: ${problems.join('; ')}`);
    await tx.query(`UPDATE form_versions SET status = 'archived' WHERE form_id = $1 AND status = 'published'`, [form.id]);
    await tx.query(`UPDATE form_versions SET status = 'published', snapshot = $2, notes = 'Added talent categories', published_at = now() WHERE id = $1`, [draftId, snapshot]);
    await tx.query('UPDATE forms SET updated_at = now() WHERE id = $1', [form.id]);
  });
  await setFlag();
  log.info({}, 'Master Profile now asks for talent categories (published as a new version)');
}
