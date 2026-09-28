import { createHash } from 'node:crypto';
import type { DbClient } from './db.js';

/**
 * Tamper-evident audit log. Every row stores the SHA-256 of its content chained
 * to the previous row's hash, so any edit or deletion breaks the chain and is
 * detectable with `verifyAuditChain`. The table is append-only at the app level
 * (see migration: UPDATE/DELETE are blocked by trigger).
 */
export const AUDIT_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_id UUID,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  subject_user_id UUID,
  ip TEXT,
  request_id TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  prev_hash TEXT,
  hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_logs_actor_idx ON audit_logs(actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_subject_idx ON audit_logs(subject_user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_action_idx ON audit_logs(action, occurred_at DESC);
CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs;
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
`;

export interface AuditEntry {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  subjectUserId?: string | null;
  ip?: string;
  requestId?: string;
  meta?: Record<string, unknown>;
}

/** JSON with recursively sorted keys — JSONB reorders keys, so hashing must be canonical. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson((v as any)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

function digest(prev: string | null, e: AuditEntry, at: string): string {
  return createHash('sha256')
    .update(
      canonicalJson([
        prev, at, e.actorId ?? null, e.actorRole ?? null, e.action, e.entityType ?? null,
        e.entityId ?? null, e.subjectUserId ?? null, e.ip ?? null, e.requestId ?? null, e.meta ?? {},
      ]),
    )
    .digest('hex');
}

export async function audit(db: DbClient, e: AuditEntry): Promise<void> {
  // Serialize writers so the hash chain is linear.
  const client = 'release' in db ? db : await (db as any).connect();
  const own = !('release' in db);
  try {
    if (own) await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(9911)');
    const prev = (await client.query('SELECT hash FROM audit_logs ORDER BY id DESC LIMIT 1')).rows[0]?.hash ?? null;
    const at = new Date().toISOString();
    await client.query(
      `INSERT INTO audit_logs (occurred_at, actor_id, actor_role, action, entity_type, entity_id, subject_user_id, ip, request_id, meta, prev_hash, hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [at, e.actorId ?? null, e.actorRole ?? null, e.action, e.entityType ?? null, e.entityId ?? null,
        e.subjectUserId ?? null, e.ip ?? null, e.requestId ?? null, e.meta ?? {}, prev, digest(prev, e, at)],
    );
    if (own) await client.query('COMMIT');
  } catch (err) {
    if (own) await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    if (own) client.release();
  }
}

export async function verifyAuditChain(db: DbClient): Promise<{ ok: boolean; brokenAt?: number; checked: number }> {
  const rows = (await db.query('SELECT * FROM audit_logs ORDER BY id ASC')).rows;
  let prev: string | null = null;
  for (const r of rows) {
    const expected = digest(prev, {
      actorId: r.actor_id, actorRole: r.actor_role, action: r.action, entityType: r.entity_type,
      entityId: r.entity_id, subjectUserId: r.subject_user_id, ip: r.ip, requestId: r.request_id, meta: r.meta,
    }, new Date(r.occurred_at).toISOString());
    if (r.prev_hash !== prev || r.hash !== expected) return { ok: false, brokenAt: Number(r.id), checked: rows.length };
    prev = r.hash;
  }
  return { ok: true, checked: rows.length };
}
