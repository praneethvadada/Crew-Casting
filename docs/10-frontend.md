# Frontend (apps/web)

React 19, React Router 8 (data router), TanStack Query 5 and Vite 8. It uses hand-written CSS with design tokens and no UI framework. Video playback uses `hls.js`.

## Structure

```
apps/web/
  index.html                 fonts (Cormorant Garamond, Cinzel, Manrope), favicon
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
    photos.ts                placeholder photography (Unsplash) — replace with commissioned images
    hooks.ts                 useReveal (IntersectionObserver + MutationObserver), misc
  src/components/
    Brand.tsx                Logo, Mark, Lockup — always the official artwork (/brand/ccs-*.png)
    SiteChrome.tsx           public header/footer (footer uses .theme-dark)
    ui.tsx                   Status, Spinner, PageLoading, Photo, Modal, Toast, Ring, Empty, ErrorNote, Confirm
    Media.tsx                VideoPlayer (hls.js with auth), Lightbox, AssetThumb
    Icon.tsx                 inline SVG icon set
  src/forms/
    FormWizard.tsx           the wizard used for Master Profile, role forms and admin preview:
                             progress rail (completion %, "Step X of N"), per-step save, "Save & continue later",
                             review step with media thumbnails, server error mapping
    FieldRenderer.tsx        renders every field type
    MediaField.tsx           upload widget for media fields (progress, processing state, remove/reorder)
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
| `/studio` | Home: an onboarding journey until the profile is complete, then the workspace |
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
| `/studio/opportunities`, `/studio/opportunities/:id` | Casting calls, with apply and withdraw |
| `/studio/messages`, `/studio/messages/:id` | Inbox |
| `/studio/payments`, `/studio/payments/:id/receipt` | Payment history, printable receipt |
| `/studio/notifications`, `/studio/settings`, `/studio/media` | Notifications; settings (password, sessions, email preferences, privacy requests, data export); media library |

- **Navigation:** Home · My Profile · My Casting Roles 🔒 · Casting Calls 🔒 · Messages. The locked items open once the Master Profile is complete. On mobile the navigation is a bottom tab bar.
- **Banner:** an email-verification banner shows until the email is verified.

**Admin** (`/admin`, staff):

| Route | Page |
|---|---|
| `/admin` | Dashboard |
| `/admin/users`, `/admin/users/:id` | Users |
| `/admin/roles`, `/admin/roles/:id` | Casting roles: pricing, validity, imagery, requirements, form |
| `/admin/forms`, `/admin/forms/:id` | Form builder |
| `/admin/registrations`, `/admin/registrations/:id` | Registrations and verification |
| `/admin/payments` | Payments, with a detail and refund drawer |
| `/admin/opportunities`, `/admin/opportunities/:id` | Casting calls, applications and matches |
| `/admin/talent`, `/admin/talent/:userId` | Talent search and profiles |
| `/admin/messages` | Messages |
| `/admin/media` | Media review |
| `/admin/compliance` | Privacy & legal |
| `/admin/audit` | Audit log |
| `/admin/settings` | Settings |

- **Sidebar groups:** Overview · People · Casting setup · Operations · Governance.
- **Casting professionals** see only Talent search, Messages and Casting calls, and are sent to `/admin/talent`.

## Data and auth patterns

- **Tokens:**
  - The access token is kept **in memory only** (`tokenStore`).
  - On page load, `AuthProvider` calls `POST /auth/refresh`, using the httpOnly cookie to restore the session.
  - A 401 triggers one refresh and a retry.
- **Server data:** TanStack Query holds all server state. Mutations invalidate the relevant keys.
- **Forms:** validated client-side with the same `@ccs/shared/form-engine` as the server, and the server's field errors are mapped back onto fields.
- **Uploads:** files go straight to S3 via a presigned PUT (`lib/upload.ts`), and the form stores asset IDs.

## Design system — rules (business requirement)

The first dark design was rejected as "AI-generated looking". The current system is **light and editorial**, and every new screen must follow these rules:

1. **Colour:**
   - Warm ivory `#fbf7ef`, cream and sand surfaces, espresso ink `#231c15`.
   - Gold from the logo (`#b8862b`, deep `#8a6219`) for accents and CTAs; oxblood `#6f1f24` sparingly.
   - Dark (`.theme-dark`, espresso) only for **controlled contrast bands**: the footer, the film band, photo overlays, the lightbox. **Black must never dominate.**
2. **Type:**
   - **Body 17px**, small text ≥ 15.5px, the smallest labels 14px. Never tiny text.
   - Display type in Cormorant Garamond (fluid `clamp` sizes); UI in Manrope; Cinzel only for rare ceremonial caps.
3. **Tone:** sentence-case labels and buttons, and eyebrows styled as gold-rule + sentence case. Avoid all of these:
   - small uppercase labels;
   - pill badges (status is a coloured dot + text);
   - glassmorphism, decorative gradients, floating widgets;
   - generic rounded card grids.
4. **Photography-led and editorial:** real production imagery, split layouts, credits lists, call-sheet styling. It should feel like film-industry print, not a SaaS template.
5. **Readable controls:** inputs are 54px tall, buttons 16px text, with generous spacing. The layout must work at phone width (16px gutter, no horizontal scroll). Breakpoints are around 980px and 960px.
6. **Motion:** subtle reveal on scroll (`useReveal`), which respects `prefers-reduced-motion`.
7. **Logo:** always the official artwork from `/brand/`, **never redrawn, recoloured or reinterpreted**. Variants come from `infra/scripts/brand-assets.cjs` (trim, crop and resize only). `-light` files are for light backgrounds.

The tokens are defined in `src/styles/tokens.css`. Each stylesheet covers one area:

| Stylesheet | Covers |
|---|---|
| `base.css` | Type scale |
| `components.css` | Buttons, inputs, tables, modals, status |
| `layout.css` | Header, studio shell, admin shell |
| `landing.css` | Public pages |
| `forms.css` | Wizard |
| `studio.css` | Talent pages |
| `admin.css` | Admin pages, form builder |

## Placeholder content to replace

- **Photography:** `src/lib/photos.ts` and the seeded role and casting-call covers use Unsplash images. Role and casting-call images can be replaced from admin with an upload.
- **Legal text:** the seeded legal documents are drafts. Replace them from `/admin/compliance` by publishing a new version.
