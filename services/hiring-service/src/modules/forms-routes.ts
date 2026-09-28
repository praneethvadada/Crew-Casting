import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError, audit, badRequest, clientIp, notFound, parse, requireAdmin, withTx, type AuthContext, type Db } from '@ccs/shared';
import { getFieldType, listFieldTypes } from '@ccs/shared/form-engine';
import {
  assertDraft, buildSnapshot, copyField, copySection, copyStep, ensureDraft, j, lintSnapshot, publishedSnapshot, slugKey, uniqueFieldKey,
} from './forms-repo.js';

const conditionGroup = z
  .object({
    logic: z.enum(['all', 'any']),
    rules: z.array(z.object({
      field: z.string().min(1),
      op: z.enum(['equals', 'not_equals', 'in', 'not_in', 'contains', 'not_contains', 'gt', 'gte', 'lt', 'lte', 'is_empty', 'is_not_empty', 'is_true', 'is_false']),
      value: z.unknown().optional(),
    })).max(20),
  })
  .nullable();

const stepInput = z.object({ title: z.string().trim().min(1).max(120), description: z.string().max(1000).nullish(), enabled: z.boolean().optional() });
const sectionInput = stepInput.extend({ conditions: conditionGroup.optional() });
const fieldInput = z.object({
  type: z.string().refine((t) => !!getFieldType(t), 'Unknown field type'),
  label: z.string().trim().min(1).max(200),
  key: z.string().regex(/^[a-z][a-z0-9_]{0,59}$/, 'Keys use lower-case letters, numbers and underscores').optional(),
  description: z.string().max(2000).nullish(),
  placeholder: z.string().max(200).nullish(),
  required: z.boolean().optional(),
  defaultValue: z.unknown().optional(),
  validation: z.record(z.string(), z.unknown()).optional(),
  options: z.array(z.object({ value: z.string().min(1).max(120), label: z.string().min(1).max(200) })).max(300).optional(),
  media: z.object({ accept: z.array(z.string()).optional(), maxSizeMb: z.number().positive().max(10240).optional(), maxFiles: z.number().int().positive().max(50).optional(), minFiles: z.number().int().min(0).optional() }).optional(),
  conditions: conditionGroup.optional(),
  visibility: z.enum(['public', 'private', 'restricted']).optional(),
  width: z.enum(['full', 'half', 'third']).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  enabled: z.boolean().optional(),
  sectionId: z.string().uuid().optional(),
});

export function registerFormRoutes(app: FastifyInstance, db: Db) {
  const log = (req: FastifyRequest, a: AuthContext, action: string, entityId: string, meta?: Record<string, unknown>) =>
    audit(db, { actorId: a.userId, actorRole: a.role, action, entityType: 'form', entityId, ip: clientIp(req), requestId: req.id, meta });

  const touch = (formId: string) => db.query('UPDATE forms SET updated_at = now() WHERE id = $1', [formId]);
  const formOfVersion = async (versionId: string) => (await db.query('SELECT form_id FROM form_versions WHERE id = $1', [versionId])).rows[0]?.form_id as string;

  async function loadEntity(table: 'form_steps' | 'form_sections' | 'form_fields', id: string) {
    const row = (await db.query(`SELECT * FROM ${table} WHERE id = $1`, [id])).rows[0];
    if (!row) throw notFound(table === 'form_steps' ? 'Step' : table === 'form_sections' ? 'Section' : 'Field');
    await assertDraft(db, row.version_id);
    return row;
  }

  async function nextPosition(table: string, col: string, id: string) {
    return (await db.query(`SELECT coalesce(max(position), -1)::int + 1 AS p FROM ${table} WHERE ${col} = $1`, [id])).rows[0].p as number;
  }

  // ── Catalogue ─────────────────────────────────────────────────────────────
  app.get('/admin/field-types', async (req) => {
    requireAdmin(req);
    return {
      types: listFieldTypes().map((t) => ({ type: t.type, label: t.label, group: t.group, display: !!t.display, hasOptions: !!t.hasOptions, media: t.media ?? null })),
    };
  });

  // ── Forms ─────────────────────────────────────────────────────────────────
  app.get('/admin/forms', async (req) => {
    requireAdmin(req);
    const rows = (await db.query(`
      SELECT f.*,
        (SELECT row_to_json(p) FROM (SELECT id, version, published_at FROM form_versions WHERE form_id = f.id AND status = 'published') p) AS published,
        (SELECT row_to_json(d) FROM (SELECT id, version, created_at FROM form_versions WHERE form_id = f.id AND status = 'draft') d) AS draft,
        (SELECT coalesce(json_agg(json_build_object('id', r.id, 'name', r.name, 'slug', r.slug)), '[]'::json) FROM roles r WHERE r.form_id = f.id) AS roles
      FROM forms f WHERE f.archived_at IS NULL ORDER BY (f.kind = 'master_profile') DESC, f.name`)).rows;
    return { forms: rows };
  });

  app.post('/admin/forms', async (req, reply) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ name: z.string().trim().min(1).max(160), kind: z.enum(['role_registration', 'custom', 'master_profile']).default('role_registration'), description: z.string().max(2000).nullish(), copyFromFormId: z.string().uuid().optional() }), req.body);
    const form = await withTx(db, async (tx) => {
      const f = (await tx.query('INSERT INTO forms (name, kind, description, created_by) VALUES ($1,$2,$3,$4) RETURNING *', [b.name, b.kind, b.description ?? null, admin.userId])).rows[0];
      const v = (await tx.query(`INSERT INTO form_versions (form_id, version, status, created_by) VALUES ($1, 1, 'draft', $2) RETURNING id`, [f.id, admin.userId])).rows[0];
      if (b.copyFromFormId) {
        const src = (await tx.query(`SELECT id FROM form_versions WHERE form_id = $1 ORDER BY (status='draft') DESC, version DESC LIMIT 1`, [b.copyFromFormId])).rows[0];
        if (src) {
          const steps = (await tx.query('SELECT id, position FROM form_steps WHERE version_id = $1', [src.id])).rows;
          for (const s of steps) await copyStep(tx, s.id, v.id, { keepKey: true, position: s.position });
        }
      } else {
        const st = (await tx.query(`INSERT INTO form_steps (version_id, key, title, position) VALUES ($1,'step_1','Step 1',0) RETURNING id`, [v.id])).rows[0];
        await tx.query(`INSERT INTO form_sections (step_id, version_id, key, title, position) VALUES ($1,$2,'section_1','Section 1',0)`, [st.id, v.id]);
      }
      return f;
    }).catch((err) => {
      if (String(err.message).includes('forms_one_master')) throw new AppError('CONFLICT', 'A Master Profile form already exists');
      throw err;
    });
    await log(req, admin, 'admin.form_created', form.id, { name: b.name, kind: b.kind });
    return reply.status(201).send({ form });
  });

  /** Editor payload: form meta, version history and the editable draft tree. */
  app.get('/admin/forms/:id', async (req) => {
    requireAdmin(req);
    const { id } = req.params as { id: string };
    const form = (await db.query('SELECT * FROM forms WHERE id = $1', [id])).rows[0];
    if (!form) throw notFound('Form');
    const versions = (await db.query('SELECT id, version, status, notes, created_at, published_at, published_by FROM form_versions WHERE form_id = $1 ORDER BY version DESC', [id])).rows;
    const draft = versions.find((v) => v.status === 'draft');
    const published = versions.find((v) => v.status === 'published');
    const roles = (await db.query('SELECT id, name, slug, status FROM roles WHERE form_id = $1', [id])).rows;
    const tree = draft ? await buildSnapshot(db, draft.id) : published ? await buildSnapshot(db, published.id) : null;
    const usage = (await db.query(`SELECT count(*)::int AS n FROM registrations r JOIN form_versions v ON v.id = r.form_version_id WHERE v.form_id = $1`, [id])).rows[0].n;
    return { form, versions, draftVersionId: draft?.id ?? null, publishedVersionId: published?.id ?? null, tree, roles, submissions: usage, problems: tree ? lintSnapshot(tree) : [] };
  });

  app.patch('/admin/forms/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const b = parse(z.object({ name: z.string().trim().min(1).max(160).optional(), description: z.string().max(2000).nullish() }), req.body);
    const f = (await db.query('UPDATE forms SET name = COALESCE($2, name), description = COALESCE($3, description), updated_at = now() WHERE id = $1 RETURNING *', [id, b.name ?? null, b.description ?? null])).rows[0];
    if (!f) throw notFound('Form');
    await log(req, admin, 'admin.form_updated', id, b);
    return { form: f };
  });

  app.delete('/admin/forms/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const used = (await db.query(`SELECT count(*)::int AS n FROM roles WHERE form_id = $1 AND status <> 'archived'`, [id])).rows[0].n;
    if (used) throw new AppError('CONFLICT', 'This form is attached to a role. Detach it first.');
    await db.query('UPDATE forms SET archived_at = now() WHERE id = $1', [id]);
    await log(req, admin, 'admin.form_archived', id);
    return { ok: true };
  });

  app.post('/admin/forms/:id/draft', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const draftId = await withTx(db, (tx) => ensureDraft(tx, id, admin.userId));
    return { draftVersionId: draftId, tree: await buildSnapshot(db, draftId) };
  });

  app.delete('/admin/forms/:id/draft', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const hasPublished = (await db.query(`SELECT 1 FROM form_versions WHERE form_id = $1 AND status <> 'draft'`, [id])).rowCount;
    if (!hasPublished) throw badRequest('This form has never been published; there is nothing to revert to.');
    await db.query(`DELETE FROM form_versions WHERE form_id = $1 AND status = 'draft'`, [id]);
    await log(req, admin, 'admin.form_draft_discarded', id);
    return { ok: true };
  });

  app.get('/admin/forms/:id/preview', async (req) => {
    requireAdmin(req);
    const { id } = req.params as { id: string };
    const v = (await db.query(`SELECT id FROM form_versions WHERE form_id = $1 ORDER BY (status='draft') DESC, (status='published') DESC, version DESC LIMIT 1`, [id])).rows[0];
    if (!v) throw notFound('Form');
    return { form: await buildSnapshot(db, v.id) };
  });

  app.get('/admin/form-versions/:versionId', async (req) => {
    requireAdmin(req);
    const { versionId } = req.params as { versionId: string };
    return { form: await buildSnapshot(db, versionId) };
  });

  app.post('/admin/forms/:id/publish', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const b = parse(z.object({ notes: z.string().max(1000).optional() }), req.body ?? {});
    const result = await withTx(db, async (tx) => {
      const draft = (await tx.query(`SELECT id, version FROM form_versions WHERE form_id = $1 AND status = 'draft' FOR UPDATE`, [id])).rows[0];
      if (!draft) throw badRequest('There are no draft changes to publish');
      const snapshot = await buildSnapshot(tx, draft.id);
      const problems = lintSnapshot(snapshot);
      if (problems.length) throw new AppError('VALIDATION_FAILED', 'Fix these issues before publishing', { problems });
      await tx.query(`UPDATE form_versions SET status = 'archived' WHERE form_id = $1 AND status = 'published'`, [id]);
      await tx.query(`UPDATE form_versions SET status = 'published', snapshot = $2, notes = $3, published_at = now(), published_by = $4 WHERE id = $1`, [draft.id, snapshot, b.notes ?? null, admin.userId]);
      await tx.query('UPDATE forms SET updated_at = now() WHERE id = $1', [id]);
      return { versionId: draft.id, version: draft.version };
    });
    await log(req, admin, 'admin.form_published', id, result);
    return result;
  });

  app.post('/admin/forms/:id/unpublish', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const r = await db.query(`UPDATE form_versions SET status = 'archived' WHERE form_id = $1 AND status = 'published' RETURNING version`, [id]);
    if (!r.rowCount) throw badRequest('This form is not published');
    await log(req, admin, 'admin.form_unpublished', id, { version: r.rows[0].version });
    return { ok: true };
  });

  /** Replace the draft with a copy of an older version. */
  app.post('/admin/form-versions/:versionId/restore', async (req) => {
    const admin = requireAdmin(req);
    const { versionId } = req.params as { versionId: string };
    const formId = await formOfVersion(versionId);
    if (!formId) throw notFound('Form version');
    const draftId = await withTx(db, async (tx) => {
      await tx.query(`DELETE FROM form_versions WHERE form_id = $1 AND status = 'draft'`, [formId]);
      const max = (await tx.query('SELECT max(version)::int AS v FROM form_versions WHERE form_id = $1', [formId])).rows[0].v ?? 0;
      const d = (await tx.query(`INSERT INTO form_versions (form_id, version, status, created_by, notes) VALUES ($1,$2,'draft',$3,$4) RETURNING id`, [formId, max + 1, admin.userId, `Restored from v${versionId.slice(0, 8)}`])).rows[0];
      const steps = (await tx.query('SELECT id, position FROM form_steps WHERE version_id = $1', [versionId])).rows;
      for (const s of steps) await copyStep(tx, s.id, d.id, { keepKey: true, position: s.position });
      return d.id as string;
    });
    await log(req, admin, 'admin.form_version_restored', formId, { from: versionId });
    return { draftVersionId: draftId };
  });

  // ── Steps ─────────────────────────────────────────────────────────────────
  app.post('/admin/forms/:id/steps', async (req, reply) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const b = parse(stepInput, req.body);
    const versionId = await withTx(db, (tx) => ensureDraft(tx, id, admin.userId));
    const pos = await nextPosition('form_steps', 'version_id', versionId);
    const step = (await db.query(
      `INSERT INTO form_steps (version_id, key, title, description, position, enabled) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [versionId, `${slugKey(b.title)}_${Date.now().toString(36)}`, b.title, b.description ?? null, pos, b.enabled ?? true],
    )).rows[0];
    await db.query(`INSERT INTO form_sections (step_id, version_id, key, title, position) VALUES ($1,$2,$3,'Details',0)`, [step.id, versionId, `section_${Date.now().toString(36)}`]);
    await touch(id);
    return reply.status(201).send({ step });
  });

  app.patch('/admin/steps/:id', async (req) => {
    requireAdmin(req);
    const s = await loadEntity('form_steps', (req.params as any).id);
    const b = parse(stepInput.partial(), req.body);
    const r = (await db.query(
      `UPDATE form_steps SET title = COALESCE($2, title), description = CASE WHEN $3::boolean THEN $4 ELSE description END, enabled = COALESCE($5, enabled) WHERE id = $1 RETURNING *`,
      [s.id, b.title ?? null, b.description !== undefined, b.description ?? null, b.enabled ?? null],
    )).rows[0];
    return { step: r };
  });

  app.delete('/admin/steps/:id', async (req) => {
    requireAdmin(req);
    const s = await loadEntity('form_steps', (req.params as any).id);
    const count = (await db.query('SELECT count(*)::int AS n FROM form_steps WHERE version_id = $1', [s.version_id])).rows[0].n;
    if (count <= 1) throw badRequest('A form needs at least one step');
    await db.query('DELETE FROM form_steps WHERE id = $1', [s.id]);
    return { ok: true };
  });

  app.post('/admin/steps/:id/duplicate', async (req, reply) => {
    requireAdmin(req);
    const s = await loadEntity('form_steps', (req.params as any).id);
    const newId = await withTx(db, async (tx) => {
      await tx.query('UPDATE form_steps SET position = position + 1 WHERE version_id = $1 AND position > $2', [s.version_id, s.position]);
      return copyStep(tx, s.id, s.version_id, { keepKey: false, position: s.position + 1 });
    });
    return reply.status(201).send({ stepId: newId });
  });

  app.put('/admin/forms/:id/steps/order', async (req) => {
    requireAdmin(req);
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).min(1) }), req.body);
    await reorder('form_steps', ids);
    return { ok: true };
  });

  // ── Sections ──────────────────────────────────────────────────────────────
  app.post('/admin/steps/:id/sections', async (req, reply) => {
    requireAdmin(req);
    const step = await loadEntity('form_steps', (req.params as any).id);
    const b = parse(sectionInput, req.body);
    const pos = await nextPosition('form_sections', 'step_id', step.id);
    const r = (await db.query(
      `INSERT INTO form_sections (step_id, version_id, key, title, description, position, enabled, conditions) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [step.id, step.version_id, `${slugKey(b.title)}_${Date.now().toString(36)}`, b.title, b.description ?? null, pos, b.enabled ?? true, j(b.conditions)],
    )).rows[0];
    return reply.status(201).send({ section: r });
  });

  app.patch('/admin/sections/:id', async (req) => {
    requireAdmin(req);
    const s = await loadEntity('form_sections', (req.params as any).id);
    const b = parse(sectionInput.partial().extend({ stepId: z.string().uuid().optional() }), req.body);
    if (b.stepId) {
      const target = await loadEntity('form_steps', b.stepId);
      if (target.version_id !== s.version_id) throw badRequest('Cannot move a section to another form');
    }
    const r = (await db.query(
      `UPDATE form_sections SET title = COALESCE($2, title), description = CASE WHEN $3::boolean THEN $4 ELSE description END,
        enabled = COALESCE($5, enabled), conditions = CASE WHEN $6::boolean THEN $7::jsonb ELSE conditions END, step_id = COALESCE($8, step_id)
       WHERE id = $1 RETURNING *`,
      [s.id, b.title ?? null, b.description !== undefined, b.description ?? null, b.enabled ?? null, b.conditions !== undefined, j(b.conditions), b.stepId ?? null],
    )).rows[0];
    return { section: r };
  });

  app.delete('/admin/sections/:id', async (req) => {
    requireAdmin(req);
    const s = await loadEntity('form_sections', (req.params as any).id);
    await db.query('DELETE FROM form_sections WHERE id = $1', [s.id]);
    return { ok: true };
  });

  app.post('/admin/sections/:id/duplicate', async (req, reply) => {
    requireAdmin(req);
    const s = await loadEntity('form_sections', (req.params as any).id);
    const newId = await withTx(db, async (tx) => {
      await tx.query('UPDATE form_sections SET position = position + 1 WHERE step_id = $1 AND position > $2', [s.step_id, s.position]);
      return copySection(tx, s.id, s.step_id, s.version_id, { keepKey: false, position: s.position + 1 });
    });
    return reply.status(201).send({ sectionId: newId });
  });

  app.put('/admin/steps/:id/sections/order', async (req) => {
    requireAdmin(req);
    await loadEntity('form_steps', (req.params as any).id);
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).min(1) }), req.body);
    await reorder('form_sections', ids);
    return { ok: true };
  });

  // ── Fields ────────────────────────────────────────────────────────────────
  app.post('/admin/sections/:id/fields', async (req, reply) => {
    requireAdmin(req);
    const sec = await loadEntity('form_sections', (req.params as any).id);
    const b = parse(fieldInput, req.body);
    const key = await uniqueFieldKey(db, sec.version_id, b.key ?? slugKey(b.label));
    const def = getFieldType(b.type)!;
    const pos = await nextPosition('form_fields', 'section_id', sec.id);
    const r = (await db.query(
      `INSERT INTO form_fields (section_id, version_id, key, type, label, description, placeholder, required, default_value, validation, options, media, conditions, visibility, width, config, position, enabled)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
      [sec.id, sec.version_id, key, b.type, b.label, b.description ?? null, b.placeholder ?? null, def.display ? false : b.required ?? false,
        j(b.defaultValue), j(b.validation ?? {}), j(b.options ?? (def.hasOptions ? [{ value: 'option_1', label: 'Option 1' }] : [])), j(b.media ?? {}), j(b.conditions),
        b.visibility ?? (def.media?.category === 'document' ? 'private' : 'public'), b.width ?? 'full', j(b.config ?? {}), pos, b.enabled ?? true],
    )).rows[0];
    return reply.status(201).send({ field: r });
  });

  app.patch('/admin/fields/:id', async (req) => {
    requireAdmin(req);
    const f = await loadEntity('form_fields', (req.params as any).id);
    const b = parse(fieldInput.partial(), req.body);
    if (b.key && b.key !== f.key) {
      const clash = await db.query('SELECT 1 FROM form_fields WHERE version_id = $1 AND key = $2', [f.version_id, b.key]);
      if (clash.rowCount) throw badRequest(`Another field already uses the key “${b.key}”`);
    }
    if (b.sectionId) {
      const target = await loadEntity('form_sections', b.sectionId);
      if (target.version_id !== f.version_id) throw badRequest('Cannot move a field to another form');
    }
    const set: string[] = [];
    const vals: unknown[] = [f.id];
    const add = (col: string, v: unknown, json = false) => { vals.push(json ? j(v) : v); set.push(`${col} = $${vals.length}${json ? '::jsonb' : ''}`); };
    if (b.type !== undefined) add('type', b.type);
    if (b.label !== undefined) add('label', b.label);
    if (b.key !== undefined) add('key', b.key);
    if (b.description !== undefined) add('description', b.description);
    if (b.placeholder !== undefined) add('placeholder', b.placeholder);
    if (b.required !== undefined) add('required', b.required);
    if (b.defaultValue !== undefined) add('default_value', b.defaultValue, true);
    if (b.validation !== undefined) add('validation', b.validation, true);
    if (b.options !== undefined) add('options', b.options, true);
    if (b.media !== undefined) add('media', b.media, true);
    if (b.conditions !== undefined) add('conditions', b.conditions, true);
    if (b.visibility !== undefined) add('visibility', b.visibility);
    if (b.width !== undefined) add('width', b.width);
    if (b.config !== undefined) add('config', b.config, true);
    if (b.enabled !== undefined) add('enabled', b.enabled);
    if (b.sectionId !== undefined) {
      add('section_id', b.sectionId);
      vals.push(await nextPosition('form_fields', 'section_id', b.sectionId));
      set.push(`position = $${vals.length}`);
    }
    if (!set.length) return { field: f };
    const r = (await db.query(`UPDATE form_fields SET ${set.join(', ')} WHERE id = $1 RETURNING *`, vals)).rows[0];
    return { field: r };
  });

  app.delete('/admin/fields/:id', async (req) => {
    requireAdmin(req);
    const f = await loadEntity('form_fields', (req.params as any).id);
    await db.query('DELETE FROM form_fields WHERE id = $1', [f.id]);
    return { ok: true };
  });

  app.post('/admin/fields/:id/duplicate', async (req, reply) => {
    requireAdmin(req);
    const f = await loadEntity('form_fields', (req.params as any).id);
    const newId = await withTx(db, async (tx) => {
      await tx.query('UPDATE form_fields SET position = position + 1 WHERE section_id = $1 AND position > $2', [f.section_id, f.position]);
      return copyField(tx, f.id, f.section_id, f.version_id, { keepKey: false, position: f.position + 1 });
    });
    return reply.status(201).send({ fieldId: newId });
  });

  app.put('/admin/sections/:id/fields/order', async (req) => {
    requireAdmin(req);
    await loadEntity('form_sections', (req.params as any).id);
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).min(1) }), req.body);
    await reorder('form_fields', ids);
    return { ok: true };
  });

  async function reorder(table: 'form_steps' | 'form_sections' | 'form_fields', ids: string[]) {
    const rows = (await db.query(`SELECT id, version_id FROM ${table} WHERE id = ANY($1::uuid[])`, [ids])).rows;
    if (rows.length !== ids.length) throw badRequest('Unknown items in order');
    const versions = new Set(rows.map((r) => r.version_id));
    if (versions.size !== 1) throw badRequest('Items belong to different forms');
    await assertDraft(db, rows[0].version_id);
    await withTx(db, async (tx) => {
      for (let i = 0; i < ids.length; i++) await tx.query(`UPDATE ${table} SET position = $2 WHERE id = $1`, [ids[i], i]);
    });
  }

  // ── Public / internal read access to published forms ─────────────────────
  app.get('/forms/master', async () => ({ form: await masterSnapshot(db) }));
  app.get('/internal/forms/master', async () => ({ form: await masterSnapshot(db) }));
}

export async function masterSnapshot(db: Db) {
  const f = (await db.query(`SELECT id FROM forms WHERE kind = 'master_profile' AND archived_at IS NULL LIMIT 1`)).rows[0];
  return f ? publishedSnapshot(db, f.id) : null;
}
