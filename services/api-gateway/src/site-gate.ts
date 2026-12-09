/**
 * Optional site passcode. When SITE_PASSCODE is set, the API answers nothing but
 * health checks and provider webhooks until the browser has entered it. The proof
 * is an httpOnly cookie holding a keyed hash, so changing the passcode signs
 * every browser out of the gate. This keeps casual visitors out; it is not a
 * substitute for account sign-in.
 */
import type { FastifyInstance } from 'fastify';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { AppError, parse } from '@ccs/shared';

const COOKIE = 'ccs_site';
const MAX_AGE = 30 * 86_400;
/** Wrong guesses allowed per minute across all visitors, so rotating addresses does not help. */
const GLOBAL_FAILURES_PER_MINUTE = 30;

interface Counter { incr(key: string): Promise<number>; expire(key: string, seconds: number): Promise<unknown>; get(key: string): Promise<string | null> }

const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export function createSiteGate(opts: { passcode: string; secret: string; secureCookie: boolean; redis: Counter }) {
  const enabled = opts.passcode !== '';
  const token = createHmac('sha256', opts.secret).update(`site-gate:${opts.passcode}`).digest('hex');

  function isUnlocked(cookieHeader: string | undefined): boolean {
    if (!enabled) return true;
    const value = cookieHeader?.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    return !!value && same(value, token);
  }

  /** Paths that stay reachable while locked. */
  const isExempt = (path: string) => path === '/health' || path.startsWith('/api/v1/site/') || /^\/api\/v1\/payments\/webhooks\/[a-z]+$/.test(path);

  function register(app: FastifyInstance) {
    app.get('/api/v1/site/status', async (req) => ({ locked: !isUnlocked(req.headers.cookie) }));

    app.post('/api/v1/site/unlock', async (req, reply) => {
      const { passcode } = parse(z.object({ passcode: z.string().min(1).max(64) }), req.body);
      if (!enabled) return { locked: false };
      const key = 'rl:site-gate:failures';
      if (Number(await opts.redis.get(key)) >= GLOBAL_FAILURES_PER_MINUTE) throw new AppError('RATE_LIMITED', 'Too many attempts. Please wait a minute and try again.');
      if (!same(passcode, opts.passcode)) {
        if ((await opts.redis.incr(key)) === 1) await opts.redis.expire(key, 60);
        throw new AppError('FORBIDDEN', 'That passcode is not correct');
      }
      reply.header('set-cookie', `${COOKIE}=${token}; Path=/api; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Lax${opts.secureCookie ? '; Secure' : ''}`);
      return { locked: false };
    });
  }

  return { isUnlocked, isExempt, register };
}
