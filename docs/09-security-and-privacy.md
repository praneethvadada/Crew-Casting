# Security & Privacy

## Authentication

| Control | Implementation |
|---|---|
| Password hashing | argon2id (`@node-rs/argon2`, memory 19 MiB, t=2, p=1; OWASP baseline) |
| Password policy | ≥ 10 characters, at least one letter and one number |
| Login protection | Account locks for 15 minutes after 5 failed attempts. The gateway allows 10 logins per minute per IP. Unknown emails are hashed anyway, so response timing reveals nothing. Every failure is audited. |
| Access token | ES256 JWT, 15 minutes. Claims: `sub`, `role`, `email`, `name`, `ev` (email verified), `sid` (session family). **Held in memory only** in the browser. |
| Refresh token | 48 random bytes, stored as SHA-256. httpOnly cookie `ccs_rt`, `SameSite=Lax`, path `/api/v1/auth`, `Secure` in staging and production, 30 days. |
| Rotation and theft detection | Each refresh rotates the token. Presenting an already-rotated token revokes the whole family (`reuse_detected`, audited). |
| Signing keys | Only the auth-service holds the private key. The gateway verifies with the public key, which is also published at `/auth/.well-known/jwks.json` (a `kid` is derived from it). |
| Email verification | 6-digit code, hashed in Redis, 15 minutes, 60-second resend cooldown. A verified email is **required for checkout**. |
| Password reset | Opaque token, hashed in Redis, 30 minutes, single use. The response is the same whether or not the email exists. A reset revokes all sessions. |
| Staff accounts | Created only by admins. Only `super_admin` can create admins or change roles, and nobody can change their own role or status. |

## Authorisation

1. **Gateway (coarse):**
   - public allow-list;
   - JWT required for everything else;
   - `/admin/*` needs `admin` or `super_admin`, except that `casting` may use `hiring/admin/{talent,requirements,threads,applications}`;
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
- **Still to do:** a content-security policy for the web app itself (Nginx), set at deployment time.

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
  - Casting professionals only see talent with an active registration.
  - Of that talent, they see only `public` fields and approved `public` media.
  - Email, phone and `private` or `restricted` answers are never sent to them (`projectForViewer`, `/internal/profiles/batch?viewer=casting`, media `allowedFor`).
- **Data classification:** `public`, `private` and `restricted` apply both to form fields and to media (separate S3 prefixes). Images are stripped of EXIF/GPS on processing.
- **Individual rights:**
  - Talent file access, export, correction or deletion requests at `/studio/settings`. Each gets a 30-day due date.
  - Admins work the queue at `/admin/compliance`.
  - Self-service JSON export is available at `GET /accounts/me/data-export`.
  - *Gap:* deletion is not yet automated across services (see STATUS).
- **Legal text:** the seeded documents (v2026.1) are **drafts** that must be reviewed by Canadian privacy counsel before launch.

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
- a CSP for the web app;
- a JWT key-rotation procedure;
- enabling ClamAV;
- off-site encrypted backups;
- monitoring and alerting on auth failures;
- automating deletion requests.
