import type { ConditionGroup, ConditionRule, EvalContext, FormData } from './types.js';

function resolve(field: string, data: FormData, ctx: EvalContext): unknown {
  if (field.startsWith('$')) return ctx[field.slice(1)];
  return data[field];
}

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const isEmpty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0);
const norm = (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : v);

export function evaluateRule(rule: ConditionRule, data: FormData, ctx: EvalContext): boolean {
  const actual = resolve(rule.field, data, ctx);
  const expected = rule.value;
  switch (rule.op) {
    case 'equals':
      if (typeof actual === 'boolean' || typeof expected === 'boolean') return String(actual) === String(expected);
      return norm(actual) === norm(expected) || (Array.isArray(actual) && actual.length === 1 && norm(actual[0]) === norm(expected));
    case 'not_equals':
      return !evaluateRule({ ...rule, op: 'equals' }, data, ctx);
    case 'in':
      return asArray(expected).map(norm).includes(norm(actual));
    case 'not_in':
      return !asArray(expected).map(norm).includes(norm(actual));
    case 'contains':
      return asArray(actual).map(norm).includes(norm(expected));
    case 'not_contains':
      return !asArray(actual).map(norm).includes(norm(expected));
    case 'gt': return Number(actual) > Number(expected);
    case 'gte': return Number(actual) >= Number(expected);
    case 'lt': return Number(actual) < Number(expected);
    case 'lte': return Number(actual) <= Number(expected);
    case 'is_empty': return isEmpty(actual);
    case 'is_not_empty': return !isEmpty(actual);
    case 'is_true': return actual === true || actual === 'true' || actual === 'yes';
    case 'is_false': return actual === false || actual === 'false' || actual === 'no';
    default: return true;
  }
}

/** An absent or empty condition group always passes. */
export function evaluateConditions(group: ConditionGroup | null | undefined, data: FormData, ctx: EvalContext = {}): boolean {
  if (!group || !group.rules?.length) return true;
  return group.logic === 'any'
    ? group.rules.some((r) => evaluateRule(r, data, ctx))
    : group.rules.every((r) => evaluateRule(r, data, ctx));
}
