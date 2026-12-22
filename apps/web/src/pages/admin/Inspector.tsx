import type { ConditionGroup, ConditionRule, FieldOption, FormField, FormSection, FormStep } from '@ccs/shared/form-engine';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/Icon';
import { Spinner } from '../../components/ui';
import { ApiError, patch } from '../../lib/api';
import { ALL_FORMATS, OPERATORS, VISIBILITY, slug, type FieldTypeInfo } from './builder-shared';

type Save = 'idle' | 'saving' | 'saved' | 'error';

/** Debounced autosave of a local draft to a PATCH endpoint. */
function useAutosave<T>(initial: T, url: string, toBody: (v: T) => unknown, onSaved: () => void, readOnly: boolean) {
  const [value, setValue] = useState(initial);
  const [state, setState] = useState<Save>('idle');
  const [error, setError] = useState<string | null>(null);
  const dirty = useRef(false);
  useEffect(() => { setValue(initial); dirty.current = false; setState('idle'); setError(null); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty.current || readOnly) return;
    const t = setTimeout(async () => {
      setState('saving');
      try { await patch(url, toBody(value)); dirty.current = false; setState('saved'); setError(null); onSaved(); }
      catch (e) { setState('error'); setError(e instanceof ApiError ? (e.details?.[0]?.message ?? e.message) : (e as Error).message); }
    }, 650);
    return () => clearTimeout(t);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (fn: (v: T) => T) => { dirty.current = true; setValue(fn); };
  return { value, update, state, error };
}

function SaveState({ state, error }: { state: Save; error: string | null }) {
  if (state === 'saving') return <span className="save-state"><Spinner size={14} /> Saving</span>;
  if (state === 'saved') return <span className="save-state"><Icon name="check" size={16} /> Saved</span>;
  if (state === 'error') return <span className="save-state" style={{ color: 'var(--danger)' }} title={error ?? ''}>{error ?? 'Not saved'}</span>;
  return null;
}

function F({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="field"><span className="field-label">{label}</span>{children}{hint && <span className="field-help">{hint}</span>}</label>;
}
const num = (v: unknown) => (v === '' || v === undefined || v === null ? undefined : Number(v));

// ── Conditions ───────────────────────────────────────────────────────────────
export function ConditionsEditor({ value, onChange, candidates, allowRole, readOnly }: { value: ConditionGroup | null | undefined; onChange: (v: ConditionGroup | null) => void; candidates: FormField[]; allowRole: boolean; readOnly: boolean }) {
  const rules = value?.rules ?? [];
  const setRules = (r: ConditionRule[]) => onChange(r.length ? { logic: value?.logic ?? 'all', rules: r } : null);
  const fieldOf = (k: string) => candidates.find((c) => c.key === k);
  return (
    <div className="stack gap-12">
      {rules.length === 0 && <p className="muted xsmall">Always shown. Add a rule to show this only when an earlier answer matches.</p>}
      {rules.length > 1 && (
        <div className="row gap-8"><span className="xsmall">Show when</span>
          <select className="select" style={{ width: 'auto', minHeight: 40 }} value={value!.logic} disabled={readOnly} onChange={(e) => onChange({ ...value!, logic: e.target.value as 'all' | 'any' })}><option value="all">all rules match</option><option value="any">any rule matches</option></select>
        </div>
      )}
      {rules.map((r, i) => {
        const target = fieldOf(r.field);
        const op = OPERATORS.find((o) => o.op === r.op);
        const upd = (p: Partial<ConditionRule>) => setRules(rules.map((x, j) => (j === i ? { ...x, ...p } : x)));
        return (
          <div className="rule-row" key={i}>
            <span className="xsmall" style={{ fontWeight: 700 }}>{i === 0 ? 'Show only if' : value?.logic === 'any' ? 'Or if' : 'And if'}</span>
            <select className="select" value={r.field} disabled={readOnly} onChange={(e) => upd({ field: e.target.value, value: undefined })}>
              {allowRole && <option value="$role">Role being registered</option>}
              {candidates.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <div className="line">
              <select className="select" value={r.op} disabled={readOnly} onChange={(e) => upd({ op: e.target.value as ConditionRule['op'] })}>
                {OPERATORS.map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
              </select>
              {op?.needsValue ? (
                target?.options?.length ? (
                  <select className="select" value={String(r.value ?? '')} disabled={readOnly} onChange={(e) => upd({ value: e.target.value })}><option value="">Choose…</option>{target.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                ) : <input className="input" value={String(r.value ?? '')} disabled={readOnly} onChange={(e) => upd({ value: e.target.value })} placeholder={r.field === '$role' ? 'role address, e.g. dancer' : 'Value'} />
              ) : <span />}
              <button className="icon-btn danger" disabled={readOnly} onClick={() => setRules(rules.filter((_, j) => j !== i))} aria-label="Remove rule"><Icon name="trash" size={17} /></button>
            </div>
          </div>
        );
      })}
      {!readOnly && (candidates.length > 0 || allowRole) && (
        <button className="btn btn-outline btn-xs" style={{ alignSelf: 'flex-start' }} onClick={() => setRules([...rules, { field: candidates[0]?.key ?? '$role', op: candidates[0]?.type === 'yes_no' ? 'is_true' : 'equals' }])}><Icon name="plus" size={16} /> Add rule</button>
      )}
    </div>
  );
}

// ── Options ──────────────────────────────────────────────────────────────────
function OptionsEditor({ options, onChange, readOnly }: { options: FieldOption[]; onChange: (o: FieldOption[]) => void; readOnly: boolean }) {
  const [bulk, setBulk] = useState<string | null>(null);
  return (
    <div className="stack gap-8">
      {options.map((o, i) => (
        <div className="opt-row" key={i}>
          <input className="input" value={o.label} placeholder="Label" disabled={readOnly} onChange={(e) => onChange(options.map((x, j) => (j === i ? { label: e.target.value, value: x.value && x.value !== slug(x.label) ? x.value : slug(e.target.value) || x.value } : x)))} />
          <input className="input" value={o.value} placeholder="Stored value" disabled={readOnly} onChange={(e) => onChange(options.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
          <div className="row">
            <button className="icon-btn" disabled={readOnly || i === 0} onClick={() => { const n = [...options]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }} aria-label="Move up" style={{ transform: 'rotate(180deg)' }}><Icon name="chevronDown" size={16} /></button>
            <button className="icon-btn danger" disabled={readOnly} onClick={() => onChange(options.filter((_, j) => j !== i))} aria-label="Remove option"><Icon name="trash" size={16} /></button>
          </div>
        </div>
      ))}
      {!readOnly && (bulk === null ? (
        <div className="row gap-8">
          <button className="btn btn-outline btn-xs" onClick={() => onChange([...options, { label: `Option ${options.length + 1}`, value: `option_${options.length + 1}` }])}><Icon name="plus" size={16} /> Add option</button>
          <button className="btn btn-ghost btn-xs" onClick={() => setBulk(options.map((o) => o.label).join('\n'))}>Edit as list</button>
        </div>
      ) : (
        <div className="stack gap-8">
          <textarea className="textarea" rows={6} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder="One option per line" />
          <div className="row gap-8">
            <button className="btn btn-dark btn-xs" onClick={() => { onChange(bulk.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => ({ label: l, value: options.find((o) => o.label === l)?.value ?? (slug(l) || l) }))); setBulk(null); }}>Apply list</button>
            <button className="btn btn-ghost btn-xs" onClick={() => setBulk(null)}>Cancel</button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Field ────────────────────────────────────────────────────────────────────
export function FieldInspector({ field, types, candidates, allowRole, readOnly, onSaved, onClose, sections, sectionId, onMove }: { field: FormField; types: FieldTypeInfo[]; candidates: FormField[]; allowRole: boolean; readOnly: boolean; onSaved: () => void; onClose: () => void; sections?: { id: string; label: string }[]; sectionId?: string; onMove?: (sectionId: string) => void }) {
  const toBody = (f: FormField) => ({
    label: f.label, key: f.key, type: f.type, description: f.description || null, placeholder: f.placeholder || null, required: f.required,
    validation: f.validation ?? {}, options: f.options ?? [], media: f.media ?? {}, conditions: f.conditions?.rules?.length ? f.conditions : null,
    visibility: f.visibility, width: f.width ?? 'full', config: f.config ?? {}, enabled: f.enabled,
    defaultValue: f.defaultValue === '' ? null : f.defaultValue,
  });
  const { value: f, update, state, error } = useAutosave<FormField>(field, `/hiring/admin/fields/${field.id}`, toBody, onSaved, readOnly);
  const t = types.find((x) => x.type === f.type);
  const set = <K extends keyof FormField>(k: K, v: FormField[K]) => update((x) => ({ ...x, [k]: v }));
  const setVal = (k: string, v: unknown) => update((x) => ({ ...x, validation: { ...x.validation, [k]: v } }));
  const setMedia = (k: string, v: unknown) => update((x) => ({ ...x, media: { ...x.media, [k]: v } }));
  const setCfg = (k: string, v: unknown) => update((x) => ({ ...x, config: { ...x.config, [k]: v } }));
  const group = t?.group;
  const isText = group === 'text' || ['email', 'phone', 'url'].includes(f.type);
  const isNumber = group === 'number';
  const isMulti = ['checkbox', 'multi_select'].includes(f.type);
  const accept = f.media?.accept?.length ? f.media.accept : t?.media?.defaultAccept ?? [];
  const formats = t?.media ? ALL_FORMATS[t.media.category] ?? [] : [];

  return (
    <div className="inspector">
      <header><div className="stack gap-4"><span className="muted xsmall">{t?.label ?? f.type} field</span><h3>{f.label || 'Untitled field'}</h3></div><div className="row gap-8"><SaveState state={state} error={error} /><button className="icon-btn" onClick={onClose} aria-label="Close inspector"><Icon name="close" size={18} /></button></div></header>
      {readOnly && <div className="group"><div className="callout info" style={{ fontSize: 15 }}><Icon name="lock" size={18} /><span>This is the published version. Create a draft to make changes.</span></div></div>}
      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="group">
          <h4>Question</h4>
          <F label="Label"><input className="input" value={f.label} onChange={(e) => set('label', e.target.value)} /></F>
          <F label="Help text" hint="Shown under the label."><textarea className="textarea" rows={2} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} /></F>
          {!t?.display && !t?.media && !['yes_no', 'radio', 'checkbox', 'consent', 'signature', 'rating', 'location', 'address'].includes(f.type) && (
            <F label="Placeholder"><input className="input" value={f.placeholder ?? ''} onChange={(e) => set('placeholder', e.target.value)} /></F>
          )}
          <div className="two">
            <F label="Field type"><select className="select" value={f.type} onChange={(e) => set('type', e.target.value)}>{types.map((x) => <option key={x.type} value={x.type}>{x.label}</option>)}</select></F>
            <F label="Width"><select className="select" value={f.width ?? 'full'} onChange={(e) => set('width', e.target.value as FormField['width'])}><option value="full">Full width</option><option value="half">Half</option><option value="third">One third</option></select></F>
          </div>
          {sections && sections.length > 1 && onMove && (
            <F label="Section" hint="Move this field to another section or step. It is placed at the end; drag it in the canvas to fine-tune the order.">
              <select className="select" value={sectionId} onChange={(e) => e.target.value !== sectionId && onMove(e.target.value)}>
                {sections.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </F>
          )}
          <F label="Stored key" hint="Used in conditions and data exports. Changing it on a live form does not rename existing answers."><input className="input mono" value={f.key} onChange={(e) => set('key', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))} /></F>
          {!t?.display && (
            <label className="switch"><input type="checkbox" checked={f.required} onChange={(e) => set('required', e.target.checked)} /><span className="track" /><span>Required</span></label>
          )}
          <label className="switch"><input type="checkbox" checked={f.enabled} onChange={(e) => set('enabled', e.target.checked)} /><span className="track" /><span>Enabled</span></label>
        </div>

        {f.type === 'talent_category' && (
          <div className="group"><div className="callout info" style={{ fontSize: 15 }}><Icon name="info" size={18} /><span>The category list and single or multiple choice are set in <Link to="/admin/categories" className="link">Talent categories</Link>.</span></div></div>
        )}
        {t?.hasOptions && (
          <div className="group"><h4>Options</h4><OptionsEditor options={f.options ?? []} onChange={(o) => set('options', o)} readOnly={readOnly} /></div>
        )}

        {t?.media && (
          <div className="group">
            <h4>Files</h4>
            <div className="stack gap-8">
              <span className="field-label">Allowed formats</span>
              <div className="chip-select">{formats.map((x) => <button type="button" key={x} className={accept.includes(x) ? 'on' : ''} onClick={() => setMedia('accept', accept.includes(x) ? accept.filter((y) => y !== x) : [...accept, x])}>{x.toUpperCase()}</button>)}</div>
            </div>
            <div className="two">
              <F label="Maximum size (MB)"><input className="input" type="number" min={1} value={f.media?.maxSizeMb ?? t.media.defaultMaxSizeMb} onChange={(e) => setMedia('maxSizeMb', num(e.target.value))} /></F>
              {t.media.multiple && <F label="Maximum files"><input className="input" type="number" min={1} max={50} value={f.media?.maxFiles ?? 10} onChange={(e) => setMedia('maxFiles', num(e.target.value))} /></F>}
              {t.media.multiple && <F label="Minimum files"><input className="input" type="number" min={0} value={f.media?.minFiles ?? ''} onChange={(e) => setMedia('minFiles', num(e.target.value))} /></F>}
            </div>
          </div>
        )}

        {(isText || isNumber || isMulti || f.type === 'date') && (
          <div className="group">
            <h4>Validation</h4>
            {isText && <div className="two"><F label="Minimum characters"><input className="input" type="number" min={0} value={f.validation?.minLength ?? ''} onChange={(e) => setVal('minLength', num(e.target.value))} /></F><F label="Maximum characters"><input className="input" type="number" min={1} value={f.validation?.maxLength ?? ''} onChange={(e) => setVal('maxLength', num(e.target.value))} /></F></div>}
            {isText && <F label="Pattern (advanced)" hint="Optional regular expression."><input className="input mono" value={f.validation?.pattern ?? ''} onChange={(e) => setVal('pattern', e.target.value || undefined)} /></F>}
            {isNumber && <div className="two"><F label="Minimum value"><input className="input" type="number" value={f.validation?.min ?? ''} onChange={(e) => setVal('min', num(e.target.value))} /></F><F label="Maximum value"><input className="input" type="number" value={f.validation?.max ?? ''} onChange={(e) => setVal('max', num(e.target.value))} /></F></div>}
            {isMulti && <div className="two"><F label="Minimum selections"><input className="input" type="number" min={0} value={f.validation?.minSelections ?? ''} onChange={(e) => setVal('minSelections', num(e.target.value))} /></F><F label="Maximum selections"><input className="input" type="number" min={1} value={f.validation?.maxSelections ?? ''} onChange={(e) => setVal('maxSelections', num(e.target.value))} /></F></div>}
            {f.type === 'date' && <><div className="two"><F label="Earliest date"><input className="input" type="date" value={f.validation?.minDate ?? ''} onChange={(e) => setVal('minDate', e.target.value || undefined)} /></F><F label="Latest date"><input className="input" type="date" value={f.validation?.maxDate ?? ''} onChange={(e) => setVal('maxDate', e.target.value || undefined)} /></F></div>
              <div className="two"><F label="Minimum age"><input className="input" type="number" min={0} value={f.validation?.minAge ?? ''} onChange={(e) => setVal('minAge', num(e.target.value))} /></F><F label="Maximum age"><input className="input" type="number" min={0} value={f.validation?.maxAge ?? ''} onChange={(e) => setVal('maxAge', num(e.target.value))} /></F></div></>}
          </div>
        )}

        {(isText || isNumber || f.type === 'dropdown' || f.type === 'radio') && (
          <div className="group"><h4>Default value</h4>
            {f.type === 'dropdown' || f.type === 'radio'
              ? <select className="select" value={String(f.defaultValue ?? '')} onChange={(e) => set('defaultValue', e.target.value || undefined)}><option value="">No default</option>{(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              : <input className="input" value={String(f.defaultValue ?? '')} onChange={(e) => set('defaultValue', isNumber && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />}
          </div>
        )}

        {(f.type === 'rating' || f.type === 'consent' || f.type === 'currency') && (
          <div className="group"><h4>Settings</h4>
            {f.type === 'rating' && <F label="Maximum rating"><input className="input" type="number" min={3} max={10} value={Number(f.config?.max ?? 5)} onChange={(e) => setCfg('max', num(e.target.value))} /></F>}
            {f.type === 'consent' && <F label="Linked document"><select className="select" value={String(f.config?.documentType ?? '')} onChange={(e) => setCfg('documentType', e.target.value || undefined)}><option value="">None</option><option value="terms">Terms of Service</option><option value="privacy">Privacy Policy</option><option value="casting_visibility">Casting Visibility Consent</option></select></F>}
            {f.type === 'currency' && <F label="Currency"><select className="select" value={String(f.config?.currency ?? 'CAD')} onChange={(e) => setCfg('currency', e.target.value)}><option>CAD</option><option>USD</option></select></F>}
          </div>
        )}

        {!t?.display && (
          <div className="group"><h4>Who can see the answer</h4>
            {VISIBILITY.map((v) => (
              <label key={v.v} className={`choice radio ${f.visibility === v.v ? 'on' : ''}`}>
                <input type="radio" checked={f.visibility === v.v} onChange={() => set('visibility', v.v)} /><span className="tick" />
                <span><strong>{v.label}</strong><br /><span className="muted xsmall">{v.help}</span></span>
              </label>
            ))}
          </div>
        )}

        <div className="group"><h4>Conditional visibility</h4>
          <ConditionsEditor value={f.conditions} onChange={(c) => set('conditions', c)} candidates={candidates.filter((c) => c.key !== f.key)} allowRole={allowRole} readOnly={readOnly} />
        </div>
      </fieldset>
    </div>
  );
}

// ── Section & step ───────────────────────────────────────────────────────────
export function SectionInspector({ section, candidates, allowRole, readOnly, onSaved, onClose }: { section: FormSection; candidates: FormField[]; allowRole: boolean; readOnly: boolean; onSaved: () => void; onClose: () => void }) {
  const { value: s, update, state, error } = useAutosave(section, `/hiring/admin/sections/${section.id}`, (v: FormSection) => ({ title: v.title, description: v.description || null, enabled: v.enabled, conditions: v.conditions?.rules?.length ? v.conditions : null }), onSaved, readOnly);
  return (
    <div className="inspector">
      <header><div className="stack gap-4"><span className="muted xsmall">Section</span><h3>{s.title}</h3></div><div className="row gap-8"><SaveState state={state} error={error} /><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button></div></header>
      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="group">
          <F label="Section title"><input className="input" value={s.title} onChange={(e) => update((x) => ({ ...x, title: e.target.value }))} /></F>
          <F label="Description"><textarea className="textarea" rows={3} value={s.description ?? ''} onChange={(e) => update((x) => ({ ...x, description: e.target.value }))} /></F>
          <label className="switch"><input type="checkbox" checked={s.enabled} onChange={(e) => update((x) => ({ ...x, enabled: e.target.checked }))} /><span className="track" /><span>Enabled</span></label>
        </div>
        <div className="group"><h4>Show this section only when…</h4>
          <ConditionsEditor value={s.conditions} onChange={(c) => update((x) => ({ ...x, conditions: c }))} candidates={candidates} allowRole={allowRole} readOnly={readOnly} />
        </div>
      </fieldset>
    </div>
  );
}

export function StepInspector({ step, readOnly, onSaved, onClose }: { step: FormStep; readOnly: boolean; onSaved: () => void; onClose: () => void }) {
  const { value: s, update, state, error } = useAutosave(step, `/hiring/admin/steps/${step.id}`, (v: FormStep) => ({ title: v.title, description: v.description || null, enabled: v.enabled }), onSaved, readOnly);
  return (
    <div className="inspector">
      <header><div className="stack gap-4"><span className="muted xsmall">Step</span><h3>{s.title}</h3></div><div className="row gap-8"><SaveState state={state} error={error} /><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button></div></header>
      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="group">
          <F label="Step title"><input className="input" value={s.title} onChange={(e) => update((x) => ({ ...x, title: e.target.value }))} /></F>
          <F label="Introduction" hint="Shown at the top of the step."><textarea className="textarea" rows={3} value={s.description ?? ''} onChange={(e) => update((x) => ({ ...x, description: e.target.value }))} /></F>
          <label className="switch"><input type="checkbox" checked={s.enabled} onChange={(e) => update((x) => ({ ...x, enabled: e.target.checked }))} /><span className="track" /><span>Enabled — disabled steps are hidden from users</span></label>
        </div>
      </fieldset>
    </div>
  );
}
