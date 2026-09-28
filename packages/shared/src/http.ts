import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { ZodError, type ZodType } from 'zod';
import { AppError, forbidden, unauthenticated, type ErrorEnvelope } from './errors.js';
import type { Logger } from './logger.js';
import { USER_ROLES, isAdmin, type AuthContext, type UserRole } from './types.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

export interface CreateServiceOptions {
  name: string;
  logger: Logger;
  internalApiKey: string;
  /** Routes reachable without the internal key (health checks only by default). */
  openPaths?: string[];
  bodyLimit?: number;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Builds a Fastify instance with the conventions every internal service shares:
 * request IDs, internal-key enforcement (services are never public), the gateway
 * identity headers, and a normalized error envelope.
 */
export function createService(opts: CreateServiceOptions): FastifyInstance {
  const app = Fastify({
    loggerInstance: opts.logger,
    bodyLimit: opts.bodyLimit ?? 2 * 1024 * 1024,
    genReqId: (req) => (req.headers['x-request-id'] as string) || randomUUID(),
    requestIdHeader: 'x-request-id',
    disableRequestLogging: false,
    trustProxy: true,
  }) as unknown as FastifyInstance;

  const open = new Set(['/health', '/ready', ...(opts.openPaths ?? [])]);

  app.addHook('onRequest', async (req, reply) => {
    reply.header('x-request-id', req.id);
    const path = req.url.split('?')[0];
    if (open.has(path)) return;
    const key = req.headers['x-internal-key'];
    if (typeof key !== 'string' || !safeEqual(key, opts.internalApiKey)) {
      throw new AppError('FORBIDDEN', 'Direct access to internal services is not allowed');
    }
    const userId = req.headers['x-user-id'];
    const role = req.headers['x-user-role'];
    if (typeof userId === 'string' && userId && typeof role === 'string' && (USER_ROLES as readonly string[]).includes(role)) {
      req.auth = {
        userId,
        role: role as UserRole,
        email: typeof req.headers['x-user-email'] === 'string' ? (req.headers['x-user-email'] as string) : undefined,
        name: typeof req.headers['x-user-name'] === 'string' ? decodeURIComponent(req.headers['x-user-name'] as string) : undefined,
      };
    }
  });

  app.setErrorHandler((err: unknown, req, reply) => sendError(err, req, reply));
  app.setNotFoundHandler((req, reply) =>
    sendError(new AppError('NOT_FOUND', `Route ${req.method} ${req.url.split('?')[0]} not found`), req, reply),
  );

  app.get('/health', async () => ({ status: 'ok', service: opts.name, time: new Date().toISOString() }));
  return app;
}

export function sendError(err: unknown, req: FastifyRequest, reply: FastifyReply) {
  let status = 500;
  let body: ErrorEnvelope['error'] = { code: 'INTERNAL', message: 'Something went wrong. Please try again.' };

  if (err instanceof AppError) {
    status = err.status;
    body = { code: err.code, message: err.message, details: err.details };
  } else if (err instanceof ZodError) {
    status = 422;
    body = { code: 'VALIDATION_FAILED', message: 'Request validation failed', details: formatZod(err) };
  } else if (typeof err === 'object' && err && 'statusCode' in err && typeof (err as any).statusCode === 'number' && (err as any).statusCode < 500) {
    status = (err as any).statusCode;
    body = { code: status === 429 ? 'RATE_LIMITED' : 'BAD_REQUEST', message: (err as unknown as Error).message };
  }

  if (status >= 500) req.log.error({ err }, 'request failed');
  else req.log.info({ code: body.code, status }, 'request rejected');

  body.requestId = req.id;
  return reply.status(status).send({ error: body });
}

export function formatZod(err: ZodError) {
  return err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}

/** Parse & validate input with a zod schema; throws VALIDATION_FAILED on error. */
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw new AppError('VALIDATION_FAILED', 'Request validation failed', formatZod(r.error));
  return r.data;
}

export function requireAuth(req: FastifyRequest): AuthContext {
  if (!req.auth) throw unauthenticated();
  return req.auth;
}

export function requireAdmin(req: FastifyRequest): AuthContext {
  const auth = requireAuth(req);
  if (!isAdmin(auth.role)) throw forbidden('Administrator access required');
  return auth;
}

export function requireRole(req: FastifyRequest, roles: readonly UserRole[]): AuthContext {
  const auth = requireAuth(req);
  if (!roles.includes(auth.role)) throw forbidden();
  return auth;
}

export function clientIp(req: FastifyRequest): string | undefined {
  return (req.headers['x-real-ip'] as string) || req.ip;
}

export function pagination(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 25));
  return { page, pageSize, offset: (page - 1) * pageSize };
}
