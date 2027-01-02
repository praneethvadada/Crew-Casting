# Frontend (apps/web)

React 19, React Router 8 (data router), TanStack Query 5 and Vite 8. It uses hand-written CSS with design tokens and no UI framework. Video playback uses `hls.js`.

## Structure

```
apps/web/
  index.html                 font (Inter), favicon
  public/brand/              generated logo/mark/wordmark/icons — do not edit by hand
  vite.config.ts             /api proxy → :4000; consumes @ccs/shared source ("development" condition)
  src/main.tsx               QueryClient, AuthProvider, ToastProvider, router
  src/router.tsx             all routes; RequireAuth (talent vs staff)
  src/lib/
    api.ts                   fetch wrapper: in-memory access token, auto refresh on 401, ApiError
    auth.tsx                 AuthProvider / useAuth (login, signup, logout, refresh on load), isStaff()
    queries.ts               shared TanStack queries (profile, roles, registrations, notifications, threads, asset)
    upload.ts                uploadFile (presign → XHR PUT with progress → complete), waitForProcessing, fetchAssets
    pricing.ts               client mirror of quote()
    format.ts                money/date formatting, STATUS labels
    photos.ts                photo() sizing helper for the admin image library (the theme shows no website photographs)
    csv.ts                   CSV export helpers (all pages, quoting, formula-injection guard)
    hooks.ts                 useReveal (IntersectionObserver + MutationObserver), misc
  src/components/
    Brand.tsx                Logo, Mark, Lockup — always the official artwork (/brand/ccs-*.png)
    RoleCard.tsx             one casting role as a card: icon, name, tagline, validity (price only while monetization is on)
    SiteChrome.tsx           public header and footer (white header, light grey footer: logo + statement, three link columns)
    ui.tsx                   Status, Spinner, PageLoading, Photo, Modal, Toast, Ring, Empty, ErrorNote, Confirm
    Media.tsx                VideoPlayer (hls.js with auth), Lightbox, AssetThumb
    Icon.tsx                 outline icon set (rounded 1.8px strokes), IconTile (icon in a soft blue circle), ROLE_ICONS (the icons an admin can give a role)
  src/forms/
    FormWizard.tsx           the wizard used for Master Profile, role forms and admin preview:
                             progress rail (completion %, "Step X of N"), per-step save, "Save & continue later",
                             review step with media thumbnails, server error mapping
    FieldRenderer.tsx        renders every field type
    MediaField.tsx           upload widget for media fields (progress, processing state, remove/reorder)
    RichTextEditor.tsx       WYSIWYG rich text editor + RichText display (safe markdown subset)
  src/pages/public/          Landing, Roles, RoleDetail, Legal, Auth (Login/Signup/Forgot/Reset)
  src/pages/studio/          Talent Studio pages
  src/pages/admin/           Admin panel pages (+ kit.tsx shared admin UI, Inspector.tsx for the builder)
  src/styles/                tokens, base, components, layout, landing, forms, studio, admin
```

## Routes

**Public:**

| Route | Page |
|---|---|
| `/` | Landing |
| `/casting-roles` | Role catalogue (only while casting roles are on; redirects home otherwise) |
| `/casting-roles/:slug` | Role detail |
| `/legal/:type` | Legal document |
| `/login`, `/signup`, `/forgot-password`, `/reset-password` | Auth |
| `/admin/login` | Staff sign-in |

**Talent Studio** (`/studio`, signed-in talent; staff are redirected to `/admin`):

| Route | Page |
|---|---|
| `/studio` | Home: an onboarding journey until the profile is complete, then the workspace (profile header, a "My studio" grid of link tiles, roles, messages, notifications) |
| `/studio/verify-email` | Enter the OTP. Shows whether the code went out: after sign-up (router state from `/auth/signup`'s `verificationEmail`) and after each resend. When it was not sent, a red "Code not sent" notice gives the reason and a "Try sending again" button; a resend that worked shows a green notice with the time |
| `/studio/profile`, `/studio/profile/complete` | Master Profile wizard, then its completion screen |
| `/studio/register` | **Register as**: choose a role (behind the profile gate). `/studio/register*`, `/studio/roles`, `/studio/registrations*` and `/studio/payments*` need casting roles on (`RolesOnly`), otherwise they redirect to `/studio` |
| `/studio/register/:slug` | Role requirements and media list, then start |
| `/studio/roles` | My casting roles (`/studio/registrations` redirects here) |
| `/studio/registrations/:id` | Role form wizard → review → status |
| `/studio/registrations/:id/payment` | Quote and checkout |
| `/checkout/test` | Mock provider checkout (development only) |
| `/studio/registrations/:id/activation` | Payment result, "role active" moment |
| `/studio/casting-profile` | How casting sees me |
| `/studio/messages`, `/studio/messages/:id` | Inbox |
| `/studio/payments`, `/studio/payments/:id/receipt` | Payment history, printable receipt |
| `/studio/notifications`, `/studio/settings`, `/studio/media` | Notifications; settings (password, sessions, email preferences, privacy requests, data export); Portfolio (images, videos and reels with upload buttons; `?add=image|video|reel` scrolls to an upload card, `?show=…` pre-selects a filter, `?q=` searches) |

- **Navigation:** Home · My profile · My casting roles 🔒 · Messages. The locked items open once the Master Profile is complete. On mobile the navigation is a bottom tab bar.
- **Banner:** an email-verification banner shows until the email is verified.

**Admin** (`/admin`, staff):

| Route | Page |
|---|---|
| `/admin` | Dashboard |
| `/admin/users`, `/admin/users/:id` | Users: each row has a **More** menu (View profile, Notes). The user page has Overview, Master Profile, Role registrations, Media, Payments (the role tabs only while casting roles are on), **Notes** and History |
| `/admin/roles`, `/admin/roles/:id` | (Casting roles on only.) Casting roles (Enabled / Disabled switch per role): icon, pricing (when monetization is on), validity, requirements, form |
| `/admin/forms`, `/admin/forms/:id` | Form builder |
| `/admin/imagery` | Imagery & rights: image library and rights records (kept for later; the current theme shows no photographs) |
| `/admin/registrations`, `/admin/registrations/:id` | Registrations and verification (casting roles on only) |
| `/admin/payments` | Payments, with a detail and refund drawer (monetization and casting roles on only) |
| `/admin/talent`, `/admin/talent/:userId` | Talent search and profiles |
| `/admin/messages` | Messages (staff can close a conversation) |
| `/admin/notifications` | Announcements to talent (all, by role, selected people), with history |
| `/admin/media` | Media review |
| `/admin/compliance` | Privacy & legal |
| `/admin/audit` | Audit log |
| `/admin/categories` | Talent categories: enable/disable, rename, add, reorder, single or multiple choice |
| `/admin/settings` | Settings |

- **Sidebar groups:** Overview · People · Casting setup · Operations · Governance.
- **Casting professionals** (directors, producers) see only Talent search and Messages, and are sent to `/admin/talent`.

## Data and auth patterns

- **Tokens:**
  - The access token is kept **in memory only** (`tokenStore`).
  - On page load, `AuthProvider` calls `POST /auth/refresh`, using the httpOnly cookie to restore the session.
  - A 401 triggers one refresh and a retry.
- **Server data:** TanStack Query holds all server state. Mutations invalidate the relevant keys.
- **Forms:** validated client-side with the same `@ccs/shared/form-engine` as the server, and the server's field errors are mapped back onto fields.
- **Uploads:** files go straight to S3 via a presigned PUT (`lib/upload.ts`), and the form stores asset IDs.

## Design system — "Sky blue" (2026-12-21, from the client's app screens)

It replaced "Fresh green" (2026-12-09), which replaced "Pearl Cinema". Every new screen must follow these rules.

1. **Colour** (`src/styles/tokens.css`). The client's split is 55% white, 25% light grey, 15% sky blue, 5% soft grey. The token family keeps the `--sky-` prefix.

   | Role | Token | Value |
   |---|---|---|
   | Fills: primary buttons, active tab bar, banner | `--sky` | `#3db8f6` |
   | Hover on solid sky | `--sky-hover` | `#2aa7ee` |
   | Text on a sky fill (dark navy) | `--on-sky` | `#0f2d45` |
   | Blue as TEXT or icon on white (AA contrast) | `--sky-deep` | `#0b6a9e` |
   | Outline icons on grey tiles | `--sky-icon` | `#2aa7ee` |
   | Icon circles, avatars, selected backgrounds | `--sky-soft` | `#d6eefc` |
   | Hover and selected rows | `--sky-tint` | `#e8f5fe` |
   | Page background, tiles, table heads (light grey) | `--bg`, `--sky-wash` | `#f1f2f6` |
   | Secondary buttons, tags (soft grey) | `--soft-grey` | `#e4e5ea` |
   | Cards | `--white` | `#ffffff` |
   | Text | `--ink`, `--ink-2`, `--ink-3` | `#1b1f27`, `#3a414d`, `#5b6270` |
   | Lines | `--line`, `--line-strong` | `#e4e5ea`, `#cfd3db` |
   | Status (text on a soft background) | `--ok`, `--warn`, `--danger`, `--info` | each with a `-bg` variant |

   **There is no dark theme.** Sky blue marks the main action and active states. White text is never put on sky blue (it fails contrast): use `--on-sky`.
2. **Type:** Inter only (400 to 800). Headings are bold with tight tracking; body 17px, small text at least 15px, the smallest labels 14px. Sentence case everywhere (the tab and tile names follow the client's wording, for example "My Professional Profile"). An `em` inside a heading is blue (`--sky-deep`), not italic.
3. **Shape:** cards are white with a 1px `--line` border and a 16–22px radius, controls 12px, badges and search fields fully rounded. Almost no shadow.
4. **Icons:** outline icons (`Icon`, rounded 1.8px strokes), sky blue on the grey tiles, in a soft blue circle (`IconTile`) on cards. Each casting role has an admin-chosen `icon` instead of a cover photograph.
5. **No photographs on the website.** The only images are people's own uploads (headshots, images, videos, reels). The admin image library is kept for later use, but nothing reads it.
6. **Studio shell** (`StudioLayout.tsx`): a white header with the logo lockup, a "Search your portfolio" field, the bell and the round **M** member button (it shows the member's picture once they have one), and a tab row under it: Home, Portfolio, Upload images, Upload videos, Upload reels (a blue bar marks the active tab). The M menu lists My Master Profile, My casting roles, Messages, Preview my casting profile, Payments (only when monetization is on), Settings & privacy, then the planned items as disabled rows (Events, Post, Note, Group: "Soon"; Writings: "To be decided"), then Sign out. On phones the tab row and search are hidden and a bottom bar shows Home, Portfolio, Roles, Messages.
7. **Home** (`Dashboard.tsx`) once the Master Profile is complete: a sky blue banner ("Where Talent Meets Opportunity."), the profile card (picture, Name (official), Credit name (official) = the stage name from the Master Profile, City / state / country, "Joined: Member no. N", and the Roles editor), the **My Professional Profile** grid of grey tiles (images, reels, videos, portfolio, Master Profile, casting roles, casting profile, messages, settings, and payments when monetization is on), a "Coming soon" row (My Credits, My Jobs, Auditions, My Network), a "Find auditions and jobs" search (a preview: it only shows a "coming soon" message), then the existing roles, messages and notifications.
8. **Patterns:**
   - `role-card` in a `role-grid` (casting roles);
   - `tile` in a `tile-grid` (studio links; grey tiles on Home);
   - `step-card` (how it works);
   - `badge` (small label), `tag-soft` (grey tag) and `status` (state badge);
   - `hero-banner`, `profile-card`, `chip` (role chips), `upload-card` (Portfolio);
   - `cta-card` (sky blue call to action);
   - `a-card` and `kpi` (admin).
9. **Motion:** short fade-and-rise reveals (`useReveal`) and a hover lift on cards. `prefers-reduced-motion` is respected.
10. **Readable controls:** inputs are 54px tall, buttons 16px text. The layout must work at phone width (no horizontal scroll); breakpoints are around 980px and 960px.
11. **Logo:** the red "C" artwork (transparent PNG at `infra/brand/ccs-logo-source.png`; variants in `/brand/` come from `infra/scripts/brand-assets.cjs`), never redrawn or recoloured, and its drop shadow must stay (it is stored as transparency). Brand URLs carry `?v=2` for cache busting. The lockup is the mark plus the wordmark image.
12. **Emails:** table-based layout in the same palette (white card on the light grey, sky blue button with navy text, system sans-serif).

**Final visual test.** Before a screen is done, ask:
- Is the type comfortably readable, on a phone too?
- Is sky blue used for the main action and active states only, with dark text on it?
- Do the cards, icons and spacing line up?

Stylesheets:

| Stylesheet | Covers |
|---|---|
| `tokens.css` | Palette, font, radii |
| `base.css` | Type scale, layout helpers, motion |
| `components.css` | Buttons, icon tiles, inputs, tables, modals, status and badges, callouts |
| `layout.css` | Header, footer, studio shell and tab bar, admin shell, KPI tiles. **Footer:** a grid with the brand block (88px logo linked home, a one-line statement) and three link columns (Talent, Productions, Company). It becomes the brand block plus 3 columns below 960px, and 2 columns below 600px. |
| `landing.css` | Public pages: hero, role and tile cards, steps, call to action, auth, role detail |
| `forms.css` | Wizard, media fields, lightbox |
| `studio.css` | Talent pages |
| `admin.css` | Admin pages, form builder, imagery |

## Placeholder content to replace

- **Legal text:** the seeded legal documents are drafts. Replace them from `/admin/compliance` by publishing a new version.

## Monetization (2026-12-03)
- The site passcode screen (`components/SiteGate.tsx`) was removed on 2026-12-31 (D-38): the app opens straight to the public pages.
- `lib/monetization.ts` (`useMonetization`) reads the public setting; it counts as off until loaded. Every amount and payment wording is conditional on it. `components/MonetizedOnly.tsx` redirects the payment routes, and `Status` relabels payment statuses while off. New screens that show money must use the hook.

### Casting roles switch (2026-12-22)
- `lib/features.ts` (`useCastingRoles`) reads `castingRolesEnabled` from the same public setting (query key `['public-settings']`); it counts as off until loaded, and it is **off by default**. `components/RolesOnly.tsx` redirects the role routes (public `/casting-roles*`, studio `register*`, `roles`, `registrations*`, admin `roles*`, `registrations*`) while it is off. `useMonetization` is also off while it is off.
- Anything that names a casting role, a registration, a role fee or a renewal must be conditional on `useCastingRoles().on`. What takes the place while off: category chips (Home, casting profile, admin user page), "Talent by category" (admin dashboard), a Profile tab instead of Roles on phones, a landing page and sign-up panel about a profile found by category. Registration, expiry and payment notifications are filtered out of the member's list (`useNotifications`).
- The member "Roles" row on Home (Actor, Crew, own role) is a separate feature and always shows.

### More menu, card tables and notes (2026-12-22)
- **`MoreMenu`** (`pages/admin/kit.tsx`): a "More" button with a drop-down, `items = [{ key, label, icon?, count?, danger?, onSelect }]`. The menu is drawn in a portal with `position: fixed`, so a table that scrolls sideways never clips it. It flips upward near the bottom of the window, supports arrow keys, Home, End and Escape (focus returns to the button), and at 720px and narrower opens as a bottom sheet with a backdrop and 56px rows. Use it for any list row that needs more than one extra action.
- **Card tables:** `<table className="table cards">` with a `data-label` on each cell becomes a stack of cards at 720px and narrower (the header row is hidden, each cell shows its label, and the cell with class `cell-more` sits in the card's top-right corner). `table compact` trims cell padding for tables with many columns. The `cell-more` / `col-more` column is pinned to the right edge while a wide table scrolls. A person's email wraps inside a card instead of being cut off.
- **Notes** (`pages/admin/UserNotes.tsx`): `NoteBody` (plain-text display of the blocks), `NoteEditor` (title and blocks, no images), `UserNotes` (list, add, edit, delete) and `NotesDrawer` (a `Drawer` that is full width on a phone and asks before discarding typed text). The same `UserNotes` list is the Notes tab on the user page. On a phone every control in the drawer is at least 44px tall, and at 320px the block header wraps instead of running off the card.

### Tab icon, SEO and sharing

`index.html` carries the favicon (`/favicon.ico` plus PNG 32/48 and the 180px Apple icon), canonical link, Open Graph and Twitter tags (share image `/brand/og-image.png`, 1200x630), the web manifest and the theme colour. `robots.txt` blocks `/studio`, `/admin`, `/api`; `sitemap.xml` lists the public pages. All icons and the share image are produced by `node infra/scripts/brand-assets.cjs apps/web/public/brand` (`favicon.ico` is written to `apps/web/public/`). When the artwork changes, bump the `?v=` number in `index.html`, `site.webmanifest` and `Brand.tsx`. The canonical, share and sitemap URLs name `https://canadacastingstudio.com`; change them if the domain changes.

### Password fields

Use `PasswordInput` (not a bare `<input type="password">`) for every password box so members can show or hide what they typed with the eye button. `TextField` does this automatically when `type="password"`.
