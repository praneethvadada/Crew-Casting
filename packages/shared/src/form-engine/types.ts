/**
 * Form-engine schema. A form is a tree Form → Step → Section → Field. The
 * published version of a form is frozen into a `FormSnapshot`, which is what
 * users fill in and what submissions are validated against.
 */
export type Visibility = 'public' | 'private' | 'restricted';

export type ConditionOperator =
  | 'equals' | 'not_equals'
  | 'in' | 'not_in'
  | 'contains' | 'not_contains'
  | 'gt' | 'gte' | 'lt' | 'lte'
  | 'is_empty' | 'is_not_empty'
  | 'is_true' | 'is_false';

export interface ConditionRule {
  /** A field key in the same form, or a context variable such as `$role`. */
  field: string;
  op: ConditionOperator;
  value?: unknown;
}

export interface ConditionGroup {
  logic: 'all' | 'any';
  rules: ConditionRule[];
}

export interface FieldOption {
  value: string;
  label: string;
}

export interface FieldValidation {
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  patternMessage?: string;
  minSelections?: number;
  maxSelections?: number;
  minDate?: string;
  maxDate?: string;
  minAge?: number;
  maxAge?: number;
  step?: number;
}

export interface MediaConstraints {
  /** Allowed extensions, lower-case without dot: ['jpg','png','webp']. */
  accept?: string[];
  maxSizeMb?: number;
  maxFiles?: number;
  minFiles?: number;
}

export interface FormField {
  id: string;
  key: string;
  type: string;
  label: string;
  description?: string | null;
  placeholder?: string | null;
  required: boolean;
  defaultValue?: unknown;
  validation?: FieldValidation;
  options?: FieldOption[];
  media?: MediaConstraints;
  conditions?: ConditionGroup | null;
  visibility: Visibility;
  width?: 'full' | 'half' | 'third';
  config?: Record<string, unknown>;
  enabled: boolean;
}

export interface FormSection {
  id: string;
  key: string;
  title: string;
  description?: string | null;
  conditions?: ConditionGroup | null;
  enabled: boolean;
  fields: FormField[];
}

export interface FormStep {
  id: string;
  key: string;
  title: string;
  description?: string | null;
  enabled: boolean;
  sections: FormSection[];
}

export interface FormSnapshot {
  formId: string;
  versionId: string;
  version: number;
  name: string;
  kind: 'master_profile' | 'role_registration' | 'custom';
  steps: FormStep[];
}

export type FormData = Record<string, unknown>;

export interface EvalContext {
  /** Slug of the role being registered for, exposed to conditions as `$role`. */
  role?: string;
  [key: string]: unknown;
}

/** Metadata about uploaded assets, used to validate media fields. */
export interface MediaInfo {
  id: string;
  category: string;
  mimeType: string;
  sizeBytes: number;
  extension: string;
  status: string;
}
