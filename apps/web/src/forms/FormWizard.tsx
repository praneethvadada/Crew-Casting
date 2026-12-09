import {
  getFieldType, isEmptyValue, richTextToPlain, validateSubmission, visibleFields, visibleStepKeys,
  type EvalContext, type FormData, type FormField, type FormSnapshot,
} from '@ccs/shared/form-engine';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { RichText } from './RichTextEditor';
import { AssetThumb } from '../components/Media';
import { Spinner } from '../components/ui';
import { ApiError } from '../lib/api';
import { relative } from '../lib/format';
import { fetchAssets, type Asset } from '../lib/upload';
import { FieldRenderer } from './FieldRenderer';
import type { UploadContext } from './MediaField';

const isMedia = (f: FormField) => !!getFieldType(f.type)?.media;

export function displayValue(f: FormField, v: unknown): string {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return '';
  const opt = (x: unknown) => f.options?.find((o) => o.value === x)?.label ?? String(x);
  if (isMedia(f)) return `${(v as unknown[]).length} file${(v as unknown[]).length === 1 ? '' : 's'}`;
  if (Array.isArray(v)) return v.map(opt).join(', ');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'object') {
    const o = v as Record<string, any>;
    if (f.type === 'consent') return o.accepted ? 'Accepted' : '';
    if (f.type === 'signature') return o.mode === 'typed' ? `Signed — ${o.value}` : 'Signed';
    if (f.type === 'date_range') return `${o.start ?? '…'} to ${o.end ?? '…'}`;
    return [o.line1, o.line2, o.city, o.province, o.postalCode, o.country].filter(Boolean).join(', ');
  }
  if (f.type === 'height') return `${v} cm`;
  if (f.type === 'rich_text') return richTextToPlain(v);
  if (f.type === 'date') return new Date(`${v}T00:00:00`).toLocaleDateString('en-CA', { dateStyle: 'long' });
  return f.options?.length ? opt(v) : String(v);
}

export interface FormWizardProps {
  form: FormSnapshot;
  initialData: FormData;
  context?: EvalContext;
  upload: UploadContext;
  railTitle: ReactNode;
  railEyebrow?: string;
  /** Server-computed completion (%) to display; falls back to steps completed. */
  completion?: number;
  onSave?: (data: FormData, stepKey?: string) => Promise<{ errors?: Record<string, string> }>;
  onSubmit: (data: FormData) => Promise<void>;
  /** "Save & continue later" destination. */
  onExit?: () => void;
  submitLabel: string;
  reviewTitle?: string;
  reviewIntro?: ReactNode;
  preview?: boolean;
  startStep?: string;
}

export function FormWizard(p: FormWizardProps) {
  const { form, context } = p;
  const [data, setData] = useState<FormData>(p.initialData);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [save, setSave] = useState<{ state: 'idle' | 'saving' | 'saved' | 'error'; at?: Date }>({ state: 'idle' });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [assets, setAssets] = useState<Map<string, Asset>>(new Map());
  const dirty = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;

  const stepKeys = useMemo(() => visibleStepKeys(form, data, context), [form, data, context]);
  const steps = form.steps.filter((s) => stepKeys.includes(s.key));
  const [index, setIndex] = useState(() => Math.max(0, p.startStep ? steps.findIndex((s) => s.key === p.startStep) : 0));
  const isReview = index >= steps.length;
  const step = steps[Math.min(index, steps.length - 1)];
  const vis = useMemo(() => visibleFields(form, data, context), [form, data, context]);

  const stepStatus = useMemo(() => Object.fromEntries(steps.map((s) => {
    const r = validateSubmission(form, data, { mode: 'full', stepKey: s.key, context });
    const hasErr = vis.some((v) => v.step.key === s.key && errors[v.field.key]);
    return [s.key, hasErr ? 'error' : r.valid ? 'done' : 'todo'];
  })), [steps, form, data, context, errors, vis]);
  const doneCount = Object.values(stepStatus).filter((x) => x === 'done').length;
  const pct = p.completion ?? Math.round((doneCount / Math.max(1, steps.length)) * 100);
  const remaining = steps.length - doneCount;

  // Load uploaded media for the review step (thumbnails).
  useEffect(() => {
    if (!isReview) return;
    const ids = vis.filter((v) => isMedia(v.field)).flatMap((v) => (Array.isArray(data[v.field.key]) ? (data[v.field.key] as string[]) : []));
    const missing = ids.filter((id) => !assets.has(id));
    if (missing.length) fetchAssets(missing).then((list) => setAssets((m) => { const n = new Map(m); list.forEach((a) => n.set(a.id, a)); return n; })).catch(() => undefined);
  }, [isReview]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = useCallback(async (stepKey?: string) => {
    if (!p.onSave || p.preview) return {};
    setSave({ state: 'saving' });
    try {
      const r = await p.onSave(dataRef.current, stepKey);
      dirty.current = false;
      setSave({ state: 'saved', at: new Date() });
      return r.errors ?? {};
    } catch {
      setSave({ state: 'error' });
      return null;
    }
  }, [p]);

  useEffect(() => {
    if (!dirty.current || p.preview) return;
    const t = setTimeout(() => { if (dirty.current) persist(); }, 1800);
    return () => clearTimeout(t);
  }, [data, persist, p.preview]);

  const change = (key: string) => (v: unknown) => {
    dirty.current = true;
    setData((d) => ({ ...d, [key]: v }));
    setErrors((e) => { if (!e[key]) return e; const n = { ...e }; delete n[key]; return n; });
  };

  const scrollTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const focusFirstError = (errs: Record<string, string>) => {
    const k = Object.keys(errs)[0];
    requestAnimationFrame(() => document.querySelector(`[data-field="${k}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  async function next() {
    if (isReview) return;
    const r = validateSubmission(form, data, { mode: 'full', stepKey: step.key, context });
    if (!r.valid) { setErrors((e) => ({ ...e, ...r.errors })); focusFirstError(r.errors); return; }
    const serverErrs = await persist(step.key);
    const stepErrs = Object.fromEntries(Object.entries(serverErrs ?? {}).filter(([k]) => vis.some((v) => v.step.key === step.key && v.field.key === k)));
    if (Object.keys(stepErrs).length) { setErrors((e) => ({ ...e, ...stepErrs })); focusFirstError(stepErrs); return; }
    setIndex(index + 1);
    scrollTop();
  }

  async function saveAndExit() {
    if (dirty.current) await persist();
    p.onExit?.();
  }

  async function submit() {
    setSubmitError(null);
    const r = validateSubmission(form, data, { mode: 'full', context });
    if (!r.valid) {
      setErrors(r.errors);
      const first = vis.find((v) => r.errors[v.field.key]);
      setSubmitError('Some required information is missing. The steps that need attention are marked.');
      if (first) { setIndex(steps.findIndex((s) => s.key === first.step.key)); focusFirstError(r.errors); }
      return;
    }
    setSubmitting(true);
    try {
      if (dirty.current) await persist();
      await p.onSubmit(data);
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) {
        setErrors(e.fields);
        const first = vis.find((v) => e.fields[v.field.key]);
        if (first) { setIndex(steps.findIndex((s) => s.key === first.step.key)); focusFirstError(e.fields); }
      }
      setSubmitError(e instanceof Error ? e.message : 'Could not submit');
    } finally {
      setSubmitting(false);
    }
  }

  const sectionsOfStep = step ? step.sections.filter((sec) => vis.some((v) => v.section.id === sec.id)) : [];

  return (
    <div className="wizard">
      <aside className="shot-rail" aria-label="Progress">
        <div className="rail-head">
          {p.railEyebrow && <span className="eyebrow plain">{p.railEyebrow}</span>}
          <div className="title">{p.railTitle}</div>
          <div className="rail-stats"><span>Completion</span><strong>{pct}%</strong></div>
          <div className="rail-progress" aria-hidden><span style={{ width: `${pct}%` }} /></div>
          <div className="rail-stats">
            <span>{isReview ? 'Final review' : `Step ${index + 1} of ${steps.length}`}</span>
            <span>{remaining === 0 ? 'All steps complete' : `${remaining} step${remaining === 1 ? '' : 's'} remaining`}</span>
          </div>
        </div>
        <ol>
          {steps.map((s, k) => {
            const nSections = s.sections.filter((sec) => vis.some((v) => v.section.id === sec.id)).length;
            return (
              <li key={s.key} className={`${k === index ? 'on' : ''} ${stepStatus[s.key]}`}>
                <button type="button" onClick={() => { setIndex(k); scrollTop(); }} aria-current={k === index ? 'step' : undefined}>
                  <span className="mark">{stepStatus[s.key] === 'done' ? <Icon name="check" size={15} stroke={2.4} /> : stepStatus[s.key] === 'error' ? '!' : k + 1}</span>
                  <span className="t">{s.title}<small>{stepStatus[s.key] === 'done' ? 'Complete' : `${nSections} section${nSections === 1 ? '' : 's'}`}</small></span>
                </button>
              </li>
            );
          })}
          <li className={isReview ? 'on' : ''}>
            <button type="button" onClick={() => { setIndex(steps.length); scrollTop(); }}>
              <span className="mark"><Icon name="eye" size={15} /></span><span className="t">Review<small>Check everything before submitting</small></span>
            </button>
          </li>
        </ol>
      </aside>

      <div>
        {!isReview && step && (
          <div key={step.key}>
            <div className="step-head">
              <span className="eyebrow">Step {index + 1} of {steps.length}</span>
              <h2 className="display-m">{step.title}</h2>
              {step.description && <p className="lede">{step.description}</p>}
            </div>
            <div className="step-body">
              {sectionsOfStep.map((sec) => (
                <section className="form-section" key={sec.id}>
                  <header><h3>{sec.title}</h3>{sec.description && <p>{sec.description}</p>}</header>
                  <div className="fields">
                    {vis.filter((v) => v.section.id === sec.id).map(({ field }) => (
                      <FieldRenderer key={field.key} field={field} value={data[field.key]} onChange={change(field.key)} error={errors[field.key]} upload={p.upload} disabled={p.preview && isMedia(field)} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}

        {isReview && (
          <div className="review-step">
            <div className="step-head">
              <span className="eyebrow">Review</span>
              <h2 className="display-m">{p.reviewTitle ?? 'Review your information'}</h2>
              {p.reviewIntro}
            </div>
            {steps.map((s) => {
              const fields = vis.filter((v) => v.step.key === s.key && !getFieldType(v.field.type)?.display);
              return (
                <div className="review-card" key={s.key}>
                  <header>
                    <span className="title" style={{ fontSize: 24 }}>{s.title}</span>
                    <button className="btn btn-ghost btn-sm" onClick={() => { setIndex(steps.indexOf(s)); scrollTop(); }}><Icon name="edit" size={16} /> Edit</button>
                  </header>
                  <dl>
                    {fields.map(({ field }) => {
                      const raw = data[field.key];
                      const missing = field.required && isEmptyValue(field, raw);
                      const ids = isMedia(field) && Array.isArray(raw) ? (raw as string[]) : [];
                      return (
                        <div key={field.key} style={{ display: 'contents' }}>
                          <dt>{field.label}</dt>
                          <dd className={missing || errors[field.key] ? 'missing' : ''}>
                            {errors[field.key] ?? (missing ? 'Required — not provided yet' : ids.length ? (
                              <div className="review-thumbs">
                                {ids.map((id) => { const a = assets.get(id); return <div className="t" key={id}>{a ? (a.category === 'image' || a.category === 'video' ? <><AssetThumb asset={a} />{a.category === 'video' && <span className="p"><Icon name="play" size={12} /></span>}</> : a.extension.toUpperCase()) : <Spinner size={14} />}</div>; })}
                              </div>
                            ) : field.type === 'rich_text' ? <RichText value={raw} /> : (displayValue(field, raw) || <span className="muted">Not provided</span>))}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              );
            })}
            {submitError && <div className="callout danger"><Icon name="alert" /><span>{submitError}</span></div>}
          </div>
        )}

        <div className="wizard-foot">
          <div className="row gap-12">
            {index > 0 && <button type="button" className="btn btn-ghost" onClick={() => { setIndex(index - 1); scrollTop(); }}><Icon name="arrowLeft" size={18} /> Back</button>}
            {p.onExit && !p.preview && <button type="button" className="btn btn-ghost hide-mobile" onClick={saveAndExit}>Save & continue later</button>}
            {!p.preview && p.onSave && (
              <span className="save-state hide-mobile" aria-live="polite">
                {save.state === 'saving' && <><Spinner size={14} /> Saving…</>}
                {save.state === 'saved' && <><Icon name="check" size={16} /> Saved {relative(save.at)}</>}
                {save.state === 'error' && <span style={{ color: 'var(--danger)' }}>Not saved — check your connection</span>}
              </span>
            )}
          </div>
          {isReview
            ? <button type="button" className="btn btn-primary" onClick={submit} disabled={submitting || p.preview}>{submitting ? <Spinner size={18} /> : <>{p.submitLabel} <Icon name="arrow" size={18} /></>}</button>
            : <button type="button" className="btn btn-primary" onClick={next} disabled={save.state === 'saving'}>{index === steps.length - 1 ? 'Continue to review' : 'Continue'} <Icon name="arrow" size={18} /></button>}
        </div>
      </div>
    </div>
  );
}
