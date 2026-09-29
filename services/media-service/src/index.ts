import { Queue, Worker } from 'bullmq';
import { fileURLToPath } from 'node:url';
import { EventBus, createDb, createLogger, createRedis, createService, migrate, runService } from '@ccs/shared';
import { config, enforceCanada } from './config.js';
import { processAsset } from './processor.js';
import { runRetention } from './retention.js';
import { registerRoutes } from './routes.js';
import { assertCanadianBucket, deletePrefix, ensureBucket } from './storage.js';

const log = createLogger(`media-${config.MEDIA_ROLE}`, config.LOG_LEVEL);
const db = createDb(config.DATABASE_URL);
const redis = createRedis(config.REDIS_URL);
const bus = new EventBus(redis, 'media', log);
const queue = new Queue('media-processing', { connection: redis });

await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);
// Test stores only (development, or a staging preview with DATA_RESIDENCY_CHECK=off);
// production buckets are created by infra/aws/setup-aws.sh and verified below.
if (!enforceCanada) await ensureBucket().catch((err) => log.warn({ err }, 'could not ensure bucket'));
if (enforceCanada) {
  try { log.info({ region: await assertCanadianBucket() }, 'media bucket verified in Canada'); }
  catch (err) { log.fatal({ err }, 'data-residency check failed — refusing to start'); process.exit(1); }
}

// The worker can run in-process (single VPS) or as its own container (MEDIA_ROLE=worker)
// so heavy video transcoding scales independently from the API.
let worker: Worker | undefined;
if (config.MEDIA_ROLE !== 'api') {
  worker = new Worker('media-processing', async (job) => {
    if (job.name === 'process') await processAsset(db, bus, log, job.data.assetId);
    if (job.name === 'purge') await deletePrefix(job.data.prefix);
    if (job.name === 'retention') await runRetention(db, log);
  }, { connection: redis.duplicate(), concurrency: 2, lockDuration: 10 * 60 * 1000 });
  worker.on('failed', (job, err) => log.error({ err, job: job?.name, data: job?.data }, 'media job failed'));
  // Hourly data-minimisation sweep (abandoned, rejected and failed uploads).
  await queue.upsertJobScheduler('media-retention', { every: 60 * 60 * 1000 }, { name: 'retention' });
}

const app = createService({ name: 'media-service', logger: log, internalApiKey: config.INTERNAL_API_KEY, openPaths: [] });
registerRoutes(app, db, bus, queue);

await runService(app, {
  host: config.HOST, port: config.PORT, log,
  onClose: async () => { await worker?.close(); await queue.close(); await bus.close(); await db.end(); redis.disconnect(); },
});
