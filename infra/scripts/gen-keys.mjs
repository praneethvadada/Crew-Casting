#!/usr/bin/env node
// Generates a local .env from .env.example with fresh secrets. Never reuse these outside development.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = process.argv[2] ?? '.env';
if (existsSync(target) && !process.argv.includes('--force')) {
  console.error(`${target} already exists. Re-run with --force to overwrite.`);
  process.exit(1);
}
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const b64 = (pem) => Buffer.from(pem).toString('base64');
const secret = (n = 32) => randomBytes(n).toString('base64url');
const dbPass = secret(18);
const minioPass = secret(18);

let env = readFileSync('.env.example', 'utf8');
const set = (k, v) => {
  env = env.replace(new RegExp(`^${k}=.*$`, 'm'), `${k}=${v}`);
};
set('INTERNAL_API_KEY', secret(32));
set('JWT_PRIVATE_KEY_B64', b64(privateKey.export({ type: 'pkcs8', format: 'pem' })));
set('JWT_PUBLIC_KEY_B64', b64(publicKey.export({ type: 'spki', format: 'pem' })));
set('POSTGRES_PASSWORD', dbPass);
env = env.replaceAll('ccs:change-me@', `ccs:${dbPass}@`);
set('S3_SECRET_ACCESS_KEY', minioPass);
set('SEED_ADMIN_PASSWORD', `Ccs-${secret(9)}`);
writeFileSync(target, env, { mode: 0o600 });
console.log(`Wrote ${target} with fresh development secrets.`);
