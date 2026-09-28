export { date, money, moneyExact } from '../../lib/format';

/** Client-side preview of the expiry the server will compute (server is authoritative). */
export function addDays(start: Date, value: number, unit: string): Date {
  const d = new Date(start);
  if (unit === 'day') d.setDate(d.getDate() + value);
  else if (unit === 'month') d.setMonth(d.getMonth() + value);
  else d.setFullYear(d.getFullYear() + value);
  return d;
}
