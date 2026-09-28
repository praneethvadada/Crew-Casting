import { fileURLToPath } from 'node:url';
import { createDb, createLogger, migrate, withTx, type DbClient } from '@ccs/shared';
import { config } from './config.js';
import { buildSnapshot, j } from './modules/forms-repo.js';
import { syncImageUrls } from './modules/images.js';
import { MASTER_FORM, PLACEHOLDER_RIGHTS, REQUIREMENTS, ROLES, SITE_PLACEHOLDERS, toOptions, type SeedForm } from './seed-data.js';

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

/** Library entry for a temporary design image (never served in production). */
async function placeholderImage(tx: DbClient, title: string, url: string, alt = ''): Promise<string> {
  const found = (await tx.query('SELECT id FROM brand_images WHERE source_url = $1', [url])).rows[0];
  if (found) {
    // Complete placeholder records created by the 002 migration from older covers.
    await tx.query(
      `UPDATE brand_images SET license_type = $2, copyright_owner = $3, usage_restrictions = $4, alt = CASE WHEN alt = '' THEN $5 ELSE alt END
       WHERE id = $1 AND is_placeholder AND copyright_owner IS NULL`,
      [found.id, PLACEHOLDER_RIGHTS.license_type, PLACEHOLDER_RIGHTS.copyright_owner, PLACEHOLDER_RIGHTS.usage_restrictions, alt],
    );
    return found.id;
  }
  return (await tx.query(
    `INSERT INTO brand_images (title, source_url, alt, origin, is_placeholder, license_type, license_source, copyright_owner, usage_restrictions)
     VALUES ($1,$2,$3,'placeholder',true,$4,$5,$6,$7) RETURNING id`,
    [title, url, alt, PLACEHOLDER_RIGHTS.license_type, `https://unsplash.com/photos/${url.match(/photo-[\w-]+/)?.[0] ?? ''}`, PLACEHOLDER_RIGHTS.copyright_owner, PLACEHOLDER_RIGHTS.usage_restrictions],
  )).rows[0].id;
}

await withTx(db, async (tx) => {
  await createForm(tx, MASTER_FORM);
  for (const s of SITE_PLACEHOLDERS) {
    const id = await placeholderImage(tx, s.title, s.url, s.alt);
    await tx.query('INSERT INTO site_image_slots (key, image_id) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING', [s.key, id]);
  }
  for (const [i, r] of ROLES.entries()) {
    const formId = await createForm(tx, r.form);
    const cover = await placeholderImage(tx, `${r.name} — cover (placeholder)`, r.cover, `${r.name} — casting category photograph`);
    await tx.query(
      `INSERT INTO roles (slug, name, tagline, description, cover_image_id, status, requires_verification, sort_order, form_id, requirements, currency, fee_cents, tax_rate_bps, tax_label, validity_value, validity_unit, published_at)
       VALUES ($1,$2,$3,$4,$5,'published',$6,$7,$8,$9,'CAD',$10,1300,'HST',$11,$12, now())
       ON CONFLICT (slug) DO NOTHING`,
      [r.slug, r.name, r.tagline, r.description, cover, r.requiresVerification ?? false, i, formId, j(r.requirements), r.feeCents, r.validity[0], r.validity[1]],
    );
  }
  const count = (await tx.query('SELECT count(*)::int AS n FROM casting_requirements')).rows[0].n;
  if (!count) {
    for (const q of REQUIREMENTS) {
      const role = (await tx.query('SELECT id FROM roles WHERE slug = $1', [q.role])).rows[0];
      const day = (n: number) => new Date(Date.now() + n * 86_400_000);
      const cover = await placeholderImage(tx, `${q.production} — cover (placeholder)`, q.cover, `${q.production} — production photograph`);
      await tx.query(
        `INSERT INTO casting_requirements (title, production, production_type, description, role_id, location_city, location_province, age_min, age_max, genders, skills, shoot_start, shoot_end, shoot_details, compensation, deadline, status, cover_image_id, published_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'open',$17, now())`,
        [q.title, q.production, q.productionType, q.description, role?.id ?? null, q.city, q.province, q.ageMin, q.ageMax, q.genders, q.skills,
          day(q.shootDays[0]).toISOString().slice(0, 10), day(q.shootDays[1]).toISOString().slice(0, 10), q.shootDetails, q.compensation, day(q.deadlineDays), cover],
      );
    }
  }
  // Placeholder records migrated from older covers get the same rights note.
  await tx.query(
    `UPDATE brand_images SET license_type = $1, copyright_owner = $2, usage_restrictions = $3,
       license_source = COALESCE(license_source, 'https://unsplash.com/photos/' || substring(source_url FROM 'photo-[A-Za-z0-9-]+'))
     WHERE is_placeholder AND copyright_owner IS NULL AND source_url LIKE 'https://images.unsplash.com/%'`,
    [PLACEHOLDER_RIGHTS.license_type, PLACEHOLDER_RIGHTS.copyright_owner, PLACEHOLDER_RIGHTS.usage_restrictions],
  );
  await syncImageUrls(tx);
});
log.info('hiring seed complete');
await db.end();
