import type { ConditionOperator, FormField, FormSnapshot } from '@ccs/shared/form-engine';

export interface FieldTypeInfo { type: string; label: string; group: string; display: boolean; hasOptions: boolean; media: { category: string; multiple: boolean; defaultAccept: string[]; defaultMaxSizeMb: number } | null }

export const GROUP_LABEL: Record<string, string> = { text: 'Text', number: 'Numbers', selection: 'Choices', datetime: 'Date & time', contact: 'Contact', media: 'Photos, videos & documents', other: 'Other', layout: 'Layout' };
export const GROUP_ICON: Record<string, string> = { text: 'edit', number: 'chart', selection: 'check', datetime: 'calendar', contact: 'mail', media: 'image', other: 'star', layout: 'info' };
export const iconForType = (t: FieldTypeInfo | undefined) => (t?.media ? (t.media.category === 'video' ? 'video' : t.media.category === 'image' ? 'image' : 'doc') : GROUP_ICON[t?.group ?? 'text'] ?? 'edit');

export const OPERATORS: { op: ConditionOperator; label: string; needsValue: boolean }[] = [
  { op: 'equals', label: 'is', needsValue: true },
  { op: 'not_equals', label: 'is not', needsValue: true },
  { op: 'contains', label: 'includes', needsValue: true },
  { op: 'not_contains', label: 'does not include', needsValue: true },
  { op: 'is_true', label: 'is Yes', needsValue: false },
  { op: 'is_false', label: 'is No', needsValue: false },
  { op: 'is_not_empty', label: 'has an answer', needsValue: false },
  { op: 'is_empty', label: 'has no answer', needsValue: false },
  { op: 'gt', label: 'is greater than', needsValue: true },
  { op: 'lt', label: 'is less than', needsValue: true },
];

export const VISIBILITY = [
  { v: 'public', label: 'Casting-visible', help: 'Shown on the casting profile' },
  { v: 'private', label: 'Private', help: 'Only the user and administrators' },
  { v: 'restricted', label: 'Restricted', help: 'Verification team only; every access is logged' },
] as const;

export const ALL_FORMATS: Record<string, string[]> = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'heic'],
  video: ['mp4', 'mov', 'm4v', 'webm'],
  pdf: ['pdf'],
  document: ['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt', 'jpg', 'jpeg', 'png'],
  any: ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov', 'webm', 'pdf', 'doc', 'docx'],
};

export function allFields(tree: FormSnapshot | null): FormField[] {
  return tree ? tree.steps.flatMap((s) => s.sections.flatMap((sec) => sec.fields)) : [];
}

export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s-]+/g, '_').slice(0, 60);
