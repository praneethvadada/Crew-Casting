/** Client-side mirror of the server's pricing (for live previews only — the server is authoritative). */
export interface PricingInput { feeCents: number; renewalFeeCents?: number | null; taxRateBps: number; discountType: 'none' | 'percent' | 'fixed'; discountValue: number; discountEndsAt?: string | null }
export function quote(p: PricingInput, renewal = false) {
  const base = renewal && p.renewalFeeCents != null ? p.renewalFeeCents : p.feeCents;
  const active = p.discountType !== 'none' && (!p.discountEndsAt || new Date(p.discountEndsAt) > new Date());
  let discount = active ? (p.discountType === 'percent' ? Math.round((base * p.discountValue) / 10_000) : p.discountValue) : 0;
  discount = Math.min(Math.max(discount, 0), base);
  const tax = Math.round(((base - discount) * p.taxRateBps) / 10_000);
  return { subtotalCents: base, discountCents: discount, taxCents: tax, totalCents: base - discount + tax };
}
