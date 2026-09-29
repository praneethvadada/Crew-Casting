import { hash } from '@node-rs/argon2';
import { fileURLToPath } from 'node:url';
import { audit, createDb, createLogger, migrate, withTx } from '@ccs/shared';
import { config } from './config.js';
import { email as emailSchema, password as passwordSchema } from './policy.js';
import { revokeAllForUser } from './tokens.js';

/**
 * Replaces the super administrator from the server's command line (the password is
 * typed on the server, never stored in files or the repository):
 *   NEW_ADMIN_EMAIL=… NEW_ADMIN_PASSWORD=… node dist/set-admin.js
 * Creates or updates that account as an active super_admin with a verified email, then
 * deactivates every other super_admin and signs them out. Nothing is deleted, and the
 * change is written to the audit log.
 */
const log = createLogger('auth-set-admin');
const email = emailSchema.safeParse(process.env.NEW_ADMIN_EMAIL ?? '');
const password = passwordSchema.safeParse(process.env.NEW_ADMIN_PASSWORD ?? '');
if (!email.success || !password.success) {
  const problems = [...(email.success ? [] : email.error.issues), ...(password.success ? [] : password.error.issues)].map((i) => i.message);
  // eslint-disable-next-line no-console
  console.error(`Admin not changed:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}

const db = createDb(config.DATABASE_URL);
await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);
const passwordHash = await hash(password.data, { memoryCost: 19_456, timeCost: 2, parallelism: 1 });

const { adminId, removed } = await withTx(db, async (tx) => {
  const admin = (await tx.query(
    `INSERT INTO users (email, password_hash, first_name, last_name, role, status, email_verified_at)
     VALUES ($1, $2, 'Studio', 'Administrator', 'super_admin', 'active', now())
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'super_admin', status = 'active',
       email_verified_at = COALESCE(users.email_verified_at, now()), failed_login_count = 0, locked_until = NULL, updated_at = now()
     RETURNING id`,
    [email.data, passwordHash],
  )).rows[0];
  await revokeAllForUser(tx, admin.id, 'admin_credentials_set');
  const others = (await tx.query(
    `UPDATE users SET status = 'deactivated', updated_at = now()
     WHERE role = 'super_admin' AND id <> $1 AND status <> 'deactivated' RETURNING id, email`,
    [admin.id],
  )).rows;
  for (const o of others) await revokeAllForUser(tx, o.id, 'admin_replaced');
  await audit(tx, {
    actorId: null, actorRole: 'system', action: 'admin.credentials_set', entityType: 'user', entityId: admin.id,
    subjectUserId: admin.id, meta: { email: email.data, deactivated: others.map((o) => o.email) },
  });
  return { adminId: admin.id as string, removed: others.map((o) => o.email as string) };
});

log.info({ email: email.data, id: adminId }, 'super admin set');
// eslint-disable-next-line no-console
console.log(`Super admin is now ${email.data}.${removed.length ? ` Deactivated: ${removed.join(', ')}.` : ''}`);
await db.end();
