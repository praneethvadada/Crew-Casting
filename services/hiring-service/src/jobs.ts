import { Queue, Worker } from 'bullmq';
import { withTx, type Db, type EventBus, type Logger, type Redis } from '@ccs/shared';
import { syncImageUrls } from './modules/images.js';
import { transition } from './modules/lifecycle.js';

/**
 * Scheduled lifecycle maintenance (every 15 minutes, single-flight via BullMQ):
 *  - active → expiring_soon inside each role's warning window
 *  - active/expiring_soon → expired once the paid term ends
 *  - payment_pending older than 24h → back to form_completed (abandoned checkout)
 *  - image URLs re-resolved so expired image licences stop being served
 */
export async function startScheduler(db: Db, redis: Redis, bus: EventBus, log: Logger) {
  const queue = new Queue('hiring-scheduler', { connection: redis });
  await queue.upsertJobScheduler('registration-expiry', { every: 15 * 60 * 1000 }, { name: 'registration-expiry' });

  const worker = new Worker('hiring-scheduler', async () => runExpiry(db, bus, log), { connection: redis.duplicate(), concurrency: 1 });
  worker.on('failed', (_job, err) => log.error({ err }, 'expiry job failed'));
  await runExpiry(db, bus, log).catch((err) => log.error({ err }, 'initial expiry run failed'));
  return { close: async () => { await worker.close(); await queue.close(); } };
}

export async function runExpiry(db: Db, bus: EventBus, log: Logger) {
  let expiring = 0, expired = 0, abandoned = 0;
  const soon = (await db.query(
    `SELECT g.*, r.name AS role_name FROM registrations g JOIN roles r ON r.id = g.role_id
     WHERE g.status = 'active' AND g.expires_at > now() AND g.expires_at <= now() + (r.expiring_soon_days || ' days')::interval`,
  )).rows;
  for (const g of soon) {
    await withTx(db, (tx) => transition(tx, g, 'expiring_soon', { note: 'Registration entering renewal window' }));
    await bus.publish('RegistrationExpiring', { registrationId: g.id, userId: g.user_id, roleName: g.role_name, expiresAt: new Date(g.expires_at).toISOString() });
    expiring++;
  }
  const ended = (await db.query(
    `SELECT g.*, r.name AS role_name FROM registrations g JOIN roles r ON r.id = g.role_id WHERE g.status IN ('active','expiring_soon') AND g.expires_at <= now()`,
  )).rows;
  for (const g of ended) {
    await withTx(db, (tx) => transition(tx, g, 'expired', { note: 'Registration period ended' }));
    await bus.publish('RegistrationExpired', { registrationId: g.id, userId: g.user_id, roleName: g.role_name });
    expired++;
  }
  const stale = (await db.query(`SELECT * FROM registrations WHERE status = 'payment_pending' AND updated_at < now() - interval '24 hours'`)).rows;
  for (const g of stale) {
    await withTx(db, (tx) => transition(tx, g, 'form_completed', { note: 'Checkout not completed' }));
    abandoned++;
  }
  await syncImageUrls(db);
  if (expiring || expired || abandoned) log.info({ expiring, expired, abandoned }, 'registration lifecycle sweep');
}
