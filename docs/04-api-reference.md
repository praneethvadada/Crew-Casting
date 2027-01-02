# API Reference

All public endpoints are served by the gateway at **`/api/v1/<service>/…`**. The gateway strips the `/api/v1/<service>` prefix before proxying.

| Prefix | Service |
|---|---|
| `/api/v1/auth` | auth-service |
| `/api/v1/accounts` | account-service |
| `/api/v1/hiring` | hiring-service |
| `/api/v1/payments` | payment-service |
| `/api/v1/media` | media-service |

**Access levels used below:**

| Level | Meaning |
|---|---|
| **Public** | No token (listed in `PUBLIC` in `services/api-gateway/src/policy.ts`) |
| **User** | Any signed-in user (`Authorization: Bearer <token>`) |
| **Admin** | `admin` or `super_admin` |
| **Staff** | Admin, or a `casting` professional (gateway allows casting on `hiring/admin/{talent,threads}`) |
| **Super** | `super_admin` only |
| **Internal** | Service-to-service only; the gateway returns 404 |

- **Errors** always come back as `{ "error": { "code", "message", "details"?, "requestId" } }`. The codes are `BAD_REQUEST 400`, `UNAUTHENTICATED 401`, `PAYMENT_REQUIRED 402`, `FORBIDDEN 403`, `NOT_FOUND 404`, `CONFLICT 409`, `VALIDATION_FAILED 422`, `UNPROCESSABLE 422`, `RATE_LIMITED 429`, `INTERNAL 500` and `UPSTREAM_UNAVAILABLE 503`.
- **Pagination** uses `?page=1&pageSize=25` (at most 100).

---

## Auth: `/api/v1/auth`

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/signup` | Public (5/min) | `{ email, password, firstName, lastName, consents[{documentType, documentVersion}] }`. Consents must match the current published required documents. Returns `{ accessToken, user, verificationEmail }` and sets the refresh cookie. Sends the OTP email straight away: `verificationEmail` is `{ sent: true }` or `{ sent: false, message, reason }` (`reason` is `email_not_sent` or `email_rejected`). The account is created either way. |
| POST | `/login` | Public (10/min) | `{ email, password }`. After 5 failures the account locks for 15 minutes. |
| POST | `/refresh` | Public (cookie) | Rotates the refresh token. Reuse of an old token revokes the whole family. |
| POST | `/logout` | Public (cookie) | Revokes the session family and clears the cookie |
| POST | `/password/forgot` | Public (5/min) | Always returns 200. Emails a reset link valid for 30 minutes. |
| POST | `/password/reset` | Public | `{ token, password }`. Revokes all sessions. |
| GET | `/.well-known/jwks.json` | Public | ES256 public key (JWK) |
| GET | `/me` | User | Current user |
| POST | `/verify-email/request` | User (5/min) | Resend the OTP (60 s cooldown). `{ ok, sent: true }` once the mail server has taken it. If it could not be sent: `503` with `details.reason = "email_not_sent"`, or `422` with `"email_rejected"` when the recipient's server refused the address; the cooldown is lifted so it can be retried at once. |
| POST | `/verify-email/confirm` | User | `{ code }`. Returns a new access token with `ev: true`. |
| POST | `/password/change` | User | Change password |
| GET | `/sessions` | User | Active sessions |
| POST | `/sessions/revoke-all` | User | Sign out everywhere |
| GET | `/admin/users` | Admin | Search and paginate users. Each user also carries `noteCount`, the number of internal notes about them. |
| GET | `/admin/users/:id` | Admin | User (with `noteCount`), plus the last 50 audit events about them |
| GET | `/admin/users/:id/notes` | Admin | `{ notes[] }`, newest first. A note is `{ id, userId, title, body: [{ type, text }], createdAt, updatedAt, edited, createdBy: { id, name } \| null, updatedBy }`. Audited as `admin.notes_viewed`. 404 for an unknown user. |
| POST | `/admin/users/:id/notes` | Admin | `{ title, body[] }` → 201 `{ note }`. `title` is 1 to 140 characters. `body` has up to 100 blocks `{ type: heading\|subheading\|paragraph\|bullets\|numbered, text }`, 8,000 characters each and about 60 KB in all (otherwise 400). Any other type is refused (422) and unknown keys are dropped, so a note can hold no image or file. The server tidies the text: headings on one line, pasted bullets and numbers removed from list items, empty blocks dropped. |
| PUT | `/admin/users/:id/notes/:noteId` | Admin | Same body. Replaces the title and blocks and marks the note `edited`. 404 if the note does not belong to that user. |
| DELETE | `/admin/users/:id/notes/:noteId` | Admin | Deletes the note for good. `{ ok: true }` |
| PATCH | `/admin/users/:id` | Admin (role: Super) | `{ status?, role? }`. You can't change yourself. Suspending a user revokes their sessions. |
| POST | `/admin/users` | Admin (creating an admin: Super) | Create staff `{ email, firstName, lastName, role: casting\|admin, password }` |
| POST | `/admin/users/lookup` | Admin | `{ ids[] }` → names (used by the audit log view) |
| GET | `/admin/stats` | Admin | User counts, failed logins in the last 24 h, signups by day (30 days) |
| GET | `/admin/audit` | Admin | Auth audit log (paginated) |
| POST | `/internal/users/batch` | Internal | `{ ids[] }` → users |
| GET | `/internal/users/:id` | Internal | User |

## Account: `/api/v1/accounts`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/legal` | Public | Current published legal documents (type, version, title) |
| GET | `/legal/:type` | Public | Full text of the current version |
| GET | `/me/profile` | User | `{ profile, form }`: the Master Profile plus the published master form snapshot. The profile also carries `memberNo` (a 15-digit string: the moment the member joined as `yyyyMMdd` + minute + second + millisecond in UTC, for example `202612221800086`; D-37), `memberRoles` and `createdAt`. |
| PUT | `/me/profile` | User | `{ data, stepKey? }`. Partial save that returns `{ profile, errors }` and recomputes completion. |
| PUT | `/me/member-roles` | User | `{ roles: [{ label, description }] }` (up to 6, label ≤ 60, description ≤ 1500). How the member describes themselves on their own Home page (Actor, Crew or a role of their own). Duplicates (case-insensitive) are dropped; a blank label is a validation error. Returns `{ profile }`. Separate from casting role registrations. |
| POST | `/me/profile/submit` | User | Full validation. Sets completion to 100 and `completed_at`, and emits `ProfileCompleted`. |
| GET / POST | `/me/consents` | User | List, or record consent to a document version |
| POST | `/me/consents/:id/withdraw` | User | Withdraw consent |
| GET | `/me/notifications` | User | In-app notifications |
| POST | `/me/notifications/:id/read`, `/me/notifications/read-all` | User | Mark as read |
| GET / PUT | `/me/notification-preferences` | User | Email preferences: announcements (`emailOpportunities`), messages, registration |
| GET / POST | `/me/data-requests` | User | Privacy requests (`access`, `export`, `correction`, `deletion`); due in 30 days |
| GET | `/me/data-export` | User | Self-service JSON export of account-service data |
| GET | `/admin/profiles/:userId` | Admin | Profile, form and consents (the view is audited) |
| GET | `/admin/stats` | Admin | Profile completion stats, `byCategory` (completed profiles per talent category), open privacy requests |
| GET / POST | `/admin/legal` | Admin | List or create legal document versions |
| POST | `/admin/legal/:id/publish` | Admin | Publish a version (retires the previous one of that type) |
| GET | `/admin/data-requests` | Admin | Privacy request queue |
| PATCH | `/admin/data-requests/:id` | Admin | `{ status: in_progress\|completed\|rejected, resolution? }` |
| POST | `/admin/notifications/broadcast` | Admin | `{ userIds?, title, body, link?, email, audienceLabel? }`. Goes to all profiles when `userIds` is omitted; the audit entry records the audience, title, body and link. |
| GET | `/admin/audit?action=` | Admin | Account audit log (latest 200), optionally filtered by action (e.g. `admin.broadcast_sent` for announcement history) |
| GET | `/internal/legal/current` | Internal | Current versions, used by signup |
| POST | `/internal/email/send` | Internal | `{ to, template: "verify-email", data }`. Sends now and answers `{ sent: true }`, or `503` / `422` with `details.reason` and a sentence for the member. Used by auth for verification codes |
| POST | `/internal/profiles/search` | Internal | `{ viewer: admin\|casting, q?, category?, city?, province?, gender?, ageMin?, ageMax?, limit, offset }` → `{ total, profiles[] }`: profiles with a completed Master Profile, same summary as `batch`. For `casting`, people without a Casting Visibility consent in effect are left out. Used by talent search while casting roles are off |
| POST | `/internal/profiles/batch` | Internal | `{ userIds[], viewer: owner\|admin\|casting }` → profile summaries (with contact details removed for casting), each with `castingVisible` (false when the Casting Visibility Consent was withdrawn), plus the master form |

## Hiring: `/api/v1/hiring`

### Public catalogue
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/roles` | Public | Published, public roles, with `icon`, price quote and validity |
| GET | `/roles/:slug` | Public | Role detail |
| GET | `/roles/:slug/requirements` | Public | Requirements, plus the media list derived from the role form |
| GET | `/forms/master` | Public | Published Master Profile form |
| GET | `/settings/public` | Public | Support email, visibility notice, `allowNewRegistrations`, `monetizationEnabled` (default `false`) and `castingRolesEnabled` (default `false`). With casting roles off, `GET /roles` returns an empty list and `GET /roles/:slug` and `/roles/:slug/requirements` return 404 (nothing is deleted). With monetization off, the public role endpoints and the talent's own registration responses carry zero or null amounts. |
| GET | `/site/images` | Public | Website photograph slots (see Imagery & rights below). The current theme shows no photographs, so no page reads this. |

### Talent
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/me/registrations` | User | My registrations (with the effective status) |
| POST | `/me/registrations` | User | `{ roleId }`. Starts a draft, or returns the existing one. **Returns 404 while casting roles are switched off.** **Returns 422 `profile_incomplete` if the Master Profile is under 100%.** |
| GET | `/me/registrations/:id` | User | Registration, form snapshot, history, paid periods |
| PUT | `/me/registrations/:id` | User | `{ data, stepKey? }`. Partial save with validation (`$role` context). |
| POST | `/me/registrations/:id/submit` | User | Full validation, then moves to `form_completed` |
| POST | `/me/registrations/:id/checkout` | User, verified email | Creates the payment for the current price (initial or renewal) → `{ payment: { checkoutUrl }, quote }` |
| POST | `/me/registrations/:id/activate-free` | User, verified email | Activates or renews without payment: when monetization is off (any role) or the role fee is 0. Needs a complete Master Profile. Roles requiring verification go to `under_verification`. `checkout` returns 409 while monetization is off. |
| POST | `/me/registrations/:id/cancel` | User | Allowed only from draft, form_completed or payment_pending |
| GET | `/me/casting-profile` | User | My profile as casting sees it (preview) |
| GET / POST | `/me/threads` | User | My message threads; start a support thread |
| GET | `/me/threads/:id` | User | Thread with its messages (marks it read) |
| POST | `/me/threads/:id/messages` | User | Reply |

### Admin: forms (see [06-form-engine.md](06-form-engine.md))
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/admin/field-types` | Admin | Field type catalogue |
| GET / POST | `/admin/forms` | Admin | List or create forms |
| GET / PATCH / DELETE | `/admin/forms/:id` | Admin | Form tree (all versions, draft structure); rename; archive (refused while attached to a non-archived role) |
| POST / DELETE | `/admin/forms/:id/draft` | Admin | Create a draft (a copy of the published version), or discard it |
| GET | `/admin/forms/:id/preview` | Admin | Draft snapshot for the preview |
| GET | `/admin/form-versions/:versionId` | Admin | Snapshot of any version |
| POST | `/admin/forms/:id/publish` | Admin | `{ notes? }`. Lints, freezes the snapshot, archives the previous published version. |
| POST | `/admin/forms/:id/unpublish` | Admin | Archive the published version |
| POST | `/admin/form-versions/:versionId/restore` | Admin | Replace the draft with a copy of that version |
| POST | `/admin/forms/:id/steps` | Admin | Add step |
| PATCH / DELETE | `/admin/steps/:id` | Admin | Edit or delete step |
| POST | `/admin/steps/:id/duplicate` | Admin | Duplicate step |
| PUT | `/admin/forms/:id/steps/order` | Admin | `{ ids[] }` |
| POST | `/admin/steps/:id/sections` | Admin | Add section |
| PATCH / DELETE | `/admin/sections/:id` | Admin | Edit (including conditions) or delete section |
| POST | `/admin/sections/:id/duplicate` | Admin | Duplicate section |
| PUT | `/admin/steps/:id/sections/order` | Admin | `{ ids[] }` |
| POST | `/admin/sections/:id/fields` | Admin | Add field |
| PATCH / DELETE | `/admin/fields/:id` | Admin | Edit field (`sectionId` moves it to another section) or delete |
| POST | `/admin/fields/:id/duplicate` | Admin | Duplicate field |
| PUT | `/admin/sections/:id/fields/order` | Admin | `{ ids[] }` |

All step, section and field mutations require the target to belong to a **draft** version; otherwise they return 409.

### Admin: roles
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET / POST | `/admin/roles` | Admin | List (all statuses) or create |
| GET / PATCH | `/admin/roles/:id` | Admin | Detail or update (name, slug, `icon`, copy, requirements, form, pricing, tax, discount, validity, expiring window, verification) |
| POST | `/admin/roles/:id/publish` · `/unpublish` · `/archive` | Admin | Status changes. Publishing requires an attached, published form. Roles are archived, never deleted. |
| PUT | `/admin/roles/order` | Admin | `{ ids[] }` sets the display order |

The admin Casting roles list shows publish/unpublish as an **Enabled / Disabled** switch. Disabled roles are hidden from members and cannot be registered for; people already registered keep their registration.

### Talent categories
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/talent-categories` | Any signed-in user | Enabled categories `{ slug, label }[]` and `mode` (`single` or `multiple`); what the Master Profile picker shows |
| GET | `/admin/talent-categories` | Admin | All categories (with `enabled`, `sortOrder`) and `mode` |
| PUT | `/admin/talent-categories` | Admin | `{ mode, categories: [{ slug?, label, enabled }] }` in display order. New labels get a slug; nothing is deleted (turn off instead). Needs at least one enabled category and unique names. |
| GET | `/internal/talent-categories` | Service key | Same as the admin read, used by the account service to validate answers |

`PUT /accounts/me/profile` with `talent_categories: string[]` is rejected (422) when a slug is unknown or disabled (unless the member already had it) or when `mode` is `single` and more than one is sent. `GET /admin/talent` accepts `category=<slug>` and returns `categories` on each item.

### Admin: registrations, casting, messages, settings
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/admin/registrations` | Admin | Filter by `status` (including `expiring_soon`), `roleId`, `userId` |
| GET | `/admin/registrations/:id` | Admin | Detail with form, history and periods (the view is audited) |
| POST | `/admin/registrations/:id/verify` | Admin | `{ approve, note? }`. Approve activates; returning it sends it back to `form_completed` and notifies the talent. |
| POST | `/admin/registrations/:id/status` | Admin | `{ status: cancelled\|active\|expired, note, expiresAt? }`. Manual override. |
| GET | `/admin/talent` | Staff | Items include `castingVisible`; casting professionals never see talent who withdrew casting consent. Casting roles **on**: people with an active registration (`roleId` filters by role). Casting roles **off** (default): people with a completed Master Profile, found through the account service, with `roles: []`; casting professionals also need the Casting Visibility consent in effect. Filters: `q`, `roleId`, `category`, `city`, `province`, `gender`, `ageMin`, `ageMax` (ages clamped to 0 to 120) |
| GET | `/admin/talent/:userId` | Staff | Composed casting profile (projected for the viewer), with `profile.talentCategoryLabels`. Casting professionals need an active registration (roles on) or a completed, casting-visible profile (roles off); no role dossiers while roles are off |
| GET / POST | `/admin/threads` | Staff | Inbox; start a thread with a talent |
| GET | `/admin/threads/:id` | Staff | Thread |
| POST | `/admin/threads/:id/messages` · `/close` | Staff | Reply, or close the conversation (audited). A reply from either side reopens it. |
| GET | `/admin/audiences/role/:roleId` | Admin | `{ userIds }` of talent with an active registration for the role (announcement audience) |
| GET | `/admin/stats` | Admin | Registrations by status and role, expiring counts, 30-day series |
| GET / PUT | `/admin/settings` | Admin | Platform settings (key/value). `castingRolesEnabled` (default `false`) is the master switch for casting roles; `monetizationEnabled` only matters while it is on. `GET` lists plain setting names only (internal flags are not returned) so the Settings page can save everything it loads |
| GET | `/admin/audit` | Admin | Hiring audit log |

### Admin: imagery & rights
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/admin/images?status=active\|archived\|all` | Admin | Library with rights issues and usage, plus a summary (placeholders in use, missing rights, expiring, expired) |
| GET | `/admin/images/:id` | Admin | One image with its rights record and where it is used |
| POST | `/admin/images` | Admin | `{ title, assetId, alt, origin, copyrightOwner, licenseType, licenseSource?, creator?, usageRestrictions?, licenseExpiresAt?, creditLine?, rightsDocumentAssetId?, isPlaceholder? }`. Real images need `assetId` (uploaded with media context `site`), `origin`, `copyrightOwner` and `licenseType`; otherwise 422 with field errors. `sourceUrl` is accepted only for placeholders. |
| PATCH | `/admin/images/:id` | Admin | Update the record or replace the file. Re-syncs served URLs. |
| POST | `/admin/images/:id/archive` · `/restore` | Admin | Archiving is refused (409) while the image is used by a role or website slot |
| GET | `/admin/site-images` | Admin | Website slots (`home.hero`, `home.feature`, `home.closing`) with their images |
| PUT | `/admin/site-images/:key` | Admin | `{ imageId \| null }` |
| GET | `/site/images` | Public | `{ images: { [slot]: { url, alt, credit } \| null } }`. Null when the slot is empty, the licence has expired, or (production) the image is a placeholder. |

Role bodies take `coverImageId` (a library image). The response's `coverImageUrl` is the resolved servable URL, or null.
| GET | `/internal/forms/master` | Internal | Master form, for account-service |

## Payments: `/api/v1/payments`

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/webhooks/:provider` | Public (signature-verified) | Raw body. The provider signature is checked, and each event is processed once (`webhook_events`). |
| GET | `/me/payments` | User | My payments |
| GET | `/me/payments/:id` | User | Status (also reconciles with the provider) |
| GET | `/me/payments/:id/receipt` | User | Receipt data |
| GET | `/mock/sessions/:ref` | User | **Mock provider only, never in production:** the test checkout session |
| POST | `/mock/sessions/:ref/complete` | User | `{ outcome: succeeded\|failed }`. Simulates the provider and its webhook. |
| GET | `/admin/payments` | Admin | Filterable list |
| GET | `/admin/payments/stats` | Admin | Net revenue, refunds and tax per currency; counts by status; net by role; 30-day revenue series |
| GET | `/admin/payments/:id` | Admin | Detail with the event log and refunds |
| POST | `/admin/payments/:id/reconcile` | Admin | Re-check with the provider |
| POST | `/admin/payments/:id/refund` | Admin | `{ amountCents?, reason }`. Full refund when the amount is omitted. |
| GET | `/admin/audit` | Admin | Payment audit log |
| POST | `/internal/payments` | Internal | Create a payment and checkout (called by hiring). Amounts must add up. Reuses an open checkout from the last hour for the same registration and amount. |

## Media: `/api/v1/media`

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/uploads` | User (60/min) | `{ filename, mimeType, sizeBytes, context, registrationId?, fieldKey?, classification?, label? }` → `{ asset, upload: { method: PUT, url, headers } }`. `role`, `requirement` and `site` (image library) contexts are admin-only. |
| POST | `/uploads/:id/complete` | Owner | Checks the object size in S3, then queues processing |
| GET | `/me/assets` | User | My library (filters: `context`, `registrationId`, `category`, `fieldKey`) and usage |
| POST | `/assets/batch` | User | `{ ids[] }` → signed metadata for the assets I may view |
| GET / PATCH / DELETE | `/assets/:id` | Owner (admins may view and delete) | Signed URLs and variants; label/order; soft delete + S3 purge |
| POST | `/assets/reorder` | User | `{ ids[] }` |
| GET | `/assets/:id/hls/master.m3u8` | Viewer | HLS master playlist |
| GET | `/assets/:id/hls/:rendition/index.m3u8` | Viewer | Rendition playlist with its segments rewritten to presigned URLs |
| GET | `/public/assets/:id?variant=thumb\|small\|medium\|large` | Public | Platform images only (`role`, `requirement`, `site` contexts) → 302 to a presigned URL |
| GET | `/admin/assets` | Admin | Moderation queue |
| POST | `/admin/assets/:id/moderate` | Admin | `{ action: approve\|reject\|unapprove, note? }` |
| GET | `/admin/stats` · `/admin/audit` | Admin | Storage stats; media audit log |
| POST | `/internal/assets/lookup` | Internal | Metadata used for form validation (owner, category, mime, size, status) |
| POST | `/internal/assets/resolve` | Internal | `{ ids, audience, requesterId, ownerId? }` → signed assets filtered for that audience |
