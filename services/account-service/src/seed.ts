import { fileURLToPath } from 'node:url';
import { createDb, createLogger, migrate } from '@ccs/shared';
import { config } from './config.js';
import { LEGAL_DOCUMENTS } from './legal-documents.js';

// Legal documents (Canadian; see legal-documents.ts). Re-running publishes a newer
// seeded version and retires the older published version of the same document.
const log = createLogger('account-seed');
const db = createDb(config.DATABASE_URL);
await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);

for (const d of LEGAL_DOCUMENTS) {
  await db.query(
    `INSERT INTO legal_documents (type, version, title, body, required, status, published_at) VALUES ($1,$2,$3,$4,$5,'published', now())
     ON CONFLICT (type, version) DO NOTHING`,
    [d.type, d.version, d.title, d.body, d.required],
  );
  // Retire older published versions (never a newer one an admin published later).
  await db.query(
    `UPDATE legal_documents SET status = 'retired'
     WHERE type = $1 AND status = 'published' AND version <> $2
       AND published_at < (SELECT published_at FROM legal_documents WHERE type = $1 AND version = $2)`,
    [d.type, d.version],
  );
}
log.info({ count: LEGAL_DOCUMENTS.length, version: LEGAL_DOCUMENTS[0]!.version }, 'legal documents ensured');
await db.end();
