import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { audit, clientIp, isAdmin, notFound, parse, requireAuth, requireRole, withTx, type AuthContext, type Db, type EventBus, type ServiceClient } from '@ccs/shared';

const STAFF = ['admin', 'super_admin', 'casting'] as const;
const CATEGORY = z.enum(['casting_inquiry', 'info_request', 'production', 'audition', 'support', 'general']);

const threadDto = (t: any, forStaff: boolean) => ({
  id: t.id, subject: t.subject, category: t.category, status: t.status,
  talentUserId: t.talent_user_id, unread: forStaff ? t.staff_unread : t.talent_unread,
  lastMessageAt: t.last_message_at, createdAt: t.created_at, lastMessage: t.last_body ? { body: t.last_body, senderName: t.last_sender } : null,
});

export function registerMessageRoutes(app: FastifyInstance, db: Db, bus: EventBus, account: ServiceClient) {
  const LIST = `SELECT t.*, m.body AS last_body, m.sender_name AS last_sender FROM threads t
    LEFT JOIN LATERAL (SELECT body, sender_name FROM messages WHERE thread_id = t.id ORDER BY created_at DESC LIMIT 1) m ON true`;

  async function post(threadId: string, auth: AuthContext, body: string) {
    const staff = (STAFF as readonly string[]).includes(auth.role);
    return withTx(db, async (tx) => {
      const t = (await tx.query('SELECT * FROM threads WHERE id = $1 FOR UPDATE', [threadId])).rows[0];
      const name = staff ? 'Canada Casting Studio' : auth.name ?? 'Talent';
      const m = (await tx.query(
        'INSERT INTO messages (thread_id, sender_id, sender_role, sender_name, body) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [threadId, auth.userId, auth.role, staff && auth.name ? `${auth.name} · Casting` : name, body],
      )).rows[0];
      await tx.query(
        `UPDATE threads SET last_message_at = now(), status = 'open', ${staff ? 'talent_unread = talent_unread + 1' : 'staff_unread = staff_unread + 1'} WHERE id = $1`,
        [threadId],
      );
      if (staff) await bus.publish('MessageSent', { threadId, messageId: m.id, recipientUserId: t.talent_user_id, subject: t.subject, fromName: 'Canada Casting Studio' });
      return m;
    });
  }

  const messageDto = (m: any) => ({ id: m.id, senderId: m.sender_id, senderRole: m.sender_role, senderName: m.sender_name, body: m.body, createdAt: m.created_at });

  // ── Talent ────────────────────────────────────────────────────────────────
  app.get('/me/threads', async (req) => {
    const auth = requireAuth(req);
    const rows = (await db.query(`${LIST} WHERE t.talent_user_id = $1 ORDER BY t.last_message_at DESC`, [auth.userId])).rows;
    return { items: rows.map((t) => threadDto(t, false)), unread: rows.reduce((n, t) => n + t.talent_unread, 0) };
  });

  app.post('/me/threads', async (req, reply) => {
    const auth = requireAuth(req);
    const b = parse(z.object({ subject: z.string().trim().min(2).max(160), body: z.string().trim().min(1).max(8000)}), req.body);
    const t = (await db.query(`INSERT INTO threads (talent_user_id, subject, category, created_by) VALUES ($1,$2,'support',$1) RETURNING *`, [auth.userId, b.subject])).rows[0];
    await post(t.id, auth, b.body);
    return reply.status(201).send({ thread: threadDto(t, false) });
  });

  app.get('/me/threads/:id', async (req) => {
    const auth = requireAuth(req);
    const t = (await db.query('SELECT * FROM threads WHERE id = $1 AND talent_user_id = $2', [(req.params as any).id, auth.userId])).rows[0];
    if (!t) throw notFound('Conversation');
    await db.query('UPDATE threads SET talent_unread = 0 WHERE id = $1', [t.id]);
    const msgs = (await db.query('SELECT * FROM messages WHERE thread_id = $1 ORDER BY created_at', [t.id])).rows;
    return { thread: threadDto(t, false), messages: msgs.map(messageDto) };
  });

  app.post('/me/threads/:id/messages', async (req, reply) => {
    const auth = requireAuth(req);
    const { body } = parse(z.object({ body: z.string().trim().min(1).max(8000) }), req.body);
    const t = (await db.query('SELECT id FROM threads WHERE id = $1 AND talent_user_id = $2', [(req.params as any).id, auth.userId])).rows[0];
    if (!t) throw notFound('Conversation');
    return reply.status(201).send({ message: messageDto(await post(t.id, auth, body)) });
  });

  // ── Staff ─────────────────────────────────────────────────────────────────
  app.get('/admin/threads', async (req) => {
    requireRole(req, STAFF);
    const q = req.query as Record<string, string>;
    const params: unknown[] = [];
    const where: string[] = [];
    if (q.userId) { params.push(q.userId); where.push(`t.talent_user_id = $${params.length}`); }
    if (q.unread === 'true') where.push('t.staff_unread > 0');
    const rows = (await db.query(`${LIST} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.last_message_at DESC LIMIT 200`, params)).rows;
    const ids = [...new Set(rows.map((r) => r.talent_user_id))];
    const { profiles } = ids.length ? await account.post<{ profiles: any[] }>('/internal/profiles/batch', { userIds: ids, viewer: 'admin' }) : { profiles: [] };
    const names = new Map(profiles.map((p) => [p.userId, p.name]));
    return { items: rows.map((t) => ({ ...threadDto(t, true), talentName: names.get(t.talent_user_id) ?? 'Unknown' })) };
  });

  app.post('/admin/threads', async (req, reply) => {
    const staff = requireRole(req, STAFF);
    const b = parse(z.object({ talentUserId: z.string().uuid(), subject: z.string().trim().min(2).max(160), category: CATEGORY.default('casting_inquiry'), body: z.string().trim().min(1).max(8000)}), req.body);
    const t = (await db.query(`INSERT INTO threads (talent_user_id, subject, category, created_by) VALUES ($1,$2,$3,$4) RETURNING *`, [b.talentUserId, b.subject, b.category, staff.userId])).rows[0];
    await post(t.id, staff, b.body);
    await audit(db, { actorId: staff.userId, actorRole: staff.role, action: 'casting.message_sent', entityType: 'thread', entityId: t.id, subjectUserId: b.talentUserId, ip: clientIp(req), requestId: req.id });
    return reply.status(201).send({ thread: threadDto(t, true) });
  });

  app.get('/admin/threads/:id', async (req) => {
    requireRole(req, STAFF);
    const t = (await db.query('SELECT * FROM threads WHERE id = $1', [(req.params as any).id])).rows[0];
    if (!t) throw notFound('Conversation');
    await db.query('UPDATE threads SET staff_unread = 0 WHERE id = $1', [t.id]);
    const msgs = (await db.query('SELECT * FROM messages WHERE thread_id = $1 ORDER BY created_at', [t.id])).rows;
    const { profiles } = await account.post<{ profiles: any[] }>('/internal/profiles/batch', { userIds: [t.talent_user_id], viewer: 'admin' });
    return { thread: { ...threadDto(t, true), talentName: profiles[0]?.name ?? 'Unknown' }, messages: msgs.map(messageDto) };
  });

  app.post('/admin/threads/:id/messages', async (req, reply) => {
    const staff = requireRole(req, STAFF);
    const { body } = parse(z.object({ body: z.string().trim().min(1).max(8000) }), req.body);
    const t = (await db.query('SELECT id FROM threads WHERE id = $1', [(req.params as any).id])).rows[0];
    if (!t) throw notFound('Conversation');
    return reply.status(201).send({ message: messageDto(await post(t.id, staff, body)) });
  });

  app.post('/admin/threads/:id/close', async (req) => {
    const staff = requireRole(req, STAFF);
    const t = (await db.query(`UPDATE threads SET status = 'closed' WHERE id = $1 RETURNING id, talent_user_id`, [(req.params as any).id])).rows[0];
    if (!t) throw notFound('Conversation');
    await audit(db, { actorId: staff.userId, actorRole: staff.role, action: 'casting.thread_closed', entityType: 'thread', entityId: t.id, subjectUserId: t.talent_user_id, ip: clientIp(req), requestId: req.id });
    return { ok: true };
  });
}
