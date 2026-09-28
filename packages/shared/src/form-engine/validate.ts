import { evaluateConditions } from './conditions.js';
import { getFieldType, isEmptyValue } from './field-types.js';
import type { EvalContext, FormData, FormField, FormSection, FormSnapshot, FormStep, MediaInfo } from './types.js';

export interface VisibleField {
  step: FormStep;
  section: FormSection;
  field: FormField;
}

/**
 * Resolves which steps/sections/fields are currently visible given the data.
 * Conditions may depend on fields that are themselves hidden, so we iterate
 * until the visible set stabilises (hidden fields count as empty).
 */
export function visibleFields(form: FormSnapshot, data: FormData, ctx: EvalContext = {}): VisibleField[] {
  let effective: FormData = { ...data };
  let result: VisibleField[] = [];
  for (let pass = 0; pass < 5; pass++) {
    result = [];
    for (const step of form.steps) {
      if (!step.enabled) continue;
      for (const section of step.sections) {
        if (!section.enabled || !evaluateConditions(section.conditions, effective, ctx)) continue;
        for (const field of section.fields) {
          if (!field.enabled || !evaluateConditions(field.conditions, effective, ctx)) continue;
          result.push({ step, section, field });
        }
      }
    }
    const keys = new Set(result.map((r) => r.field.key));
    const next: FormData = {};
    for (const [k, v] of Object.entries(data)) if (keys.has(k)) next[k] = v;
    if (Object.keys(next).length === Object.keys(effective).length) break;
    effective = next;
  }
  return result;
}

export function visibleStepKeys(form: FormSnapshot, data: FormData, ctx: EvalContext = {}): string[] {
  const vis = visibleFields(form, data, ctx);
  const stepsWithFields = new Set(vis.map((v) => v.step.key));
  return form.steps.filter((s) => s.enabled && stepsWithFields.has(s.key)).map((s) => s.key);
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  /** Data restricted to known, visible, value-bearing fields. */
  clean: FormData;
  /** Referenced media asset IDs (for ownership checks). */
  mediaIds: string[];
}

export interface ValidateOptions {
  /** `partial` validates only provided values (drafts); `full` enforces required fields. */
  mode: 'partial' | 'full';
  context?: EvalContext;
  /** Restrict validation (and required checks) to one step. */
  stepKey?: string;
  media?: Map<string, MediaInfo>;
  now?: Date;
}

export function validateSubmission(form: FormSnapshot, data: FormData, opts: ValidateOptions): ValidationResult {
  const now = opts.now ?? new Date();
  const vis = visibleFields(form, data, opts.context);
  const errors: Record<string, string> = {};
  const clean: FormData = {};
  const mediaIds: string[] = [];

  for (const { step, field } of vis) {
    const def = getFieldType(field.type);
    if (!def || def.display) continue;
    const value = data[field.key];
    const empty = isEmptyValue(field, value);
    const inScope = !opts.stepKey || step.key === opts.stepKey;

    if (empty) {
      if (inScope && opts.mode === 'full' && field.required) errors[field.key] = `${field.label} is required`;
      continue;
    }
    const err = def.validate(value, field, { media: opts.media, now });
    if (err) {
      if (inScope) errors[field.key] = err;
      // Drafts keep the user's (still invalid) input so nothing typed is lost.
      if (opts.mode === 'partial') clean[field.key] = value;
      continue;
    }
    clean[field.key] = value;
    if (def.media && Array.isArray(value)) mediaIds.push(...(value as string[]));
  }

  return { valid: Object.keys(errors).length === 0, errors, clean, mediaIds };
}

/** Percentage of visible required fields that have a valid value. */
export function completion(form: FormSnapshot, data: FormData, ctx: EvalContext = {}): number {
  const vis = visibleFields(form, data, ctx).filter(({ field }) => {
    const def = getFieldType(field.type);
    return field.required && def && !def.display;
  });
  if (!vis.length) return 100;
  const done = vis.filter(({ field }) => !isEmptyValue(field, data[field.key])).length;
  return Math.round((done / vis.length) * 100);
}

/** Every field in the form (regardless of conditions), keyed by field key. */
export function fieldIndex(form: FormSnapshot): Map<string, FormField> {
  const m = new Map<string, FormField>();
  for (const s of form.steps) for (const sec of s.sections) for (const f of sec.fields) m.set(f.key, f);
  return m;
}

/**
 * Projects data for a viewer. Casting professionals only see `public` fields;
 * the owner and admins see `private`; `restricted` is admin/owner only and is
 * never included in casting views.
 */
export function projectForViewer(form: FormSnapshot, data: FormData, viewer: 'owner' | 'admin' | 'casting'): FormData {
  const idx = fieldIndex(form);
  const out: FormData = {};
  for (const [k, v] of Object.entries(data)) {
    const f = idx.get(k);
    if (!f) continue;
    if (viewer === 'casting' && f.visibility !== 'public') continue;
    out[k] = v;
  }
  return out;
}
