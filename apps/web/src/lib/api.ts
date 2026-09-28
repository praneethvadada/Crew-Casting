/**
 * Thin API client for the gateway. The access token lives in memory only; the
 * refresh token is an httpOnly cookie scoped to /api/v1/auth. On a 401 we
 * transparently refresh once and retry.
 */
const BASE = (import.meta.env.VITE_API_URL ?? '') + '/api/v1';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: any, public requestId?: string) {
    super(message);
  }
  /** Field-level errors from a VALIDATION_FAILED response. */
  get fields(): Record<string, string> {
    if (this.details?.fields) return this.details.fields;
    if (Array.isArray(this.details)) return Object.fromEntries(this.details.map((d: any) => [d.path, d.message]));
    return {};
  }
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
const listeners = new Set<(t: string | null) => void>();

export const tokenStore = {
  get: () => accessToken,
  set(t: string | null) { accessToken = t; listeners.forEach((l) => l(t)); },
  subscribe(l: (t: string | null) => void) { listeners.add(l); return () => listeners.delete(l); },
};

export async function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) { tokenStore.set(null); return false; }
        const d = await r.json();
        tokenStore.set(d.accessToken);
        return true;
      })
      .catch(() => false)
      .finally(() => { setTimeout(() => (refreshing = null), 0); });
  }
  return refreshing;
}

export async function api<T = any>(path: string, init: { method?: string; body?: unknown; retry?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers,
    credentials: 'include',
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: init.signal,
  });
  if (res.status === 401 && init.retry !== false && !path.startsWith('/auth/')) {
    if (await refreshSession()) return api<T>(path, { ...init, retry: false });
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'ERROR', e.message ?? 'Something went wrong', e.details, e.requestId);
  }
  return data as T;
}

export const get = <T = any>(p: string) => api<T>(p);
export const post = <T = any>(p: string, body: unknown = {}) => api<T>(p, { method: 'POST', body });
export const put = <T = any>(p: string, body: unknown) => api<T>(p, { method: 'PUT', body });
export const patch = <T = any>(p: string, body: unknown) => api<T>(p, { method: 'PATCH', body });
export const del = <T = any>(p: string) => api<T>(p, { method: 'DELETE' });

export const apiBase = BASE;
