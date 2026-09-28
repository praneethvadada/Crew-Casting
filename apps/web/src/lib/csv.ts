import { get } from './api';

export type Column<T> = [header: string, value: (row: T) => unknown];

/** RFC 4180 quoting, plus a guard against spreadsheet formula injection (=, +, -, @). */
function cell(v: unknown): string {
  if (v == null) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T>(rows: T[], columns: Column<T>[]): string {
  const lines = [columns.map(([h]) => cell(h)).join(',')];
  for (const r of rows) lines.push(columns.map(([, f]) => cell(f(r))).join(','));
  return lines.join('\r\n');
}

export function downloadCsv(filename: string, csv: string) {
  // BOM so Excel opens UTF-8 (accents in names) correctly.
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Fetches every page of a paginated admin list (`{ items, total }`) with the current filters. */
export async function fetchAllPages<T>(path: string, max = 20_000): Promise<T[]> {
  const out: T[] = [];
  const sep = path.includes('?') ? '&' : '?';
  for (let page = 1; out.length < max; page++) {
    const r = await get<{ items: T[]; total: number }>(`${path}${sep}page=${page}&pageSize=100`);
    out.push(...r.items);
    if (!r.items.length || out.length >= r.total) break;
  }
  return out;
}

export const stamp = () => new Date().toISOString().slice(0, 10);
