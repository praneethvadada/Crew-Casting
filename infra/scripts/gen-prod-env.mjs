#!/usr/bin/env node
// Creates a PRODUCTION environment file from .env.production.example with fresh
// secrets (never reuse development values). External keys (AWS, Stripe, SMTP)
// are left for you to paste in — see docs/12-go-live-setup.md.
//
//   node infra/scripts/gen-prod-env.mjs --domain canadacastingstudio.com --admin-email you@company.ca [--out .env.production] [--standalone]
//
// Default edge mode is "shared" (behind the server's own Nginx on 127.0.0.1:18080);
// pass --standalone for a server used only for this platform (our Nginx on 80/443).
//
// The output is git-ignored. Keep it in a password manager, and paste it into the
// GitHub secret PRODUCTION_ENV (the deploy workflow writes it to the server).
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const domain = arg('domain');
const adminEmail = arg('admin-email');
const out = arg('out') ?? '.env.production';
if (!domain || !adminEmail) {
  console.error('Usage: node infra/scripts/gen-prod-env.mjs --domain <your-domain> --admin-email <email> [--out .env.production]');
  process.exit(1);
}
if (existsSync(out) && !process.argv.includes('--force')) {
  console.error(`${out} already exists. Re-run with --force to overwrite (this rotates every secret).`);
  process.exit(1);
}

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const b64 = (pem) => Buffer.from(pem).toString('base64');
const secret = (n = 32) => randomBytes(n).toString('base64url');

let env = readFileSync('.env.production.example', 'utf8');
const set = (k, v) => { env = env.replace(new RegExp(`^${k}=.*$`, 'm'), `${k}=${v}`); };
set('DOMAIN', domain);
set('COMPOSE_PROFILES', process.argv.includes('--standalone') ? 'standalone' : 'shared');
set('PUBLIC_WEB_URL', `https://${domain}`);
set('CORS_ORIGINS', `https://${domain}`);
set('JWT_ISSUER', `https://${domain}`);
// Email: log in to the Hostinger mailbox admin@<domain> (SSL on 465) and send as its alias otp@<domain>.
// Only the mailbox password is left to fill in.
set('MAIL_FROM', `"Canada Casting Studio <otp@${domain}>"`);
set('SMTP_HOST', 'smtp.hostinger.com');
set('SMTP_PORT', '465');
set('SMTP_SECURE', 'true');
set('SMTP_USER', `admin@${domain}`);
set('INTERNAL_API_KEY', secret(32));
set('JWT_PRIVATE_KEY_B64', b64(privateKey.export({ type: 'pkcs8', format: 'pem' })));
set('JWT_PUBLIC_KEY_B64', b64(publicKey.export({ type: 'spki', format: 'pem' })));
set('POSTGRES_PASSWORD', secret(24));
set('SEED_ADMIN_EMAIL', adminEmail);
// Bucket names are set by infra/aws/setup-aws.sh (they must be globally unique).
set('S3_BUCKET', '');
set('BACKUP_S3_BUCKET', '');
set('SEED_ADMIN_PASSWORD', `Ccs-${secret(12)}`);

writeFileSync(out, env, { mode: 0o600 });
const missing = env.split('\n').filter((l) => /^(S3_ACCESS_KEY_ID|S3_SECRET_ACCESS_KEY|S3_BUCKET|BACKUP_S3_BUCKET|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|SMTP_USER|SMTP_PASS|BACKUP_AWS_ACCESS_KEY_ID|BACKUP_AWS_SECRET_ACCESS_KEY)=$/.test(l)).map((l) => l.split('=')[0]);
console.log(`Wrote ${out} (permissions 600) with fresh secrets for ${domain}.`);
console.log(`Edge mode: ${process.argv.includes('--standalone') ? 'standalone (our Nginx on ports 80/443)' : 'shared (127.0.0.1:18080 behind the server\'s own Nginx)'}.`);
console.log(`Still to fill in from your provider accounts:\n  ${missing.join('\n  ')}`);
console.log('The first admin password is SEED_ADMIN_PASSWORD in that file — change it after first sign-in.');
