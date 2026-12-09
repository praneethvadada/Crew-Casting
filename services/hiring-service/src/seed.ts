import { fileURLToPath } from 'node:url';
import { createDb, createLogger, migrate, withTx, type DbClient } from '@ccs/shared';
import { config } from './config.js';
import { buildSnapshot, j } from './modules/forms-repo.js';
import { MASTER_FORM, ROLES, toOptions, type SeedForm } from './seed-data.js';

const log = createLogger('hiring-seed');
const db = createDb(config.DATABASE_URL);
await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);

async function createForm(tx: DbClient, f: SeedForm): Promise<string> {
  const existing = (await tx.query('SELECT id FROM forms WHERE name = $1 AND archived_at IS NULL', [f.name])).rows[0];
  if (existing) return existing.id;
  const form = (await tx.query('INSERT INTO forms (name, kind, description) VALUES ($1,$2,$3) RETURNING id', [f.name, f.kind, f.description ?? null])).rows[0];
  const v = (await tx.query(`INSERT INTO form_versions (form_id, version, status) VALUES ($1, 1, 'draft') RETURNING id`, [form.id])).rows[0];
  for (const [si, step] of f.steps.entries()) {
    const s = (await tx.query('INSERT INTO form_steps (version_id, key, title, description, position) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [v.id, `step_${si + 1}`, step.title, step.description ?? null, si])).rows[0];
    for (const [ci, sec] of step.sections.entries()) {
      const c = (await tx.query('INSERT INTO form_sections (step_id, version_id, key, title, description, position, conditions) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [s.id, v.id, `s${si + 1}_${ci + 1}`, sec.title, sec.description ?? null, ci, j(sec.conditions)])).rows[0];
      for (const [fi, fld] of sec.fields.entries()) {
        await tx.query(
          `INSERT INTO form_fields (section_id, version_id, key, type, label, description, placeholder, required, validation, options, media, conditions, visibility, width, config, position)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
          [c.id, v.id, fld.key, fld.type, fld.label, fld.description ?? null, fld.placeholder ?? null, fld.required ?? false, j(fld.validation ?? {}),
            j(toOptions(fld.options) ?? []), j(fld.media ?? {}), j(fld.conditions), fld.visibility ?? 'public', fld.width ?? 'full', j(fld.config ?? {}), fi],
        );
      }
    }
  }
  const snapshot = await buildSnapshot(tx, v.id);
  await tx.query(`UPDATE form_versions SET status = 'published', snapshot = $2, published_at = now(), notes = 'Initial configuration' WHERE id = $1`, [v.id, snapshot]);
  log.info({ form: f.name }, 'form created & published');
  return form.id;
}

await withTx(db, async (tx) => {
  await createForm(tx, MASTER_FORM);
  for (const [i, r] of ROLES.entries()) {
    const formId = await createForm(tx, r.form);
    await tx.query(
      `INSERT INTO roles (slug, icon, name, tagline, description, status, requires_verification, sort_order, form_id, requirements, currency, fee_cents, tax_rate_bps, tax_label, validity_value, validity_unit, published_at)
       VALUES ($1,$2,$3,$4,$5,'published',$6,$7,$8,$9,'CAD',$10,1300,'HST',$11,$12, now())
       ON CONFLICT (slug) DO NOTHING`,
      [r.slug, r.icon, r.name, r.tagline, r.description, r.requiresVerification ?? false, i, formId, j(r.requirements), r.feeCents, r.validity[0], r.validity[1]],
    );
  }
});
log.info('hiring seed complete');
await db.end();
