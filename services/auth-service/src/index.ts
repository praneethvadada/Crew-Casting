import cookie from '@fastify/cookie';
import { fileURLToPath } from 'node:url';
import { EventBus, ServiceClient, createDb, createLogger, createRedis, createService, migrate, runService } from '@ccs/shared';
import { config } from './config.js';
import { registerRoutes } from './routes.js';

const log = createLogger('auth-service', config.LOG_LEVEL);
const db = createDb(config.DATABASE_URL);
const redis = createRedis(config.REDIS_URL);
const bus = new EventBus(redis, 'auth', log);
const account = new ServiceClient({ baseUrl: config.ACCOUNT_SERVICE_URL, internalApiKey: config.INTERNAL_API_KEY });

await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);

const app = createService({ name: 'auth-service', logger: log, internalApiKey: config.INTERNAL_API_KEY, openPaths: ['/.well-known/jwks.json'] });
await app.register(cookie);
registerRoutes(app, { db, redis, bus, account });

await runService(app, {
  host: config.HOST, port: config.PORT, log,
  onClose: async () => { await bus.close(); await db.end(); redis.disconnect(); },
});
