import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import proxy from '@fastify/http-proxy';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { importSPKI, jwtVerify } from 'jose';
import { randomUUID } from 'node:crypto';
import { AppError, createLogger, createRedis, runService, sendError, type UserRole } from '@ccs/shared';
import { config } from './config.js';
import { createSiteGate } from './site-gate.js';
import { UPSTREAMS, castingMayAccess, isAdminPath, isInternal, isPublic, needsVerifiedEmail, rateLimitFor } from './policy.js';

const log = createLogger('api-gateway', config.LOG_LEVEL);
const redis = createRedis(config.REDIS_URL);
const publicKey = await importSPKI(Buffer.from(config.JWT_PUBLIC_KEY_B64, 'base64').toString('utf8'), 'ES256');

interface Identity { sub: string; role: UserRole; email: string; name: string; ev: boolean }
declare module 'fastify' { interface FastifyRequest { identity?: Identity } }

const app = Fastify({
  loggerInstance: log,
  genReqId: () => randomUUID(),
  trustProxy: true,
  bodyLimit: 5 * 1024 * 1024,
}) as unknown as FastifyInstance;

await app.register(helmet, {
  contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
  crossOriginResourcePolicy: { policy: 'same-site' },
  hsts: config.APP_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true, preload: true } : false,
});
await app.register(cors, {
  origin: config.CORS_ORIGINS,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  exposedHeaders: ['x-request-id'],
  maxAge: 600,
});
await app.register(rateLimit, {
  global: true,
  max: config.RATE_LIMIT_PER_MINUTE,
  timeWindow: '1 minute',
  redis,
  nameSpace: 'rl:',
  keyGenerator: (req) => req.ip,
  errorResponseBuilder: (req, ctx) => ({ statusCode: 429, error: { code: 'RATE_LIMITED', message: `Too many requests. Try again in ${Math.ceil(ctx.ttl / 1000)}s.`, requestId: req.id } }),
});

const siteGate = createSiteGate({
  passcode: config.SITE_PASSCODE,
  secret: config.INTERNAL_API_KEY,
  secureCookie: config.APP_ENV === 'production',
  redis,
});

// Stricter limits for sensitive endpoints (per IP, sliding one-minute window).
app.addHook('onRequest', async (req) => {
  const path = req.url.split('?')[0];
  const rule = rateLimitFor(req.method, path);
  if (!rule) return;
  const key = `rl:strict:${rule.key}:${req.ip}`;
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, 60);
  if (n > rule.max) throw new AppError('RATE_LIMITED', 'Too many attempts. Please wait a minute and try again.');
});

async function identify(req: FastifyRequest): Promise<Identity | undefined> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return undefined;
  try {
    const { payload } = await jwtVerify(header.slice(7), publicKey, { issuer: config.JWT_ISSUER, audience: config.JWT_AUDIENCE, algorithms: ['ES256'] });
    return { sub: payload.sub!, role: payload.role as UserRole, email: payload.email as string, name: (payload.name as string) ?? '', ev: Boolean(payload.ev) };
  } catch {
    return undefined;
  }
}

// Authentication & coarse authorization happen here, before any upstream sees the request.
app.addHook('preHandler', async (req) => {
  const path = req.url.split('?')[0];
  if (path === '/health') return;
  if (isInternal(path)) throw new AppError('NOT_FOUND', 'Not found');
  if (siteGate.isExempt(path)) return;
  if (!siteGate.isUnlocked(req.headers.cookie)) throw new AppError('FORBIDDEN', 'Enter the site passcode to continue', { reason: 'site_locked' });
  const identity = await identify(req);
  if (!isPublic(req.method, path)) {
    if (!identity) throw new AppError('UNAUTHENTICATED', req.headers.authorization ? 'Your session has expired' : 'Authentication required');
    if (isAdminPath(path)) {
      const admin = identity.role === 'admin' || identity.role === 'super_admin';
      if (!admin && !(identity.role === 'casting' && castingMayAccess(path))) throw new AppError('FORBIDDEN', 'You do not have access to this area');
    }
    if (needsVerifiedEmail(req.method, path) && !identity.ev) {
      throw new AppError('FORBIDDEN', 'Please verify your email address before continuing', { reason: 'email_not_verified' });
    }
  }
  req.identity = identity;
});

app.setErrorHandler((err, req, reply) => sendError(err, req, reply));
app.setNotFoundHandler((req, reply) => sendError(new AppError('NOT_FOUND', 'Not found'), req, reply));

siteGate.register(app);

for (const u of UPSTREAMS) {
  await app.register(proxy, {
    upstream: config[u.urlKey],
    prefix: u.prefix,
    rewritePrefix: '',
    http2: false,
    replyOptions: {
      rewriteRequestHeaders: (req, headers) => {
        const clean: Record<string, any> = { ...headers };
        // Never forward identity headers supplied by the client.
        for (const h of ['x-user-id', 'x-user-role', 'x-user-email', 'x-user-name', 'x-internal-key']) delete clean[h];
        clean['x-internal-key'] = config.INTERNAL_API_KEY;
        clean['x-request-id'] = req.id;
        clean['x-real-ip'] = req.ip;
        const id = (req as FastifyRequest).identity;
        if (id) {
          clean['x-user-id'] = id.sub;
          clean['x-user-role'] = id.role;
          clean['x-user-email'] = id.email;
          clean['x-user-name'] = encodeURIComponent(id.name);
        }
        return clean;
      },
      onError: (reply, { error }) => {
        const req = reply.request;
        req.log.error({ err: error, upstream: u.prefix }, 'upstream error');
        reply.status(503).send({ error: { code: 'UPSTREAM_UNAVAILABLE', message: 'This service is temporarily unavailable. Please try again shortly.', requestId: req.id } });
      },
    },
  });
}

/** Aggregated health for monitoring / load balancer checks. */
app.get('/health', async (_req, reply) => {
  const checks = await Promise.all(UPSTREAMS.map(async (u) => {
    try {
      const r = await fetch(`${config[u.urlKey]}/health`, { signal: AbortSignal.timeout(2000) });
      return [u.prefix.split('/').pop(), r.ok ? 'ok' : 'degraded'] as const;
    } catch {
      return [u.prefix.split('/').pop(), 'down'] as const;
    }
  }));
  const services = Object.fromEntries(checks);
  const redisOk = await redis.ping().then(() => 'ok', () => 'down');
  const ok = checks.every(([, s]) => s === 'ok') && redisOk === 'ok';
  return reply.status(ok ? 200 : 503).send({ status: ok ? 'ok' : 'degraded', services, redis: redisOk, time: new Date().toISOString() });
});

await runService(app, { host: config.HOST, port: config.PORT, log, onClose: async () => { redis.disconnect(); } });
