import { Queue, Worker } from 'bullmq';
import { fileURLToPath } from 'node:url';
import { EventBus, createDb, createLogger, createRedis, createService, migrate, runService } from '@ccs/shared';
import { config } from './config.js';
import { settle } from './payments.js';
import { createProvider } from './providers/index.js';
import { registerRoutes } from './routes.js';

const log = createLogger('payment-service', config.LOG_LEVEL);
const db = createDb(config.DATABASE_URL);
const redis = createRedis(config.REDIS_URL);
const bus = new EventBus(redis, 'payment', log);
const provider = createProvider(redis);

await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);

const app = createService({ name: 'payment-service', logger: log, internalApiKey: config.INTERNAL_API_KEY });
registerRoutes(app, db, bus, provider, log);

// Safety net for missed webhooks: reconcile pending payments with the provider.
const queue = new Queue('payment-reconcile', { connection: redis });
await queue.upsertJobScheduler('reconcile-pending', { every: 10 * 60 * 1000 }, { name: 'reconcile' });
const worker = new Worker('payment-reconcile', async () => {
  const pending = (await db.query(`SELECT id FROM payments WHERE status = 'pending' AND created_at < now() - interval '5 minutes' AND created_at > now() - interval '3 days'`)).rows;
  for (const p of pending) await settle(db, bus, provider, log, p.id, 'reconcile_job').catch((err) => log.warn({ err, paymentId: p.id }, 'reconcile failed'));
  await db.query(`UPDATE payments SET status = 'cancelled', updated_at = now() WHERE status = 'pending' AND created_at < now() - interval '3 days'`);
}, { connection: redis.duplicate(), concurrency: 1 });

log.info({ provider: provider.name }, 'payment provider configured');
await runService(app, {
  host: config.HOST, port: config.PORT, log,
  onClose: async () => { await worker.close(); await queue.close(); await bus.close(); await db.end(); redis.disconnect(); },
});
