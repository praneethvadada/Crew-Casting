# Changelog

Newest first. Each entry says what changed, why, and how it was verified.

---

## 2027-01-02: Email log shows which server took each email

**Why:** the owner saw "A new code was sent" on the live site but no email arrived. The page only says "sent" when a mail server accepts the email, so it went somewhere, most likely to the preview's Mailpit test mailbox if `.env.preview` still has `SMTP_HOST=mailpit`. The log could not show which server, because "email sent" carried only the template name.

**Changed:** the account service's "email sent" log line now has the mail server (`host`), its reply (`response`, such as `250 OK queued as …`) and the `messageId`; never the recipient. 11-deployment.md has the checks for "sent but never arrived".

**Verified:** `npm run typecheck` clean. Not run on a stack: the local `.env` now holds the real Hostinger settings, and production credentials are not used in development.

---

## 2027-01-02: The verify page says when a code was not sent

**Why:** the owner asked that the OTP pages show when the code was not sent, with the error (D-40).

**Changed:**
- **Account service:** new `POST /internal/email/send` sends a verification code at once and answers `{ sent: true }`, or `503` (`email_not_sent`) / `422` (`email_rejected`) with a sentence for the member. `mailFailure` turns mail errors into those reasons (login, connection, refused message, refused recipient); details go to the log. Mail timeouts are now 10 s / 10 s / 20 s.
- **Auth service:** `sendVerificationCode` calls that endpoint and waits (a separate client with a 45 s timeout) instead of publishing `EmailRequested`. On failure it lifts the 60 s resend cooldown and throws the reason. `/signup` returns `verificationEmail` (`{ sent: true }` or `{ sent: false, message, reason }`); `/verify-email/request` returns `{ ok, sent: true }` or the error.
- **Web:** `useAuth().signup` returns `{ user, verificationEmail }`; the sign-up page passes it to the verify page. `VerifyEmail.tsx` shows a red "Code not sent" notice with the reason and a "Try sending again" button, a green "A new code was sent (time)" notice after a resend that worked, and a neutral line when opened later from a link. "Wait a minute" and other errors still show as normal errors.
- **Smoke test:** 124 checks (new: sign-up reports the code as sent).
- **Docs:** 02, 04, 10, STATUS, DECISIONS, CLAUDE.md (check count).

**Verified:**
- `npm run typecheck` clean; smoke **124 / 124**.
- API with Mailpit up (`sent: true`, code in the mailbox), stopped (sign-up `201` with `sent: false` and "Our email service could not be reached…", resend `503` with the same reason) and restarted (resend `200` straight away, then `429` for the cooldown).
- Verify page in headless Chrome at 1280px and 375px: the red notice after sign-up with the mail server stopped, then the green notice after "Try sending again"; no horizontal scroll. Screenshots showed a repeated "not sent", a double full stop after the time and a duplicate toast; all three fixed and re-checked.
- Not checked: a recipient's server refusing the address, and a wrong mailbox password (the messages come from the mail error codes).

---

## 2027-01-02: All email sent through the Hostinger mailbox

**Why:** the owner asked to send the sign-up codes for the whole platform from `otp@canadacastingstudio.com`, an alias of the Hostinger mailbox `admin@canadacastingstudio.com` (D-39). The platform logs in as `admin@` and sends as `otp@`.

**Changed:**
- **Account service (sends every email):** the sender defaults to `Canada Casting Studio <otp@canadacastingstudio.com>`. New `checkMailer` runs at start-up: it logs `mail server ready` (with the login and the sender) or `mail server check failed`. Connection, greeting and socket timeouts (15 s, 15 s, 30 s) so a silent mail server fails quickly and the event queue retries.
- **Settings:** `docker-compose.yml` defaults to port 465 with SSL and the `otp@` sender; `.env.production.example` and `gen-prod-env.mjs` are filled in for Hostinger (`SMTP_USER=admin@…`, `MAIL_FROM` `otp@…`; only `SMTP_PASS` is left); `.env.example` uses the `otp@` sender. `preview.sh info` says which mail server is used when it is not Mailpit.
- **Docs:** 02, 03, 09, 11 (new "Sending email through Hostinger" section), 12 (SES is now optional), STATUS, DECISIONS.

**Verified:**
- `npm run typecheck` clean in every workspace.
- Smoke **123 / 123** on the dev stack; the account service logged `mail server ready` for Mailpit.
- An SSL connection to `smtp.hostinger.com:465` succeeds from this machine (no login).
- DNS for the domain: MX `mx1/mx2.hostinger.com`, SPF `include:_spf.mail.hostinger.com`, DKIM `hostingermail-a/b/c`, DMARC `p=none`.
- Not tested: sending with the real mailbox password (production credentials are not used in development).

---

## 2026-12-31: Site passcode (lock page) removed

**Why:** the owner asked to remove the lock page so the website is open to everybody (D-38, supersedes D-32).

**Changed:**
- **Web:** `components/SiteGate.tsx` deleted; `main.tsx` no longer wraps the app in it, so the site opens straight to its pages.
- **Gateway:** `site-gate.ts` deleted; the passcode check in the `preHandler`, the `/api/v1/site/status` and `/api/v1/site/unlock` routes, the `ccs_site` cookie and the `/site/unlock` rate-limit rule are gone. `SITE_PASSCODE` removed from the gateway config, `docker-compose.yml`, `.env.production.example` and `infra/preview/preview.sh`.
- **Smoke test:** the optional passcode checks and the `ccs_site` cookie handling were removed.
- **Docs:** 03, 04, 09, 10, 11, STATUS and DECISIONS updated.

**Verified:**
- `npm run typecheck` clean in every workspace.
- Smoke **123 / 123** on a clean seeded dev stack.
- The web app at `http://localhost:5173` loads, and `GET /api/v1/hiring/roles` answers 200 with no cookie; `/api/v1/site/status` is gone.

---

## 2026-12-22: Member number from the join moment, and internal notes about each user

**Why:** the owner asked for two things. (1) The "Joined: Member no." number should be built from the moment a member joins, in the form `yyyymmddmmssms` (year, month, day, then minute, second and millisecond), instead of 1, 2, 3. (2) Every user in the admin Users list should have a **More** button with a drop-down and a **Notes** entry: text-only notes, each with a title and a body made of headings and paragraphs, no images or media, and comfortable on a phone.

**Changed:**
- **Member number (account service):** migration `004_member_number_timestamp.sql`. `profiles.member_no` is now TEXT, for example `202612221800086` (`20261222` + minute `18` + second `00` + millisecond `086`, in UTC, 15 digits, unique). The database function `next_member_number()` is the column default: it gives the number of the moment a profile row is created (writers go one at a time under an advisory lock, and a number that is already taken moves on by a millisecond). Existing members were renumbered from their profile's `created_at` (oldest first, same tie rule). The old sequence `member_no_seq` is dropped. The API field `memberNo` is now a string. The hour is **not** part of the number, following the owner's pattern (see Open).
- **Notes (auth service):** migration `003_user_notes.sql` adds `user_notes`. New admin-only endpoints `GET` and `POST /auth/admin/users/:id/notes`, `PUT` and `DELETE /auth/admin/users/:id/notes/:noteId`; `GET /auth/admin/users` and `/auth/admin/users/:id` also return `noteCount`. A note is a title (1 to 140 characters) and up to 100 blocks of `heading`, `subheading`, `paragraph`, `bullets` or `numbered` (8,000 characters per block, about 60 KB per note). Any other block type is refused and unknown keys such as an image address are dropped, so a note can never hold an image or a file. The server tidies what was typed: headings are one line, pasted bullets and numbers are removed from list items, empty blocks are dropped. Members cannot read or write notes (403), and a member's own `/auth/me` never carries note data.
- **Audit:** `admin.notes_viewed`, `admin.note_created`, `admin.note_updated` and `admin.note_deleted` record who did what and when, **never the title or the text** (the log cannot be edited, but a note about a person must be erasable).
- **Web, Users list:** each row has a **More** button (`MoreMenu` in `pages/admin/kit.tsx`) with "View profile" and "Notes" (with a count badge). The menu is drawn above the page, flips upward near the bottom of the window, works with arrow keys and Escape, and on a phone opens as a bottom sheet with large touch targets. The table becomes a stack of cards at 720px and narrower (`table cards`), and the More column stays in view while a wide table scrolls sideways. The "Account type" column now shows only when "All account types" is chosen, because with one type chosen every row says the same.
- **Web, notes:** `pages/admin/UserNotes.tsx` holds the notes drawer (full width on a phone) and the same list as a new **Notes** tab on the user page (with the count). Writing a note: a title and blocks, each with a type picker, move up / move down / remove buttons and a text field, and "Add" buttons for the five block types (the new block gets the cursor). Closing with unsaved text asks first; deleting asks and says it cannot be undone. Notes are shown as plain text (React escapes it), so pasted `<b>` or `<script>` appears as typed. The user page's Account card also shows the **Member number**.
- **Web, other:** icons `note`, `arrowUp`, `arrowDown`; the admin dashboard activity feed has plain names for the note events and leaves out "opened the notes".
- **Smoke test:** 123 checks (113 + 10 new). The member-number check now expects 15 digits of text with today's UTC date. New: a member cannot read or write notes; a note with a heading, a paragraph and bullets is stored with the empty block dropped; an image block and an empty title are refused; the Users list carries `noteCount`; an edit marks the note "edited"; the audit log has the events but never the note text; delete works.

**Verified:**
- `tsc` clean in every workspace (`npm run typecheck`).
- 41 API checks, on the dev stack and again on a clean demo stack: member number format and date; 401 and 403; create, tidy, list, count, update; validation limits; another user's address; audit without content; delete.
- Smoke **123 / 123** on a clean seeded stack.
- Migration 004 was first run on a scratch database: two profiles with the same millisecond got consecutive numbers, a `-05:00` timestamp was converted to UTC, the column is TEXT, five of five numbers distinct, and new inserts get unique numbers from the default.
- In the browser (Users list, notes drawer, user page, member Home) at desktop width, a 603px pane, 375px and 320px phones: no horizontal scroll at any of them; every button in the notes drawer is 44px tall on a phone; the More menu by mouse and by keyboard (Enter, arrow keys, Escape returns focus); it flips upward in a short window; the discard and delete confirmations; a note containing `<b>` text, a very long title and a very long unbroken word; the member Home card shows "Member no. 202612221738779" at phone width.
- Found and fixed while testing: the block header of the editor ran off the card at 320px (it now wraps), a long email was cut off in a phone card (it now wraps), the More column was pushed out of view at laptop width (it is now pinned and the table is more compact), and a newly added block did not take the cursor.
- Not tested: running the previous build against the migrated databases (the old code only reads `member_no` and relies on its default, so it should keep working, which is what makes `./deploy.sh rollback` safe).

**Open:**
- The number follows the owner's pattern literally: **no hour**, so it does not keep growing with time. It is in **UTC**, so its date can differ from a Canadian evening date and its minute differs from the wall clock in a time zone with a 30-minute offset (for example India). Adding the hour, or using a Canadian time zone, would be a new migration.
- Existing members' numbers changed from 1, 2, 3 to join-moment numbers. Nothing else stored the old numbers.
- Notes about a person are personal data (PIPEDA). They are admin-only, can be deleted for good, and are removed with the account, but they are not part of a member's self-service export; an access request is answered by an administrator by hand. Counsel should confirm this before launch.
- The member menu still has the "Note: Soon" placeholder from the client's sketch. These notes are the administrators' notes about a member. Whether members should also get notes of their own, and who could read them, is for the owner to decide.
- Deploy: auth migration 003 and account migration 004 apply when the services start.

---

## 2026-12-22: Casting roles are hidden everywhere (one switch, off by default)

**Why:** the owner asked that the casting roles and everything around them (role registration forms, registrations, validity, payments) are not visible anywhere. Members now only complete the Master Profile, choose their categories, and casting finds them by category. Nothing was deleted: one switch, **Admin → Settings → Casting roles and registrations** (`castingRolesEnabled`, **off by default**), brings the whole role flow back.

**Changed:**
- **Setting and API gate (hiring service):** `castingRolesEnabled` (default `false`; an absent key counts as off, so a server that never set it hides roles after the deploy). `GET /settings/public` returns it. While off: `GET /roles` returns an empty list, `GET /roles/:slug` and `/requirements` return 404, `POST /me/registrations` returns 404. Existing registrations, payments and the admin and internal endpoints are untouched, so nothing in flight is stranded.
- **Talent search without registrations:** new account endpoint `POST /internal/profiles/search` (viewer, text, category, city, province, gender, age, paging). While roles are off, `GET /admin/talent` lists people whose Master Profile is **complete**, filtered by category, location, gender and age (age filters are clamped to 0 to 120); casting professionals also need the Casting Visibility consent to be in effect (a withdrawn consent still hides). `GET /admin/talent/:userId` for casting needs a completed, casting-visible profile instead of an active registration. The casting profile carries the category labels (`talentCategoryLabels`) and no role dossiers.
- **Admin stats:** `GET /accounts/admin/stats` adds `byCategory` (completed profiles per category). The admin dashboard shows it as "Talent by category" in place of "Registrations by role".
- **Wording:** the default casting-visibility notice no longer mentions role registrations (migration `007_reset_visibility_notice.sql` removes only the old default text so the new default shows; a notice an admin wrote is kept). The welcome notification is neutral.
- **Bug fixed (Settings page could not save):** `GET /admin/settings` listed the internal flag `migration.talentCategoryField`, which `PUT` rejects (422). Internal flags are no longer listed, and the smoke test now saves everything the page loads.
- **Web:** new `lib/features.ts` (`useCastingRoles`, off until loaded) and `components/RolesOnly.tsx` (a route guard like `MonetizedOnly`). With the switch off:
  - the public site has no "Casting roles" in the header, menu or footer, `/casting-roles*` redirect home, and the landing page and the sign-up side panel describe a profile found by category;
  - the studio drops "My casting roles" (menu, tab bar where **Profile** replaces **Roles**, Home tiles, the "My casting roles" section, onboarding steps, the "profile completed" page), shows category chips on Home and the casting profile, hides registration, expiry and payment notifications and the registration e-mail preference, and `/studio/register*`, `/studio/roles`, `/studio/registrations*`, `/studio/payments*` redirect;
  - the admin panel drops Casting roles, Registrations and Payments from the navigation, the role and revenue cards from the dashboard, the role-form table from the Form builder, the role filter from Talent search, the role tabs from the user page and the "By casting role" audience; `/admin/roles*`, `/admin/registrations*`, `/admin/payments` redirect.
  - `useMonetization` is also off while roles are off (prices belong to roles).
- **Not changed:** the "Roles" row on member Home (Actor, Crew, your own role) is a separate feature and stays. The legal documents still mention role registrations (see Open).
- **Smoke test:** 12 new checks (113 in total): default off, internal flags not listed and the Settings page saves what it loads, roles hidden / 404 / registration refused, category talent search, per-category statistics. The role journey switches the setting on first and the run ends with it off.

**Verified:** `tsc` clean in every workspace; 28 API checks on the dev stack (roles off, 404s, search by category as admin and as a casting professional, consent withdrawal hides from casting only, switching on restores the registration-based search, switching back); full smoke **113 / 113** on a clean seeded install; in the browser at desktop and phone width: landing, sign-up panel, `/casting-roles` redirect, member onboarding, Home, casting profile preview, member menu and tab bar, admin dashboard, navigation, Form builder, Talent search, user page, Notifications and Settings (switch on and off with Save), and member Home and admin Casting roles with the switch on.

**Open:** the Terms, Privacy Policy and Casting Visibility Consent (v2026.2) still describe role registrations: counsel should revise them and publish a new version. Decide whether the member "Roles" row on Home should go too.

---

## 2026-12-21: "Sky blue" theme, the new red logo, and the member profile page

**Why:** the client sent a new red "C" logo, a hand-drawn sketch of the member pages and blue app screens (white, light grey and sky blue). After a demo page the owner approved the blue look and asked for it to be built. Writings (quotes, poems, articles) were in the sketch's member menu but have never been part of the product, so they are **not built**: the menu lists "Writings: To be decided".

**Changed:**
- **Logo:** `infra/brand/ccs-logo-source.png` is now the new red "C" artwork, cut out of the supplied JPG (white background removed; the drop shadow is **kept**, as soft see-through shading, so it looks right on any light background; nothing redrawn) and regenerated into `apps/web/public/brand` by `brand-assets.cjs`. The app icon is now the mark on white. Logo files are requested with `?v=2` so browsers drop the old cached logo (bump it whenever the artwork changes), and the header logo is larger (60–62px).
- **Theme:** `tokens.css` rewritten for the client's colour split; the `--green-*` tokens are now `--sky-*`, text on sky blue is dark navy (`--on-sky`), blue used as text is `#0b6a9e` for contrast, the page is light grey with white cards. Emails use the same palette. Rules are in `docs/10-frontend.md` and `CLAUDE.md`.
- **Studio shell:** new header (logo lockup, "Search your portfolio", bell, round **M** member menu) with a tab row: Home, Portfolio, Upload images, Upload videos, Upload reels. The M menu holds My Master Profile, casting roles, Messages, casting profile preview, settings and sign out, and shows Events, Post, Note, Group ("Soon") and Writings ("To be decided") as disabled rows. Phones keep a bottom bar (Home, Portfolio, Roles, Messages).
- **Home:** a sky blue banner, the profile card (picture, Name (official), Credit name (official) from the stage name, City / state / country, "Joined: Member no. N" and an editable **Roles** row: Actor, Crew, or "Create your own" with a detailed description), the "My Professional Profile" tile grid, a "Coming soon" row (My Credits, My Jobs, Auditions, My Network) and a "Find auditions and jobs" search that is only a preview (it shows a "coming soon" message).
- **Portfolio:** the media library is now the Portfolio page with Images, Videos and Reels upload cards (reels are videos labelled `Reel · …`), filters and a search.
- **Account service:** migration `002_member_number.sql` adds `profiles.member_no` (sequential, existing members numbered by join date) and `profiles.member_roles`; new `PUT /accounts/me/member-roles`; the profile DTO returns `memberNo`, `memberRoles`, `createdAt`.
- **Upload client:** `uploadFile` accepts a `label`.
- **Smoke test:** 3 new checks (member number assigned, member roles saved with duplicates dropped, blank role rejected).

- **Docs:** new `docs/13-forms-catalogue.md` lists every form members fill in (sign-up, Master Profile with 33 questions, the eight role forms), generated from `seed-data.ts`.

- **Dev tooling:** `apps/web/vite.config.ts` reads `API_PROXY` so a second (demo) stack can run on other ports (see `docs/03-local-development.md`).

- **Tab icon, SEO and sharing:** `favicon.ico` at the site root (16/32/48), icons 48 and 192, a 1200x630 share image (`/brand/og-image.png`, logo with shadow on white), Open Graph and Twitter tags, canonical link, `site.webmanifest` (theme colour sky blue), `robots.txt` (keeps `/studio`, `/admin`, `/api` out of search) and `sitemap.xml`, all generated by `infra/scripts/brand-assets.cjs`. Icon and logo URLs now use `?v=3` so browsers drop the old cached (gold) icon. Verified with typecheck and `npm run build -w @ccs/web`; the live tab icon changes only after deploy plus a hard refresh.

- **Show/hide password:** new `PasswordInput` (`components/ui.tsx`) with an eye button (44px target, labelled "Show password"/"Hide password", `aria-pressed`). Used on sign-in, sign-up, reset password, Settings → change password, admin temporary password and the site passcode screen. Verified in the browser on sign-up (type switches password ↔ text, icon switches) and `tsc` clean.

- **Home page:** removed the "Example preview" badge from the "Your studio" card on the public landing page.

- **Talent categories (2026-12-22):** members choose their categories (Principals, Background, Kids, Stunts, Voice-Over, Special Skills, Models, Animal Wrangler, Infants) in a new required Master Profile question, shown as tick boxes (or radio buttons in single mode). New admin page **Talent categories** (rename, enable/disable, add, reorder, and **single or multiple choice**). Stored as `profiles.talent_categories` (GIN index) and searchable: Talent search has a Category filter and result cards show the categories; casting profiles list them. New form field type `talent_category`; hiring migration 006, account migration 003; existing installs get the Master Profile question automatically as a new published version.
- **Casting roles list:** publish/unpublish is now an Enabled / Disabled switch per role (hidden from members when disabled).
- **Verification:** `tsc` clean; API checks (17) for categories, single/multiple, disabled/unknown slugs, permissions; browser checks of the member picker, the admin Categories page and the role switch; full smoke 101/101 on a clean seeded install (6 new checks).

**Not done / open:** the auditions and jobs search, My Credits, My Jobs, My Network, Events, Post, Note and Group are placeholders only. The jobs search conflicts with the owner's earlier decision that talent do not apply to casting calls (D-23) and needs a decision. Member profiles are visible only to their owner (a network would need a privacy decision first).

**Verified:** typecheck clean in every workspace. On the local stack: the account service applied migration 002 (existing members numbered 1 to 18), Home shows the member number, saving roles (Actor plus a custom "Voice artist") persisted in the database, the Portfolio page renders with the three upload cards, the public home and the studio checked at desktop and phone width. The end-to-end test passes the three new checks but still stops at "master profile complete" on the owner's local database because its Master Profile form has extra required fields (a known local-data issue, not a code failure). **Not deployed.**

---

## 2026-12-09: "Fresh green" theme for the whole web app

**Why:** the owner's client chose a clean, app-style look (white and green, rounded cards, outline icons) over the earlier "Pearl Cinema" theme, and asked for the theme, colours, icons and images to change across the whole project, with unwanted images removed.

**Changed:**
- **Design system** (`apps/web/src/styles/*.css`, all rewritten): white surfaces, soft green washes, one green for actions, 16px-radius cards with hairline borders, soft rounded status badges, Inter only (no serif or italic headings), body text still at least 17px. The unused legacy colour names were removed. Rules are in `docs/10-frontend.md` and `CLAUDE.md`.
- **Icons:** a new outline icon set (rounded strokes), `IconTile` (icon in a soft green circle) and the `ROLE_ICONS` list.
- **Public site:** new home page (hero with an example studio preview, role cards, how it works, privacy, green call to action), role catalogue and role detail built from cards and icons, restyled sign-in and sign-up, header and footer. The `btn-gold` class is now `btn-primary`; durations read "12 months".
- **Studio:** dashboard header with an avatar and a "My studio" grid of link tiles, role cards with icons, a card grid for "Register as", icon tab bar on phones, restyled wizard, messages, media, casting profile and activation (a check seal replaces the portrait).
- **Admin:** new sidebar, KPI tiles, tables, form builder, role editor with an **icon picker**; long header labels hide on phones.
- **Roles have an icon:** new column `roles.icon` (migration `004_role_icon.sql`, default `mask`, the eight seeded roles get their own); admins set it in the role editor; the API returns `icon`.
- **No website photographs:** the home page, role pages, activation page and admin role list no longer show any. Migration `005_retire_placeholder_photos.sql` archives the stock placeholder images and unlinks them from the website slots and role covers (nothing is deleted); the seed no longer creates them. The role editor's cover-image field and the `Editorial` components were removed. The Imagery & rights admin page is kept and says the current design does not use it.
- **Emails:** the layout now uses the same palette (white card on a green wash, green button, sans-serif).
- **Fixed on the way:** nested links on the sign-in and sign-up pages (React warning), the phone layout of the wizard overflowing, the missing `.dual` layout on the casting profile, and "1 registrations".

**Verified:** typecheck clean in every workspace; end-to-end test 92 of 92 on fresh databases (two new checks: every role has an icon, an admin can change it). In headless Chrome at 1440px and 390px: home, role catalogue and detail, sign-in, sign-up, legal, passcode screen, studio (home, register, role requirements, wizard, role page, casting profile, media, messages, settings, activation) and admin (dashboard, roles, role editor, form builder, imagery, users, talent, settings), plus the verification email. **Not deployed.**

---

## 2026-12-03: Monetization switch (off by default) and site passcode

**Why:** the owner wants no dollar amounts visible anywhere by default, and the website opened only after a passcode.

**Changed:**
- New setting `monetizationEnabled` (Admin → Settings), off by default. When off: amounts and payment screens are hidden across the public site, studio and admin; public API amounts are zeroed; checkout is refused; registrations activate and renew free.
- `activate-free` now also requires a complete Master Profile and a published role, and sends verification-required roles to review (before, a fee-0 role skipped verification).
- Optional `SITE_PASSCODE` gate in the gateway with a passcode screen in the web app. Compose, `.env.production.example` and `preview.sh` carry the variable.
- Smoke test extended (passcode, monetization off and on, free activation with verification).

**Verified:** typecheck clean; smoke test 92/92 on fresh temporary databases with the passcode set. In the browser: passcode screen then site; no amounts found on home, casting roles, a role page, signup, admin dashboard, roles, studio home, register-as and role requirements; admin and studio payment pages redirect. Not checked by eye: role editor lower sections, user and registration detail pages, settings toggle. **Not deployed.**

---

## 2026-12-03: `preview.sh up` recreates the web container

**Why:** on 2026-12-02 `preview.sh up` recreated the backend containers but left `web` running. Its Nginx had resolved the gateway's address at start, so every `/api` call returned an HTML 502 and sign-in showed `Unexpected token '<' … is not valid JSON`.

**Changed:** `infra/preview/preview.sh`: after `dc up -d --remove-orphans`, `up` now also runs `dc up -d --force-recreate --no-deps web`. Recreating (not just restarting) also applies changed settings such as `PUBLIC_WEB_URL`. Only project `ccs-preview` is affected. Docs: 11 (known issue now fixed), STATUS.

**Verified:** `sh -n` syntax check passes. **Not yet run on the server**: the next `preview.sh up` there should finish with "Preview is running" and no manual restart.

---

## 2026-12-02: Preview served on the real domain over HTTPS

**Why:** the owner could not open `http://200.141.2.165:18090` from a college network that blocks unusual ports, and wanted `canadacastingstudio.com` and `www.canadacastingstudio.com` to work over HTTPS.

**Changed on the server (no code or repository files changed):**
- **DNS (GoDaddy, which stays the DNS host):** `A @ → 200.141.2.165` and `CNAME www → @`. The existing NS and SOA records were left alone.
- **Host Nginx:** one new site file, `/etc/nginx/sites-available/zz-ccs.conf` (linked into `sites-enabled`), for both names. It proxies to the preview's `127.0.0.1:18090` with `client_max_body_size 100m` (the preview proxies S3 uploads on the same port). Added after `nginx -t`, with a graceful `systemctl reload nginx`. No other site file was edited.
- **TLS:** a free Let's Encrypt certificate for both names, made with `certbot --nginx -d canadacastingstudio.com -d www.canadacastingstudio.com --redirect` (certbot was already installed for the other sites). It added the 443 block and the HTTP→HTTPS redirect to `zz-ccs.conf` only, and renews itself (first expiry 2027-03-02). This is **not** the Cloudflare origin certificate that the production design uses.
- **`.env.preview`:** `PUBLIC_WEB_URL` and `S3_PUBLIC_ENDPOINT` are now `https://canadacastingstudio.com`, and `CORS_ORIGINS` is both names. `JWT_ISSUER` still holds the old IP URL; it is only an identifier, and changing it would sign everyone out. A backup of the old file was kept as `.env.preview.bak-http`.
- **Admin:** the super admin was replaced with `preview.sh admin`; the old `admin@preview.test` is deactivated.

**Problem found:** after `preview.sh up` recreated the backend containers, the sign-in page showed `Unexpected token '<' … is not valid JSON`. The web container had not been recreated, so its Nginx kept the gateway's old internal address and returned `502 Bad Gateway` as HTML for every `/api` call. `up` also reported "Not healthy yet". Fix: `docker restart ccs-preview-web-1` (or `up -d --force-recreate --no-deps web`). See the new note in 11 and the P1 item in STATUS.

**Verified (2026-12-02):** `dig` returns `200.141.2.165` for both names; `nginx -t` passes; `https://canadacastingstudio.com/healthz` and the `www` name return 200; a login request with a wrong password returns JSON `401 UNAUTHENTICATED` (before the restart it returned the 502 HTML page). The other sites on the server were not touched.

---

## 2026-09-29: Admin avatar initials centred

**Why:** the owner noticed the "SA" initials in the admin header avatar were not aligned: they were shifted to the top left and grey.

**Cause:** in `admin.css`, the text rule `.person span { display: block; color: …; white-space: nowrap }` also matched the avatar, because the avatar is a `<span>`. It overrode the avatar's `display: grid; place-items: center` and its gold colour.

**Changed:** `.person .avatar` now restores `display: grid`, `place-items: center`, `line-height: 1`, the gold colour and normal wrapping. This affects the admin header and the other `.person` blocks.

**Verified:** in the browser, on the local admin dashboard, the avatar is 40×40 with `display: grid`, the text colour is gold-deep, and the initials' centre is offset 0.0px horizontally and 0.0px vertically from the circle's centre.

---

## 2026-09-29: Form builder makes unpublished drafts obvious

**Why:** the owner added "Testing Field" to the Master Profile form, but it did not appear on the talent's form.

**Cause:** the database showed the field in **draft version 2**, while users are served **published version 1**. The only Publish button was at the top of the builder, next to a small "Editing draft v2" label, so after scrolling there was no sign that the edits were not live. This was not a bug; it was working as designed, but it was easy to miss.

**Changed:** `FormBuilder.tsx` and `admin.css`. While a draft is open, a notice is pinned to the bottom of the screen (sticky, 17px): "Draft version N is not live yet. Your changes are saved, but users still see version M until you publish." It has **Preview** and **Publish version N** buttons, and when there are issues it says how many must be fixed first. The preview loader is shared with the header button. Docs: `06` (versioning).

**Verified:**
- The web typecheck passes.
- In the browser, on the local Master Profile builder (draft v2 open), the notice shows the text above and stays 16px from the bottom of the screen while scrolled halfway down.

---

## 2026-09-29: Admin replacement tool, and a cleaner footer

**Why:** the owner asked to change the admin sign-in (and remove the old one), and for the footer to look better and line up.

**Added:**
- `services/auth-service/src/set-admin.ts` (`node dist/set-admin.js`). It reads `NEW_ADMIN_EMAIL` and `NEW_ADMIN_PASSWORD` from the environment, then:
  - validates them with the normal rules;
  - upserts an active, verified `super_admin` and signs that account out everywhere;
  - deactivates and signs out every other `super_admin` (nothing is deleted);
  - audits `admin.credentials_set`.
- `preview.sh admin <email>`: asks for the password twice without echoing it, and runs the tool. It then updates `.env.preview` to the new email and removes the stored generated password. `info` no longer shows a password after that.
- `services/auth-service/src/policy.ts`: the password and email rules, now shared by the routes and the tool (moved out of `routes.ts`, unchanged).

**Changed:**
- **Footer** (`SiteChrome.tsx`, `layout.css`):
  - Logo 150 → 96px, linked home. The statement is now 22px (was up to 34px, over four lines).
  - All columns top-aligned on one grid; link columns are `<nav>` elements with labels.
  - Headings and links are 17px (links were 16px, below the design minimum).
  - The duplicate "Search talent" link was removed (it went to the same email as "Find talent for a production").
  - Responsive: 3 columns below 960px, 2 below 600px.
- `docs/10-frontend.md`: the stale "footer uses .theme-dark" note was corrected.

**Verified:**
- The tool was tested on a throwaway database:
  - `Admin123@` is rejected ("Password must be at least 10 characters", 9 characters);
  - a valid password created the new admin and deactivated the old one;
  - the audit entry was written, and the test database was dropped.
- The auth typecheck passes.
- **Browser:**
  - at 1440px, the logo and the three headings start on the same line (identical top), the statement is 22px, links are 17px, and the footer is 420px tall;
  - at 375px, the footer lays out in 2 columns with no horizontal overflow.

---

## 2026-09-29: Public preview on the server's IP and a port (test data only)

**Why:** the owner wants to see the platform on the VPS now, at `http://<server-ip>:<port>`, before the domain, AWS and Stripe are set up. They accepted in writing that it runs over plain HTTP with test data only.

**Added:**
- `infra/preview/`:
  - `docker-compose.preview.yml`: a separate Compose project `ccs-preview` with its own subnet `172.30.51.0/24`. `web` is on a public port. It runs `APP_ENV=staging`, `COOKIE_SECURE=false`, `DATA_RESIDENCY_CHECK=off` and mock payments. SeaweedFS and a password-protected Mailpit are added, with caps. There are no backups, and images are built locally.
  - `nginx/default.conf.template`: the shared template, plus `/<bucket>/` proxied to SeaweedFS on the same origin (SigV4 `Host` preserved), `/mailpit/`, and `X-Robots-Tag: noindex`. HSTS is dropped.
  - `preview.sh up|info|status|logs|down|destroy`:
    - writes `.env.preview` with fresh test secrets (openssl only);
    - refuses a port already used by something else;
    - builds, starts, waits for health and seeds once;
    - prunes only dangling images labelled `ccs`.
- **Auth:** a `COOKIE_SECURE` setting (`auto`/`true`/`false`, default `auto` = the previous behaviour). Auth refuses to start with `false` in production.

**Changed:**
- **Media:** creates the bucket at startup whenever the residency check is off (development, or a staging preview with `DATA_RESIDENCY_CHECK=off`). Previously this happened in development only. Production is unchanged: the check stays on and the bucket is not auto-created.
- **Smoke test:**
  - `ENV_FILE` picks the settings file of the stack under test, and direct S3 reads use `S3_PUBLIC_ENDPOINT` when set.
  - **Bug fix:** when the synthetic video can't be transcoded, the test switches to the Background Artist role but still checked the audience and talent search of Principal Actor. It now tracks the role that actually became active.
- `.gitignore`: added `.preview-seeded` (`.env.preview` was already covered by `.env.*`).
- Docs: `11` (new "Preview" section), `03` (`COOKIE_SECURE`, `ENV_FILE`), `08`, `09`, STATUS, and D-29.

**Verified (locally, with the same script as on the server):**
- `preview.sh up 127.0.0.1 18090` built, started, became healthy and seeded.
- The smoke test against the preview passed **81/81** (fallback path).
- Home and admin pages return 200; the mailbox returns 401 without its password; `X-Robots-Tag` is present.
- The login cookie is set without `Secure`, so sign-in works over HTTP.
- Total memory is about 530 MB.
- `npm run typecheck` passes.

---

## 2026-09-29: Host Nginx site file made fully non-intrusive

**Why:** `nginx -T` on the owner's VPS showed three existing HTTPS sites (Certbot, `listen 443 ssl`, one with `[::]:443 ssl ipv6only=on`) and no `default_server`. Two details of our site file would have changed how those sites behave.

**Changed:**
- `infra/nginx/host-site.conf.template` installs as **`zz-ccs.conf`** (was `ccs.conf`). Without a `default_server`, the first site loaded on a port becomes its default. `ccs.conf` sorts before `rchat-api`, so it would have taken over unknown names and the bare IP.
- Removed `http2` from our `listen` lines. In nginx 1.24 it applies per port, so it would have enabled HTTP/2 for the other sites too. Cloudflare reaches the origin over HTTP/1.1 anyway.
- `docs/12-go-live-setup.md` §7 uses the new file name. `11` explains why.
- STATUS has a new open decision, **Domain cut-over**: `canadacastingstudio.com` currently serves a GoDaddy Website Builder site, and email DNS records must be preserved when moving to Cloudflare.

**Verified:** the owner's layout was simulated in `nginx:1.24-alpine`: `conf.d` then `sites-enabled`, the same `listen` lines and server names. `nginx -t` passes. Before and after adding `zz-ccs.conf`, all existing sites, the bare IP and unknown hostnames are answered by the same server blocks, and ALPN is unchanged (no HTTP/2). Our domain reaches our block.

The setup script was accidentally run on the server itself (without a key). It stopped at its argument check, and nothing was changed.

**Server step done (2026-09-29):**
- `shared-server-setup.sh` was run on the VPS with the deploy public key. It created the `deploy` user (key-only, in the docker group), `/opt/ccs` and `/opt/ccs/certs`.
- Key login works: `ssh -i ~/.ssh/ccs_deploy deploy@<server> docker ps`.
- All four existing `qa-*` containers were still up (5 weeks); nothing else on the server was touched.

---

## 2026-09-28: Shared-server mode for the existing Hostinger VPS

**Why:** the owner is deploying to their existing Hostinger VPS, which already runs other sites, Docker containers, MySQL and its own Nginx on 80/443. They asked that nothing there be stopped, even for a second.

**Added:**
- `COMPOSE_PROFILES` edge modes in `docker-compose.yml`:
  - `standalone`: the existing `nginx` service on 80/443;
  - `shared`: a new `web` service published only on `127.0.0.1:${CCS_HTTP_PORT:-18080}`.
- `infra/nginx/templates-shared/default.conf.template`: plain HTTP behind the host Nginx, with the same routes, headers and CSP. The real IP comes from `CF-Connecting-IP`, then `X-Real-IP`.
- `infra/nginx/host-site.conf.template`: the one site file for the server's Nginx (1.24 syntax), with install and undo commands.
- `infra/deploy/shared-server-setup.sh`: creates the deploy user, key and `/opt/ccs` only. It does not touch packages, ufw, SSH, Docker, Nginx or other containers.
- `COMPOSE_PROFILES`, `CCS_HTTP_PORT` and `CCS_SUBNET` in `.env.production.example`. `gen-prod-env.mjs` defaults to `shared`, with `--standalone` for dedicated servers.

**Changed:**
- `infra/nginx/templates/` was renamed to `infra/nginx/templates-standalone/`. The web image carries both template sets, and `NGINX_ENVSUBST_TEMPLATE_DIR` selects one.
- **Isolation on a shared server:**
  - every service now has `cpus`/`mem_limit` caps (about 5 GB of RAM in total);
  - the private network has a pinned subnet (`CCS_SUBNET`, default `172.30.50.0/24`);
  - all images carry the label `com.canadacastingstudio.project=ccs`.
- `deploy.sh`:
  - requires `COMPOSE_PROFILES`;
  - health-checks `127.0.0.1:${CCS_HTTP_PORT}` in shared mode;
  - requires the certificates only in standalone mode;
  - prunes only images labelled `ccs`. Previously it ran a global `docker image prune`, which could remove other projects' unused images.
- Docs:
  - `11` has a new "Edge modes" section, files table and cheat-sheet.
  - `12` has a new §1A for the shared Hostinger server (read-only checks first) and a host Nginx step in §7.
  - `02`, `03`, `09`, STATUS and README are updated.
  - D-27 (shared mode) and D-28 (Hostinger chosen, database outside Canada) were added.
  - `CLAUDE.md` has a shared-server safety rule.

**Verified:**
- `docker compose config`:
  - `shared` resolves the 11 core services, publishing only `127.0.0.1:18080`, with caps and the subnet;
  - `standalone` resolves `nginx` on 80/443.
- The web image was built. Both templates pass `nginx -t`.
- The shared web container served `/healthz`, the SPA and `/api` on `127.0.0.1:18080` (proxying to the running gateway), with HSTS and the CSP.
- `host-site.conf.template` passes `nginx -t` on `nginx:1.24-alpine` with dummy certificates.
- `deploy.sh` mode detection: a missing profile is refused; shared mode uses 18080 or `CCS_HTTP_PORT`; standalone requires the certificates.
- `gen-prod-env.mjs` writes `COMPOSE_PROFILES=shared`.
- Nothing was run on the server.

---

## 2026-09-28: Go-live tooling and easier CI/CD

**Why:** the owner asked what external keys are needed (S3, Stripe and others), for help setting them up, and for easy CI/CD deployment.

**Added:**
- `docs/12-go-live-setup.md`: a step-by-step guide covering:
  - a Canadian VPS and its deploy key;
  - Cloudflare DNS, SSL Full (strict) and the origin certificate;
  - AWS S3, backups and SES in Montréal;
  - a Stripe restricted key (minimum permissions) and webhook, test before live;
  - the GitHub secrets and variables, the first deploy, and a checklist.
- `infra/scripts/gen-prod-env.mjs`: creates `.env.production` with fresh production secrets, the domain, and SES SMTP in Montréal.
- `infra/aws/setup-aws.sh`: one command creates, in `ca-central-1`:
  - a media bucket: private, SSE-S3, TLS-only, versioned, CORS for the domain, non-current versions purged after 30 days;
  - a backup bucket: 30-day retention;
  - least-privilege IAM users (the backup key cannot delete);
  - access keys written into `.env.production`;
  - optionally, an SES identity with the DKIM/SPF/DMARC records to add.
- `deploy.yml` changes:
  - `.env` and the Cloudflare origin certificate are written from the GitHub secrets `PRODUCTION_ENV`, `CF_ORIGIN_CERT` and `CF_ORIGIN_KEY`, so settings are managed in one place;
  - secrets are passed through the environment, not interpolated into scripts;
  - clear errors when the VPS secrets are missing;
  - a **Seed initial data** option for the first deploy, and a public `/healthz` check.
- Payment config: production also rejects Stripe restricted test keys (`rk_test_…`).

**Verified:**
- `gen-prod-env` output: permissions 600, git-ignored, correct values.
- The env-file merge used by `setup-aws.sh` updates and appends keys without touching other lines (including base64 values).
- Shell syntax and workflow YAML are valid.
- The AWS script itself was not run (it needs the owner's AWS account).

## 2026-09-28: Stripe only, Canadian legal documents, Canadian data residency

**Why:** the owner confirmed three things: Stripe as the payment gateway; terms written for a Canadian company only; and strict data handling, with media stored only on Canadian servers.

**Payments:**
- The Moneris stub and its settings were removed.
- Production refuses the mock provider and Stripe test keys.
- Stripe Checkout now uses `locale: auto` (English/French) and expires sessions after 30 minutes.
- New unit test `services/payment-service/test/stripe-webhooks.test.ts` (8 checks) signs events with the Stripe library: genuine events are accepted; tampered, foreign-signed and unsigned events are rejected; the four handled event types are recognised. CI runs `npm test`.

**Legal:** the Terms, Privacy Policy and Casting Visibility Consent were rewritten as v2026.2 for a Canadian company, in `services/account-service/src/legal-documents.ts`. They cover:
- PIPEDA, Québec Law 25, CASL and provincial consumer protection;
- CAD with GST/HST, Stripe, and no auto-renewal;
- storage in Canada, with cross-border disclosure for Stripe, email and Cloudflare;
- retention, the Privacy Commissioner, and an 18+ age limit.

The seed publishes them and retires older versions. Bracketed items need business or counsel input.

**Data residency and minimisation:**
- **Media:** in staging and production the media service accepts only AWS S3 in `ca-central-1`/`ca-west-1`, with no custom endpoint and SSE required. It verifies the bucket's real region at startup.
- **Backups:** `backup.sh` verifies the backup bucket is in Canada before every upload.
- **Photographs:** stored originals are re-written without EXIF/GPS.
- **Retention:** a new hourly job deletes abandoned (24 h), rejected (24 h) and failed (7 days) uploads.

**Found:** Hostinger VPS has no Canadian data centre, which conflicts with Canadian storage of the database. This is recorded as a blocking hosting decision.

**Verified:**
- Typecheck is clean.
- Payment unit tests pass 8/8.
- The residency guard refuses a US region, a custom endpoint and missing SSE, and accepts `ca-central-1` and `ca-west-1`.
- The new legal versions are served as current.
- The smoke test passes **77/77**. The new checks confirm the test photo carries EXIF before upload and the stored original has none.

## 2026-09-28: Casting calls removed

**Why:** the owner clarified the business model. The studio doesn't hire for posted roles or publish requirements. Directors and producers view talent profiles, and the studio contacts talent if a production is interested.

**Removed:**
- **Public site:** the "Productions casting now" section, the "Casting Calls" header link and the "productions casting now" count. The footer's "Post a casting call" became "Find talent for a production".
- **Talent studio:** the Casting Calls navigation and pages, applying and withdrawing, and the casting-call block and count on the dashboard. The dashboard now explains *how productions find you*, with a link to the casting-profile preview.
- **Admin:** the Casting calls navigation, editor, applications and matching. The dashboard KPI became "Conversations awaiting reply". Messaging no longer links to casting calls.
- **Backend:**
  - `/hiring/opportunities*`, `/hiring/admin/requirements*` and `/hiring/admin/applications/*`;
  - the casting-call fields in hiring stats, and casting calls in image-URL sync and library usage;
  - the `CastingRequirementCreated` event and the casting-call seed data;
  - the public `opportunities/featured` route and casting access to requirements and applications at the gateway.
- **Migration** `003_remove_casting_calls.sql` drops `applications`, `casting_requirements` and `threads.requirement_id`.

**Changed:**
- The talent email preference "New casting calls" is now **"Announcements"**, and admin announcements sent by email respect it.
- The homepage copy now says that directors and producers browse profiles and the casting team makes contact.

**Kept:** talent search and talent profiles for directors and producers (`casting` accounts), Messages, and each casting role's own registration requirements.

**Verified:** typecheck is clean. The seed runs on the migrated database. The smoke test passes 75/75, with a new check that the casting-call endpoints are gone (404 for talent, 401 for the old public teaser). The homepage text contains no casting calls.

## 2026-09-28: Panel gaps closed (announcements, thread close, consent withdrawal, CSV export, builder drag-and-drop, rich text)

**Why:** an audit of both panels found six features that were supported by the backend or implied by the brief but had no UI. The owner asked for them to be fixed one after another.

1. **Admin announcements:** new page `/admin/notifications`.
   - Audiences: all talent, talent active in a casting role (new `GET /hiring/admin/audiences/role/:roleId`), or selected people via user search.
   - Optional email, a preview, a confirmation step, and history from `GET /accounts/admin/audit?action=admin.broadcast_sent`.
   - The broadcast now records `audienceLabel`, body, link and email in its audit entry.
2. **Close conversation:** staff get a "Close conversation" button in the inbox. Closed status is shown in the list and header, and a reply reopens the thread. Closing is audited (`casting.thread_closed`) and returns 404 for unknown threads.
3. **Consent withdrawal:** talent can withdraw consents in Settings, after an explanatory confirmation.
   - `/internal/profiles/batch` now returns `castingVisible` (false when there is no active Casting Visibility Consent).
   - Casting professionals no longer see such talent in search, matches or profiles.
   - Admins see a "Hidden from casting" marker, and the talent's casting preview shows a banner.
4. **CSV export:** "Export CSV" on Users, Registrations and Payments (`lib/csv.ts`, `ExportButton`).
   - All pages matching the current filters are exported.
   - Output is RFC 4180 quoted with a UTF-8 BOM for Excel.
   - Values that start with `= + - @` are neutralised so they can't run as formulas.
5. **Form builder:**
   - native drag-and-drop for fields (within or across sections, or onto a step), sections and steps, with a gold drop indicator;
   - a "Section" select in the field inspector moves a field between sections or steps;
   - step captions raised to 14px.
6. **Rich text:** a new WYSIWYG `RichTextEditor` (bold, italic, bulleted and numbered lists, links; pasting strips HTML).
   - Values are stored as a safe markdown subset, never HTML. `@ccs/shared/form-engine/rich-text.ts` provides `richTextToHtml` (escape-first), `richTextToPlain` and `escapeRichText`.
   - Length rules count the visible text.
   - Formatted text is rendered in the form review, the admin profile view and the casting portfolio.

**Verified:**
- Typecheck is clean.
- The smoke test has **75/75** passing. The 10 new checks cover:
  - the role audience;
  - a broadcast arriving in-app, and its history;
  - a thread closing and then reopening on reply;
  - consent withdrawal hiding the talent from casting, and re-accepting restoring them;
  - paging for the export.
- In the browser:
  - Notifications page, including the role audience count;
  - thread close;
  - drag reordering and moving a field between sections (drag events dispatched in the page; automated mouse input can't start a native drag);
  - the rich-text editor: a typed `<script>` stays text, `javascript:` links are dropped, and formatting survives the save/restore cycle;
  - CSV generation (run in the page; no file downloaded).

## 2026-09-28: Deployment setup and CI/CD

**Why:** the owner asked for the deployment setup, easy updates, and CI/CD.

**What was added:**
- `Dockerfile`: a single multi-stage build (Node 22 Alpine) for every service; `media-service` gets ffmpeg; images run as the non-root `node` user. A `web` target builds Nginx with the web app.
- `infra/nginx/templates/default.conf.template`:
  - HTTPS with a Cloudflare origin certificate, HTTP→HTTPS redirect;
  - `/api` proxy, SPA fallback, cached assets, `/healthz`;
  - HSTS, the CSP and other security headers; the real client IP from Cloudflare.
- `docker-compose.yml` (production/staging):
  - only Nginx exposes ports;
  - each service gets only its own secrets;
  - healthchecks, restart policies, log rotation, dropped capabilities;
  - separate `media-worker`, a nightly `backup` job, and an optional `clamav` profile.
- `.env.production.example`.
- `infra/backup/` (`backup.sh`, `restore.sh`): nightly `pg_dump` of the 5 databases to a separate S3 bucket (SSE on by default), and restore of a set or a single DB.
- `infra/deploy/deploy.sh`: pull, restart, wait for `/healthz`, automatic rollback; `rollback` argument.
- `infra/deploy/server-setup.sh`: one-time Ubuntu hardening and Docker install.
- `.github/workflows/ci.yml`: typecheck, build, the full stack and the end-to-end smoke test on every push and pull request; image build check on pull requests.
- `.github/workflows/deploy.yml`: after CI passes on `main`, build and push 8 images to GHCR (tagged with the git SHA and `latest`), then deploy over SSH. Manual redeploy and rollback by tag. Disabled until `DEPLOY_ENABLED=true`.
- `.gitignore`: `certs/` and the deploy tag files; `.env.production.example` is tracked. `.dockerignore` excludes docs, `.github` and certs.
- `docs/11-deployment.md` rewritten from a plan into the actual runbook.

**Fixed during testing:** `S3_SSE` and the backup SSE can now be turned off by leaving them empty (needed for S3-compatible stores). The default is still AES256.

**Verified locally:**
- All 8 images built. Native modules (sharp, argon2) and ffmpeg work inside them.
- The full production stack ran with `APP_ENV=staging` behind Nginx over HTTPS.
- The seeds ran in the containers, and the **smoke test passed 69/69** (real HLS transcoding included). The CSP and HSTS headers were present.
- A backup uploaded all 5 dumps, and a restore of `ccs_payment` worked.
- The shell scripts and workflow YAML were syntax-checked.

**Not verified:** the workflows haven't run on GitHub yet, because this work hasn't been pushed. There is no real VPS yet.

## 2026-09-28: "Pearl Cinema" redesign and image-rights system (third design brief)

**Why:** the owner supplied a third design brief. It asks for a bright luxury editorial look with no dark theme, a new palette and fonts, far fewer photographs, and documented commercial rights for every image.

**Design:**
- New tokens:
  - Pearl White `#FCFBF7`, Warm Ivory `#F6F0E5`;
  - Champagne Gold `#C89B3C`, Soft Gold `#D6B66A`;
  - Muted Burgundy `#7A3540`, Warm Taupe `#81796D`.
- Fonts are now DM Serif Display + Manrope; Cormorant Garamond and Cinzel are removed.
- Corners, shadows and gradients reduced. Selected states use burgundy.
- Dark surfaces removed: the footer, film strip, lightbox, toasts and the dark photo heroes are all light now.
- Homepage rebuilt with at most three photographs: hero, production photograph and an optional closing image.
  - Roles appear as a typographic index; casting calls as a call sheet; "how it works" as a light film strip.
  - The intro title sequence is gone.
- Sign-in and sign-up now use a typographic brand panel instead of photographs.
- Casting-category lists, the "Register as" page, role rows, dashboard casting calls and the casting-calls list no longer show images.
- Role, requirements and casting-call pages have light headers with at most one image.
- The dashboard onboarding shows a typographic progress panel instead of a stock portrait.
- Transactional emails restyled to the light palette.

**Image rights:**
- New hiring tables `brand_images` (rights record per image) and `site_image_slots`.
- New columns `roles.cover_image_id` and `casting_requirements.cover_image_id`. Migration `002_brand_images.sql` moves existing covers into the library as placeholders.
- `cover_image_url` is now the *resolved servable URL*. `syncImageUrls()` maintains it; it runs at startup, after edits and every 15 minutes, so expired licences stop showing.
- Rules:
  - real images must be uploaded (no external links);
  - they need an origin, copyright owner and licence type;
  - placeholders are hidden in production;
  - in-use images cannot be archived.
- New endpoints: `/hiring/admin/images*`, `/hiring/admin/site-images*`, and public `/hiring/site/images`. Media accepts a new admin-only upload context, `site`.
- New admin page **Imagery & rights** (`/admin/imagery`). Role and casting-call editors now choose covers from the library.
- The web app has no hard-coded image URLs any more (`lib/photos.ts` exposes only helpers and `useSiteImages`).

**Verified:**
- Typecheck is clean.
- The smoke test now has 65 checks, all passing. The new checks cover:
  - public slots;
  - refusal without rights;
  - adding a licensed image;
  - serving a role cover from the library;
  - in-use archive blocked;
  - expired licence not served.
- Browser review: homepage (desktop and mobile), sign-in, studio dashboard, casting calls, Imagery & rights page, email.

## 2026-09-28: Project documentation

- Added `docs/`, a full documentation set: status, changelog, decisions, product, architecture, local development, API reference, data model, form engine, registrations and payments, media, security and privacy, frontend, deployment plan.
- Added `CLAUDE.md` at the repo root. It carries the standing rule to update the docs with every change.
- The README now points to `docs/`, and its smoke-test count is corrected to 56.
- Recorded a newly found gap: transactional emails still use the first, dark design (STATUS P1).

## 2026-09-28: Official logo replaced

- The new official logo supplied by the business is stored at `infra/brand/ccs-logo-source.png`.
- Every brand file in `apps/web/public/brand/` was regenerated with `node infra/scripts/brand-assets.cjs apps/web/public/brand`. The script only trims, crops and resizes; the artwork is never redrawn.
- Layout fixes that came with the new logo:
  - the admin sidebar logo no longer overlaps its caption;
  - the mobile header shows the wordmark;
  - the builder's responsive CSS order is fixed;
  - the inspector sticks while scrolling;
  - the roles table no longer cramps.

## 2026-09-28: Redesign to a light editorial system, and profile-first flow

- The first dark "cinematic" UI was rejected as looking AI-generated. The whole design system was rebuilt:
  - warm ivory base with the logo's gold;
  - large, readable type (body 17px);
  - sentence-case labels;
  - no pills, glass effects or decorative gradients;
  - photography-led, editorial layouts.
- The mandatory talent flow is enforced: account → Master Profile (must be 100%) → register as → role requirements → role form + media → review (with media thumbnails) → payment → active.
  - Backend: `POST /hiring/me/registrations` returns `422 profile_incomplete` until the Master Profile is complete.
  - Frontend: a profile gate, an onboarding journey, and a locked navigation.
- The smoke test gained a check for this rule, bringing it to 56 checks.

## 2026-09-28: Admin panel

- Built:
  - dashboard;
  - users and staff creation;
  - casting roles (pricing, validity, imagery, requirements);
  - the visual form builder (steps, sections and fields; inspector; conditional logic; preview; publish, versions and restore);
  - registrations and verification;
  - payments with a refund drawer;
  - casting calls with matching;
  - talent search and profiles;
  - messages, media review, privacy & legal, audit log and settings.

## 2026-09-28: Web app v1 and backend v1

- Monorepo with npm workspaces:
  - `packages/shared`: config, errors, database/migrations, event bus, audit, pricing, form engine;
  - five services plus the API gateway;
  - `apps/web`.
- Local infrastructure: `docker-compose.dev.yml` runs Postgres 17 (5 databases), Redis 7, SeaweedFS (S3-compatible) and Mailpit.
- Seed data:
  - a super admin;
  - three legal documents (v2026.1);
  - the Master Profile form;
  - 8 casting roles with forms, priced in CAD with 13% HST;
  - 4 open casting calls.
- End-to-end smoke test `infra/scripts/smoke.mjs`.
