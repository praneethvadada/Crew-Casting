import { getFieldType, type FormField } from '@ccs/shared/form-engine';
import { RichTextEditor } from './RichTextEditor';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { get } from '../lib/api';
import { Icon } from '../components/Icon';
import { MediaField, type UploadContext } from './MediaField';

const PROVINCES = ['Alberta', 'British Columbia', 'Manitoba', 'New Brunswick', 'Newfoundland and Labrador', 'Northwest Territories', 'Nova Scotia', 'Nunavut', 'Ontario', 'Prince Edward Island', 'Quebec', 'Saskatchewan', 'Yukon'];

export interface FieldProps {
  field: FormField;
  value: unknown;
  onChange: (v: unknown) => void;
  error?: string;
  upload: UploadContext;
  disabled?: boolean;
}

function VisibilityHint({ v }: { v: FormField['visibility'] }) {
  if (v === 'public') return null;
  return <span className="visibility-hint" title={v === 'restricted' ? 'Visible only to the verification team' : 'Never shown to casting professionals'}><Icon name="lock" size={12} />{v === 'restricted' ? 'Restricted' : 'Private'}</span>;
}

function Choices({ field, value, onChange, multiple }: { field: FormField; value: unknown; onChange: (v: unknown) => void; multiple: boolean }) {
  const sel = multiple ? (Array.isArray(value) ? (value as string[]) : []) : value;
  return (
    <div className="choice-grid" role={multiple ? 'group' : 'radiogroup'} aria-label={field.label}>
      {(field.options ?? []).map((o) => {
        const on = multiple ? (sel as string[]).includes(o.value) : sel === o.value;
        return (
          <label key={o.value} className={`choice ${multiple ? '' : 'radio'} ${on ? 'on' : ''}`}>
            <input type={multiple ? 'checkbox' : 'radio'} name={field.key} checked={on}
              onChange={() => onChange(multiple ? (on ? (sel as string[]).filter((x) => x !== o.value) : [...(sel as string[]), o.value]) : o.value)} />
            <span className="tick" />{o.label}
          </label>
        );
      })}
    </div>
  );
}

/** Talent categories: the list and single/multiple rule come from Admin → Talent categories. */
function TalentCategories({ field, value, onChange }: { field: FormField; value: unknown; onChange: (v: unknown) => void }) {
  const { data, isLoading, error } = useQuery({ queryKey: ['talent-categories'], queryFn: () => get<{ mode: 'single' | 'multiple'; categories: { slug: string; label: string }[] }>('/hiring/talent-categories') });
  if (isLoading) return <p className="muted">Loading categories…</p>;
  if (error || !data) return <p className="field-error">Categories could not be loaded. Please refresh.</p>;
  const chosen = Array.isArray(value) ? (value as string[]) : [];
  const shown = data.categories;
  const multiple = data.mode === 'multiple';
  const f: FormField = { ...field, options: shown.map((c) => ({ value: c.slug, label: c.label })) };
  return (
    <>
      <Choices field={f} multiple={multiple} value={multiple ? chosen : chosen[0] ?? null} onChange={(v) => onChange(multiple ? v : v ? [v] : [])} />
      <span className="field-help">{multiple ? 'Choose all that apply.' : 'Choose one.'}</span>
    </>
  );
}

function SignaturePad({ value, onChange }: { value: any; onChange: (v: unknown) => void }) {
  const [mode, setMode] = useState<'typed' | 'drawn'>(value?.mode ?? 'typed');
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  useEffect(() => {
    const c = canvas.current;
    if (!c || mode !== 'drawn') return;
    const r = c.getBoundingClientRect();
    c.width = r.width * 2; c.height = r.height * 2;
    const ctx = c.getContext('2d')!;
    ctx.scale(2, 2); ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1b1f27';
    if (value?.mode === 'drawn' && value.value) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height); img.src = value.value; }
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const pos = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  return (
    <div className="stack gap-12">
      <div className="segmented" role="tablist">
        <button type="button" className={mode === 'typed' ? 'on' : ''} onClick={() => { setMode('typed'); onChange(null); }}>Type</button>
        <button type="button" className={mode === 'drawn' ? 'on' : ''} onClick={() => { setMode('drawn'); onChange(null); }}>Draw</button>
      </div>
      {mode === 'typed' ? (
        <>
          <input className="input" placeholder="Type your full legal name" value={value?.mode === 'typed' ? value.value : ''} onChange={(e) => onChange(e.target.value ? { mode: 'typed', value: e.target.value, signedAt: new Date().toISOString() } : null)} />
          {value?.mode === 'typed' && value.value && <div className="sig-typed gold-text">{value.value}</div>}
        </>
      ) : (
        <div className="sigpad">
          <canvas ref={canvas}
            onPointerDown={(e) => { drawing.current = true; const ctx = canvas.current!.getContext('2d')!; const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); canvas.current!.setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => { if (!drawing.current) return; const ctx = canvas.current!.getContext('2d')!; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); }}
            onPointerUp={() => { drawing.current = false; onChange({ mode: 'drawn', value: canvas.current!.toDataURL('image/png'), signedAt: new Date().toISOString() }); }} />
          <div className="base" />
          <button type="button" className="btn btn-ghost btn-xs" style={{ position: 'absolute', top: 8, right: 8 }} onClick={() => { const c = canvas.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); onChange(null); }}>Clear</button>
        </div>
      )}
    </div>
  );
}

function Control({ field, value, onChange, upload, disabled }: FieldProps) {
  const str = typeof value === 'string' ? value : '';
  const num = typeof value === 'number' ? value : '';
  const obj = (value && typeof value === 'object' ? value : {}) as Record<string, any>;
  const common = { id: `f-${field.key}`, disabled, 'aria-describedby': field.description ? `h-${field.key}` : undefined };
  const setNum = (s: string) => onChange(s === '' ? null : Number(s));
  switch (field.type) {
    case 'short_text': return <input className="input" {...common} value={str} placeholder={field.placeholder ?? ''} maxLength={field.validation?.maxLength} onChange={(e) => onChange(e.target.value)} />;
    case 'rich_text': return <RichTextEditor id={`f-${field.key}`} value={str} onChange={onChange} placeholder={field.placeholder ?? ''} maxLength={field.validation?.maxLength} disabled={disabled} />;
    case 'long_text': {
      const max = field.validation?.maxLength;
      return (
        <div className="stack gap-4">
          <textarea className="textarea" {...common} value={str} placeholder={field.placeholder ?? ''} maxLength={max} onChange={(e) => onChange(e.target.value)} rows={5} />
          {max && <span className="xsmall muted" style={{ alignSelf: 'flex-end' }}>{str.length} / {max}</span>}
        </div>
      );
    }
    case 'email': return <input className="input" type="email" autoComplete="email" {...common} value={str} placeholder={field.placeholder ?? ''} onChange={(e) => onChange(e.target.value)} />;
    case 'phone': return <input className="input" type="tel" autoComplete="tel" {...common} value={str} placeholder={field.placeholder ?? '+1'} onChange={(e) => onChange(e.target.value)} />;
    case 'url': return <input className="input" type="url" {...common} value={str} placeholder={field.placeholder ?? 'https://'} onChange={(e) => onChange(e.target.value)} />;
    case 'number': case 'decimal': case 'height':
      return (
        <div className="input-affix">
          {field.type === 'height' && <span style={{ left: 'auto', right: 14 }}>cm</span>}
          <input className="input" type="number" inputMode={field.type === 'number' ? 'numeric' : 'decimal'} step={field.type === 'decimal' ? 'any' : 1} {...common} min={field.validation?.min} max={field.validation?.max} value={num} placeholder={field.placeholder ?? ''} onChange={(e) => setNum(e.target.value)} style={{ paddingLeft: 14 }} />
        </div>
      );
    case 'currency':
      return <div className="input-affix"><span>{String(field.config?.currency ?? 'CAD')}</span><input className="input" type="number" step="0.01" {...common} value={num} onChange={(e) => setNum(e.target.value)} /></div>;
    case 'dropdown':
      return (
        <select className="select" {...common} value={str} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">{field.placeholder || 'Select…'}</option>
          {(field.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    case 'talent_category': return <TalentCategories field={field} value={value} onChange={onChange} />;
    case 'radio': return <Choices field={field} value={value} onChange={onChange} multiple={false} />;
    case 'checkbox': case 'multi_select': return <Choices field={field} value={value} onChange={onChange} multiple />;
    case 'yes_no':
      return (
        <div className="segmented" role="radiogroup" aria-label={field.label}>
          <button type="button" role="radio" aria-checked={value === true} className={value === true ? 'on' : ''} onClick={() => onChange(true)} disabled={disabled}>Yes</button>
          <button type="button" role="radio" aria-checked={value === false} className={value === false ? 'on' : ''} onClick={() => onChange(false)} disabled={disabled}>No</button>
        </div>
      );
    case 'date': return <input className="input" type="date" {...common} value={str} min={field.validation?.minDate} max={field.validation?.maxDate} onChange={(e) => onChange(e.target.value)} />;
    case 'time': return <input className="input" type="time" {...common} value={str} onChange={(e) => onChange(e.target.value)} />;
    case 'datetime': return <input className="input" type="datetime-local" {...common} value={str.slice(0, 16)} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : '')} />;
    case 'date_range':
      return (
        <div className="pair">
          <input className="input" type="date" aria-label="Start date" value={obj.start ?? ''} onChange={(e) => onChange({ ...obj, start: e.target.value })} />
          <input className="input" type="date" aria-label="End date" value={obj.end ?? ''} onChange={(e) => onChange({ ...obj, end: e.target.value })} />
        </div>
      );
    case 'address':
      return (
        <div className="stack gap-12">
          <input className="input" placeholder="Street address" value={obj.line1 ?? ''} onChange={(e) => onChange({ ...obj, line1: e.target.value })} autoComplete="address-line1" />
          <input className="input" placeholder="Apartment, suite (optional)" value={obj.line2 ?? ''} onChange={(e) => onChange({ ...obj, line2: e.target.value })} autoComplete="address-line2" />
          <div className="trio">
            <input className="input" placeholder="City" value={obj.city ?? ''} onChange={(e) => onChange({ ...obj, city: e.target.value })} autoComplete="address-level2" />
            <select className="select" value={obj.province ?? ''} onChange={(e) => onChange({ ...obj, province: e.target.value })}><option value="">Province</option>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select>
            <input className="input" placeholder="Postal code" value={obj.postalCode ?? ''} onChange={(e) => onChange({ ...obj, postalCode: e.target.value.toUpperCase(), country: obj.country ?? 'Canada' })} autoComplete="postal-code" />
          </div>
        </div>
      );
    case 'location':
      return (
        <div className="trio">
          <input className="input" placeholder="City" value={obj.city ?? ''} onChange={(e) => onChange({ ...obj, city: e.target.value, country: obj.country ?? 'Canada' })} autoComplete="address-level2" />
          <select className="select" value={obj.province ?? ''} onChange={(e) => onChange({ ...obj, province: e.target.value, country: obj.country ?? 'Canada' })}><option value="">Province / territory</option>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select>
          <input className="input" placeholder="Country" value={obj.country ?? 'Canada'} onChange={(e) => onChange({ ...obj, country: e.target.value })} />
        </div>
      );
    case 'rating': {
      const max = Number(field.config?.max ?? 5);
      return <div className="stars">{Array.from({ length: max }).map((_, i) => <button type="button" key={i} className={typeof value === 'number' && i < value ? 'on' : ''} onClick={() => onChange(i + 1)} aria-label={`${i + 1} of ${max}`}><Icon name="star" size={22} /></button>)}</div>;
    }
    case 'signature': return <SignaturePad value={value} onChange={onChange} />;
    case 'consent': {
      const on = (value as any)?.accepted === true;
      const doc = field.config?.documentType as string | undefined;
      return (
        <label className={`choice ${on ? 'on' : ''}`} style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked ? { accepted: true, acceptedAt: new Date().toISOString(), documentType: doc } : null)} />
          <span className="tick" style={{ marginTop: 3 }} />
          <span>{field.label}{doc && <> <Link to={`/legal/${doc}`} target="_blank" className="link small">Read the document</Link></>}</span>
        </label>
      );
    }
    default:
      if (getFieldType(field.type)?.media) return <MediaField field={field} value={value} onChange={onChange} upload={upload} disabled={disabled} />;
      return <input className="input" {...common} value={str} onChange={(e) => onChange(e.target.value)} />;
  }
}

export function FieldRenderer(p: FieldProps) {
  const { field, error } = p;
  const def = getFieldType(field.type);
  if (def?.display) {
    return field.type === 'heading'
      ? <div className="display-block heading">{field.label}</div>
      : <div className="display-block callout info"><Icon name="info" /><div className="stack gap-4"><strong>{field.label}</strong>{field.description && <span className="small">{field.description}</span>}</div></div>;
  }
  const isGroup = ['radio', 'checkbox', 'multi_select', 'talent_category', 'yes_no', 'consent', 'signature', 'rating', 'address', 'location', 'date_range'].includes(field.type) || !!def?.media;
  const Label = isGroup ? 'div' : 'label';
  return (
    <div className={`field w-${field.width ?? 'full'} ${error ? 'invalid' : ''}`} data-field={field.key}>
      {field.type !== 'consent' && (
        <Label className="field-label" {...(!isGroup ? { htmlFor: `f-${field.key}` } : {})}>
          {field.label}{field.required && <span className="req" aria-label="required">*</span>}
          <span style={{ marginLeft: 'auto' }}><VisibilityHint v={field.visibility} /></span>
        </Label>
      )}
      {field.description && field.type !== 'consent' && <span className="field-help" id={`h-${field.key}`}>{field.description}</span>}
      <Control {...p} />
      {error && <span className="field-error" role="alert"><Icon name="alert" size={14} />{error}</span>}
    </div>
  );
}
