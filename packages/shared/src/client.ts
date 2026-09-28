import { AppError } from './errors.js';
import type { AuthContext } from './types.js';

export interface ServiceClientOptions {
  baseUrl: string;
  internalApiKey: string;
  timeoutMs?: number;
}

/**
 * Typed-enough JSON client for service-to-service calls over the private
 * network. Carries the internal key, the acting identity and the request ID.
 */
export class ServiceClient {
  constructor(private readonly opts: ServiceClientOptions) {}

  async request<T>(
    method: string,
    path: string,
    init: { body?: unknown; auth?: AuthContext; requestId?: string; query?: Record<string, string | number | undefined> } = {},
  ): Promise<T> {
    const url = new URL(path, this.opts.baseUrl);
    for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { 'x-internal-key': this.opts.internalApiKey, accept: 'application/json' };
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    if (init.auth) {
      headers['x-user-id'] = init.auth.userId;
      headers['x-user-role'] = init.auth.role;
      if (init.auth.email) headers['x-user-email'] = init.auth.email;
      if (init.auth.name) headers['x-user-name'] = encodeURIComponent(init.auth.name);
    }
    if (init.requestId) headers['x-request-id'] = init.requestId;

    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000),
      });
    } catch (err) {
      throw new AppError('UPSTREAM_UNAVAILABLE', `Dependent service unavailable (${url.host})`, { cause: String(err) });
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : undefined;
    if (!res.ok) {
      const e = data?.error;
      throw new AppError((e?.code as any) ?? 'INTERNAL', e?.message ?? `Upstream error ${res.status}`, e?.details);
    }
    return data as T;
  }

  get<T>(path: string, init?: Parameters<ServiceClient['request']>[2]) { return this.request<T>('GET', path, init); }
  post<T>(path: string, body?: unknown, init?: Parameters<ServiceClient['request']>[2]) {
    return this.request<T>('POST', path, { ...init, body });
  }
}
