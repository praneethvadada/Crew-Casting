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
    SiteChrome.tsx           public header and footer (white header, green-wash footer: logo + statement, three link columns)
    ui.tsx                   Status, Spinner, PageLoading, Photo, Modal, Toast, Ring, Empty, ErrorNote, Confirm
    Media.tsx                VideoPlayer (hls.js with auth), Lightbox, AssetThumb
    Icon.tsx                 outline icon set (rounded 1.8px strokes), IconTile (icon in a soft green circle), ROLE_ICONS (the icons an admin can give a role)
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
| `/casting-roles` | Role catalogue |
| `/casting-roles/:slug` | Role detail |
| `/legal/:type` | Legal document |
| `/login`, `/signup`, `/forgot-password`, `/reset-password` | Auth |
| `/admin/login` | Staff sign-in |

**Talent Studio** (`/studio`, signed-in talent; staff are redirected to `/admin`):

| Route | Page |
|---|---|
| `/studio` | Home: an onboarding journey until the profile is complete, then the workspace (profile header, a "My studio" grid of link tiles, roles, messages, notifications) |
| `/studio/verify-email` | Enter the OTP |
| `/studio/profile`, `/studio/profile/complete` | Master Profile wizard, then its completion screen |
| `/studio/register` | **Register as**: choose a role (behind the profile gate) |
| `/studio/register/:slug` | Role requirements and media list, then start |
| `/studio/roles` | My casting roles (`/studio/registrations` redirects here) |
| `/studio/registrations/:id` | Role form wizard → review → status |
| `/studio/registrations/:id/payment` | Quote and checkout |
| `/checkout/test` | Mock provider checkout (development only) |
| `/studio/registrations/:id/activation` | Payment result, "role active" moment |
| `/studio/casting-profile` | How casting sees me |
| `/studio/messages`, `/studio/messages/:id` | Inbox |
| `/studio/payments`, `/studio/payments/:id/receipt` | Payment history, printable receipt |
| `/studio/notifications`, `/studio/settings`, `/studio/media` | Notifications; settings (password, sessions, email preferences, privacy requests, data export); media library |

- **Navigation:** Home · My profile · My casting roles 🔒 · Messages. The locked items open once the Master Profile is complete. On mobile the navigation is a bottom tab bar.
- **Banner:** an email-verification banner shows until the email is verified.

**Admin** (`/admin`, staff):

| Route | Page |
|---|---|
| `/admin` | Dashboard |
| `/admin/users`, `/admin/users/:id` | Users |
| `/admin/roles`, `/admin/roles/:id` | Casting roles: icon, pricing (when monetization is on), validity, requirements, form |
| `/admin/forms`, `/admin/forms/:id` | Form builder |
| `/admin/imagery` | Imagery & rights: image library and rights records (kept for later; the current theme shows no photographs) |
| `/admin/registrations`, `/admin/registrations/:id` | Registrations and verification |
| `/admin/payments` | Payments, with a detail and refund drawer |
| `/admin/talent`, `/admin/talent/:userId` | Talent search and profiles |
| `/admin/messages` | Messages (staff can close a conversation) |
| `/admin/notifications` | Announcements to talent (all, by role, selected people), with history |
| `/admin/media` | Media review |
| `/admin/compliance` | Privacy & legal |
| `/admin/audit` | Audit log |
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

## Design system — "Fresh green" (2026-12-09, chosen by the client)

The earlier "Pearl Cinema" theme (ivory, champagne gold, burgundy, serif headings and photographs) was replaced by a clean app-style theme. Every new screen must follow these rules.

1. **Colour** (`src/styles/tokens.css`):

   | Role | Token | Value |
   |---|---|---|
   | Actions, active states, icons | `--green` | `#4f7a3a` |
   | Hover on solid green | `--green-hover` | `#426830` |
   | Green text on white (AA contrast) | `--green-deep` | `#3a5e2a` |
   | Icon circles, avatars, selected backgrounds | `--green-soft` | `#dcebcd` |
   | Hover and selected rows | `--green-tint` | `#eaf3e2` |
   | Alternate sections, table heads, sidebars | `--green-wash` | `#f5f8f2` |
   | Page and card background | `--white` | `#ffffff` |
   | Text | `--ink`, `--ink-2`, `--ink-3` | `#1c1f1b`, `#3f453d`, `#636a60` |
   | Lines | `--line`, `--line-strong` | `#e6e9e2`, `#cfd6c8` |
   | Status (text on a soft background) | `--ok`, `--warn`, `--danger`, `--info` | each with a `-bg` variant |

   **There is no dark theme.** Green marks the main action and active states; most of every page stays white or the soft green wash.
2. **Type:** Inter only (400 to 800). Headings are bold with tight tracking; body 17px, small text at least 15px, the smallest labels 14px. Sentence case everywhere. An `em` inside a heading is green, not italic.
3. **Shape:** cards are white with a 1px `--line` border and a 16px radius (`--r`), controls 12px (`--r-control`), badges fully rounded. Almost no shadow: a hover lift on cards, and popovers and modals.
4. **Icons:** outline icons (`Icon`, rounded 1.8px strokes). Cards and tiles show the icon inside a soft green circle (`IconTile`). Each casting role has an admin-chosen `icon` (Admin → Casting roles → Icon) instead of a cover photograph.
5. **No photographs on the website.** Pages are built from type, cards and icons. The only images are people's own uploads (headshots, galleries, reels) in the studio and the casting profile. The admin image library (Imagery & rights) is kept for later use, but nothing reads it.
6. **Patterns:**
   - `role-card` in a `role-grid` (casting roles);
   - `tile` in a `tile-grid` (studio links and the home page preview);
   - `step-card` (how it works);
   - `badge` (small label) and `status` (state badge);
   - `cta-card` (green call to action);
   - `page-band` (studio page headers);
   - `a-card` and `kpi` (admin).
7. **Motion:** short fade-and-rise reveals (`useReveal`) and a hover lift on cards. `prefers-reduced-motion` is respected.
8. **Readable controls:** inputs are 54px tall, buttons 16px text. The layout must work at phone width (no horizontal scroll); breakpoints are around 980px and 960px. On phones the studio uses a bottom tab bar with icons.
9. **Logo:** always the official artwork from `/brand/`, never redrawn, recoloured or reinterpreted. Variants come from `infra/scripts/brand-assets.cjs`.
10. **Emails:** table-based layout in the same palette (white card on a soft green wash, green button, system sans-serif).

**Final visual test.** Before a screen is done, ask:
- Is the type comfortably readable, on a phone too?
- Is green used for the main action and active states only?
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

## Site gate and monetization (2026-12-03)
- `components/SiteGate.tsx` wraps the whole app: it asks `/site/status` and shows the passcode form while locked.
- `lib/monetization.ts` (`useMonetization`) reads the public setting; it counts as off until loaded. Every amount and payment wording is conditional on it. `components/MonetizedOnly.tsx` redirects the payment routes, and `Status` relabels payment statuses while off. New screens that show money must use the hook.
