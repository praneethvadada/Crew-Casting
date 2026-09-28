export const money = (cents: number | null | undefined, currency = 'CAD') =>
  cents == null ? '—' : new Intl.NumberFormat('en-CA', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
export const moneyExact = (cents: number | null | undefined, currency = 'CAD') =>
  cents == null ? '—' : new Intl.NumberFormat('en-CA', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(cents / 100);
export const date = (d?: string | Date | null, style: 'long' | 'medium' | 'short' = 'long') =>
  d ? new Date(d).toLocaleDateString('en-CA', { dateStyle: style }) : '—';
export const monthYear = (d?: string | Date | null) => (d ? new Date(d).toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }) : '—');
export const dateTime = (d?: string | Date | null) => (d ? new Date(d).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const validity = (v?: number | null, u?: string | null) => (v && u ? `${v} ${u === 'day' ? 'Day' : u === 'month' ? 'Month' : 'Year'}${v === 1 ? '' : 's'}` : '—');
export const bytes = (n: number) => (n < 1024 ** 2 ? `${Math.max(1, Math.round(n / 1024))} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);
export function relative(d?: string | Date | null) {
  if (!d) return '';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return date(d, 'medium');
}
export const daysUntil = (d?: string | null) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000) : null);
export const initials = (name?: string) => (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** Registration status → label + tone. */
export const STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'danger' | 'info' | 'neutral' }> = {
  not_registered: { label: 'Not registered', tone: 'neutral' },
  draft: { label: 'In progress', tone: 'info' },
  form_completed: { label: 'Awaiting payment', tone: 'warn' },
  payment_pending: { label: 'Payment pending', tone: 'warn' },
  paid: { label: 'Paid', tone: 'info' },
  under_verification: { label: 'Under review', tone: 'info' },
  active: { label: 'Active', tone: 'ok' },
  expiring_soon: { label: 'Expiring soon', tone: 'warn' },
  expired: { label: 'Expired', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  succeeded: { label: 'Paid', tone: 'ok' },
  pending: { label: 'Pending', tone: 'warn' },
  failed: { label: 'Failed', tone: 'danger' },
  refunded: { label: 'Refunded', tone: 'neutral' },
  partially_refunded: { label: 'Part refunded', tone: 'info' },
  open: { label: 'Open', tone: 'ok' },
  closed: { label: 'Closed', tone: 'neutral' },
  published: { label: 'Published', tone: 'ok' },
  archived: { label: 'Archived', tone: 'neutral' },
  ready: { label: 'Ready', tone: 'ok' },
  processing: { label: 'Processing', tone: 'info' },
  rejected: { label: 'Rejected', tone: 'danger' },
  submitted: { label: 'Submitted', tone: 'info' },
  shortlisted: { label: 'Shortlisted', tone: 'ok' },
  declined: { label: 'Declined', tone: 'neutral' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
  suspended: { label: 'Suspended', tone: 'danger' },
  deactivated: { label: 'Deactivated', tone: 'neutral' },
  received: { label: 'Received', tone: 'info' },
  in_progress: { label: 'In progress', tone: 'warn' },
  completed: { label: 'Completed', tone: 'ok' },
};
export const ACTIVE_STATUSES = ['active', 'expiring_soon'];
