# Decision Log

Significant technical and design decisions. Each one has what we chose, why, and the consequences.
Add new decisions at the bottom with the next number; never delete one. If a decision is reversed, mark it "Superseded by D-xx".

---

### D-01: TypeScript + Node.js monorepo (npm workspaces)
- **Chosen by the business owner.** One repository holds `packages/shared`, `services/*` and `apps/web`.
- `@ccs/shared` exports a `development` condition that points at TypeScript source, so services (via `tsx --conditions=development`) and Vite consume it without a build step. Production builds use `dist/`.

### D-02: Microservices with a database per service, behind a single gateway
- Services: gateway, auth, account, hiring, payment, media.
- Each service owns its database (`ccs_auth`, `ccs_account`, `ccs_hiring`, `ccs_payment`, `ccs_media`), and no service reads another's tables.
- Cross-service reads go through `/internal/*` HTTP endpoints, which require `x-internal-key`. Side effects go through events.
- **Why:** the backend architecture brief. Each service can later move to EC2 or Kubernetes on its own.

### D-03: The gateway does authentication; services trust gateway headers
- The gateway verifies the ES256 access token.
- It strips any client-supplied `x-user-*` / `x-internal-key` headers and injects the verified identity.
- Services reject any request that lacks the internal key.
- `/internal/*` is never reachable from outside (it returns 404 at the gateway).

### D-04: Access token in memory + rotating opaque refresh token in an httpOnly cookie
- Access tokens last 15 minutes, are signed ES256 and are held only in JS memory.
- The refresh token is 48 random bytes, stored as a SHA-256 hash and rotated on every use.
- Reuse of a rotated token revokes the whole token family, which detects theft.
- The cookie `ccs_rt` is scoped to `/api/v1/auth`, `SameSite=Lax`, and `Secure` in staging and production.

### D-05: Events over BullMQ (Redis), one inbox queue per consuming service
- `EventBus.publish` fans out to the queues listed in `SUBSCRIPTIONS` (`packages/shared/src/events.ts`).
- Delivery is at-least-once with exponential backoff, so handlers are idempotent (`processed_events` table).
- The transport can later move to SQS/SNS, EventBridge or Kafka without changing handlers.

### D-06: Dynamic forms stored normalised while drafting, frozen as JSON snapshots on publish
- Admins edit only the single draft version of a form.
- Publishing lints the draft, then stores an immutable `snapshot` JSONB. The previously published version is archived.
- Registrations pin `form_version_id`, so later edits never corrupt existing submissions. Drafts follow the latest published version.
- No table is ever created per role. See [06-form-engine.md](06-form-engine.md).

### D-07: The form engine is shared code
- Validation, condition evaluation and completion are the same code on the server (authoritative) and in the browser (instant feedback).

### D-08: Payment outcome is trusted only from the provider, server-side
- `settle()` in payment-service is the only path that marks a payment succeeded.
- Webhooks, redirects, the reconcile job and admin "reconcile" all call it.
- It re-fetches the provider's state and checks amount and currency before settling.
- The hiring service reacts only to the `PaymentSucceeded` event.

### D-09: Direct-to-S3 uploads with presigned PUT
- The browser uploads straight to S3; the API never proxies file bytes.
- The presigned URL signs `content-type` and `content-length`.
- After upload, the service HEADs the object, content-sniffs it (magic bytes), optionally malware-scans it, then processes it.
- S3 SDK clients use `requestChecksumCalculation: 'WHEN_REQUIRED'`, because default flexible checksums break presigned browser uploads.

### D-10: SeaweedFS instead of MinIO for local S3
- MinIO images are no longer available on Docker Hub or quay.
- SeaweedFS provides an S3-compatible API on host port 9000.
- Production uses real AWS S3; only the `S3_*` env vars change.

### D-11: Hash-chained, append-only audit log in every service
- Each row stores the SHA-256 of its content plus the previous row's hash, over canonical JSON (sorted keys).
- A trigger blocks UPDATE and DELETE.
- `verifyAuditChain()` detects any tampering.

### D-12: Light editorial design; the dark design was rejected — *Superseded by D-16*
- **Business feedback:** the first dark UI "looked AI-generated", and its text was too small.
- **The rule now:**
  - warm ivory base with the logo's gold; dark only in controlled bands (e.g. the footer);
  - body text ≥ 17px, labels ≥ 14px;
  - sentence case; no pills, glassmorphism or decorative gradients;
  - photography-led.
- See [10-frontend.md](10-frontend.md).

### D-13: Master Profile must be complete before any role registration
- **Business requirement:** it is enforced server-side (`422 profile_incomplete`) and in the UI (profile gate, locked navigation).
- The check runs both when a registration is started and again at checkout.

### D-14: The official logo is never redesigned
- The source file is `infra/brand/ccs-logo-source.png`.
- `infra/scripts/brand-assets.cjs` derives every variant by trim, crop and resize only.
- The header lockup (mark and wordmark side by side) is still awaiting business confirmation.

### D-15: Money as integer cents; tax in basis points; discount before tax
- The `quote()` function in `@ccs/shared` (mirrored on the client) is the single pricing formula.
- The price and validity paid are snapshotted onto the registration at checkout.

### D-16: "Pearl Cinema" design system (third brief) — superseded by D-33
- **Supersedes D-12.** Pearl White `#FCFBF7` backgrounds, Warm Ivory `#F6F0E5` alternate surfaces, Champagne Gold `#C89B3C` / Soft Gold `#D6B66A` as restrained accents, Muted Burgundy `#7A3540` only for emphasis and selected states, Warm Taupe `#81796D` for neutral lines.
- **Fonts:** DM Serif Display for headings, Manrope for everything else. DM Serif has one weight, so `font-synthesis-weight: none` prevents faux bold.
- **No dark theme at all:** the footer, lightbox, toasts and admin are all light. Near-black `--ink` is used for text only.
- **Few photographs:** the homepage has at most three; lists and cards carry no images. Layout, rules and type do the work.
- **Accessibility tweaks to the brief's colours:**
  - small gold text uses a darker `--gold-deep #8C6A22`, because `#C89B3C` on pearl is below AA;
  - muted text uses `--ink-3 #6B6358` instead of taupe for the same reason.

### D-17: Rights-tracked image library; placeholders never reach production
- Every public or brand photograph is a `brand_images` record holding owner, licence source and type, creator, restrictions, expiry, credit and a licence document.
- Real images must be uploaded to our storage. External URLs are only allowed for records flagged `is_placeholder`.
- The server decides what may be shown:
  - archived images are never served;
  - expired licences are never served;
  - placeholders are never served when `APP_ENV=production`.
- In those cases the web app shows typographic fallbacks.
- **Why:** the brief forbids unlicensed images in production and requires the client to keep rights documentation.

### D-18: `cover_image_url` stores the resolved, servable URL
- `roles` and `casting_requirements` keep `cover_image_id` (the library reference) and `cover_image_url` (the URL that may be served right now, or NULL).
- `syncImageUrls()` recomputes it at startup, after image or assignment changes, and in the 15-minute lifecycle sweep.
- **Why:** every existing read path (registrations, casting profiles, opportunities) keeps working without joins, while licence expiry still takes effect automatically.

### D-19: One Dockerfile, GHCR images tagged by git SHA, SSH deploy with auto-rollback
- A single multi-stage `Dockerfile` builds every backend service (`SERVICE` build arg) and the Nginx web image, so dependencies and the build stay identical across services.
- CI pushes to GitHub Container Registry with the tag = git SHA. The VPS pulls exactly that SHA, so every deploy is traceable and any earlier version can be redeployed.
- `deploy.sh` owns the release on the server: pull, `up -d`, a health gate on `/healthz`, and automatic rollback to the previous SHA.
- **Why:** it is the simplest reliable path on a single Hostinger VPS (no Kubernetes). The same images later run on EC2 or Kubernetes unchanged.

### D-20: Least-privilege configuration per container
- The production compose lists each service's environment explicitly; there is no shared `env_file`. Only auth receives the JWT private key, only payment the Stripe keys, and only media the S3 keys.
- Only Nginx publishes ports. Postgres and Redis are reachable only on the internal network.
- Containers run as non-root with `no-new-privileges` and all capabilities dropped.

### D-21: Rich text is stored as an escaped markdown subset, not HTML
- The editor is WYSIWYG, but it serialises to `**bold**`, `*italic*`, lists and `[links](https://…)`. The renderer escapes all input before adding its few tags.
- **Why:** talent-entered text is shown to admins and casting staff. Storing HTML would require a server-side sanitiser (heavy, and easy to get wrong). The escape-first design is safe by construction and keeps answers readable in exports.

### D-22: Casting visibility follows the Casting Visibility Consent
- The account service reports `castingVisible` per profile, and the hiring service filters casting-professional views on it. Admins keep full visibility, with a marker.
- **Why:** PIPEDA-minded consent must have a real effect. Withdrawing consent should stop disclosure to third parties (productions) without deleting the account.

### D-23: No casting calls — productions browse profiles, the studio makes contact
- **Business decision (2026-09-28):** Canada Casting Studio does not publish production requirements or accept applications. Directors and producers (`casting` accounts) browse the profiles of talent with active registrations. When they are interested, the studio contacts the talent through Messages.
- **Removed:**
  - the public "productions casting now" list;
  - the talent "Casting Calls" section and applications;
  - the admin casting-call editor and matching;
  - the `CastingRequirementCreated` event and the casting-call seed data.
- The tables were dropped by migration `003_remove_casting_calls.sql`. The platform wasn't live, so only test data was lost.
- The talent email preference `email_opportunities` now controls studio announcements.
- D-18 now applies to `roles` only.

### D-24: Stripe is the payment gateway
- **Owner decision (2026-09-28).** The Moneris stub was removed. `mock` stays for development and tests only.
- **Production refuses** the mock provider and Stripe test keys.
- Stripe Checkout is hosted (PCI SAQ-A), so card data never reaches our servers.

### D-25: Personal data and media are stored in Canada, enforced in code
- **Owner requirement:** strict data handling, with media stored on Canadian servers only.
- **Media and backups:** outside development they may only be stored in AWS S3 `ca-central-1`/`ca-west-1`. The media service refuses to start otherwise, verifies the bucket's real region at startup, and requires SSE. `backup.sh` verifies the backup bucket's region before every upload.
- **Data minimisation:** EXIF/GPS is stripped from stored originals, and an hourly retention job removes abandoned, rejected and failed uploads.
- **Consequence:** the application server, which holds PostgreSQL, must also be in Canada. Hostinger VPS offers no Canadian location (checked on Hostinger's server-locations page on 2026-09-28), so production hosting must move to a Canadian VPS or AWS `ca-central-1`.

### D-26: Legal documents are Canadian (v2026.2)
- Terms, Privacy Policy and Casting Visibility Consent are written for a Canadian corporation: PIPEDA, Law 25, CASL, provincial consumer protection, CAD with GST/HST, Canadian data storage and cross-border disclosure (Stripe, email, Cloudflare).
- The text is kept in `legal-documents.ts` and is subject to counsel review.

### D-27: Shared-server mode for the existing Hostinger VPS
- **Context:** the owner's VPS already runs other sites, Docker containers, MySQL and its own Nginx on 80/443, and asked that nothing on it be stopped, even briefly.
- **Decision:** a second edge mode, chosen by Compose profile (`COMPOSE_PROFILES=shared|standalone`, required; `deploy.sh` refuses to guess).
  - In `shared` mode, the `web` container (the same `ccs-web` image, with the `templates-shared` Nginx config) listens only on `127.0.0.1:18080`.
  - The server's own Nginx gets one site file (`infra/nginx/host-site.conf.template`) that terminates TLS with the Cloudflare origin certificate and proxies to it. It is added after `nginx -t`, with a graceful reload.
- **Isolation:**
  - compose project `ccs`;
  - a pinned private subnet (`CCS_SUBNET`, default `172.30.50.0/24`);
  - CPU and memory caps on every container (about 5 GB of RAM in total);
  - an image label `com.canadacastingstudio.project=ccs`, so `deploy.sh` prunes only our images;
  - `shared-server-setup.sh`, which only creates the deploy user, key and `/opt/ccs`.
- **Rejected:** sharing ports 80/443 with a second Nginx (impossible without stopping the host one), and running `server-setup.sh` (it changes the firewall and SSH).

### D-28: Hosting on the owner's Hostinger VPS (database outside Canada)
- **Context:** D-25 concluded that the database server should also be in Canada. The owner chose to deploy on the existing Hostinger VPS anyway (2026-09-28). Hostinger has no Canadian location.
- **Decision:** deploy there in shared mode (D-27).
  - Media and backups stay enforced to AWS Canada in code (D-25 is unchanged for them).
  - PostgreSQL, with account and profile data, is stored in the VPS's country.
- **Consequence:** before launch, the Privacy Policy must state that location and the cross-border transfer, instead of "stored in Canada" (PIPEDA transparency; Law 25 privacy impact assessment for transfers outside Québec). Moving to a Canadian VPS later needs no code changes.

### D-29: Public HTTP preview on the VPS (test data only)
- **Context:** the owner wanted to see the platform on the server at `IP:port` before the domain, AWS and Stripe exist. On 2026-09-29 they explicitly accepted plain HTTP with test data only.
- **Decision:** a separate Compose project `ccs-preview` (`infra/preview`), in staging mode.
  - Two staging-only switches: `COOKIE_SECURE=false` and `DATA_RESIDENCY_CHECK=off`. Production refuses both.
  - Local SeaweedFS and Mailpit behind the same port; mock payments; no backups.
  - The same isolation rules as D-27: own project, subnet and caps, a port check, and label-filtered pruning.
- **Limits:** passwords travel unencrypted, media is stored on the server outside Canada, and anyone with the address can open it. Never use real people's data in it. Remove it (`preview.sh destroy`) once the real site is live.

### D-30: Put the preview on the real domain with Let's Encrypt (2026-12-02)
- **Context:** the owner's network blocked port 18090, and they wanted the domain (apex and `www`) over HTTPS before production exists. Their DNS is at GoDaddy, and certbot was already installed on the shared server for the other sites.
- **Decision:** keep GoDaddy as the DNS host (A + CNAME), and add one host Nginx site file (`zz-ccs.conf`) proxying to the preview on `127.0.0.1:18090`, with a Let's Encrypt certificate from `certbot --nginx`. Update `PUBLIC_WEB_URL`, `CORS_ORIGINS` and `S3_PUBLIC_ENDPOINT` in `.env.preview` to the domain.
- **Why not the documented production path:** that needs Cloudflare (nameservers moved from GoDaddy), a Cloudflare origin certificate and the production stack on port 18080, which in turn needs the AWS, Stripe and email accounts. None exist yet. Moving nameservers also risks existing email (MX/TXT) records.
- **Consequences:** the data is still test data and stored outside Canada (D-28, D-29), so real customers must not use it. When production goes live, replace this site file with the production one (D-27) and remove the preview. Let's Encrypt renewal depends on port 80 staying reachable for the domain.

### D-31: Monetization is a platform switch, off by default (2026-12-03)
- **Decision:** one admin setting hides all amounts and makes every registration free through the existing free-activation path. Role prices are retained. This keeps the rule that everything is admin-configurable.
- **Rejected:** hiding prices in the web app only, which would still charge at checkout.

### D-32: Site passcode enforced at the API gateway (2026-12-03)
- **Decision:** an optional environment passcode with a keyed-hash cookie, checked by the gateway, so skipping the web screen shows no data.
- **Rejected:** a check in the browser only (the code would be in the bundle and easy to skip), and Nginx basic auth (host configuration on a shared server).

### D-33: "Fresh green" theme replaces "Pearl Cinema"; no website photographs (2026-12-09)
- **Supersedes D-12 and D-16** (the visual design). The client chose a clean, app-style look: white pages, soft green washes, one green for actions, rounded cards, outline icons and soft badges. Inter replaces DM Serif Display and Manrope.
- **No photographs:** the website is built from type, cards and icons. Each role has an admin-chosen icon (`roles.icon`) instead of a cover photograph, which keeps roles admin-configurable.
- **Image library kept, placeholders retired:** the rights-tracked library and its API stay (D-17), but the stock placeholders were archived by migration, not deleted, and are no longer seeded. If photographs return, they come from the library with a rights record.
- **Consequences:** `CLAUDE.md` and `docs/10-frontend.md` now describe the new theme. Rules that banned cards, pills and badges no longer apply; "no dark theme", "no tiny text" and "no hard-coded image URLs" still do.
- **Rejected:** only recolouring the old layout (the client wanted new designs), and deleting the image library (it is still part of the rights record).

### D-34: "Sky blue" theme and member profile page; Writings not built (2026-12-21)
- **Supersedes D-33's colours** (the rest of D-33 still holds: no photographs, no dark theme, no tiny text, outline icons). The client's app screens use white, light grey and sky blue (55/25/15/5). The new red "C" logo is shown in its original colours on white.
- **Text on sky blue is navy**, never white (contrast); blue used as text is the deeper `#0b6a9e`.
- **Member profile page = Home** (picture, official name, credit name, location, member number, roles). **Credit name = the Master Profile's stage name** (no new field). **Member number** is a database sequence, assigned when the profile row is created; existing members were numbered by join date. **Roles on Home** (Actor, Crew, own role + description) are stored in `profiles.member_roles` and are separate from casting role registrations, which keep their own flow.
- **Not built, by decision:** Writings (quotes, poems, articles) were never part of the product and are only listed as "To be decided". Events, Post, Note, Group, My Credits, My Jobs, Auditions and My Network are shown as "Soon" placeholders so the client can see the intended layout.
- **Open:** the auditions and jobs search and "Find casting roles" language touch D-23 (talent do not apply; casting contacts them). The search is a preview that does nothing. A member network would also change the privacy promise (only casting teams see a member), so it needs its own decision.
- **Rejected:** keeping the green theme with a blue accent (the client sent blue screens), and building the social features before the privacy decision.


### D-35: Talent categories are admin-managed data with a single/multiple switch (2026-12-22)
- **Decision:** the categories members pick (Principals, Background, Kids, Stunts, Voice-Over, Special Skills, Models, Animal Wrangler, Infants) live in a `talent_categories` table, not in the form definition. The Master Profile asks for them through a new field type `talent_category`; the single/multiple rule is one global setting. Values are copied to `profiles.talent_categories` (GIN) so casting can filter by them.
- **Why:** the client needs category search to be reliable, and an admin must be able to rename, add, turn off and switch between single and multiple choice without editing a form. Keeping options out of the form means one list drives the picker, validation, search filter and labels.
- **Consequences:** disabling a category hides it from new choices but members who have it keep it; categories are never deleted. The question is required, so earlier members drop below 100% until they choose (change it to optional in the Form builder if the owner prefers). Talent search still lists only people with an active role registration.
- **Roles:** the existing publish/unpublish became an Enabled / Disabled switch; no new state was needed.

### D-36: Casting roles are hidden everywhere behind one switch, off by default (2026-12-22)
- **Decision:** the owner asked for casting roles, role registration forms, registrations, validity and payments to be invisible everywhere. They are not removed: one setting, `castingRolesEnabled` (Admin → Settings → "Casting roles and registrations"), **defaults to off**. An absent key counts as off, so a server that never set it hides roles after the deploy. Switching it on restores the whole role flow unchanged.
- **What members get while it is off:** sign up → Master Profile (including the talent categories of D-35) → visible to casting. **Talent are findable once the Master Profile is complete and the Casting Visibility Consent is in effect**; talent search filters by category, place, gender and age. With roles on, an active registration is also required (the previous rule). Withdrawing the consent hides a member from casting in both modes.
- **Why a switch and not deletion:** roles, forms, prices and registrations are configuration and data the owner may want again, and everything on this platform is meant to be admin-configurable. Hiding is reversible and keeps history, payments and the audit log intact. New role registrations are refused server-side while off (404), so hiding is not only cosmetic; existing registrations, payments and receipts keep working so nothing in flight is stranded.
- **Supersedes:** the line in D-35 that talent search lists only people with an active registration (true only while roles are on), and the "flow order" rule in `CLAUDE.md` (updated).
- **Consequences:** `useMonetization` is also off while roles are off (prices belong to roles). The shipped default casting-visibility notice no longer mentions registrations (migration 007 resets only the old default text). The legal documents (v2026.2) still describe role registrations and need counsel's review before roles stay hidden in production. The member "Roles" row on Home (Actor, Crew, own role) is a separate feature and was not changed.
- **Rejected:** deleting the roles and forms (irreversible, loses history); hiding roles one by one only (the owner wanted all role options gone); keeping the registration requirement for search (nobody could be found without roles).


### D-37: Member number is the join moment; internal notes about users (2026-12-22)
- **Member number:** replaces the sequence of D-34. The number is `yyyyMMdd` + minute `mm` + second `ss` + millisecond `SSS` of the moment the profile row is created, **in UTC**, kept as **TEXT** (15 digits, unique), for example `202612221800086`. The owner wrote the pattern as `yyyymmddmmssms` and described it as year, month, day, seconds, millisecond. It is read literally as year, month, day, **minute**, second, millisecond, so the **hour is not included** (easy to add later). It is generated inside the database (`next_member_number()` as the column default), not in application code, so every insert path gets one. A number that is already taken moves on by one millisecond, under an advisory lock, so two members in the same millisecond never share one. Existing members were renumbered from `created_at` by migration 004, and the sequence was dropped.
- **Why UTC and text:** the servers have no business time zone (the company is Canadian, the VPS runs in UTC), and a local time would change twice a year. The number is an identifier, not a quantity, so it is text; that also leaves room for a longer format (adding the hour makes 17 digits, more than a JavaScript number holds exactly).
- **Notes about a user:** written by administrators, stored in the auth service (`user_notes`, one row per note, `ON DELETE CASCADE` from the user) and shown only to administrators. Text only: a title and ordered blocks (heading, subheading, paragraph, bulleted list, numbered list) saved as JSON and validated by the server. Images, files and any other block type are refused, and the page shows the text as plain text, never as HTML. A "More" menu on every row of the Users list opens them in a drawer, and the user page has a Notes tab.
- **Why the auth service and blocks:** the user record lives there, deleting an account removes its notes, and staff names come from the same table. Blocks give titles and headings without allowing HTML, which keeps notes safe to display and easy to move into a richer editor later.
- **Privacy:** notes about a person are personal data. The audit log records who opened, created, edited or deleted a note, **never what it says**, because the log cannot be edited and a note must be erasable. Members cannot see their notes. Notes are not in the member's self-service export, so an access request needs an administrator (STATUS, P1).
- **Rejected:** a rich-text or HTML editor (HTML needs sanitising and invites images); markdown (awkward on a phone for non-technical staff); one note per user (the owner wants a title per note); storing notes in the account service (it would split one user's data over two services); keeping sequential numbers (the owner changed the rule); local time or including the hour (the owner's pattern has no hour).
- **Open:** whether members should also have notes of their own (the member menu keeps its "Note: Soon" placeholder) and who could read them.


### D-38: Site passcode removed, the website is open to everyone (2026-12-31)
- **Decision:** the owner asked to remove the lock page so everybody can use the site. The passcode feature of D-32 is removed from the code, not just left unset: the web passcode screen, the gateway check, the `/api/v1/site/status` and `/unlock` routes, the `ccs_site` cookie and the `SITE_PASSCODE` setting.
- **Why remove rather than leave the env empty:** an empty value already opened the site, but a value left in a server's env file would keep it locked after a deploy. Removing the code makes "open" certain and drops unused code.
- **Supersedes:** D-32.
- **Consequences:** the preview still holds test data with mock payments and a test mailbox, and it is now reachable by anyone on `canadacastingstudio.com`. Account sign-in and admin access rules are unchanged. Bringing a lock back would mean restoring the files from git history (commit before this change).


### D-39: All platform email goes through the Hostinger mailbox, sent as otp@canadacastingstudio.com (2027-01-02)
- **Decision:** the owner asked to send the sign-up codes for the whole platform from `otp@canadacastingstudio.com`, which is an **alias** of the Hostinger mailbox `admin@canadacastingstudio.com`. The platform logs in as `admin@` (`SMTP_USER`) and sends as `otp@` (`MAIL_FROM`). Every email the platform sends (verification codes, password resets, notifications) goes through it over SMTP: `smtp.hostinger.com`, port 465 with SSL. This replaces the planned Amazon SES in Montréal; the SES option in `setup-aws.sh` is kept but not used.
- **Why:** the domain's mail is already at Hostinger (MX, SPF, DKIM and DMARC were in place), so no new provider, DNS change or sandbox approval is needed. The code already spoke plain SMTP, so only settings changed.
- **Changes:** the sender defaults to `otp@canadacastingstudio.com` (the old default `no-reply@` is not an address of the mailbox, and Hostinger refuses senders that are neither the mailbox nor one of its aliases). The account service checks the SMTP login at start-up and logs the login and sender, and gives up on a silent server after 15 to 30 seconds so the event queue can retry (8 attempts).
- **Consequences:** Hostinger's mail servers may be outside Canada, so recipients' addresses and the codes and links in each email pass through them; this is covered by the Privacy Policy's "email provider" disclosure (09). Mailbox providers limit how many emails can be sent per hour or day; large announcement runs could hit Hostinger's limit. A busy, high-volume platform may later want a transactional email service. The `admin@` password is kept only in the server's env file and the `PRODUCTION_ENV` secret. It is the owner's main mailbox password, so anyone with server access can read it; a separate mailbox just for sending would limit that.
- **Rejected:** Amazon SES for now (needs a new account set-up, DNS records and production-access approval, which the owner did not ask for).


### D-40: Verification codes are sent while the member waits, and failures are shown (2027-01-02)
- **Decision:** the owner asked that the OTP pages say when a code was not sent, with the error. Verification codes no longer go through the `EmailRequested` event queue. Auth stores the code, then calls the account service's `/internal/email/send`, which sends it at once and answers sent or not sent with a reason. Sign-up returns `verificationEmail` (the account is created either way); a resend returns an error. The verify page shows "Code not sent" with the reason and a "Try sending again" button.
- **Why:** with the queue, sign-up answered before the email was tried, so the page could only ever say "we sent a code". Only a call that waits for the mail server can tell the member the truth.
- **What the member sees:** the reason in plain words ("Our email service could not be reached", "refused our sign-in", and so on). Mail-server details go to the log only. The exception is a recipient's server refusing the address, whose reply is shown because it tells the member what to fix. After a failure the 60-second resend cooldown is lifted.
- **Limits:** "sent" means Hostinger accepted the email. A bounce that comes back later (for example a mistyped address that Hostinger accepts first) or a message filtered to spam cannot be seen on the page. A send that fails no longer retries in the background; the member retries with the button. Sign-up waits for the mail server (about 1 to 3 seconds normally, at most about 40 seconds when it does not answer).
- **Not changed:** password-reset emails stay on the queue. That page must answer the same whether or not an account exists, so it cannot report a failed send. Notifications stay on the queue.
