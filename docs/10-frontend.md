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
    photos.ts                photo() sizing helper + useSiteImages() — no hard-coded image URLs
    csv.ts                   CSV export helpers (all pages, quoting, formula-injection guard)
    hooks.ts                 useReveal (IntersectionObserver + MutationObserver), misc
  src/components/
    Brand.tsx                Logo, Mark, Lockup — always the official artwork (/brand/ccs-*.png)
    Editorial.tsx            SitePhoto (website slot image + credit), FrameFallback (typographic frame), Viewfinder
    SiteChrome.tsx           public header and footer (light ivory footer: logo + statement, three link columns)
    ui.tsx                   Status, Spinner, PageLoading, Photo, Modal, Toast, Ring, Empty, ErrorNote, Confirm
    Media.tsx                VideoPlayer (hls.js with auth), Lightbox, AssetThumb
    Icon.tsx                 inline SVG icon set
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
| `/studio/messages`, `/studio/messages/:id` | Inbox |
| `/studio/payments`, `/studio/payments/:id/receipt` | Payment history, printable receipt |
| `/studio/notifications`, `/studio/settings`, `/studio/media` | Notifications; settings (password, sessions, email preferences, privacy requests, data export); media library |

- **Navigation:** Home · My Profile · My Casting Roles 🔒 · Messages. The locked items open once the Master Profile is complete. On mobile the navigation is a bottom tab bar.
- **Banner:** an email-verification banner shows until the email is verified.

**Admin** (`/admin`, staff):

| Route | Page |
|---|---|
| `/admin` | Dashboard |
| `/admin/users`, `/admin/users/:id` | Users |
| `/admin/roles`, `/admin/roles/:id` | Casting roles: pricing, validity, imagery, requirements, form |
| `/admin/forms`, `/admin/forms/:id` | Form builder |
| `/admin/imagery` | Imagery & rights: website photographs, image library, rights records |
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

## Design system — "Pearl Cinema" (third brief, business requirement)

The first dark design was rejected as "AI-generated looking". The second, light design has been refined by the third brief into **Pearl Cinema**: bright luxury editorial cinema. Every new screen must follow these rules.

1. **Colour** (`src/styles/tokens.css`):

   | Role | Token | Value |
   |---|---|---|
   | Primary background | `--pearl` | Pearl White `#FCFBF7` |
   | Alternate surfaces, sidebars, table heads | `--ivory` | Warm Ivory `#F6F0E5` |
   | Brand accent: rules, marks, primary buttons | `--gold` | Champagne Gold `#C89B3C` |
   | Hover | `--gold-soft` | Soft Gold `#D6B66A` |
   | Small gold text (AA contrast) | `--gold-deep` | `#8C6A22` |
   | Emphasis, **selected states**, key accents — sparingly | `--burgundy` | Muted Burgundy `#7A3540` |
   | Neutral lines and icons | `--taupe` | Warm Taupe `#81796D` |
   | Text only, never a background | `--ink` | `#2A2520` |
   | Muted text | `--ink-3` | `#6B6358` |

   **There is no dark theme.** No black heroes, dark cards, dark footer or dark admin. Gold is an accent; most of every page stays pearl or ivory.
2. **Type:**
   - Headings in **DM Serif Display** (a single weight: `font-synthesis-weight: none`, so never faux-bold); everything else in **Manrope**.
   - Body 17px, small text ≥ 15.5px, the smallest labels 14px.
   - Hierarchy comes from size, weight, spacing, position and contrast, not tiny uppercase labels.
3. **Human-designed composition:**
   - Asymmetric grids, strong alignment, rules and whitespace.
   - A different composition in each section.
   - Corners are 2–6px, and there is almost no shadow (only modals and popovers).
   - Avoid: cards everywhere, pills and badges, repeated 3-column card grids, gradient blobs, glass panels, floating shapes, tiny text.
4. **Photography — few and meaningful:**
   - The homepage has at most three photographs: `home.hero`, `home.feature` and an optional `home.closing`.
   - Lists (casting categories, role rows, dashboard) are typographic, with no image per item.
   - A role or casting-call page shows at most one image.
   - All imagery comes from **Admin → Imagery & rights** and carries a rights record; nothing is hard-coded.
   - `SitePhoto` shows a typographic `FrameFallback` when a slot is empty, expired or (in production) a placeholder.
5. **Cinematic cues, subtly:** viewfinder corner marks on photographs, a light film-strip band (`.film-frame`) for "how it works", slate numbering. No movie-icon decoration.
6. **Motion:**
   - Film-editing restraint: line-by-line headline reveal, slow image push, focus-pull on image load, soft section reveals (`useReveal`), row hover shifts.
   - No bouncing, spinning, neon or heavy parallax. `prefers-reduced-motion` is respected.
7. **Admin vs studio:**
   - The talent studio and public site are editorial and portfolio-led.
   - Admin uses the same bright palette but is precise and operational: ruled KPI strip, tables, drawers, burgundy active nav marker.
8. **Readable controls:** inputs are 54px tall, buttons 16px text. The layout must work at phone width (16px gutter, no horizontal scroll). Breakpoints are around 980px and 960px.
9. **Logo:** always the official artwork from `/brand/`, never redrawn, recoloured or reinterpreted. Variants come from `infra/scripts/brand-assets.cjs`.

**Final visual test** (from the brief). Before a screen is done, ask:
- Is it bright, and is the type comfortably readable?
- Does every image earn its place?
- Does it look commissioned from a human designer rather than generated?
- Does the gold feel premium rather than excessive?
- Is the hierarchy obvious?

If not, redesign it.

Stylesheets:

| Stylesheet | Covers |
|---|---|
| `tokens.css` | Palette, fonts, radii |
| `base.css` | Type scale, motion |
| `components.css` | Buttons, inputs, tables, modals, status |
| `layout.css` | Header, footer, studio shell, admin shell, KPI strip. **Footer:** a grid with the brand block (96px logo linked home, 22px display statement) and three link columns (Talent, Productions, Company) on one top line. Headings and links are 17px. It becomes the brand block plus 3 columns below 960px, and 2 columns below 600px. |
| `landing.css` | Public pages, auth, light page bands |
| `forms.css` | Wizard, media fields, lightbox |
| `studio.css` | Talent pages |
| `admin.css` | Admin pages, form builder, imagery |

## Placeholder content to replace

- **Photography:** every seeded image (homepage slots, role and casting-call covers) is a temporary Unsplash placeholder in the image library. Replace each one in **Admin → Imagery & rights** with approved photography and its rights record. Placeholders are hidden automatically in production.
- **Legal text:** the seeded legal documents are drafts. Replace them from `/admin/compliance` by publishing a new version.
