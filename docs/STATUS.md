# Project Status

**Last updated:** 2026-09-28

**Overall:** local, feature-complete v1. Not yet deployed.

## Snapshot

| Check | Result (2026-09-28) |
|---|---|
| End-to-end smoke test (`node infra/scripts/smoke.mjs`) | ✅ 56 / 56 checks pass |
| Typecheck (`npm run typecheck`, all workspaces) | ✅ clean |
| Gateway health (`GET :4000/health`) | ✅ all 5 services + Redis ok |
| Browser QA: public site, signup → verify → onboarding → Master Profile, main admin pages | ✅ desktop; landing also on mobile |
| Browser QA: remaining studio pages (payment, activation, messages) and admin on mobile | ⏳ not yet |
| Production deployment | ❌ not started |
| Version control (git) | ❌ repo not initialised |

## What's built

**Backend:** six Fastify services with one database per service.
- **API gateway:** JWT checks, role rules and rate limits.
- **Auth:** signup with versioned consent, login lockout, rotating refresh tokens, email OTP, password reset, staff accounts.
- **Account:** Master Profile, legal documents, consents, notifications, email, privacy requests.
- **Hiring:**
  - Visual form builder with versions and conditional logic.
  - Casting roles with pricing and validity.
  - The registration lifecycle.
  - Casting calls with matching and applications.
  - Messaging, settings and stats.
- **Payment:**
  - Provider abstraction with mock and Stripe providers.
  - Webhooks, idempotency, a reconcile job, receipts and refunds.
- **Media:**
  - Presigned direct-to-S3 upload and content sniffing.
  - Image variants and HLS video.
  - Classification-based access and moderation.

Across the backend there is a hash-chained audit log per service, events over BullMQ, and background jobs (registration expiry sweep, payment reconcile, media processing).

**Web:** React 19 + Vite.
- **Public site:** landing, casting roles, role detail, legal pages, auth.
- **Talent studio:** the enforced order is account → Master Profile → register as → requirements → role form + media → review → payment → active. Also included: casting profile, casting calls, messages, payments/receipts, notifications, settings, media library.
- **Admin panel:** dashboard, users, casting roles, form builder, registrations and verification, payments and refunds, casting calls, talent search, messages, media review, privacy & legal, audit log, settings.

The design system is light and editorial: warm ivory with the logo's gold. The official logo artwork is used unmodified.

## Pending work

### P0 — required before going live

- [ ] **Production deployment files.** Write these:
  - per-service `Dockerfile`s (multi-stage, Node 22 alpine; `ffmpeg` in the media image);
  - production `docker-compose.yml`;
  - Nginx reverse proxy (TLS via Cloudflare), with the web app built and served as static files;
  - separate media API and media worker containers (`MEDIA_ROLE`).

  See [11-deployment.md](11-deployment.md).
- [ ] **VPS hardening:** firewall (only 80/443 public), SSH keys only, automatic security updates, non-root containers.
- [ ] **Staging and production environments:** separate `.env` / secrets per environment, never committed; separate S3 buckets and databases.
- [ ] **Backups:** nightly `pg_dump` of all 5 databases to storage off the VPS (e.g. S3 with a lifecycle policy), plus a tested restore procedure. Also snapshot Redis AOF.
- [ ] **Monitoring and alerting:**
  - uptime of `/health`;
  - error rate, CPU, memory and disk;
  - queue depth;
  - failed payments and failed media jobs;
  - centralised logs.
- [ ] **Production S3:** private bucket in `ca-central-1`, SSE encryption (`S3_SSE`), CORS for the web origin, and an IAM user limited to that bucket.
- [ ] **Real payments:** Stripe keys and a registered webhook (`/api/v1/payments/webhooks/stripe`), then an end-to-end test in Stripe test mode. The mock provider refuses to start in production.
- [ ] **Real email:** an SMTP provider, plus SPF, DKIM and DMARC records for the sending domain.
- [ ] **Git:** initialise the repository and make the first commit (`.gitignore` already excludes `.env`).

### P1 — needed soon after, or in parallel

- [ ] **Legal review:** Canadian privacy counsel reviews the Terms, Privacy Policy and Casting Visibility Consent. These are drafts: seeded as v2026.1 and published so signup works.
- [ ] **Photography:** replace the Unsplash placeholders with commissioned photography. Role covers and casting-call images are already uploadable in admin; landing and page imagery lives in `apps/web/src/lib/photos.ts`.
- [ ] **Emails:** restyle the transactional email template to the light brand. `services/account-service/src/mailer.ts` still uses the first, dark design.
- [ ] **Malware scanning:** turn it on in production by adding a ClamAV container and setting `MALWARE_SCANNER=clamav`.
- [ ] **Mobile QA:** the talent studio (dashboard, registration, payment, activation, messages) and the admin panel.
- [ ] **Accessibility:** a WCAG 2.1 AA pass (keyboard, focus, contrast, form labels, screen reader).
- [ ] **Security hardening:**
  - a content-security policy for the web app;
  - secure cookies (already on when `APP_ENV` is staging or production);
  - a JWT key-rotation procedure.
- [ ] **Automated tests:** unit tests for the form engine, pricing and the lifecycle transitions. Run the typecheck and smoke test in CI.
- [ ] **Dev data cleanup:** remove the smoke-test leftovers from the local database (the "Horse Rider Registration …" forms and their draft versions, and archived test roles).

### P2 — later / nice to have

- [ ] **Moneris:** the adapter is a stub. Build it only if the business chooses Moneris over Stripe.
- [ ] **Privacy requests:**
  - automate deletion requests across all services (currently they are tracked and done manually);
  - extend the self-service data export beyond account-service data.
- [ ] **SMS / push notifications.** A preference flag exists; there is no channel yet.
- [ ] **Form builder:**
  - drag-and-drop reordering (currently up/down buttons);
  - a UI to move a field to another section (the backend supports it);
  - a real rich-text editor (`rich_text` renders as a textarea).
- [ ] **Production portal:** a dedicated portal for productions. Casting professionals currently use a restricted part of the admin panel.
- [ ] **Talent search:** a proper search index (Postgres full-text or OpenSearch) once talent counts reach tens of thousands. Filtering is currently done in memory after a batch profile fetch.
- [ ] **Local video:** install `ffmpeg` for real HLS in development (without it, videos play progressively).

## Open decisions (need the business's input)

| Decision | Options / notes |
|---|---|
| Payment provider | Stripe (built) or Moneris (adapter stub) |
| Header logo lockup | Currently the mark and wordmark side by side, cut from the official logo. Confirm, or supply an official horizontal version. |
| Refund policy | Full or partial; the time window. Admin can already issue both. |
| Data retention periods | For expired registrations, deleted accounts and media |
| Manual verification | Which roles require it. Currently only Stunt Performer. |
| Real prices and validity | Seeded as examples (CAD, 13% HST). All are editable in admin. |

## Known limitations (by design for v1)

- Casting professionals are created by admins. There is no self-signup for productions.
- One registration per user per role. Re-registering after a cancellation restarts the same record.
- Registrations stuck in `payment_pending` revert to `form_completed` after 24 h.
- The service audit endpoints return the latest 200 entries; the auth endpoint is paginated.

## Recommended next step

Start P0 with the Docker, Compose and Nginx production setup, since everything else in deployment depends on it.
