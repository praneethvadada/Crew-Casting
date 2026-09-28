import { readFileSync } from 'node:fs';

/** Minimal .env parser (supports quoted values). */
export function loadEnv(path = '.env') {
  const out = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

export const SERVICES = [
  { name: 'auth', dir: 'services/auth-service', port: 4001, db: 'AUTH_DATABASE_URL', color: 33 },
  { name: 'account', dir: 'services/account-service', port: 4002, db: 'ACCOUNT_DATABASE_URL', color: 36 },
  { name: 'hiring', dir: 'services/hiring-service', port: 4003, db: 'HIRING_DATABASE_URL', color: 35 },
  { name: 'payment', dir: 'services/payment-service', port: 4004, db: 'PAYMENT_DATABASE_URL', color: 32 },
  { name: 'media', dir: 'services/media-service', port: 4005, db: 'MEDIA_DATABASE_URL', color: 34 },
  { name: 'gateway', dir: 'services/api-gateway', port: 4000, db: null, color: 93 },
];

export function serviceEnv(env, s) {
  return { ...process.env, ...env, PORT: String(s.port), ...(s.db ? { DATABASE_URL: env[s.db] } : {}) };
}
