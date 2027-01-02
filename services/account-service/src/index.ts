import { fileURLToPath } from 'node:url';
import { EventBus, ServiceClient, createDb, createLogger, createRedis, createService, migrate, runService } from '@ccs/shared';
import { config } from './config.js';
import { startConsumers } from './events.js';
import { checkMailer } from './mailer.js';
import { registerRoutes } from './routes.js';

const log = createLogger('account-service', config.LOG_LEVEL);
const db = createDb(config.DATABASE_URL);
const redis = createRedis(config.REDIS_URL);
const bus = new EventBus(redis, 'account', log);
const hiring = new ServiceClient({ baseUrl: config.HIRING_SERVICE_URL, internalApiKey: config.INTERNAL_API_KEY });
const media = new ServiceClient({ baseUrl: config.MEDIA_SERVICE_URL, internalApiKey: config.INTERNAL_API_KEY });

await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);

const app = createService({ name: 'account-service', logger: log, internalApiKey: config.INTERNAL_API_KEY });
registerRoutes(app, { db, bus, hiring, media, redis });
startConsumers(db, bus, log);
void checkMailer(log);

await runService(app, {
  host: config.HOST, port: config.PORT, log,
  onClose: async () => { await bus.close(); await db.end(); redis.disconnect(); },
});
