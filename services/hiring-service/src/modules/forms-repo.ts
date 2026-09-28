import type { DbClient } from '@ccs/shared';
import { AppError, notFound } from '@ccs/shared';
import { getFieldType, type FormField, type FormSnapshot } from '@ccs/shared/form-engine';

/** JSONB parameter: node-pg would send JS arrays as Postgres arrays, so always stringify. */
export const j = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v));

export const slugKey = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s-]+/g, '_').slice(0, 60) || 'field';

function fieldRow(f: any): FormField {
  return {
    id: f.id,
    key: f.key,
    type: f.type,
    label: f.label,
    description: f.description,
    placeholder: f.placeholder,
    required: f.required,
    defaultValue: f.default_value ?? undefined,
    validation: f.validation ?? {},
    options: f.options ?? [],
    media: f.media ?? {},
    conditions: f.conditions,
    visibility: f.visibility,
    width: f.width,
    config: f.config ?? {},
    enabled: f.enabled,
  };
}

/** Builds the full tree for a version from the normalized tables. */
export async function buildSnapshot(db: DbClient, versionId: string): Promise<FormSnapshot> {
  const v = (await db.query(
    `SELECT v.id, v.version, v.form_id, f.name, f.kind FROM form_versions v JOIN forms f ON f.id = v.form_id WHERE v.id = $1`,
    [versionId],
  )).rows[0];
  if (!v) throw notFound('Form version');
  // Sequential on purpose: `db` may be a single transaction client.
  const steps = await db.query('SELECT * FROM form_steps WHERE version_id = $1 ORDER BY position, key', [versionId]);
  const sections = await db.query('SELECT * FROM form_sections WHERE version_id = $1 ORDER BY position, key', [versionId]);
  const fields = await db.query('SELECT * FROM form_fields WHERE version_id = $1 ORDER BY position, key', [versionId]);
  return {
    formId: v.form_id,
    versionId: v.id,
    version: v.version,
    name: v.name,
    kind: v.kind,
    steps: steps.rows.map((s) => ({
      id: s.id,
      key: s.key,
      title: s.title,
      description: s.description,
      enabled: s.enabled,
      sections: sections.rows
        .filter((sec) => sec.step_id === s.id)
        .map((sec) => ({
          id: sec.id,
          key: sec.key,
          title: sec.title,
          description: sec.description,
          conditions: sec.conditions,
          enabled: sec.enabled,
          fields: fields.rows.filter((f) => f.section_id === sec.id).map(fieldRow),
        })),
    })),
  };
}

export async function publishedSnapshot(db: DbClient, formId: string): Promise<FormSnapshot | null> {
  const r = (await db.query(`SELECT snapshot FROM form_versions WHERE form_id = $1 AND status = 'published'`, [formId])).rows[0];
  return r?.snapshot ?? null;
}

export async function versionSnapshot(db: DbClient, versionId: string): Promise<FormSnapshot> {
  const r = (await db.query(`SELECT snapshot, status FROM form_versions WHERE id = $1`, [versionId])).rows[0];
  if (!r) throw notFound('Form version');
  return r.snapshot ?? buildSnapshot(db, versionId);
}

export async function draftVersionId(db: DbClient, formId: string): Promise<string | null> {
  return (await db.query(`SELECT id FROM form_versions WHERE form_id = $1 AND status = 'draft'`, [formId])).rows[0]?.id ?? null;
}

/** Deep-copies one version's tree into another (used for new drafts and restores). */
export async function copyTree(db: DbClient, fromVersionId: string, toVersionId: string) {
  const steps = (await db.query('SELECT * FROM form_steps WHERE version_id = $1', [fromVersionId])).rows;
  for (const s of steps) await copyStep(db, s.id, toVersionId, { keepKey: true, position: s.position });
}

export async function copyStep(db: DbClient, stepId: string, toVersionId: string, o: { keepKey: boolean; position: number }) {
  const s = (await db.query('SELECT * FROM form_steps WHERE id = $1', [stepId])).rows[0];
  const ns = (await db.query(
    `INSERT INTO form_steps (version_id, key, title, description, position, enabled) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [toVersionId, o.keepKey ? s.key : `${s.key}_copy_${Date.now().toString(36)}`, o.keepKey ? s.title : `${s.title} (copy)`, s.description, o.position, s.enabled],
  )).rows[0];
  const sections = (await db.query('SELECT * FROM form_sections WHERE step_id = $1 ORDER BY position', [stepId])).rows;
  for (const sec of sections) await copySection(db, sec.id, ns.id, toVersionId, { keepKey: o.keepKey, position: sec.position });
  return ns.id as string;
}

export async function copySection(db: DbClient, sectionId: string, toStepId: string, toVersionId: string, o: { keepKey: boolean; position: number }) {
  const sec = (await db.query('SELECT * FROM form_sections WHERE id = $1', [sectionId])).rows[0];
  const nsec = (await db.query(
    `INSERT INTO form_sections (step_id, version_id, key, title, description, position, enabled, conditions) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [toStepId, toVersionId, o.keepKey ? sec.key : `${sec.key}_copy_${Date.now().toString(36)}`, o.keepKey ? sec.title : `${sec.title} (copy)`, sec.description, o.position, sec.enabled, j(sec.conditions)],
  )).rows[0];
  const fields = (await db.query('SELECT * FROM form_fields WHERE section_id = $1 ORDER BY position', [sectionId])).rows;
  for (const f of fields) await copyField(db, f.id, nsec.id, toVersionId, { keepKey: o.keepKey, position: f.position });
  return nsec.id as string;
}

export async function uniqueFieldKey(db: DbClient, versionId: string, base: string): Promise<string> {
  const existing = new Set((await db.query('SELECT key FROM form_fields WHERE version_id = $1', [versionId])).rows.map((r) => r.key));
  if (!existing.has(base)) return base;
  for (let i = 2; ; i++) if (!existing.has(`${base}_${i}`)) return `${base}_${i}`;
}

export async function copyField(db: DbClient, fieldId: string, toSectionId: string, toVersionId: string, o: { keepKey: boolean; position: number }) {
  const f = (await db.query('SELECT * FROM form_fields WHERE id = $1', [fieldId])).rows[0];
  const key = o.keepKey ? f.key : await uniqueFieldKey(db, toVersionId, `${f.key}_copy`);
  const r = (await db.query(
    `INSERT INTO form_fields (section_id, version_id, key, type, label, description, placeholder, required, default_value, validation, options, media, conditions, visibility, width, config, position, enabled)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
    [toSectionId, toVersionId, key, f.type, o.keepKey ? f.label : `${f.label} (copy)`, f.description, f.placeholder, f.required, j(f.default_value), j(f.validation), j(f.options), j(f.media), j(f.conditions), f.visibility, f.width, j(f.config), o.position, f.enabled],
  )).rows[0];
  return r.id as string;
}

/** Ensures the form has an editable draft, cloning the latest version if needed. */
export async function ensureDraft(db: DbClient, formId: string, actorId?: string): Promise<string> {
  const existing = await draftVersionId(db, formId);
  if (existing) return existing;
  const latest = (await db.query(
    `SELECT id, version FROM form_versions WHERE form_id = $1 ORDER BY (status = 'published') DESC, version DESC LIMIT 1`,
    [formId],
  )).rows[0];
  const maxVersion = (await db.query('SELECT coalesce(max(version),0)::int AS v FROM form_versions WHERE form_id = $1', [formId])).rows[0].v;
  const draft = (await db.query(
    `INSERT INTO form_versions (form_id, version, status, created_by) VALUES ($1,$2,'draft',$3) RETURNING id`,
    [formId, maxVersion + 1, actorId ?? null],
  )).rows[0];
  if (latest) await copyTree(db, latest.id, draft.id);
  return draft.id;
}

/** Throws unless the given entity belongs to an editable (draft) version. */
export async function assertDraft(db: DbClient, versionId: string) {
  const v = (await db.query('SELECT status FROM form_versions WHERE id = $1', [versionId])).rows[0];
  if (!v) throw notFound('Form version');
  if (v.status !== 'draft') throw new AppError('CONFLICT', 'Published versions are read-only. Create a draft to make changes.');
}

/** Structural checks before a form can go live. */
export function lintSnapshot(s: FormSnapshot): string[] {
  const problems: string[] = [];
  const keys = new Set<string>();
  const all = s.steps.flatMap((st) => st.sections.flatMap((sec) => sec.fields));
  for (const f of all) keys.add(f.key);
  if (!s.steps.some((st) => st.enabled)) problems.push('The form needs at least one enabled step.');
  for (const st of s.steps) {
    if (st.enabled && !st.sections.some((sec) => sec.enabled && sec.fields.some((f) => f.enabled))) {
      problems.push(`Step “${st.title}” has no enabled fields.`);
    }
    for (const sec of st.sections) {
      for (const r of sec.conditions?.rules ?? []) {
        if (!r.field.startsWith('$') && !keys.has(r.field)) problems.push(`Section “${sec.title}” has a condition on unknown field “${r.field}”.`);
      }
      for (const f of sec.fields) {
        const def = getFieldType(f.type);
        if (!def) problems.push(`Field “${f.label}” uses unknown type “${f.type}”.`);
        if (def?.hasOptions && !(f.options?.length)) problems.push(`Field “${f.label}” needs at least one option.`);
        for (const r of f.conditions?.rules ?? []) {
          if (r.field === f.key) problems.push(`Field “${f.label}” cannot depend on itself.`);
          else if (!r.field.startsWith('$') && !keys.has(r.field)) problems.push(`Field “${f.label}” has a condition on unknown field “${r.field}”.`);
        }
      }
    }
  }
  return problems;
}
