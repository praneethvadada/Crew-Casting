export type ValidityUnit = 'day' | 'month' | 'year';

/**
 * Adds a configured validity period to a start date. Month/year arithmetic
 * clamps to the last day of the month (Jan 31 + 1 month = Feb 28/29).
 */
export function addValidity(start: Date, value: number, unit: ValidityUnit): Date {
  const d = new Date(start.getTime());
  if (unit === 'day') {
    d.setUTCDate(d.getUTCDate() + value);
    return d;
  }
  const months = unit === 'year' ? value * 12 : value;
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

export function formatValidity(value: number, unit: ValidityUnit): string {
  const label = unit === 'day' ? 'Day' : unit === 'month' ? 'Month' : 'Year';
  return `${value} ${label}${value === 1 ? '' : 's'}`;
}

export interface PricingConfig {
  feeCents: number;
  renewalFeeCents?: number | null;
  taxRateBps: number; // basis points: 1300 = 13.00% (e.g. Ontario HST)
  discountType: 'none' | 'percent' | 'fixed';
  discountValue: number; // percent in bps, or cents
  discountEndsAt?: string | Date | null;
}

export interface PriceQuote {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
}

/** Discount is applied before tax. All values are integer cents. */
export function quote(p: PricingConfig, opts: { renewal?: boolean; now?: Date } = {}): PriceQuote {
  const now = opts.now ?? new Date();
  const base = opts.renewal && p.renewalFeeCents != null ? p.renewalFeeCents : p.feeCents;
  const discountActive = p.discountType !== 'none' && (!p.discountEndsAt || new Date(p.discountEndsAt) > now);
  let discount = 0;
  if (discountActive) {
    discount = p.discountType === 'percent' ? Math.round((base * p.discountValue) / 10_000) : p.discountValue;
  }
  discount = Math.min(Math.max(discount, 0), base);
  const taxable = base - discount;
  const tax = Math.round((taxable * p.taxRateBps) / 10_000);
  return { subtotalCents: base, discountCents: discount, taxCents: tax, totalCents: taxable + tax };
}
