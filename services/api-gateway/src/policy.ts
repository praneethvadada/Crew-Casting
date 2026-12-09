/**
 * Route policy for the public API. Each upstream service is mounted under
 * /api/v1/<name>. Everything requires a valid access token unless listed as
 * public; /internal/* is never reachable from outside.
 */
export interface Upstream { prefix: string; urlKey: 'AUTH_SERVICE_URL' | 'ACCOUNT_SERVICE_URL' | 'HIRING_SERVICE_URL' | 'PAYMENT_SERVICE_URL' | 'MEDIA_SERVICE_URL' }

export const UPSTREAMS: Upstream[] = [
  { prefix: '/api/v1/auth', urlKey: 'AUTH_SERVICE_URL' },
  { prefix: '/api/v1/accounts', urlKey: 'ACCOUNT_SERVICE_URL' },
  { prefix: '/api/v1/hiring', urlKey: 'HIRING_SERVICE_URL' },
  { prefix: '/api/v1/payments', urlKey: 'PAYMENT_SERVICE_URL' },
  { prefix: '/api/v1/media', urlKey: 'MEDIA_SERVICE_URL' },
];

const PUBLIC: [string, RegExp][] = [
  ['POST', /^\/api\/v1\/auth\/(signup|login|refresh|logout|password\/forgot|password\/reset)$/],
  ['GET', /^\/api\/v1\/auth\/\.well-known\/jwks\.json$/],
  ['GET', /^\/api\/v1\/accounts\/legal(\/[a-z_]+)?$/],
  ['GET', /^\/api\/v1\/hiring\/(roles(\/[a-z0-9-]+)?|settings\/public|forms\/master|site\/images)$/],
  ['POST', /^\/api\/v1\/payments\/webhooks\/[a-z]+$/],
  ['GET', /^\/api\/v1\/media\/public\/assets\/[0-9a-f-]{36}$/],
];

/** Staff paths casting professionals (non-admin) may use. */
const CASTING_ALLOWED = /^\/api\/v1\/hiring\/admin\/(talent|threads)(\/|$)/;

export const isPublic = (method: string, path: string) => PUBLIC.some(([m, re]) => m === method && re.test(path));
export const isInternal = (path: string) => /^\/api\/v1\/[a-z]+\/internal(\/|$)/.test(path);
export const isAdminPath = (path: string) => /^\/api\/v1\/[a-z]+\/admin(\/|$)/.test(path);
export const castingMayAccess = (path: string) => CASTING_ALLOWED.test(path);
/** Actions that require a verified email address. */
export const needsVerifiedEmail = (method: string, path: string) =>
  method === 'POST' && /^\/api\/v1\/hiring\/me\/registrations\/[0-9a-f-]{36}\/(checkout|activate-free)$/.test(path);

export function rateLimitFor(method: string, path: string): { max: number; key: string } | null {
  if (method === 'POST' && /\/site\/unlock$/.test(path)) return { max: 5, key: 'site' };
  if (method === 'POST' && /\/auth\/login$/.test(path)) return { max: 10, key: 'login' };
  if (method === 'POST' && /\/auth\/signup$/.test(path)) return { max: 5, key: 'signup' };
  if (method === 'POST' && /\/auth\/(password\/forgot|verify-email\/request)$/.test(path)) return { max: 5, key: 'otp' };
  if (method === 'POST' && /\/media\/uploads$/.test(path)) return { max: 60, key: 'upload' };
  return null;
}
