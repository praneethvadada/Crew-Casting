import { hash } from '@node-rs/argon2';
import { fileURLToPath } from 'node:url';
import { createDb, createLogger, migrate } from '@ccs/shared';
import { config } from './config.js';

// Creates the initial super administrator (development/staging bootstrap only).
const log = createLogger('auth-seed');
const db = createDb(config.DATABASE_URL);
await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);
if (!config.SEED_ADMIN_EMAIL || !config.SEED_ADMIN_PASSWORD) {
  log.warn('SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set — skipping admin seed');
} else {
  await db.query(
    `INSERT INTO users (email, password_hash, first_name, last_name, role, email_verified_at)
     VALUES ($1, $2, 'Studio', 'Administrator', 'super_admin', now())
     ON CONFLICT (email) DO NOTHING`,
    [config.SEED_ADMIN_EMAIL, await hash(config.SEED_ADMIN_PASSWORD, { memoryCost: 19_456, timeCost: 2, parallelism: 1 })],
  );
  log.info({ email: config.SEED_ADMIN_EMAIL }, 'super admin ensured');
}
await db.end();
