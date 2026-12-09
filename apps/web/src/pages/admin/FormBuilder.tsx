import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { FormSnapshot } from '@ccs/shared/form-engine';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { Confirm, Modal, PageLoading, Spinner, Status, useToast } from '../../components/ui';
import { FormWizard } from '../../forms/FormWizard';
import { ApiError, del, get, patch, post, put } from '../../lib/api';
import { date, dateTime } from '../../lib/format';
import { allFields, GROUP_LABEL, iconForType, type FieldTypeInfo } from './builder-shared';
import { FieldInspector, SectionInspector, StepInspector } from './Inspector';

interface Detail {
  form: { id: string; name: string; kind: string; description: string | null };
  versions: { id: string; version: number; status: string; notes: string | null; created_at: string; published_at: string | null }[];
  draftVersionId: string | null; publishedVersionId: string | null; tree: FormSnapshot | null; roles: { id: string; name: string; slug: string; status: string }[];
  submissions: number; problems: string[];
}
type Sel = { kind: 'step' | 'section' | 'field'; id: string } | null;

export default function FormBuilder() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const detail = useQuery({ queryKey: ['a-form', id], queryFn: () => get<Detail>(`/hiring/admin/forms/${id}`) });
  const types = useQuery({ queryKey: ['a-field-types'], queryFn: () => get<{ types: FieldTypeInfo[] }>('/hiring/admin/field-types'), staleTime: Infinity });
  const [stepId, setStepId] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [palette, setPalette] = useState<string | null>(null); // section id
  const [preview, setPreview] = useState<FormSnapshot | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; body: string; run: () => Promise<void> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  // Drag and drop (up/down buttons remain for keyboard users).
  const [drag, setDrag] = useState<{ kind: 'step' | 'section' | 'field'; id: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const d = detail.data;
  const tree = d?.tree ?? null;
  const editable = !!d?.draftVersionId;
  const steps = tree?.steps ?? [];
  const step = steps.find((s) => s.id === stepId) ?? steps[0];
  const fields = useMemo(() => allFields(tree), [tree]);
  const typeOf = (t: string) => types.data?.types.find((x) => x.type === t);
  const isRoleForm = d?.form.kind !== 'master_profile';

  useEffect(() => { if (d) setName(d.form.name); }, [d?.form.name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (step && step.id !== stepId) setStepId(step.id); }, [step, stepId]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['a-form', id] });
  async function run(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try { await fn(); if (ok) toast(ok); await refresh(); }
    catch (e) { toast(e instanceof ApiError ? e.message : (e as Error).message, 'error'); }
    finally { setBusy(false); }
  }

  if (!d || !types.data) return <PageLoading />;
  const published = d.versions.find((v) => v.status === 'published');
  const draft = d.versions.find((v) => v.status === 'draft');

  // Map selection to objects in the current tree (ids change when a new draft is created).
  const selStep = sel?.kind === 'step' ? steps.find((s) => s.id === sel.id) : undefined;
  const selSection = sel?.kind === 'section' ? steps.flatMap((s) => s.sections).find((s) => s.id === sel.id) : undefined;
  const selField = sel?.kind === 'field' ? fields.find((f) => f.id === sel.id) : undefined;
  // Conditions may only reference fields that appear before the item.
  const before = (fieldId?: string, sectionId?: string) => {
    const out = [] as typeof fields;
    for (const s of steps) for (const sec of s.sections) {
      if (sec.id === sectionId) return out;
      for (const f of sec.fields) { if (f.id === fieldId) return out; if (!typeOf(f.type)?.display && !typeOf(f.type)?.media) out.push(f); }
    }
    return out;
  };

  const reorder = (url: string, ids: string[], i: number, dir: -1 | 1) => {
    const n = [...ids];
    [n[i], n[i + dir]] = [n[i + dir], n[i]];
    return run(() => put(url, { ids: n }));
  };

  const openPreview = async () => setPreview((await get<{ form: FormSnapshot }>(`/hiring/admin/forms/${id}/preview`)).form);

  const sectionOfField = (fid: string) => steps.flatMap((s) => s.sections).find((sec) => sec.fields.some((f) => f.id === fid));
  const sectionOptions = steps.flatMap((s, i) => s.sections.map((sec) => ({ id: sec.id, label: `Step ${i + 1} · ${s.title} — ${sec.title}` })));
  /** Insert `id` before `beforeId` (or at the end) in a list of ids. */
  const place = (ids: string[], id: string, beforeId: string | null) => {
    const rest = ids.filter((x) => x !== id);
    const at = beforeId ? rest.indexOf(beforeId) : -1;
    return at < 0 ? [...rest, id] : [...rest.slice(0, at), id, ...rest.slice(at)];
  };
  /** Move a field into `targetSectionId`, before `beforeId` (null = end). */
  const moveField = (fieldId: string, targetSectionId: string, beforeId: string | null) => {
    const from = sectionOfField(fieldId);
    const target = steps.flatMap((s) => s.sections).find((sec) => sec.id === targetSectionId);
    if (!from || !target || fieldId === beforeId) return;
    return run(async () => {
      if (from.id !== target.id) await patch(`/hiring/admin/fields/${fieldId}`, { sectionId: target.id });
      await put(`/hiring/admin/sections/${target.id}/fields/order`, { ids: place(target.fields.map((f) => f.id), fieldId, beforeId) });
    }, from.id !== target.id ? `Moved to “${target.title}”` : undefined);
  };
  const dragProps = (kind: 'step' | 'section' | 'field', id: string) => editable ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.stopPropagation(); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); setDrag({ kind, id }); },
    onDragEnd: () => { setDrag(null); setOver(null); },
  } : {};
  /** Drop target: accepts the given drag kinds and highlights itself. */
  const dropProps = (key: string, accepts: ('step' | 'section' | 'field')[], onDrop: (d: { kind: 'step' | 'section' | 'field'; id: string }) => void) => editable ? {
    onDragOver: (e: React.DragEvent) => { if (drag && accepts.includes(drag.kind)) { e.preventDefault(); e.stopPropagation(); if (over !== key) setOver(key); } },
    onDragLeave: () => { if (over === key) setOver(null); },
    onDrop: (e: React.DragEvent) => { if (!drag || !accepts.includes(drag.kind)) return; e.preventDefault(); e.stopPropagation(); const d0 = drag; setDrag(null); setOver(null); onDrop(d0); },
  } : {};

  return (
    <div>
      <div className="crumbs"><Link to="/admin/forms">Form builder</Link><Icon name="chevron" size={14} /><span>{d.form.kind === 'master_profile' ? 'Master Profile form' : 'Role registration form'}</span></div>
      <div className="builder-top">
        <div className="stack gap-4 grow">
          <input className="name-input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== d.form.name && name.trim() && run(() => patch(`/hiring/admin/forms/${id}`, { name }), 'Form renamed')} aria-label="Form name" />
          <div className="row gap-16 wrap">
            {editable ? <span className="version-pill"><Status status="pending" label={`Editing draft v${draft?.version}`} /></span> : <span className="version-pill"><Status status="published" label={`Published v${published?.version}`} /> <span className="muted">Read-only</span></span>}
            {editable && published && <span className="muted xsmall">Live: v{published.version} since {date(published.published_at, 'medium')}</span>}
            {d.roles.length > 0 && <span className="muted xsmall">Used by {d.roles.map((r) => r.name).join(', ')}</span>}
            {d.form.kind === 'master_profile' && <span className="muted xsmall">Completed by every user before any role</span>}
          </div>
        </div>
        <div className="row gap-8 wrap">
          <button className="btn btn-ghost btn-sm" onClick={() => setVersionsOpen(true)}><Icon name="history" size={16} /> Versions</button>
          <button className="btn btn-outline btn-sm" onClick={openPreview}><Icon name="eye" size={16} /> Preview</button>
          {editable ? (
            <>
              {published && <button className="btn btn-ghost btn-sm" onClick={() => setConfirm({ title: 'Discard draft changes?', body: `The form will return to published version ${published.version}.`, run: () => run(() => del(`/hiring/admin/forms/${id}/draft`), 'Draft discarded') })}>Discard draft</button>}
              <button className="btn btn-primary btn-sm" onClick={() => setPublishOpen(true)} disabled={busy}><Icon name="check" size={16} /> Publish</button>
            </>
          ) : <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => run(() => post(`/hiring/admin/forms/${id}/draft`), 'Draft created — you can now edit')}><Icon name="edit" size={16} /> Edit form</button>}
        </div>
      </div>
      {d.problems.length > 0 && editable && (
        <div className="callout danger" style={{ marginBottom: 20 }}><Icon name="alert" /><div><strong>Fix before publishing:</strong><ul className="problems" style={{ margin: '6px 0 0', paddingLeft: 20 }}>{d.problems.map((p) => <li key={p}>{p}</li>)}</ul></div></div>
      )}

      <div className="builder">
        {/* Steps */}
        <nav className="b-steps" aria-label="Steps">
          <div className="head"><span>Steps</span><span className="muted xsmall">{steps.length}</span></div>
          {steps.map((s, i) => (
            <div key={s.id} className={`b-step ${s.id === step?.id ? 'on' : ''} ${s.enabled ? '' : 'off'} ${over === `step:${s.id}` ? 'drop' : ''} ${drag?.id === s.id ? 'dragging' : ''}`} onClick={() => { setStepId(s.id); setSel({ kind: 'step', id: s.id }); }}
              {...dragProps('step', s.id)}
              {...dropProps(`step:${s.id}`, ['step', 'field'], (d0) => {
                if (d0.kind === 'step') { if (d0.id !== s.id) run(() => put(`/hiring/admin/forms/${id}/steps/order`, { ids: place(steps.map((x) => x.id), d0.id, s.id) })); return; }
                const last = s.sections[s.sections.length - 1];
                if (!last) { toast('Add a section to that step first', 'error'); return; }
                moveField(d0.id, last.id, null);
              })}>
              <span className="n">{i + 1}</span>
              <span className="t">{s.title}<small>{s.sections.length} section{s.sections.length === 1 ? '' : 's'} · {s.sections.reduce((n, x) => n + x.fields.length, 0)} fields</small></span>
              {editable && (
                <span className="acts" onClick={(e) => e.stopPropagation()}>
                  <button className="icon-btn" disabled={i === 0} onClick={() => reorder(`/hiring/admin/forms/${id}/steps/order`, steps.map((x) => x.id), i, -1)} aria-label="Move step up" style={{ transform: 'rotate(180deg)' }}><Icon name="chevronDown" size={16} /></button>
                  <button className="icon-btn" disabled={i === steps.length - 1} onClick={() => reorder(`/hiring/admin/forms/${id}/steps/order`, steps.map((x) => x.id), i, 1)} aria-label="Move step down"><Icon name="chevronDown" size={16} /></button>
                </span>
              )}
            </div>
          ))}
          {editable && <button className="btn btn-outline btn-sm" style={{ margin: '8px 6px 4px' }} onClick={() => run(async () => { const r = await post<{ step: { id: string } }>(`/hiring/admin/forms/${id}/steps`, { title: `Step ${steps.length + 1}` }); setStepId(r.step.id); setSel({ kind: 'step', id: r.step.id }); })}><Icon name="plus" size={16} /> Add step</button>}
        </nav>

        {/* Canvas */}
        <div className="b-canvas">
          {step && (
            <div className="b-step-head">
              <div className="row between gap-12">
                <span className="eyebrow plain">Step {steps.indexOf(step) + 1} of {steps.length}{!step.enabled && ' · Disabled'}</span>
                {editable && (
                  <div className="row gap-4">
                    <button className="btn btn-ghost btn-xs" onClick={() => setSel({ kind: 'step', id: step.id })}><Icon name="settings" size={16} /> Step settings</button>
                    <button className="btn btn-ghost btn-xs" onClick={() => run(() => post(`/hiring/admin/steps/${step.id}/duplicate`), 'Step duplicated')}><Icon name="copy" size={16} /> Duplicate</button>
                    <button className="btn btn-ghost btn-xs" onClick={() => run(() => patch(`/hiring/admin/steps/${step.id}`, { enabled: !step.enabled }))}>{step.enabled ? 'Disable' : 'Enable'}</button>
                    <button className="btn btn-ghost btn-xs" disabled={steps.length <= 1} onClick={() => setConfirm({ title: `Delete “${step.title}”?`, body: 'The step and all of its sections and fields will be removed from this draft.', run: () => run(() => del(`/hiring/admin/steps/${step.id}`), 'Step deleted') })}><Icon name="trash" size={16} /> Delete</button>
                  </div>
                )}
              </div>
              <div className="display-s">{step.title}</div>
              {step.description && <p className="muted">{step.description}</p>}
            </div>
          )}

          {step?.sections.map((sec, si) => (
            <section key={sec.id} className={`b-section ${sel?.id === sec.id ? 'sel' : ''} ${sec.enabled ? '' : 'off'} ${over === `sec:${sec.id}` ? 'drop' : ''} ${drag?.id === sec.id ? 'dragging' : ''}`}
              {...dropProps(`sec:${sec.id}`, ['section'], (d0) => { if (d0.id !== sec.id) run(() => put(`/hiring/admin/steps/${step.id}/sections/order`, { ids: place(step.sections.map((x) => x.id), d0.id, sec.id) })); })}>
              <header {...dragProps('section', sec.id)} title={editable ? 'Drag to reorder sections' : undefined}>
                {editable && <span className="grip" aria-hidden><Icon name="drag" size={16} /></span>}
                <span className="title" style={{ flex: 1, fontSize: 24, color: sec.enabled ? undefined : 'var(--ink-3)', cursor: 'pointer' }} onClick={() => setSel({ kind: 'section', id: sec.id })}>{sec.title}</span>
                {sec.conditions?.rules?.length ? <span className="visibility-hint" title="Shown conditionally"><Icon name="flag" size={14} /> Conditional</span> : null}
                {!sec.enabled && <span className="visibility-hint">Disabled</span>}
                {editable && (
                  <div className="row">
                    <button className="icon-btn" disabled={si === 0} onClick={() => reorder(`/hiring/admin/steps/${step.id}/sections/order`, step.sections.map((x) => x.id), si, -1)} aria-label="Move section up" style={{ transform: 'rotate(180deg)' }}><Icon name="chevronDown" size={16} /></button>
                    <button className="icon-btn" disabled={si === step.sections.length - 1} onClick={() => reorder(`/hiring/admin/steps/${step.id}/sections/order`, step.sections.map((x) => x.id), si, 1)} aria-label="Move section down"><Icon name="chevronDown" size={16} /></button>
                    <button className="icon-btn" onClick={() => setSel({ kind: 'section', id: sec.id })} aria-label="Section settings"><Icon name="settings" size={17} /></button>
                    <button className="icon-btn" onClick={() => run(() => post(`/hiring/admin/sections/${sec.id}/duplicate`), 'Section duplicated')} aria-label="Duplicate section"><Icon name="copy" size={17} /></button>
                    <button className="icon-btn danger" onClick={() => setConfirm({ title: `Delete section “${sec.title}”?`, body: `Its ${sec.fields.length} field(s) will be removed from this draft.`, run: () => run(() => del(`/hiring/admin/sections/${sec.id}`), 'Section deleted') })} aria-label="Delete section"><Icon name="trash" size={17} /></button>
                  </div>
                )}
              </header>
              <div className={`b-fields ${over === `end:${sec.id}` ? 'drop-end' : ''}`} {...dropProps(`end:${sec.id}`, ['field'], (d0) => moveField(d0.id, sec.id, null))}>
                {sec.fields.map((f, fi) => {
                  const t = typeOf(f.type);
                  return (
                    <div key={f.id} className={`b-field ${sel?.id === f.id ? 'sel' : ''} ${f.enabled ? '' : 'off'} ${over === `f:${f.id}` ? 'drop' : ''} ${drag?.id === f.id ? 'dragging' : ''}`} onClick={() => setSel({ kind: 'field', id: f.id })}
                      {...dragProps('field', f.id)} {...dropProps(`f:${f.id}`, ['field'], (d0) => moveField(d0.id, sec.id, f.id))}>
                      <span className="ico" title={editable ? 'Drag to reorder, or drop into another section or step' : undefined}><Icon name={iconForType(t)} size={19} /></span>
                      <div style={{ minWidth: 0 }}>
                        <div className="lbl">{f.label}</div>
                        <div className="sub">
                          <span>{t?.label ?? f.type}</span>
                          {f.required && <span className="req">Required</span>}
                          {f.visibility !== 'public' && !t?.display && <span><Icon name="lock" size={12} /> {f.visibility === 'private' ? 'Private' : 'Restricted'}</span>}
                          {f.conditions?.rules?.length ? <span><Icon name="flag" size={12} /> Conditional</span> : null}
                          {t?.media && <span>{(f.media?.accept?.length ? f.media.accept : t.media.defaultAccept).slice(0, 4).join(', ').toUpperCase()}{t.media.multiple ? ` · up to ${f.media?.maxFiles ?? 10}` : ''}</span>}
                          {!f.enabled && <span>Disabled</span>}
                        </div>
                      </div>
                      {editable && (
                        <div className="acts" onClick={(e) => e.stopPropagation()}>
                          <button className="icon-btn" disabled={fi === 0} onClick={() => reorder(`/hiring/admin/sections/${sec.id}/fields/order`, sec.fields.map((x) => x.id), fi, -1)} aria-label="Move up" style={{ transform: 'rotate(180deg)' }}><Icon name="chevronDown" size={16} /></button>
                          <button className="icon-btn" disabled={fi === sec.fields.length - 1} onClick={() => reorder(`/hiring/admin/sections/${sec.id}/fields/order`, sec.fields.map((x) => x.id), fi, 1)} aria-label="Move down"><Icon name="chevronDown" size={16} /></button>
                          <button className="icon-btn" onClick={() => run(() => post(`/hiring/admin/fields/${f.id}/duplicate`), 'Field duplicated')} aria-label="Duplicate"><Icon name="copy" size={17} /></button>
                          <button className="icon-btn danger" onClick={() => setConfirm({ title: `Delete “${f.label}”?`, body: 'Answers already submitted on published versions are kept.', run: () => run(async () => { await del(`/hiring/admin/fields/${f.id}`); setSel(null); }, 'Field deleted') })} aria-label="Delete"><Icon name="trash" size={17} /></button>
                        </div>
                      )}
                    </div>
                  );
                })}
                {sec.fields.length === 0 && <div className="b-empty">No fields yet.</div>}
              </div>
              {editable && <div className="b-add"><button className="btn btn-outline btn-xs" onClick={() => setPalette(sec.id)}><Icon name="plus" size={16} /> Add field</button></div>}
            </section>
          ))}
          {editable && step && <button className="btn btn-outline" style={{ alignSelf: 'flex-start' }} onClick={() => run(async () => { const r = await post<{ section: { id: string } }>(`/hiring/admin/steps/${step.id}/sections`, { title: 'New section' }); setSel({ kind: 'section', id: r.section.id }); })}><Icon name="plus" size={18} /> Add section</button>}
        </div>

        {/* Inspector (stretched cell so the sticky panel can follow the canvas) */}
        <div style={{ alignSelf: 'stretch' }}>
          {selField ? <FieldInspector key={selField.id} field={selField} types={types.data.types} candidates={before(selField.id)} allowRole={isRoleForm} readOnly={!editable} onSaved={refresh} onClose={() => setSel(null)}
              sections={sectionOptions} sectionId={sectionOfField(selField.id)?.id} onMove={(target) => { moveField(selField.id, target, null); const st = steps.find((x) => x.sections.some((y) => y.id === target)); if (st) setStepId(st.id); }} />
            : selSection ? <SectionInspector key={selSection.id} section={selSection} candidates={before(undefined, selSection.id)} allowRole={isRoleForm} readOnly={!editable} onSaved={refresh} onClose={() => setSel(null)} />
            : selStep ? <StepInspector key={selStep.id} step={selStep} readOnly={!editable} onSaved={refresh} onClose={() => setSel(null)} />
            : (
              <div className="inspector"><div className="inspector-empty"><Icon name="edit" size={32} stroke={1.3} /><strong style={{ color: 'var(--ink)', fontSize: 18 }}>Select a step, section or field</strong><span>Its settings — label, validation, options, file limits, visibility and conditional logic — appear here.</span>
                {!editable && <button className="btn btn-dark btn-sm" onClick={() => run(() => post(`/hiring/admin/forms/${id}/draft`), 'Draft created — you can now edit')}>Edit form</button>}
              </div></div>
            )}
        </div>
      </div>

      {/* Field palette */}
      <Modal open={!!palette} onClose={() => setPalette(null)} title="Add a field" eyebrow="Field types" wide>
        <div className="palette">
          {Object.entries(GROUP_LABEL).map(([g, label]) => {
            const list = types.data!.types.filter((t) => t.group === g);
            if (!list.length) return null;
            return (
              <div key={g}>
                <h4>{label}</h4>
                <div className="opts">
                  {list.map((t) => (
                    <button key={t.type} onClick={() => { const secId = palette!; setPalette(null); run(async () => { const r = await post<{ field: { id: string } }>(`/hiring/admin/sections/${secId}/fields`, { type: t.type, label: t.label }); setSel({ kind: 'field', id: r.field.id }); }); }}>
                      <Icon name={iconForType(t)} size={20} />{t.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Modal>

      {/* Edits are saved to the draft only — keep that visible while scrolling. */}
      {editable && (
        <div className="draft-bar" role="status">
          <Icon name="alert" size={20} />
          <p>
            <strong>Draft version {draft?.version} is not live yet.</strong>{' '}
            {d.problems.length > 0
              ? `Fix ${d.problems.length} issue${d.problems.length === 1 ? '' : 's'} listed above, then publish.`
              : published
                ? `Your changes are saved, but users still see version ${published.version} until you publish.`
                : 'Your changes are saved. Publish to make this form available to users.'}
          </p>
          <button className="btn btn-outline btn-sm" onClick={openPreview}><Icon name="eye" size={16} /> Preview</button>
          <button className="btn btn-primary btn-sm" onClick={() => setPublishOpen(true)} disabled={busy}><Icon name="check" size={16} /> Publish version {draft?.version}</button>
        </div>
      )}

      {/* Preview */}
      <Modal open={!!preview} onClose={() => setPreview(null)} title={`Preview — ${d.form.name}`} eyebrow={editable ? `Draft v${draft?.version} as users will see it` : `Published v${published?.version}`} wide>
        {preview && <div style={{ background: 'var(--green-wash)', padding: 24, borderRadius: 16 }}><FormWizard form={preview} initialData={{}} context={{ role: d.roles[0]?.slug }} upload={{ context: 'general' }} railTitle={d.form.name} railEyebrow="Preview" onSubmit={async () => undefined} submitLabel="Submit (disabled in preview)" preview /></div>}
      </Modal>

      {/* Publish */}
      <Modal open={publishOpen} onClose={() => setPublishOpen(false)} eyebrow="Publish" title={`Publish version ${draft?.version}?`} footer={<>
        <button className="btn btn-ghost" onClick={() => setPublishOpen(false)}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || d.problems.length > 0} onClick={() => run(async () => { await post(`/hiring/admin/forms/${id}/publish`, { notes: notes || undefined }); setPublishOpen(false); setNotes(''); }, 'Published — users now see the new version')}>{busy ? <Spinner size={16} /> : 'Publish now'}</button>
      </>}>
        <div className="stack gap-16">
          <p>New {d.form.kind === 'master_profile' ? 'profiles and edits' : 'registrations'} will use this version immediately. {d.submissions > 0 && `${d.submissions} existing submission(s) keep the version they were completed on.`}</p>
          {d.problems.length > 0 && <div className="callout danger"><Icon name="alert" /><span>Resolve {d.problems.length} issue(s) first.</span></div>}
          <label className="field"><span className="field-label">What changed? (optional)</span><textarea className="textarea" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Added dance certification upload" /></label>
        </div>
      </Modal>

      {/* Versions */}
      <Modal open={versionsOpen} onClose={() => setVersionsOpen(false)} eyebrow="History" title="Versions">
        <ul className="versions">
          {d.versions.map((v) => (
            <li key={v.id}>
              <span className="v">v{v.version}</span>
              <span className="stack gap-4"><Status status={v.status === 'draft' ? 'pending' : v.status} label={v.status === 'draft' ? 'Draft' : v.status === 'published' ? 'Published (live)' : 'Previous version'} /><span className="muted xsmall">{v.published_at ? `Published ${dateTime(v.published_at)}` : `Created ${dateTime(v.created_at)}`}{v.notes ? ` · ${v.notes}` : ''}</span></span>
              {v.status === 'archived' && <button className="btn btn-outline btn-xs" onClick={() => setConfirm({ title: `Restore version ${v.version}?`, body: 'A new draft will be created from this version. Nothing goes live until you publish.', run: () => run(async () => { await post(`/hiring/admin/form-versions/${v.id}/restore`); setVersionsOpen(false); }, 'Draft restored') })}>Restore as draft</button>}
            </li>
          ))}
        </ul>
      </Modal>

      <Confirm open={!!confirm} title={confirm?.title ?? ''} body={confirm?.body} danger confirmLabel="Confirm" busy={busy} onClose={() => setConfirm(null)} onConfirm={async () => { await confirm!.run(); setConfirm(null); }} />
    </div>
  );
}
