import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { hash, verify } from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  AppError, audit, badRequest, clientIp, conflict, notFound, pagination, parse, requireAdmin, requireAuth,
  requireRole, unauthenticated, withTx, type Db, type EventBus, type Redis, type ServiceClient,
} from '@ccs/shared';
import { config, cookieSecure } from './config.js';
import { email, password } from './policy.js';
import { issueRefreshToken, jwks, otpCode, opaqueToken, revokeAllForUser, sha256, signAccessToken, type TokenUser } from './tokens.js';

const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 }; // OWASP 2024 baseline for argon2id
const REFRESH_COOKIE = 'ccs_rt';
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;


export interface Deps {
  db: Db;
  redis: Redis;
  bus: EventBus;
  account: ServiceClient;
  /** The account service, with a timeout long enough for a mail server to answer. */
  mail: ServiceClient;
}

const USER_COLS = 'id, email, first_name, last_name, role, status, email_verified_at, created_at, last_login_at';

function publicUser(u: any) {
  return {
    id: u.id,
    email: u.email,
    firstName: u.first_name,
    lastName: u.last_name,
    role: u.role,
    status: u.status,
    emailVerified: Boolean(u.email_verified_at),
    createdAt: u.created_at,
    lastLoginAt: u.last_login_at,
  };
}

/** What the administrators' lists show: the user plus how many internal notes exist about them. */
const NOTE_COUNT_SQL = '(SELECT count(*)::int FROM user_notes n WHERE n.user_id = users.id) AS note_count';
const adminUser = (u: any) => ({ ...publicUser(u), noteCount: u.note_count ?? 0 });

// ── Internal notes about a user ─────────────────────────────────────────────
// Written by administrators, never shown to the user. Text only: a title and a body made of
// blocks (heading, subheading, paragraph, bulleted list, numbered list). No images or files.
const NOTE_BLOCK_TYPES = ['heading', 'subheading', 'paragraph', 'bullets', 'numbered'] as const;
type NoteBlock = { type: (typeof NOTE_BLOCK_TYPES)[number]; text: string };
const MAX_NOTE_BYTES = 60_000;

const noteInput = z.object({
  title: z.string().trim().min(1, 'Give the note a title').max(140, 'The title can have 140 characters at most'),
  body: z.array(z.object({ type: z.enum(NOTE_BLOCK_TYPES), text: z.string().max(8000, 'A block can have 8,000 characters at most') }))
    .max(100, 'A note can have 100 blocks at most').default([]),
});

/** Tidy what was typed: headings are one line, list items one per line (pasted bullets and numbers removed), empty blocks dropped. */
export function cleanNoteBlocks(blocks: NoteBlock[]): NoteBlock[] {
  const out: NoteBlock[] = [];
  for (const b of blocks) {
    let text: string;
    if (b.type === 'heading' || b.type === 'subheading') text = b.text.replace(/\s+/g, ' ').trim();
    else if (b.type === 'paragraph') text = b.text.replace(/\r\n?/g, '\n').trim();
    else text = b.text.split(/\r?\n/).map((l) => l.trim().replace(/^([-*•–]|\d+[.)])\s+/, '').trim()).filter(Boolean).join('\n');
    if (text) out.push({ type: b.type, text });
  }
  return out;
}

const NOTE_SELECT = `SELECT n.id, n.user_id, n.title, n.body, n.created_at, n.updated_at, n.created_by, n.updated_by, (n.updated_at > n.created_at) AS edited,
    nullif(trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), '') AS created_by_name,
    nullif(trim(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, '')), '') AS updated_by_name
  FROM user_notes n LEFT JOIN users c ON c.id = n.created_by LEFT JOIN users e ON e.id = n.updated_by`;

function noteDto(n: any) {
  return {
    id: n.id,
    userId: n.user_id,
    title: n.title,
    body: n.body as NoteBlock[],
    createdAt: n.created_at,
    updatedAt: n.updated_at,
    edited: Boolean(n.edited),
    createdBy: n.created_by ? { id: n.created_by, name: n.created_by_name ?? 'A staff member' } : null,
    updatedBy: n.updated_by ? { id: n.updated_by, name: n.updated_by_name ?? 'A staff member' } : null,
  };
}

export function registerRoutes(app: FastifyInstance, { db, redis, bus, account, mail }: Deps) {
  const setRefreshCookie = (reply: FastifyReply, token: string, expires: Date) =>
    reply.setCookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: 'lax',
      path: '/api/v1/auth',
      expires,
    });

  async function startSession(req: FastifyRequest, reply: FastifyReply, user: TokenUser) {
    const familyId = randomUUID();
    const rt = await issueRefreshToken(db, user.id, familyId, { ip: clientIp(req), userAgent: req.headers['user-agent'] });
    setRefreshCookie(reply, rt.token, rt.expiresAt);
    return { accessToken: await signAccessToken(user, familyId), user: publicUser(user) };
  }

  /**
   * Stores a new code and sends it straight away (not through the event queue), so the
   * member is told on the page when the email could not be sent. On failure the resend
   * cooldown is lifted, so "Send a new code" works at once, and the error says why.
   */
  async function sendVerificationCode(userId: string, to: string, firstName: string, requestId?: string) {
    const cooldown = await redis.set(`otp:cooldown:${userId}`, '1', 'EX', 60, 'NX');
    if (cooldown !== 'OK') throw new AppError('RATE_LIMITED', 'Please wait a minute before requesting another code');
    const code = otpCode();
    await redis.set(`otp:verify:${userId}`, JSON.stringify({ h: sha256(code), attempts: 0 }), 'EX', 15 * 60);
    try {
      await mail.post('/internal/email/send', { to, template: 'verify-email', data: { firstName, code } }, { requestId });
    } catch (err) {
      await redis.del(`otp:cooldown:${userId}`);
      const e = err as AppError;
      const reason = (e.details as { reason?: string } | undefined)?.reason;
      if (reason === 'email_rejected' || reason === 'email_not_sent') throw new AppError(e.code, e.message, { reason });
      throw new AppError('UPSTREAM_UNAVAILABLE', 'Our email service is not responding. Please try again in a few minutes.', { reason: 'email_not_sent' });
    }
  }

  // ── Public ────────────────────────────────────────────────────────────────
  app.get('/.well-known/jwks.json', async () => jwks());

  app.post('/signup', async (req, reply) => {
    const body = parse(
      z.object({
        email,
        password,
        firstName: z.string().trim().min(1, 'First name is required').max(80),
        lastName: z.string().trim().min(1, 'Last name is required').max(80),
        consents: z
          .array(z.object({ documentType: z.string(), documentVersion: z.string(), consentType: z.string().optional() }))
          .min(1, 'You must accept the Terms and Privacy Policy'),
      }),
      req.body,
    );

    // Consent must reference the *current* published versions of required documents.
    const required = await account.get<{ documents: { type: string; version: string; required: boolean }[] }>(
      '/internal/legal/current',
      { requestId: req.id },
    );
    for (const doc of required.documents.filter((d) => d.required)) {
      const given = body.consents.find((c) => c.documentType === doc.type);
      if (!given || given.documentVersion !== doc.version) {
        throw new AppError('VALIDATION_FAILED', 'Please review and accept the latest Terms and Privacy Policy', {
          documentType: doc.type,
          currentVersion: doc.version,
        });
      }
    }

    const existing = await db.query('SELECT 1 FROM users WHERE email = $1', [body.email]);
    if (existing.rowCount) throw conflict('An account with this email already exists');

    const passwordHash = await hash(body.password, ARGON);
    const user = (
      await db.query(
        `INSERT INTO users (email, password_hash, first_name, last_name) VALUES ($1,$2,$3,$4) RETURNING ${USER_COLS}`,
        [body.email, passwordHash, body.firstName, body.lastName],
      )
    ).rows[0];

    await audit(db, { actorId: user.id, actorRole: 'talent', action: 'auth.signup', entityType: 'user', entityId: user.id, subjectUserId: user.id, ip: clientIp(req), requestId: req.id });
    await bus.publish('UserRegistered', {
      userId: user.id, email: user.email, firstName: user.first_name, lastName: user.last_name, consents: body.consents, ip: clientIp(req),
    });
    // The account exists either way; the page shows whether the code went out.
    const verificationEmail = await sendVerificationCode(user.id, user.email, user.first_name, req.id)
      .then(() => ({ sent: true as const }))
      .catch((err: AppError) => {
        req.log.warn({ err }, 'verification email not sent');
        return { sent: false as const, message: err.message, reason: (err.details as { reason?: string } | undefined)?.reason ?? 'email_not_sent' };
      });

    return reply.status(201).send({ ...(await startSession(req, reply, user)), verificationEmail });
  });

  app.post('/login', async (req, reply) => {
    const body = parse(z.object({ email, password: z.string().min(1).max(200) }), req.body);
    const u = (await db.query(`SELECT ${USER_COLS}, password_hash, failed_login_count, locked_until FROM users WHERE email = $1`, [body.email])).rows[0];
    const fail = async (reason: string) => {
      await audit(db, { actorId: u?.id ?? null, action: 'auth.login_failed', entityType: 'user', entityId: u?.id, subjectUserId: u?.id ?? null, ip: clientIp(req), requestId: req.id, meta: { reason, email: body.email } });
      return unauthenticated('Email or password is incorrect');
    };
    if (!u) {
      await hash(body.password, ARGON); // equalize timing for unknown emails
      throw await fail('unknown_email');
    }
    if (u.locked_until && new Date(u.locked_until) > new Date()) {
      throw new AppError('RATE_LIMITED', 'Too many failed attempts. Try again in a few minutes or reset your password.');
    }
    if (!(await verify(u.password_hash, body.password))) {
      const count = u.failed_login_count + 1;
      await db.query(
        `UPDATE users SET failed_login_count = $2, locked_until = CASE WHEN $2 >= $3 THEN now() + ($4 || ' minutes')::interval ELSE NULL END WHERE id = $1`,
        [u.id, count >= MAX_FAILED ? 0 : count, MAX_FAILED, LOCK_MINUTES],
      );
      throw await fail('bad_password');
    }
    if (u.status !== 'active') throw new AppError('FORBIDDEN', 'This account is not active. Please contact support.');
    await db.query('UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [u.id]);
    await audit(db, { actorId: u.id, actorRole: u.role, action: 'auth.login', entityType: 'user', entityId: u.id, subjectUserId: u.id, ip: clientIp(req), requestId: req.id });
    return startSession(req, reply, u);
  });

  app.post('/refresh', async (req, reply) => {
    const presented = req.cookies[REFRESH_COOKIE];
    if (!presented) throw unauthenticated('Session expired');
    const result = await withTx(db, async (tx) => {
      const rt = (await tx.query('SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE', [sha256(presented)])).rows[0];
      if (!rt) return null;
      if (rt.revoked_at) {
        // A rotated token was replayed: assume theft and kill the whole family.
        if (rt.replaced_by) {
          await tx.query(`UPDATE refresh_tokens SET revoked_at = now(), revoked_reason = 'reuse_detected' WHERE family_id = $1 AND revoked_at IS NULL`, [rt.family_id]);
          await audit(tx, { actorId: rt.user_id, action: 'auth.refresh_reuse_detected', entityType: 'session', entityId: rt.family_id, subjectUserId: rt.user_id, ip: clientIp(req), requestId: req.id });
        }
        return null;
      }
      if (new Date(rt.expires_at) < new Date()) return null;
      const user = (await tx.query(`SELECT ${USER_COLS} FROM users WHERE id = $1`, [rt.user_id])).rows[0];
      if (!user || user.status !== 'active') return null;
      const next = await issueRefreshToken(tx, user.id, rt.family_id, { ip: clientIp(req), userAgent: req.headers['user-agent'] });
      await tx.query(`UPDATE refresh_tokens SET revoked_at = now(), revoked_reason = 'rotated', replaced_by = $2, last_used_at = now() WHERE id = $1`, [rt.id, next.id]);
      return { user, next, familyId: rt.family_id as string };
    });
    if (!result) {
      reply.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
      throw unauthenticated('Session expired');
    }
    setRefreshCookie(reply, result.next.token, result.next.expiresAt);
    return { accessToken: await signAccessToken(result.user, result.familyId), user: publicUser(result.user) };
  });

  app.post('/logout', async (req, reply) => {
    const presented = req.cookies[REFRESH_COOKIE];
    if (presented) {
      const rt = (await db.query('SELECT family_id, user_id FROM refresh_tokens WHERE token_hash = $1', [sha256(presented)])).rows[0];
      if (rt) {
        await db.query(`UPDATE refresh_tokens SET revoked_at = now(), revoked_reason = 'logout' WHERE family_id = $1 AND revoked_at IS NULL`, [rt.family_id]);
        await audit(db, { actorId: rt.user_id, action: 'auth.logout', subjectUserId: rt.user_id, ip: clientIp(req), requestId: req.id });
      }
    }
    reply.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
    return { ok: true };
  });

  app.post('/password/forgot', async (req) => {
    const body = parse(z.object({ email }), req.body);
    const u = (await db.query('SELECT id, email, first_name, status FROM users WHERE email = $1', [body.email])).rows[0];
    // Always respond the same way so the endpoint can't be used to discover accounts.
    if (u && u.status === 'active') {
      const limited = await redis.set(`pwreset:cooldown:${u.id}`, '1', 'EX', 60, 'NX');
      if (limited === 'OK') {
        const token = opaqueToken();
        await redis.set(`pwreset:${sha256(token)}`, u.id, 'EX', 30 * 60);
        await bus.publish('EmailRequested', {
          to: u.email, template: 'password-reset',
          data: { firstName: u.first_name, link: `${config.PUBLIC_WEB_URL}/reset-password?token=${token}` },
        });
        await audit(db, { actorId: u.id, action: 'auth.password_reset_requested', subjectUserId: u.id, ip: clientIp(req), requestId: req.id });
      }
    }
    return { ok: true, message: 'If an account exists for that email, a reset link is on its way.' };
  });

  app.post('/password/reset', async (req) => {
    const body = parse(z.object({ token: z.string().min(20), password }), req.body);
    const key = `pwreset:${sha256(body.token)}`;
    const userId = await redis.getdel(key);
    if (!userId) throw badRequest('This reset link is invalid or has expired');
    await db.query(
      'UPDATE users SET password_hash = $2, password_changed_at = now(), failed_login_count = 0, locked_until = NULL, updated_at = now() WHERE id = $1',
      [userId, await hash(body.password, ARGON)],
    );
    await revokeAllForUser(db, userId, 'password_reset');
    await audit(db, { actorId: userId, action: 'auth.password_reset', subjectUserId: userId, ip: clientIp(req), requestId: req.id });
    return { ok: true };
  });

  // ── Authenticated ─────────────────────────────────────────────────────────
  app.get('/me', async (req) => {
    const { userId } = requireAuth(req);
    const u = (await db.query(`SELECT ${USER_COLS} FROM users WHERE id = $1`, [userId])).rows[0];
    if (!u) throw notFound('User');
    return { user: publicUser(u) };
  });

  app.post('/verify-email/request', async (req) => {
    const { userId } = requireAuth(req);
    const u = (await db.query('SELECT id, email, first_name, email_verified_at FROM users WHERE id = $1', [userId])).rows[0];
    if (!u) throw notFound('User');
    if (u.email_verified_at) return { ok: true, alreadyVerified: true };
    await sendVerificationCode(u.id, u.email, u.first_name, req.id);
    return { ok: true, sent: true };
  });

  app.post('/verify-email/confirm', async (req, reply) => {
    const { userId } = requireAuth(req);
    const { code } = parse(z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code') }), req.body);
    const key = `otp:verify:${userId}`;
    const raw = await redis.get(key);
    if (!raw) throw badRequest('This code has expired. Request a new one.');
    const state = JSON.parse(raw) as { h: string; attempts: number };
    if (state.attempts >= 5) {
      await redis.del(key);
      throw new AppError('RATE_LIMITED', 'Too many attempts. Request a new code.');
    }
    if (state.h !== sha256(code)) {
      await redis.set(key, JSON.stringify({ ...state, attempts: state.attempts + 1 }), 'KEEPTTL');
      throw badRequest('That code is not correct');
    }
    await redis.del(key);
    const u = (await db.query(`UPDATE users SET email_verified_at = now(), updated_at = now() WHERE id = $1 RETURNING ${USER_COLS}`, [userId])).rows[0];
    await bus.publish('EmailVerified', { userId, email: u.email });
    await audit(db, { actorId: userId, action: 'auth.email_verified', subjectUserId: userId, ip: clientIp(req), requestId: req.id });
    // Issue a fresh access token so the `ev` claim is current.
    const sid = randomUUID();
    return { ok: true, user: publicUser(u), accessToken: await signAccessToken(u, sid) };
  });

  app.post('/password/change', async (req) => {
    const { userId } = requireAuth(req);
    const body = parse(z.object({ currentPassword: z.string().min(1), newPassword: password }), req.body);
    const u = (await db.query('SELECT password_hash FROM users WHERE id = $1', [userId])).rows[0];
    if (!u || !(await verify(u.password_hash, body.currentPassword))) throw badRequest('Current password is incorrect');
    await db.query('UPDATE users SET password_hash = $2, password_changed_at = now(), updated_at = now() WHERE id = $1', [userId, await hash(body.newPassword, ARGON)]);
    await audit(db, { actorId: userId, action: 'auth.password_changed', subjectUserId: userId, ip: clientIp(req), requestId: req.id });
    return { ok: true };
  });

  app.get('/sessions', async (req) => {
    const { userId } = requireAuth(req);
    const rows = (
      await db.query(
        `SELECT DISTINCT ON (family_id) family_id, created_at, last_used_at, ip, user_agent
         FROM refresh_tokens WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
         ORDER BY family_id, created_at DESC`,
        [userId],
      )
    ).rows;
    return { sessions: rows.map((r) => ({ id: r.family_id, lastActiveAt: r.last_used_at ?? r.created_at, ip: r.ip, userAgent: r.user_agent })) };
  });

  app.post('/sessions/revoke-all', async (req) => {
    const { userId } = requireAuth(req);
    await revokeAllForUser(db, userId, 'user_signout_all');
    await audit(db, { actorId: userId, action: 'auth.sessions_revoked', subjectUserId: userId, ip: clientIp(req), requestId: req.id });
    return { ok: true };
  });

  // ── Admin ─────────────────────────────────────────────────────────────────
  app.get('/admin/users', async (req) => {
    requireAdmin(req);
    const q = req.query as Record<string, string>;
    const { page, pageSize, offset } = pagination(q);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.q) {
      params.push(`%${q.q}%`);
      where.push(`(email ILIKE $${params.length} OR first_name ILIKE $${params.length} OR last_name ILIKE $${params.length} OR (first_name || ' ' || last_name) ILIKE $${params.length})`);
    }
    if (q.role) { params.push(q.role); where.push(`role = $${params.length}`); }
    if (q.status) { params.push(q.status); where.push(`status = $${params.length}`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (await db.query(`SELECT count(*)::int AS n FROM users ${w}`, params)).rows[0].n;
    params.push(pageSize, offset);
    const rows = (await db.query(`SELECT ${USER_COLS}, ${NOTE_COUNT_SQL} FROM users ${w} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params)).rows;
    return { items: rows.map(adminUser), total, page, pageSize };
  });

  app.get('/admin/users/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const u = (await db.query(`SELECT ${USER_COLS}, ${NOTE_COUNT_SQL} FROM users WHERE id = $1`, [id])).rows[0];
    if (!u) throw notFound('User');
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.user_viewed', entityType: 'user', entityId: id, subjectUserId: id, ip: clientIp(req), requestId: req.id });
    const history = (await db.query(`SELECT occurred_at, action, ip, meta FROM audit_logs WHERE subject_user_id = $1 ORDER BY id DESC LIMIT 50`, [id])).rows;
    return { user: adminUser(u), history };
  });

  // ── Internal notes about a user (administrators only; the user never sees them) ──
  // The audit log records who read, wrote, changed or deleted a note, never what it says:
  // the log cannot be edited, and a note about a person has to be erasable.
  const noteParams = z.object({ id: z.string().uuid(), noteId: z.string().uuid().optional() });
  const userExists = async (id: string) => { if (!(await db.query('SELECT 1 FROM users WHERE id = $1', [id])).rowCount) throw notFound('User'); };
  function noteBody(input: z.infer<typeof noteInput>) {
    const body = cleanNoteBlocks(input.body);
    if (JSON.stringify(body).length > MAX_NOTE_BYTES) throw badRequest('This note is too long. Split it into two notes.');
    return body;
  }

  app.get('/admin/users/:id/notes', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(noteParams, req.params);
    await userExists(id);
    const rows = (await db.query(`${NOTE_SELECT} WHERE n.user_id = $1 ORDER BY n.created_at DESC, n.id`, [id])).rows;
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.notes_viewed', entityType: 'user', entityId: id, subjectUserId: id, ip: clientIp(req), requestId: req.id, meta: { count: rows.length } });
    return { notes: rows.map(noteDto) };
  });

  app.post('/admin/users/:id/notes', async (req, reply) => {
    const admin = requireAdmin(req);
    const { id } = parse(noteParams, req.params);
    const input = parse(noteInput, req.body);
    const body = noteBody(input);
    await userExists(id);
    const created = (await db.query(
      `INSERT INTO user_notes (user_id, title, body, created_by, updated_by) VALUES ($1, $2, $3::jsonb, $4, $4) RETURNING id`,
      [id, input.title, JSON.stringify(body), admin.userId],
    )).rows[0];
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.note_created', entityType: 'user_note', entityId: created.id, subjectUserId: id, ip: clientIp(req), requestId: req.id });
    return reply.status(201).send({ note: noteDto((await db.query(`${NOTE_SELECT} WHERE n.id = $1`, [created.id])).rows[0]) });
  });

  app.put('/admin/users/:id/notes/:noteId', async (req) => {
    const admin = requireAdmin(req);
    const { id, noteId } = parse(noteParams, req.params);
    if (!noteId) throw notFound('Note');
    const input = parse(noteInput, req.body);
    const body = noteBody(input);
    const updated = await db.query(
      `UPDATE user_notes SET title = $3, body = $4::jsonb, updated_by = $5, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING id`,
      [noteId, id, input.title, JSON.stringify(body), admin.userId],
    );
    if (!updated.rowCount) throw notFound('Note');
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.note_updated', entityType: 'user_note', entityId: noteId, subjectUserId: id, ip: clientIp(req), requestId: req.id });
    return { note: noteDto((await db.query(`${NOTE_SELECT} WHERE n.id = $1`, [noteId])).rows[0]) };
  });

  app.delete('/admin/users/:id/notes/:noteId', async (req) => {
    const admin = requireAdmin(req);
    const { id, noteId } = parse(noteParams, req.params);
    if (!noteId) throw notFound('Note');
    const removed = await db.query('DELETE FROM user_notes WHERE id = $1 AND user_id = $2', [noteId, id]);
    if (!removed.rowCount) throw notFound('Note');
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.note_deleted', entityType: 'user_note', entityId: noteId, subjectUserId: id, ip: clientIp(req), requestId: req.id });
    return { ok: true };
  });

  app.patch('/admin/users/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = parse(
      z.object({ status: z.enum(['active', 'suspended', 'deactivated']).optional(), role: z.enum(['talent', 'casting', 'admin', 'super_admin']).optional() }),
      req.body,
    );
    if (body.role && admin.role !== 'super_admin') throw new AppError('FORBIDDEN', 'Only super administrators can change user roles');
    if (id === admin.userId && (body.status || body.role)) throw badRequest('You cannot change your own status or role');
    const u = (
      await db.query(
        `UPDATE users SET status = COALESCE($2, status), role = COALESCE($3, role), updated_at = now() WHERE id = $1 RETURNING ${USER_COLS}`,
        [id, body.status ?? null, body.role ?? null],
      )
    ).rows[0];
    if (!u) throw notFound('User');
    if (body.status && body.status !== 'active') await revokeAllForUser(db, id, `status_${body.status}`);
    if (body.status) await bus.publish('UserStatusChanged', { userId: id, status: body.status });
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.user_updated', entityType: 'user', entityId: id, subjectUserId: id, ip: clientIp(req), requestId: req.id, meta: body });
    return { user: publicUser(u) };
  });

  app.post('/admin/users', async (req, reply) => {
    const admin = requireRole(req, ['super_admin', 'admin']);
    const body = parse(
      z.object({ email, firstName: z.string().min(1), lastName: z.string().min(1), role: z.enum(['casting', 'admin']), password }),
      req.body,
    );
    if (body.role === 'admin' && admin.role !== 'super_admin') throw new AppError('FORBIDDEN', 'Only super administrators can create administrators');
    const exists = await db.query('SELECT 1 FROM users WHERE email = $1', [body.email]);
    if (exists.rowCount) throw conflict('An account with this email already exists');
    const u = (
      await db.query(
        `INSERT INTO users (email, password_hash, first_name, last_name, role, email_verified_at) VALUES ($1,$2,$3,$4,$5, now()) RETURNING ${USER_COLS}`,
        [body.email, await hash(body.password, ARGON), body.firstName, body.lastName, body.role],
      )
    ).rows[0];
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.staff_created', entityType: 'user', entityId: u.id, subjectUserId: u.id, ip: clientIp(req), requestId: req.id, meta: { role: body.role } });
    return reply.status(201).send({ user: publicUser(u) });
  });

  /** Resolve user IDs to names (audit log, activity feeds). */
  app.post('/admin/users/lookup', async (req) => {
    requireAdmin(req);
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(500) }), req.body);
    if (!ids.length) return { users: [] };
    const rows = (await db.query(`SELECT ${USER_COLS} FROM users WHERE id = ANY($1::uuid[])`, [ids])).rows;
    return { users: rows.map(publicUser) };
  });

  app.get('/admin/stats', async (req) => {
    requireAdmin(req);
    const r = (
      await db.query(`SELECT
        count(*) FILTER (WHERE role = 'talent')::int AS talent,
        count(*)::int AS total,
        count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS new7,
        count(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS new30,
        count(*) FILTER (WHERE email_verified_at IS NOT NULL)::int AS verified,
        count(*) FILTER (WHERE status <> 'active')::int AS inactive
      FROM users`)
    ).rows[0];
    const failed = (await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'auth.login_failed' AND occurred_at > now() - interval '24 hours'`)).rows[0].n;
    const series = (
      await db.query(`SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT count(*)::int FROM users WHERE created_at::date = d::date) AS n
        FROM generate_series(now()::date - 29, now()::date, interval '1 day') d ORDER BY d`)
    ).rows;
    return { users: r, failedLogins24h: failed, signupsByDay: series };
  });

  app.get('/admin/audit', async (req) => {
    requireAdmin(req);
    const q = req.query as Record<string, string>;
    const { page, pageSize, offset } = pagination(q);
    const rows = (await db.query('SELECT * FROM audit_logs ORDER BY id DESC LIMIT $1 OFFSET $2', [pageSize, offset])).rows;
    return { items: rows, page, pageSize };
  });

  // ── Internal (service-to-service) ─────────────────────────────────────────
  app.post('/internal/users/batch', async (req) => {
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(500) }), req.body);
    if (!ids.length) return { users: [] };
    const rows = (await db.query(`SELECT ${USER_COLS} FROM users WHERE id = ANY($1::uuid[])`, [ids])).rows;
    return { users: rows.map(publicUser) };
  });

  app.get('/internal/users/:id', async (req) => {
    const { id } = req.params as { id: string };
    const u = (await db.query(`SELECT ${USER_COLS} FROM users WHERE id = $1`, [id])).rows[0];
    if (!u) throw notFound('User');
    return { user: publicUser(u) };
  });
}
