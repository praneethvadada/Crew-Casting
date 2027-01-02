# Project Status

**Last updated:** 2027-01-02

**Overall:** feature-complete v1. The deployment setup and CI/CD are built and tested locally, including a shared-server mode for the owner's existing Hostinger VPS. Waiting on the server preparation, cloud accounts and GitHub secrets to go live.

## Snapshot

| Check | Result (2026-09-28) |
|---|---|
| End-to-end smoke test (`node infra/scripts/smoke.mjs`) | ✅ 77 / 77 checks pass on the dev stack (adds EXIF-stripping checks) (includes image rights, announcements, thread close, consent withdrawal). ✅ 81 / 81 on the preview stack (2026-09-29, fallback path without real video). |
| Smoke test after talent categories (2026-12-22) | ✅ 101 / 101 on a clean seeded install (6 new category checks) |
| Casting roles switch, off by default (2026-12-22) | ✅ typecheck clean; smoke **113 / 113** on a clean seeded install (12 new checks); 28 API checks; public site, studio and admin checked in the browser with the switch off, and member Home and admin Casting roles with it on |
| Member number from the join moment, and notes about each user (2026-12-22) | ✅ typecheck clean; smoke **123 / 123** on a clean seeded install (10 new checks, 1 changed); 41 API checks; Users list, notes drawer, user page and member Home checked in the browser at desktop, 603px, 375px and 320px (no horizontal scroll) |
| Site passcode removed (2026-12-31) | ✅ typecheck clean in every workspace; smoke **123 / 123** on a clean seeded install; the web app (`:5173`) and `GET /hiring/roles` answer 200 with no passcode, and `/site/status` no longer exists. Not deployed yet. |
| Email through the Hostinger mailbox (2027-01-02) | ✅ typecheck clean; smoke **123 / 123** on the dev stack (codes through Mailpit); SSL connection to `smtp.hostinger.com:465` from here works; domain DNS has Hostinger MX, SPF, DKIM and DMARC. Sending with the real mailbox was not tested (production credentials are not used in development). Not deployed yet. |
| OTP "not sent" notice (2027-01-02) | ✅ typecheck clean; smoke **124 / 124** (1 new check); API checked with Mailpit up (sent), stopped (sign-up `sent: false` with the reason, resend `503`, cooldown lifted) and restarted (resend works, then the 60 s cooldown); verify page checked in headless Chrome at 1280px and 375px with the mail server stopped and after "Try sending again" (no horizontal scroll). Not checked: a real recipient refusal and a wrong Hostinger password (messages mapped from the mail error codes). Not deployed yet. |
| Typecheck (`npm run typecheck`, all workspaces) | ✅ clean (2027-01-02) |
| Gateway health (`GET :4000/health`) | ✅ all 5 services + Redis ok |
| "Sky blue" theme, red logo, member Home and Portfolio (2026-12-21) | ✅ typecheck clean; member number, member roles and the Portfolio page checked on the local stack (desktop and phone width); 3 new smoke checks pass. The full smoke test stops at "master profile complete" on the owner's local database (extra required Master Profile fields), so the 92-check run was not repeated. Not deployed yet. |
| "Fresh green" theme (2026-12-09, replaced by Sky blue) | ✅ typecheck clean, end-to-end test 92/92 on fresh databases, pages checked in headless Chrome at desktop and phone width. Not deployed yet. |
| Monetization switch + site passcode (2026-12-03) | ✅ typecheck clean, smoke 92/92 on fresh databases. Not deployed yet. |
| Preview on the domain (2026-12-02) | ✅ `https://canadacastingstudio.com` and `www` return 200 over HTTPS (Let's Encrypt); login API answers with JSON. Still the test-data preview, not production. |
| Form builder "draft not live" notice (2026-09-29) | ✅ checked in the browser |
| Admin avatar initials centred (2026-09-29) | ✅ measured in the browser |
| Footer re-aligned (2026-09-29) | ✅ checked in the browser at 1440px and 375px |
| Browser QA after the "Fresh green" redesign (2026-12-09) | ✅ home, roles, sign-in and sign-up, legal, passcode screen, studio and admin pages (desktop), home, studio and admin on phone width, verification email. Not checked by eye: every admin sub-page, the payment pages with monetization on. |
| Browser QA: payment, activation, messages and admin screens on mobile | ⏳ not yet |
| Production deployment | 🟡 Dockerfile, compose, Nginx, backups, deploy script and CI/CD built; the production images passed 69/69 checks locally over HTTPS. Shared-server mode validated locally (compose profiles, `nginx -t` on both templates and on the host site file with nginx 1.24, loopback proxy test). Not live yet. |
| CI/CD | 🟡 GitHub Actions workflows written; they start running on the next push to GitHub |
| Version control (git) | ✅ repository initialised ("First commit"); `.env` not tracked |

## What's built

**Backend:** six Fastify services with one database per service.
- **API gateway:** JWT checks, role rules and rate limits.
- **Auth:** signup with versioned consent, login lockout, rotating refresh tokens, email OTP, password reset, staff accounts.
- **Account:** Master Profile, legal documents, consents, notifications, email, privacy requests.
- **Hiring:**
  - Visual form builder with versions and conditional logic.
  - Casting roles with pricing and validity.
  - The registration lifecycle.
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
- **Public site:** landing, casting roles and role detail (only while **Casting roles and registrations** is switched on; it is **off by default**), legal pages, auth.
- **Talent studio:** the enforced order is account → Master Profile (including the talent categories) → visible to casting. With **Casting roles and registrations** switched on (Admin → Settings, off by default) it continues register as → requirements → role form + media → review → payment → active. Also included: casting profile, messages, payments/receipts, notifications, settings, media library.
- **Admin panel:** dashboard, users (a **More** menu on every row with internal notes about the person), talent categories, form builder, **imagery & rights**, talent search, casting roles, registrations and verification, payments and refunds (these three only while the casting roles switch is on), messages, media review, privacy & legal, audit log, settings.
- **Roles and images:** each casting role has an admin-chosen icon. The website shows no photographs; the admin image library (rights records, expiry, licence documents) is kept for later use.

The design system is **"Sky blue"** (2026-12-21, from the client's app screens; it replaced "Fresh green"): white cards on a light grey page, one sky blue for actions and active states (dark navy text on it), rounded cards, outline icons and Inter type. The red "C" logo is used in its original colours. Home is the member profile page (picture, official and credit name, location, member number, roles) and Portfolio holds image, video and reel uploads. There is no dark theme and no website photography. The official logo artwork is used unmodified. Rules: [10-frontend.md](10-frontend.md).

## Pending work

### P0 — required before going live

- [x] **Production deployment files:** `Dockerfile`, `docker-compose.yml`, the Nginx template (TLS, CSP), and separate media API and worker containers. See [11-deployment.md](11-deployment.md).
- [x] **CI/CD:**
  - `ci.yml` runs typecheck, build and the full-stack smoke test on every push and pull request.
  - `deploy.yml` builds images to GHCR and deploys over SSH, with automatic rollback.
- [x] **Go-live tooling:** `gen-prod-env.mjs`, `infra/aws/setup-aws.sh` (Canadian S3, backups, least-privilege keys, SES), and a secrets-driven deploy workflow (`PRODUCTION_ENV`, `CF_ORIGIN_CERT`/`KEY`, a "Seed initial data" option, public health check). The guide is [12-go-live-setup.md](12-go-live-setup.md).
- [x] **Shared-server mode** for the existing Hostinger VPS, which runs other sites (D-27):
  - `COMPOSE_PROFILES=shared`, with our site only on `127.0.0.1:18080`;
  - a host Nginx site file;
  - resource caps, a pinned subnet and label-filtered image pruning;
  - `shared-server-setup.sh`, which changes nothing else on the server.
- [ ] **Go-live setup (Hostinger VPS, shared mode):**
  1. ✅ Read-only checks (2026-09-28/29): port 18080 free, subnet `172.30.50.0/24` free, nginx 1.24, 11 GB RAM free. ✅ `shared-server-setup.sh` run (2026-09-29): the `deploy` user, key login and `/opt/ccs` work, and the existing `qa-*` containers were unaffected (still up 5 weeks).
  2. GitHub secrets, then `DEPLOY_ENABLED=true`.
  3. First deploy with seed.
  4. Add the host Nginx site (`nginx -t`, then a graceful reload).

  Steps are in [12-go-live-setup.md](12-go-live-setup.md#1a-shared-server-hostinger-vps). **Never run `server-setup.sh` on this server.**
- [x] **Preview on the server (test data only):** `infra/preview/preview.sh`. It gives `http://<server-ip>:18090` over plain HTTP, with mock payments and local test storage and mailbox (D-29). Verified locally: 81/81 smoke checks. Change its admin with `preview.sh admin <email>` (the old admin is deactivated). **Remove it once production is live.**
- [x] **Preview on the real domain over HTTPS (2026-12-02):** `canadacastingstudio.com` and `www` (GoDaddy DNS → VPS), host Nginx site `zz-ccs.conf` → `127.0.0.1:18090`, Let's Encrypt certificate (auto-renewing, expires 2027-03-02). The preview is still test data with mock payments and test email, so **keep real customers off it**. The admin is now `aneilcontractor@gmail.com`. See [11-deployment.md](11-deployment.md#preview-on-the-real-domain-https). The production plan (Cloudflare origin certificate, port 18080) is unchanged and still to do.
- [x] **Monetization switch (off by default) and site passcode (2026-12-03).** The passcode was removed on 2026-12-31 (D-38).
- [ ] **Deploy to the preview** (monetization switch, the "Sky blue" theme, the new logo and the member Home page): commit, push, `git pull` on the server, run `preview.sh up`. The hiring service applies migrations 004 (role icons) and 005 (archives the stock photos) when it starts.
- [ ] **Live site: codes show as sent but do not arrive (2027-01-02):** check `SMTP_HOST` in the running account container (see 11-deployment.md, "Sent on the page but nothing arrived"); most likely still `mailpit`.
- [ ] **Switch email to the Hostinger mailbox (2027-01-02):** after deploying, put the `SMTP_*` and `MAIL_FROM` values from [11-deployment.md](11-deployment.md#sending-email-through-hostinger-2027-01-02) in `.env.preview` (and later `/opt/ccs/.env`), recreate the stack, check the account logs for `mail server ready`, then sign up with a real address and confirm the code arrives (and not in spam).
- [ ] **Deploy the site passcode removal (2026-12-31):** same server steps. After it, the site is open to everyone; any `SITE_PASSCODE` line left in `.env.preview` or `/opt/ccs/.env` is ignored and can be deleted. The preview still has test data and mock payments, and is now public.
- [ ] **Deploy the casting roles switch (2026-12-22):** same server steps as above. After the deploy the roles are **hidden** (an absent setting counts as off); hiring migrations 006 and 007 and account migration 003 apply when the services start. Turn roles back on in Admin → Settings → Casting roles and registrations if ever needed.
- [ ] **Deploy member numbers and user notes (2026-12-22):** same server steps. Auth migration 003 and account migration 004 apply when the services start. Existing members' numbers change from 1, 2, 3 to join-moment numbers (derived from each profile's creation time); nothing else stored the old numbers.
- [ ] **Eye check** of admin role editor, user detail, registration detail and settings with monetization off and on; legal documents still describe fees (with counsel).
- [ ] **Move from the preview to production:** switch the domain from `zz-ccs.conf` → `:18090` to the production site file (`host-site.conf.template` → `:18080`, with the Cloudflare origin certificate or an equivalent), after the AWS, Stripe and email items below are done. Then run `preview.sh destroy`.
- [ ] **Privacy Policy storage location:** the database is on the Hostinger VPS, outside Canada (D-28). Update the storage-location and cross-border wording in the legal documents before launch, with counsel.
- [ ] **Server security (owner's decision; we do not change it):** on the shared server, MySQL is published on `0.0.0.0:3307` and `3309`; the Java apps on 8080–8083, `qa-backend` on 5100 and `qa-frontend` on 8090 are public. Consider limiting them to `127.0.0.1` or to trusted IPs. Our stack publishes only `127.0.0.1:18080`.
- [ ] **VPS hardening (dedicated servers only):** scripted in `server-setup.sh` (ufw 22/80/443, key-only SSH, fail2ban, unattended upgrades; containers already non-root). It is not used on the shared Hostinger server.
- [ ] **Staging and production environments:** separate `.env` / secrets per environment, never committed; separate S3 buckets and databases.
- [x] **Backups:** the `backup` container runs a nightly `pg_dump` of all 5 DBs to a separate S3 bucket, and `restore.sh` restores a set. Both were tested locally.
- [ ] **Backups (on the real server):** create the backups bucket, its lifecycle rule and IAM user; test a restore after go-live, then monthly. Redis AOF snapshots are still to do.
- [ ] **Monitoring and alerting:** container healthchecks, restart policies and log rotation are done. Still needed:
  - an external uptime check on `/healthz`;
  - error rate, CPU, memory and disk;
  - queue depth;
  - failed payments and failed media jobs;
  - centralised logs.
- [x] **Canadian data residency enforced in code:** outside development, media and backups can only be stored in AWS S3 in Canada (`ca-central-1`/`ca-west-1`, verified with AWS at startup and before each backup), and encryption at rest is required.
- [ ] **Production S3:** private bucket in `ca-central-1`, SSE encryption (`S3_SSE`), CORS for the web origin, and an IAM user limited to that bucket.
- [x] **Payment gateway decided: Stripe** (only gateway; Moneris stub removed; production refuses mock and test keys; webhook verification unit-tested in CI).
- [ ] **Real payments:** Stripe keys and a registered webhook (`/api/v1/payments/webhooks/stripe`), then an end-to-end test in Stripe test mode. The mock provider refuses to start in production.
- [ ] **Real email:** an SMTP provider, plus SPF, DKIM and DMARC records for the sending domain.
- [x] **Git:** repository initialised and first commit made; `.env` is not tracked.

### P1 — needed soon after, or in parallel

- [ ] **Member pages: decisions and the rest of the sketch (2026-12-21).** Built: new logo, top bar with tabs, M menu, Home profile page, Portfolio uploads. Placeholders only: Events, Post, Note (the member's own notes; the administrators' notes about a member exist since 2026-12-22, see D-37), Group, My Credits, My Jobs, Auditions, My Network and the auditions/jobs search. **Writings (quotes, poems, articles) are not built and not planned**; the client asked for them, so the owner must decide first. The jobs search and any member network need decisions on D-23 (talent do not apply) and on privacy (only casting teams see a member today). Also still to do: let a member change the profile picture straight from Home (today the button opens the Master Profile), and decide what "Credit name" should be if it must differ from the stage name.

- [ ] **Legal texts still describe role registrations** (Terms, Privacy Policy, Casting Visibility Consent v2026.2). While casting roles are hidden, counsel should revise them and a new version be published from Admin → Privacy & legal.
- [ ] **Notes about users are personal data (counsel):** they are admin-only, can be deleted, are removed with the account and never appear in the audit log text, but they are not in a member's self-service export. Confirm with counsel how access requests should cover them, and mention internal notes in the Privacy Policy (D-37).
- [ ] **Decide the member "Roles" row on Home** (Actor, Crew, your own role): it is a separate feature and was left visible when the casting roles were hidden.
- [ ] **Legal review:** the Terms, Privacy Policy and Casting Visibility Consent were rewritten for a Canadian company (v2026.2: PIPEDA, Québec Law 25, CASL, provincial consumer protection, CAD/GST-HST, Stripe, Canadian data storage). Counsel must still review them and fill in the bracketed items: province of incorporation, registered address, Privacy Officer, refund policy, email provider, a French version for Québec, and whether provincial talent-agency rules restrict fees.
- [x] **Photography:** no longer needed. The "Fresh green" theme shows no website photographs, and the stock placeholders were archived (migration 005).
- [x] **Emails:** the transactional email layout uses the "Fresh green" palette (2026-12-09).
- [ ] **Malware scanning:** turn it on in production by adding a ClamAV container and setting `MALWARE_SCANNER=clamav`.
- [x] **`preview.sh up` left the web container pointing at old backends** (HTML 502 on `/api`). Fixed 2026-12-03: `up` now force-recreates `web`. ⏳ Confirm on the server at the next `up`.
- [ ] **Preview `JWT_ISSUER`** still holds `http://200.141.2.165:18090` (harmless; change it only together with a full sign-out).
- [ ] **Mobile QA:** the talent studio (dashboard, registration, payment, activation, messages) and the admin panel.
- [ ] **Accessibility:** a WCAG 2.1 AA pass (keyboard, focus, contrast, form labels, screen reader).
- [ ] **Security hardening:**
  - ~~a content-security policy for the web app~~ (done in the Nginx template);
  - secure cookies (already on when `APP_ENV` is staging or production);
  - a JWT key-rotation procedure.
- [ ] **Automated tests:** unit tests for the form engine, pricing and the lifecycle transitions. (Typecheck and the smoke test now run in CI.)
- [ ] **Dev data cleanup:** remove the smoke-test leftovers from the local database (the "Horse Rider Registration …" forms and their draft versions, and archived test roles).

### P2 — later / nice to have

- [ ] **Privacy requests:**
  - automate deletion requests across all services (currently they are tracked and done manually);
  - extend the self-service data export beyond account-service data.
- [ ] **Users list:** show and search by member number (admins cannot search by it today); search inside notes.
- [ ] **SMS / push notifications.** A preference flag exists; there is no channel yet.
- [x] **Form builder:**
  - drag-and-drop for fields, sections and steps (the up/down buttons remain for keyboard users);
  - a "Section" control to move a field to another section or step;
  - a real rich-text editor (bold, italic, lists, links) with safe storage.
- [x] **Panel gaps closed:**
  - an admin **Notifications** page: announcements to all talent, a role's active talent or selected people, with history;
  - staff can **close conversations**;
  - talent can **withdraw consents**, and withdrawing Casting Visibility hides them from casting;
  - **CSV export** on Users, Registrations and Payments.
- [ ] **Drag-and-drop on touch screens:** native HTML5 drag doesn't work on phones or tablets. The up/down buttons cover it there.
- [ ] **Production portal:** a dedicated portal for productions. Casting professionals currently use a restricted part of the admin panel.
- [ ] **Talent search:** a proper search index (Postgres full-text or OpenSearch) once talent counts reach tens of thousands. With casting roles off (the default) the filtering is done in SQL by the account service (`/internal/profiles/search`); with roles on it is done in memory after a batch profile fetch.
- [ ] **Local video:** install `ffmpeg` for real HLS in development. The production images include it.
- [ ] **Image size:** the service images share one production `node_modules` (~600 MB for media with ffmpeg). Trim it per service if disk or pull time becomes a problem.

## Open decisions (need the business's input)

| Decision | Options / notes |
|---|---|
| Member notes | The client's sketch has a **Note** entry in the member menu (a placeholder). The notes built on 2026-12-22 are the administrators' notes about a member. Decide whether members also get notes of their own (text only, same editor), and who may read them: only the member, casting teams, or other members (D-37). |
| Writings, network and jobs search | Writings (quotes, poems, articles) were requested but never specified. The auditions/jobs search conflicts with D-23. A member network changes the privacy promise. All are placeholders until decided (D-34). |
| Header logo lockup | Currently the mark and wordmark side by side, cut from the official logo. Confirm, or supply an official horizontal version. |
| Refund policy | Full or partial; the time window. Admin can already issue both. |
| Hosting location | **Decided 2026-09-28:** the owner's existing Hostinger VPS, in shared mode (D-27, D-28). Hostinger has no Canadian data centre, so the database is outside Canada; media and backups stay in AWS Montréal. Still to confirm: the Privacy Policy wording naming the VPS country (with counsel). A later move to a Canadian VPS needs no code changes. |
| Domain cut-over | **Partly done 2026-12-02:** `canadacastingstudio.com` and `www` now point at the VPS (A record + CNAME in GoDaddy DNS, which stays the DNS host; the previous GoDaddy Website Builder site is replaced) and serve the **preview**. Still open: whether and when to launch production on it. DNS was not moved to Cloudflare. Check MX/TXT records before ever moving nameservers. Decide whether to launch on the main domain or a subdomain first. Before moving the nameservers to Cloudflare, check that every existing DNS record (especially **MX/TXT for email**) is copied, so email keeps working. |
| Member number format | Built as year, month, day, **minute**, second, millisecond in UTC (D-37), with no hour. Confirm, or ask for the hour or a Canadian time zone. |
| Data retention details | The Privacy Policy defaults are 30 days after a deletion request, six years for tax records and 30-day backups. Confirm them. |
| Manual verification | Which roles require it. Currently only Stunt Performer. |
| Real prices and validity | Seeded as examples (CAD, 13% HST). All are editable in admin. |

## Known limitations (by design for v1)

- Casting professionals are created by admins. There is no self-signup for productions.
- One registration per user per role. Re-registering after a cancellation restarts the same record.
- Registrations stuck in `payment_pending` revert to `form_completed` after 24 h.
- The service audit endpoints return the latest 200 entries; the auth endpoint is paginated.

## Recommended next step

Prepare the Hostinger VPS in shared mode, starting with the read-only checks in [12-go-live-setup.md §1A](12-go-live-setup.md#1a-shared-server-hostinger-vps). Then set up the cloud accounts (Cloudflare, AWS, Stripe) and the GitHub secrets, and set `DEPLOY_ENABLED=true` last. After that, every push to `main` deploys itself.
