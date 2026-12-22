import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { audit, clientIp, parse, requireAdmin, type Db } from '@ccs/shared';

export const DEFAULT_SETTINGS: Record<string, unknown> = {
  supportEmail: 'support@canadacastingstudio.com',
  defaultCurrency: 'CAD',
  defaultExpiringSoonDays: 30,
  allowNewRegistrations: true,
  /** Off by default: no prices are shown anywhere and every registration is free. */
  monetizationEnabled: false,
  /** Off by default: casting roles, role registration forms, registrations and payments are hidden everywhere. Members only complete the Master Profile and choose categories. */
  castingRolesEnabled: false,
  castingVisibilityNotice: 'Your casting profile is visible to verified casting professionals once your Master Profile is complete. You can withdraw your consent at any time in Settings and privacy.',
};

export async function isRolesEnabled(db: Db): Promise<boolean> {
  const row = (await db.query(`SELECT value FROM settings WHERE key = 'castingRolesEnabled'`)).rows[0];
  return row?.value === true;
}

export async function isMonetized(db: Db): Promise<boolean> {
  const row = (await db.query(`SELECT value FROM settings WHERE key = 'monetizationEnabled'`)).rows[0];
  return row?.value === true;
}

export function registerAdminRoutes(app: FastifyInstance, db: Db) {
  app.get('/admin/stats', async (req) => {
    requireAdmin(req);
    const [byStatus, byRole, expiring, recent, threads, series] = await Promise.all([
      db.query(`SELECT status, count(*)::int AS n FROM registrations GROUP BY status`),
      db.query(`SELECT r.id, r.name, r.slug, count(g.*) FILTER (WHERE g.status IN ('active','expiring_soon'))::int AS active, count(g.*)::int AS total
                FROM roles r LEFT JOIN registrations g ON g.role_id = r.id WHERE r.status <> 'archived' GROUP BY r.id ORDER BY active DESC, r.name`),
      db.query(`SELECT count(*) FILTER (WHERE g.expires_at BETWEEN now() AND now() + interval '30 days')::int AS within30,
                       count(*) FILTER (WHERE g.expires_at BETWEEN now() AND now() + interval '7 days')::int AS within7
                FROM registrations g WHERE g.status IN ('active','expiring_soon')`),
      db.query(`SELECT count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS new7,
                       count(*) FILTER (WHERE activated_at > now() - interval '7 days')::int AS activated7 FROM registrations`),
      db.query(`SELECT count(*) FILTER (WHERE staff_unread > 0)::int AS awaiting, count(*)::int AS total FROM threads`),
      db.query(`SELECT to_char(d, 'YYYY-MM-DD') AS day,
                  (SELECT count(*)::int FROM registrations WHERE created_at::date = d::date) AS started,
                  (SELECT count(*)::int FROM registrations WHERE activated_at::date = d::date) AS activated
                FROM generate_series(now()::date - 29, now()::date, interval '1 day') d ORDER BY d`),
    ]);
    return {
      registrations: Object.fromEntries(byStatus.rows.map((r) => [r.status, r.n])),
      byRole: byRole.rows,
      expiring: expiring.rows[0],
      recent: recent.rows[0],
      threads: threads.rows[0],
      series: series.rows,
    };
  });

  /** Recipients for an admin announcement: talent with an active registration for a role. */
  app.get('/admin/audiences/role/:roleId', async (req) => {
    requireAdmin(req);
    const rows = (await db.query(
      `SELECT DISTINCT user_id FROM registrations WHERE role_id = $1 AND status IN ('active','expiring_soon') AND (expires_at IS NULL OR expires_at > now())`,
      [(req.params as any).roleId],
    )).rows;
    return { userIds: rows.map((r) => r.user_id) };
  });

  app.get('/admin/settings', async (req) => {
    requireAdmin(req);
    const rows = (await db.query('SELECT key, value FROM settings')).rows;
    // Internal flags (such as one-time migration markers) are not settings an administrator edits, so they are not listed;
    // the Settings page saves everything it loads and PUT only accepts plain setting names.
    const editable = rows.filter((r) => /^[a-zA-Z]+$/.test(r.key));
    return { settings: { ...DEFAULT_SETTINGS, ...Object.fromEntries(editable.map((r) => [r.key, r.value])) } };
  });

  app.put('/admin/settings', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.record(z.string().regex(/^[a-zA-Z]+$/), z.unknown()), req.body);
    for (const [k, v] of Object.entries(b)) {
      await db.query(`INSERT INTO settings (key, value, updated_by) VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value = $2, updated_by = $3, updated_at = now()`, [k, JSON.stringify(v), admin.userId]);
    }
    await audit(db, { actorId: admin.userId, actorRole: admin.role, action: 'admin.settings_changed', ip: clientIp(req), requestId: req.id, meta: b });
    return { ok: true };
  });

  app.get('/settings/public', async () => {
    const rows = (await db.query(`SELECT key, value FROM settings WHERE key IN ('supportEmail','castingVisibilityNotice','allowNewRegistrations','monetizationEnabled','castingRolesEnabled')`)).rows;
    const all = { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
    return { settings: { supportEmail: all.supportEmail, castingVisibilityNotice: all.castingVisibilityNotice, allowNewRegistrations: all.allowNewRegistrations, monetizationEnabled: all.monetizationEnabled === true, castingRolesEnabled: all.castingRolesEnabled === true } };
  });

  app.get('/admin/audit', async (req) => {
    requireAdmin(req);
    const rows = (await db.query('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200')).rows;
    return { items: rows };
  });
}
