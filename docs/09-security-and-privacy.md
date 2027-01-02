# Security & Privacy

## Authentication

| Control | Implementation |
|---|---|
| Password hashing | argon2id (`@node-rs/argon2`, memory 19 MiB, t=2, p=1; OWASP baseline) |
| Password policy | ≥ 10 characters, at least one letter and one number |
| Login protection | Account locks for 15 minutes after 5 failed attempts. The gateway allows 10 logins per minute per IP. Unknown emails are hashed anyway, so response timing reveals nothing. Every failure is audited. |
| Access token | ES256 JWT, 15 minutes. Claims: `sub`, `role`, `email`, `name`, `ev` (email verified), `sid` (session family). **Held in memory only** in the browser. |
| Refresh token | 48 random bytes, stored as SHA-256. httpOnly cookie `ccs_rt`, `SameSite=Lax`, path `/api/v1/auth`, `Secure` in staging and production (`COOKIE_SECURE=auto`), 30 days. `COOKIE_SECURE=false` is allowed only outside production, for the plain-HTTP preview. |
| Rotation and theft detection | Each refresh rotates the token. Presenting an already-rotated token revokes the whole family (`reuse_detected`, audited). |
| Signing keys | Only the auth-service holds the private key. The gateway verifies with the public key, which is also published at `/auth/.well-known/jwks.json` (a `kid` is derived from it). |
| Email verification | 6-digit code, hashed in Redis, 15 minutes, 60-second resend cooldown. A verified email is **required for checkout**. |
| Password reset | Opaque token, hashed in Redis, 30 minutes, single use. The response is the same whether or not the email exists. A reset revokes all sessions. |
| Staff accounts | Created only by admins. Only `super_admin` can create admins or change roles, and nobody can change their own role or status. |
| Replacing the super admin | From the server only: `node dist/set-admin.js` in the auth container, with `NEW_ADMIN_EMAIL` and `NEW_ADMIN_PASSWORD` in the environment. The preview wraps it as `preview.sh admin <email>`, which asks for the password without echoing it. The tool applies the normal password rules, creates or updates that account as an active, verified `super_admin`, deactivates and signs out every other `super_admin` (nothing is deleted), and writes `admin.credentials_set` to the audit log. The password is never stored in files or the repository. |

## Authorisation

1. **Gateway (coarse):**
   - public allow-list;
   - JWT required for everything else;
   - `/admin/*` needs `admin` or `super_admin`, except that `casting` may use `hiring/admin/{talent,threads}` (talent search and messages);
   - `/internal/*` always returns 404;
   - verified email required for checkout.
2. **Services (fine-grained):**
   - `requireAuth`, `requireAdmin`, `requireRole`;
   - resource ownership checks (`WHERE user_id = $auth`);
   - media `canView()` rules;
   - form-field visibility projection.
3. **Service-to-service calls:** every service rejects requests without the `x-internal-key` shared secret, compared in constant time. The gateway strips any client-supplied identity or internal headers before injecting its own.

## Transport and headers

- **Gateway:** helmet (strict CSP for API responses, `frame-ancestors 'none'`, `CORP same-site`, HSTS with preload in production); CORS limited to `CORS_ORIGINS` with credentials; request body limit 5 MB (2 MB per service).
- **Rate limits (Redis):** 300 requests per minute per IP globally, plus the stricter per-endpoint limits in [02-architecture.md](02-architecture.md).
- **TLS:** terminated at Nginx behind Cloudflare in production (see [11-deployment.md](11-deployment.md)).
- **Web app CSP and headers:** set in Nginx (`infra/nginx/templates-standalone/` and `templates-shared/`, which share the same headers and CSP): HSTS, `X-Frame-Options: DENY`, nosniff, a referrer policy, a permissions policy, and a CSP that allows only self, Google Fonts and the S3 origin (plus `CSP_EXTRA_SOURCES`). Behind Cloudflare, the client IP comes from `CF-Connecting-IP`, so restrict 80/443 to Cloudflare IPs. On the shared server, our containers are published only on `127.0.0.1:18080`, and the server's own firewall and Nginx are left as the owner set them.

## Audit log

- **Every service** keeps an append-only `audit_logs` table:
  - hash-chained (SHA-256 over canonical JSON with the previous hash);
  - a DB trigger blocks UPDATE and DELETE;
  - writers are serialised with an advisory lock so the chain stays linear.

  `verifyAuditChain(db)` in `@ccs/shared` detects tampering.
- **What is audited:**
  - logins, failures, logouts, password resets, token reuse;
  - staff creation, user status and role changes;
  - admin views of profiles and registrations;
  - notes about users: `admin.notes_viewed`, `admin.note_created`, `admin.note_updated`, `admin.note_deleted` (who and when, never the text);
  - verification decisions and manual status changes;
  - form, role and legal-document publishing;
  - settings changes, refunds, media moderation and deletion;
  - viewing private or restricted media;
  - privacy requests and self-exports.
- **Admin UI:** `/admin/audit` shows one tab per service's log and resolves actor names. The tabs are Accounts & security, Roles/forms & casting, Profiles & privacy, Payments, and Media & documents.

## Privacy (PIPEDA-minded)

- **Versioned consent:**
  - Signup must accept the *current* published version of every required legal document (Terms, Privacy Policy, Casting Visibility Consent).
  - Consents record the document type, version, time and IP, and can be withdrawn.
  - Publishing a new legal version retires the old one, and new signups must accept the new version.
- **Data minimisation for casting:**
  - Casting professionals only see talent whose Master Profile is complete and whose Casting Visibility Consent is in effect. While casting roles are switched on (they are off by default, D-36) the talent also needs an active registration.
  - Of that talent, they see only `public` fields and approved `public` media.
  - Email, phone and `private` or `restricted` answers are never sent to them (`projectForViewer`, `/internal/profiles/batch?viewer=casting`, media `allowedFor`).
- **Consent withdrawal:**
  - Talent can withdraw any consent in Settings.
  - Withdrawing the **Casting Visibility Consent** hides them from casting professionals (search and profiles) until they accept it again. Their profile, any registrations and data are kept.
  - Admins still see them, marked "Hidden from casting".
  - Withdrawing Terms or Privacy puts the document back in the "accept to continue" state; the confirmation points to a deletion request instead.
- **Data classification:** `public`, `private` and `restricted` apply both to form fields and to media (separate S3 prefixes). Images are stripped of EXIF/GPS on processing.
- **Internal notes about users (2026-12-22, D-37):**
  - Administrators can write text notes about a user (Users → More → Notes, or the Notes tab on the user page). They are personal data about that person, so they are admin-only (`requireAdmin` in the auth service and the gateway's `/admin/*` rule), never returned to the user, and not part of their data export.
  - Notes are text only. The server accepts five block types and nothing else, and the web app shows them as plain text, so pasted HTML or script is never interpreted.
  - The audit log records who opened, created, edited or deleted a note and when, **never the title or text**: the log is append-only, and a note must be erasable. Deleting a note, or the account, removes it for good.
  - *Gap:* an access request from a member is answered by an administrator by hand. Notes live in the auth database and are not in `GET /accounts/me/data-export`. Counsel should confirm how to handle them.
- **Individual rights:**
  - Talent file access, export, correction or deletion requests at `/studio/settings`. Each gets a 30-day due date.
  - Admins work the queue at `/admin/compliance`.
  - Self-service JSON export is available at `GET /accounts/me/data-export`.
  - *Gap:* deletion is not yet automated across services (see STATUS).
- **Legal text:** the seeded documents (v2026.1) are **drafts** that must be reviewed by Canadian privacy counsel before launch.

## Canadian data residency
- **Media and backups:** enforced to stay in AWS Canada regions (see [08-media.md](08-media.md)).
- **The database:** the owner chose the existing Hostinger VPS (2026-09-28), which has **no Canadian data centre**. So PostgreSQL, which holds account and profile data, is stored outside Canada (see D-28). Before launch, the Privacy Policy must name that country instead of saying all data is stored in Canada. Moving to a Canadian VPS or AWS `ca-central-1` later needs no code changes.
- **Processing outside Canada:** Stripe (payments), the email provider (the Hostinger mailbox `admin@canadacastingstudio.com`, sending as `otp@`, D-39, which handles recipients' addresses and the codes and links in each email) and Cloudflare (network) may process data outside Canada. This is disclosed in the Privacy Policy, as PIPEDA requires.

## Legal documents (v2026.2, Canadian)
Terms, Privacy Policy and Casting Visibility Consent live in `services/account-service/src/legal-documents.ts`. They cover:
- PIPEDA, Québec Law 25 and CASL;
- provincial consumer protection, CAD and GST/HST;
- Stripe, data stored in Canada, and retention (30 days after a deletion request, six years for tax records, 30-day backups);
- the Privacy Commissioner complaint route, and an 18+ age limit.

They are drafts: counsel must review them and fill in the [bracketed] items. Seeding publishes them and retires older versions, and users are asked to accept the new version.

## Image rights (commercial use)

The brief requires that only client-owned, commissioned, properly licensed or approved generated images are used, and that the client keeps rights documentation.
- **Where it lives:** every public photograph is a record in **Admin → Imagery & rights** (`brand_images`). It holds the origin, copyright owner, licence source and type, creator, usage restrictions, expiry, public credit and an uploaded licence or release document.
- **Rights required to save:** a non-placeholder image cannot be saved without an origin, copyright owner and licence type. It must also be uploaded to our storage rather than linked from another site.
- **What is never served:**
  - archived images;
  - images whose licence has expired (re-checked every 15 minutes);
  - temporary placeholders when `APP_ENV=production`.

  Pages fall back to typographic layouts instead.
- **Audit:** all library changes are audited (`admin.image_*`, `admin.site_image_changed`).
- **Current state:** the current theme shows no website photographs. The earlier Unsplash placeholders were archived (migration 005). If photographs are used again, they must come from this library with a complete rights record.

## Rich text and exports
- Rich-text answers are stored as an escaped markdown subset and rendered escape-first, so user input can't inject markup or scripts into admin or casting screens. Only `http(s)` and `mailto` links survive.
- The CSV exports neutralise values that start with `=`, `+`, `-` or `@` (formula injection).

## Payments security

- Hosted checkout (Stripe Checkout, PCI SAQ-A): card data never reaches our servers.
- Webhook signatures are verified on the raw body, and each provider event is processed at most once.
- Success is determined only by a server-side `retrieve()` from the provider, with an amount and currency check.
- The mock provider can't run with `APP_ENV=production`.

## Uploads security

- Presigned PUT URLs sign the exact content type and length and last 15 minutes.
- The uploaded size is verified with a HEAD request, and file content is sniffed to reject spoofed types.
- Optional ClamAV scanning; a per-user quota of 400 files; private bucket with signed GETs.
- HLS segments are signed per request.

## Secrets and environments

- `.env` files are never committed (`.gitignore`, `.dockerignore`). `npm run keys` generates fresh development secrets.
- Staging and production each need their own `INTERNAL_API_KEY`, JWT key pair, database passwords, S3 credentials, Stripe keys and SMTP credentials. Production credentials are never used in development.
- `SEED_ADMIN_*` is for bootstrapping only. Change the admin password after the first login in any shared environment.

## Open security items

See **STATUS.md → P0/P1**:
- VPS hardening;
- a JWT key-rotation procedure;
- enabling ClamAV;
- off-site encrypted backups;
- monitoring and alerting on auth failures;
- automating deletion requests.

## Preview on the domain (2026-12-02)
The test-data preview is now reachable at `https://canadacastingstudio.com` with a Let's Encrypt certificate, so passwords no longer travel unencrypted. It is still not production: `COOKIE_SECURE=false`, `DATA_RESIDENCY_CHECK=off`, mock payments, a test mailbox and media stored on the server outside Canada. No real personal data should be entered. The admin password was shared in a chat during setup and should be changed from the admin account settings. See [11-deployment.md](11-deployment.md#preview-on-the-real-domain-https).

## Site passcode (2026-12-03, removed 2026-12-31)
**Removed on 2026-12-31:** the site is open to everyone; the gateway no longer has a passcode check, `/site/*` routes or the `ccs_site` cookie (D-38). Account sign-in and the gateway's authorisation rules are unchanged. What it was: optional `SITE_PASSCODE`, enforced by the gateway: an httpOnly `ccs_site` cookie holding an HMAC of the passcode. Changing the passcode locks every browser again. Guessing is limited to 5 attempts per minute per IP and 30 wrong guesses per minute overall. It only keeps casual visitors out: a short numeric code is weak, the static web files are still downloadable, and it does not replace account sign-in.
