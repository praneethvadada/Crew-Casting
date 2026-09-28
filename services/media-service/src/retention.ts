import type { Db, Logger } from '@ccs/shared';
import { deletePrefix } from './storage.js';

/**
 * Media retention (data minimisation): files we have no reason to keep are
 * removed from storage automatically.
 *  - uploads started but never completed        → after 24 hours
 *  - files rejected by content/security checks  → after 24 hours
 *  - files whose processing failed              → after 7 days
 * Deleted assets are already purged 60 s after deletion (routes.ts).
 */
const RULES = [
  { status: 'pending_upload', after: '24 hours' },
  { status: 'rejected', after: '24 hours' },
  { status: 'failed', after: '7 days' },
];

export async function runRetention(db: Db, log: Logger) {
  let purged = 0;
  for (const r of RULES) {
    const rows = (await db.query(
      `UPDATE media_assets SET status = 'deleted', deleted_at = now(), updated_at = now()
       WHERE status = $1 AND updated_at < now() - $2::interval RETURNING id, s3_key`,
      [r.status, r.after],
    )).rows;
    for (const a of rows) {
      await deletePrefix(String(a.s3_key).replace(/original\.[^/]+$/, '')).catch((err) => log.warn({ err, assetId: a.id }, 'retention purge failed'));
      purged++;
    }
  }
  if (purged) log.info({ purged }, 'media retention: removed files we no longer need');
  return purged;
}
