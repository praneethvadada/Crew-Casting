import { fileURLToPath } from 'node:url';
import { createDb, createLogger, migrate } from '@ccs/shared';
import { config } from './config.js';

// Initial legal documents. PLACEHOLDER TEXT — must be reviewed and replaced by
// qualified Canadian legal/privacy counsel (PIPEDA and applicable provincial law).
const log = createLogger('account-seed');
const db = createDb(config.DATABASE_URL);
await migrate(db, fileURLToPath(new URL('../migrations', import.meta.url)), log);

const docs = [
  {
    type: 'terms', version: '2026.1', title: 'Terms of Service', required: true,
    body: `DRAFT — FOR LEGAL REVIEW

1. About these terms
These Terms govern your use of the Canada Casting Studio Inc. platform ("Platform"). By creating an account you agree to them.

2. Your casting profile
You are responsible for the accuracy of the information and media you provide. You confirm you own, or have permission to use, every photograph, video and document you upload.

3. Role registrations
Each casting category you register for is a separate registration with its own fee and validity period, shown before you pay. A registration makes your profile available to casting professionals for that category while it is active. Registration does not guarantee casting, auditions or employment.

4. Fees and renewals
Fees are charged in Canadian dollars unless otherwise stated, and include applicable taxes as displayed at checkout. Refunds are handled in accordance with our refund policy and applicable law.

5. Conduct
You must not upload unlawful content, impersonate another person, or misuse the Platform.

6. Contact
Questions about these Terms can be sent to support@canadacastingstudio.com.`,
  },
  {
    type: 'privacy', version: '2026.1', title: 'Privacy Policy', required: true,
    body: `DRAFT — FOR LEGAL REVIEW

Canada Casting Studio Inc. collects personal information to create and operate your casting profile, process role registrations and payments, and connect you with casting opportunities.

What we collect: identity and contact details, profile information, photographs, videos and documents you upload, registration and payment records, and technical data needed to secure the service.

How it is shared: casting professionals see only the information you choose to make casting-visible, and only while a registration is active. Contact details and sensitive documents (such as government identification) are never shared with casting professionals.

Your rights: you may access, correct or request deletion of your personal information, and withdraw consent where applicable, from Settings → Privacy or by contacting privacy@canadacastingstudio.com.

Security and retention: data is encrypted in transit and at rest, access is restricted and logged, and information is retained only as long as necessary for the purposes described or as required by law.`,
  },
  {
    type: 'casting_visibility', version: '2026.1', title: 'Casting Visibility Consent', required: true,
    body: `I consent to Canada Casting Studio Inc. showing my casting-visible profile information, photographs and videos to verified casting professionals for the casting categories I actively register for. I understand I can make any item private, and that this consent can be withdrawn at any time, which will stop my profile from appearing in casting searches.`,
  },
];

for (const d of docs) {
  await db.query(
    `INSERT INTO legal_documents (type, version, title, body, required, status, published_at) VALUES ($1,$2,$3,$4,$5,'published', now())
     ON CONFLICT (type, version) DO NOTHING`,
    [d.type, d.version, d.title, d.body, d.required],
  );
}
log.info({ count: docs.length }, 'legal documents ensured');
await db.end();
