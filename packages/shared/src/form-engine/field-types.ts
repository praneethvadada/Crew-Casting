import { richTextToPlain } from './rich-text.js';
import type { FormField, MediaInfo } from './types.js';

export type FieldGroup = 'text' | 'number' | 'selection' | 'datetime' | 'contact' | 'media' | 'other' | 'layout';

export interface FieldTypeDefinition {
  type: string;
  label: string;
  group: FieldGroup;
  /** Display-only types (headings, notes) hold no value. */
  display?: boolean;
  /** Supports `options`. */
  hasOptions?: boolean;
  /** Stores media asset IDs. */
  media?: { category: 'image' | 'video' | 'pdf' | 'document' | 'any'; multiple: boolean; defaultAccept: string[]; defaultMaxSizeMb: number };
  isEmpty?: (v: unknown) => boolean;
  /** Returns an error message, or null when the (non-empty) value is valid. */
  validate: (v: unknown, field: FormField, ctx: { media?: Map<string, MediaInfo>; now: Date }) => string | null;
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const emptyDefault = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0) ||
  (typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).every((x) => x === '' || x == null));

function textRules(v: unknown, f: FormField): string | null {
  if (!isStr(v)) return 'Must be text';
  const val = f.validation ?? {};
  if (val.minLength != null && v.trim().length < val.minLength) return `Must be at least ${val.minLength} characters`;
  if (val.maxLength != null && v.length > val.maxLength) return `Must be at most ${val.maxLength} characters`;
  if (val.pattern) {
    try {
      if (!new RegExp(val.pattern).test(v)) return val.patternMessage || 'Invalid format';
    } catch { /* invalid admin regex: ignore */ }
  }
  return null;
}

function numberRules(v: unknown, f: FormField, integer: boolean): string | null {
  if (!isNum(v)) return 'Must be a number';
  if (integer && !Number.isInteger(v)) return 'Must be a whole number';
  const val = f.validation ?? {};
  if (val.min != null && v < val.min) return `Must be at least ${val.min}`;
  if (val.max != null && v > val.max) return `Must be at most ${val.max}`;
  return null;
}

const optionValues = (f: FormField) => new Set((f.options ?? []).map((o) => o.value));

function singleChoice(v: unknown, f: FormField): string | null {
  if (!isStr(v)) return 'Select an option';
  return optionValues(f).has(v) ? null : 'Select a valid option';
}

function multiChoice(v: unknown, f: FormField): string | null {
  if (!Array.isArray(v) || !v.every(isStr)) return 'Select one or more options';
  const opts = optionValues(f);
  if (v.some((x) => !opts.has(x))) return 'Contains an invalid option';
  const val = f.validation ?? {};
  if (val.minSelections != null && v.length < val.minSelections) return `Select at least ${val.minSelections}`;
  if (val.maxSelections != null && v.length > val.maxSelections) return `Select at most ${val.maxSelections}`;
  return null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function ageOn(dob: string, now: Date) {
  const d = new Date(`${dob}T00:00:00Z`);
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  const m = now.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate())) age--;
  return age;
}
function dateRules(v: unknown, f: FormField, now: Date): string | null {
  if (!isStr(v) || !DATE_RE.test(v) || Number.isNaN(Date.parse(v))) return 'Enter a valid date';
  const val = f.validation ?? {};
  if (val.minDate && v < val.minDate) return `Must be on or after ${val.minDate}`;
  if (val.maxDate && v > val.maxDate) return `Must be on or before ${val.maxDate}`;
  if (val.minAge != null && ageOn(v, now) < val.minAge) return `Must be at least ${val.minAge} years old`;
  if (val.maxAge != null && ageOn(v, now) > val.maxAge) return `Must be at most ${val.maxAge} years old`;
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9 ().-]{7,20}$/;
const URL_RE = /^https?:\/\/[^\s]+\.[^\s]+$/i;

function mediaRules(
  v: unknown,
  f: FormField,
  def: NonNullable<FieldTypeDefinition['media']>,
  media?: Map<string, MediaInfo>,
): string | null {
  if (!Array.isArray(v) || !v.every(isStr)) return 'Upload a file';
  const c = f.media ?? {};
  const maxFiles = def.multiple ? c.maxFiles ?? 10 : 1;
  if (v.length > maxFiles) return `Upload at most ${maxFiles} file${maxFiles === 1 ? '' : 's'}`;
  if (c.minFiles != null && v.length < c.minFiles) return `Upload at least ${c.minFiles} files`;
  if (!media) return null; // metadata unavailable (client-side pre-check)
  const accept = (c.accept?.length ? c.accept : def.defaultAccept).map((x) => x.toLowerCase());
  const maxBytes = (c.maxSizeMb ?? def.defaultMaxSizeMb) * 1024 * 1024;
  for (const id of v) {
    const m = media.get(id);
    if (!m) return 'One of the files could not be found. Please upload it again.';
    if (['failed', 'rejected', 'deleted', 'pending_upload'].includes(m.status)) return 'One of the files did not upload correctly';
    if (def.category !== 'any' && m.category !== def.category) return `Only ${def.category} files are allowed here`;
    if (accept.length && !accept.includes(m.extension.toLowerCase())) return `Allowed formats: ${accept.map((a) => a.toUpperCase()).join(', ')}`;
    if (m.sizeBytes > maxBytes) return `Each file must be under ${c.maxSizeMb ?? def.defaultMaxSizeMb} MB`;
  }
  return null;
}

const IMG = ['jpg', 'jpeg', 'png', 'webp', 'heic'];
const VID = ['mp4', 'mov', 'm4v', 'webm'];
const PDF = ['pdf'];
const DOC = ['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt'];

function mediaType(type: string, label: string, category: 'image' | 'video' | 'pdf' | 'document' | 'any', multiple: boolean): FieldTypeDefinition {
  const defaultAccept = category === 'image' ? IMG : category === 'video' ? VID : category === 'pdf' ? PDF : category === 'document' ? DOC : [...IMG, ...VID, ...DOC];
  const defaultMaxSizeMb = category === 'video' || category === 'any' ? 1024 : category === 'image' ? 25 : 50;
  const def: FieldTypeDefinition = {
    type, label, group: 'media',
    media: { category, multiple, defaultAccept, defaultMaxSizeMb },
    validate: (v, f, ctx) => mediaRules(v, f, def.media!, ctx.media),
  };
  return def;
}

const registry = new Map<string, FieldTypeDefinition>();

export function registerFieldType(def: FieldTypeDefinition) {
  registry.set(def.type, def);
}

export function getFieldType(type: string): FieldTypeDefinition | undefined {
  return registry.get(type);
}

export function listFieldTypes(): FieldTypeDefinition[] {
  return [...registry.values()];
}

export function isEmptyValue(field: FormField, v: unknown): boolean {
  const def = registry.get(field.type);
  return (def?.isEmpty ?? emptyDefault)(v);
}

// ── Built-in field types ────────────────────────────────────────────────────
const builtIns: FieldTypeDefinition[] = [
  { type: 'short_text', label: 'Short text', group: 'text', validate: textRules },
  { type: 'long_text', label: 'Long text', group: 'text', validate: textRules },
  {
    type: 'rich_text', label: 'Rich text', group: 'text',
    // Stored as a safe markdown subset; limits apply to the visible text, not the formatting marks.
    isEmpty: (v) => !richTextToPlain(v).trim(),
    validate: (v, f) => (isStr(v) && v.length > 50_000 ? 'This text is too long' : textRules(isStr(v) ? richTextToPlain(v) : v, f)),
  },
  { type: 'number', label: 'Number', group: 'number', validate: (v, f) => numberRules(v, f, true) },
  { type: 'decimal', label: 'Decimal', group: 'number', validate: (v, f) => numberRules(v, f, false) },
  { type: 'currency', label: 'Currency amount', group: 'number', validate: (v, f) => numberRules(v, f, false) },
  { type: 'dropdown', label: 'Dropdown', group: 'selection', hasOptions: true, validate: singleChoice },
  { type: 'radio', label: 'Radio buttons', group: 'selection', hasOptions: true, validate: singleChoice },
  { type: 'checkbox', label: 'Checkboxes', group: 'selection', hasOptions: true, validate: multiChoice },
  { type: 'multi_select', label: 'Multi-select', group: 'selection', hasOptions: true, validate: multiChoice },
  {
    // Options and single/multiple choice are managed by the admin (Settings → Talent categories), not on the field.
    type: 'talent_category', label: 'Talent categories', group: 'selection',
    validate: (v) => (Array.isArray(v) && v.length <= 20 && v.every((x) => isStr(x) && x.length <= 60) ? null : 'Choose a category'),
  },
  {
    type: 'yes_no', label: 'Yes / No', group: 'selection',
    isEmpty: (v) => typeof v !== 'boolean',
    validate: (v) => (typeof v === 'boolean' ? null : 'Choose yes or no'),
  },
  { type: 'date', label: 'Date', group: 'datetime', validate: (v, f, c) => dateRules(v, f, c.now) },
  { type: 'time', label: 'Time', group: 'datetime', validate: (v) => (isStr(v) && /^\d{2}:\d{2}$/.test(v) ? null : 'Enter a valid time') },
  {
    type: 'datetime', label: 'Date & time', group: 'datetime',
    validate: (v) => (isStr(v) && !Number.isNaN(Date.parse(v)) ? null : 'Enter a valid date and time'),
  },
  {
    type: 'date_range', label: 'Date range', group: 'datetime',
    isEmpty: (v) => !v || typeof v !== 'object' || (!(v as any).start && !(v as any).end),
    validate: (v) => {
      const r = v as { start?: string; end?: string };
      if (!r?.start || !r?.end || !DATE_RE.test(r.start) || !DATE_RE.test(r.end)) return 'Enter a start and end date';
      return r.start <= r.end ? null : 'End date must be after start date';
    },
  },
  { type: 'email', label: 'Email', group: 'contact', validate: (v) => (isStr(v) && EMAIL_RE.test(v) ? null : 'Enter a valid email address') },
  { type: 'phone', label: 'Phone', group: 'contact', validate: (v) => (isStr(v) && PHONE_RE.test(v) ? null : 'Enter a valid phone number') },
  {
    type: 'address', label: 'Address', group: 'contact',
    validate: (v) => {
      const a = v as Record<string, string>;
      if (!a || typeof a !== 'object') return 'Enter an address';
      for (const k of ['line1', 'city', 'province', 'postalCode', 'country']) if (!a[k]?.trim()) return 'Complete all required address lines';
      return null;
    },
  },
  mediaType('image', 'Image', 'image', false),
  mediaType('images', 'Multiple images', 'image', true),
  mediaType('video', 'Video', 'video', false),
  mediaType('videos', 'Multiple videos', 'video', true),
  mediaType('pdf', 'PDF', 'pdf', false),
  mediaType('pdfs', 'Multiple PDFs', 'pdf', true),
  mediaType('document', 'Document', 'document', false),
  mediaType('documents', 'Multiple documents', 'document', true),
  mediaType('media', 'Mixed media', 'any', true),
  { type: 'url', label: 'URL', group: 'other', validate: (v) => (isStr(v) && URL_RE.test(v) ? null : 'Enter a valid link starting with https://') },
  {
    type: 'rating', label: 'Rating', group: 'other',
    validate: (v, f) => {
      const max = Number(f.config?.max ?? 5);
      return isNum(v) && Number.isInteger(v) && v >= 1 && v <= max ? null : `Choose a rating from 1 to ${max}`;
    },
  },
  {
    type: 'signature', label: 'Signature', group: 'other',
    isEmpty: (v) => !v || typeof v !== 'object' || !(v as any).value,
    validate: (v) => {
      const s = v as { mode?: string; value?: string };
      if (s.mode === 'typed') return isStr(s.value) && s.value.trim().length >= 2 ? null : 'Type your full legal name';
      if (s.mode === 'drawn') return isStr(s.value) && s.value.startsWith('data:image/png;base64,') && s.value.length < 200_000 ? null : 'Draw your signature';
      return 'Provide a signature';
    },
  },
  {
    type: 'consent', label: 'Consent', group: 'other',
    isEmpty: (v) => !(v && typeof v === 'object' && (v as any).accepted === true),
    validate: (v) => ((v as any)?.accepted === true ? null : 'You must accept to continue'),
  },
  {
    type: 'location', label: 'Location', group: 'other',
    isEmpty: (v) => !v || typeof v !== 'object' || !(v as any).city,
    validate: (v) => {
      const l = v as { city?: string; province?: string; country?: string };
      return l?.city?.trim() && l?.country?.trim() ? null : 'Enter a city and country';
    },
  },
  {
    type: 'height', label: 'Height', group: 'number',
    validate: (v) => (isNum(v) && v >= 50 && v <= 250 ? null : 'Enter a height between 50 and 250 cm'),
  },
  { type: 'heading', label: 'Heading', group: 'layout', display: true, validate: () => null },
  { type: 'note', label: 'Information note', group: 'layout', display: true, validate: () => null },
];
builtIns.forEach(registerFieldType);
