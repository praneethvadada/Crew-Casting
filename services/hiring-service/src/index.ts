import { fileURLToPath } from 'node:url';
import { EventBus, ServiceClient, createDb, createLogger, createRedis, createService, migrate, runService } from '@ccs/shared';
import { config } from './config.js';
import { startConsumers } from './events.js';
import { startScheduler } from './jobs.js';
import { registerAdminRoutes } from './modules/admin.js';
import { registerCastingRoutes } from './modules/casting.js';
import { registerFormRoutes } from './modules/forms-routes.js';
import { registerImageRoutes, syncImageUrls } from './modules/images.js';
import { registerMessageRoutes } from './modules/messages.js';
import { registerRegistrationRoutes } from './modules/registrations.js';
import { registerRoleRoutes } from './modules/roles.js';
import { ensureTalentCategoryField, registerTalentCategoryRoutes } from './modules/talent-categories.js';

const log = createLogger('hiring-service', config.LOG_LEVEL);
const db = createDb(config.DATABASE_URL, 20);
const redis = createRedis(config.REDIS_URL);
const bus = new EventBus(redis, 'hiring', log);
const client = (baseUrl: string) => new ServiceClient({ baseUrl, internalApiKey: config.INTERNAL_API_KEY });
const clients = { account: client(config.ACCOUNT_SERVICE_URL), payment: client(config.PAYMENT_SERVICE_URL), media: client(config.MEDIA_SERVICE_URL) };

await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);
await syncImageUrls(db);
await ensureTalentCategoryField(db, log);

const app = createService({ name: 'hiring-service', logger: log, internalApiKey: config.INTERNAL_API_KEY });
registerFormRoutes(app, db);
registerRoleRoutes(app, db, bus);
registerRegistrationRoutes(app, db, bus, clients);
registerCastingRoutes(app, db, clients);
registerMessageRoutes(app, db, bus, clients.account);
registerAdminRoutes(app, db);
registerTalentCategoryRoutes(app, db);
registerImageRoutes(app, db, clients.media);
startConsumers(db, bus, log);
const scheduler = await startScheduler(db, redis, bus, log);

await runService(app, {
  host: config.HOST, port: config.PORT, log,
  onClose: async () => { await scheduler.close(); await bus.close(); await db.end(); redis.disconnect(); },
});
