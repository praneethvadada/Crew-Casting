# Data Model

Each service owns one PostgreSQL database. No foreign keys cross databases; cross-service references are plain UUIDs such as `user_id`. The schema lives in `services/<svc>/migrations/*.sql`. Migrations run forward-only at service start and are recorded in `schema_migrations`.

Every database also has:

- **`audit_logs`**: an append-only, hash-chained audit trail. UPDATE and DELETE are blocked by trigger.
  - Columns: `occurred_at`, `actor_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `subject_user_id`, `ip`, `request_id`, `meta`, `prev_hash`, `hash`.
- **`processed_events`** (services that consume events): `event_id`, used to make handlers idempotent.

Extensions: `pgcrypto` (UUIDs), `citext` (case-insensitive email), `pg_trgm` (name search).

---

## ccs_auth (auth-service)

| Table | Key columns | Notes |
|---|---|---|
| `users` | `id`, `email` (citext, unique), `password_hash` (argon2id), `first_name`, `last_name`, `role` (talent/casting/admin/super_admin), `status` (active/suspended/deactivated/pending_deletion), `email_verified_at`, `failed_login_count`, `locked_until`, `last_login_at`, `password_changed_at` | Identity and credentials only; everything else lives in the Master Profile |
| `refresh_tokens` | `id`, `user_id`, `family_id`, `token_hash` (sha256, unique), `expires_at`, `revoked_at`, `revoked_reason` (rotated/logout/reuse_detected/password_reset/status_*), `replaced_by`, `ip`, `user_agent` | One family per login; rotated on every refresh |

## ccs_account (account-service)

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | `user_id` (PK), `email`, `first_name`, `last_name`, `display_name`, `date_of_birth`, `gender`, `phone`, `city`, `province`, `country`, `headshot_asset_id`, `data` (JSONB answers), `form_version_id`, `completion` (0–100), `completed_at`, `email_verified` | `data` holds the Master Profile answers. Well-known keys are copied into columns for search and display (`projectColumns()` in `profile.ts`: `first_name`, `last_name`, `stage_name`, `date_of_birth`, `gender`, `phone`, `location{city,province,country}`, `headshot`/`profile_photo`). Indexes: trigram on name, city, GIN on `data`. |
| `legal_documents` | `type` (terms/privacy/casting_visibility/…), `version`, `title`, `body`, `required`, `status` (draft/published/retired), `published_at` | One published version per type |
| `consents` | `user_id`, `document_type`, `document_version`, `consent_type`, `purpose`, `accepted_at`, `withdrawn_at`, `ip` | Stores **which version** was accepted, never a bare boolean |
| `notifications` | `user_id`, `type`, `title`, `body`, `link`, `dedupe_key` (unique), `read_at` | `dedupe_key` makes event-driven notices idempotent |
| `notification_preferences` | `user_id`, `email_opportunities`, `email_messages`, `email_registration`, `sms_enabled` | Defaults: all email on, SMS off |
| `data_requests` | `user_id`, `type` (access/export/correction/deletion), `status` (received/in_progress/completed/rejected), `note`, `resolution`, `handled_by`, `due_at` (+30 days) | PIPEDA request tracking |

## ccs_hiring (hiring-service)

### Form engine
| Table | Key columns | Notes |
|---|---|---|
| `forms` | `id`, `name`, `kind` (master_profile/role_registration/custom), `description`, `archived_at` | At most one active `master_profile` form (partial unique index) |
| `form_versions` | `form_id`, `version`, `status` (draft/published/archived), `snapshot` (JSONB, frozen at publish), `notes`, `published_at`, `published_by` | At most one draft and one published version per form (partial unique indexes) |
| `form_steps` | `version_id`, `key`, `title`, `description`, `position`, `enabled` | |
| `form_sections` | `step_id`, `version_id`, `key`, `title`, `description`, `position`, `enabled`, `conditions` (JSONB) | |
| `form_fields` | `section_id`, `version_id`, `key` (unique per version), `type`, `label`, `description`, `placeholder`, `required`, `default_value`, `validation`, `options`, `media`, `conditions`, `visibility` (public/private/restricted), `width` (full/half/third), `config`, `position`, `enabled` | |

### Roles and registrations
| Table | Key columns | Notes |
|---|---|---|
| `roles` | `slug` (unique), `name`, `tagline`, `description`, `cover_image_url`, `image_asset_id`, `status` (draft/published/archived), `visibility` (public/hidden), `requires_verification`, `sort_order`, `form_id`, `requirements` (JSONB string list), `currency`, `fee_cents`, `renewal_fee_cents`, `tax_rate_bps`, `tax_label`, `discount_type` (none/percent/fixed), `discount_value`, `discount_ends_at`, `validity_value`, `validity_unit` (day/month/year), `expiring_soon_days` | All pricing and validity is admin-configured |
| `registrations` | `user_id`, `role_id`, `status` (see [07](07-registrations-and-payments.md)), `form_version_id` (pinned), `data` (answers), `completion`, `submitted_at`, **price snapshot** (`currency`, `fee_cents`, `discount_cents`, `tax_cents`, `total_cents`, `validity_value`, `validity_unit`), `pending_is_renewal`, `current_payment_id`, `paid_at`, `started_at`, `activated_at`, `expires_at`, `verification_note`, `verified_by` | Unique `(user_id, role_id)` |
| `registration_events` | `registration_id`, `from_status`, `to_status`, `actor_id`, `note`, `meta` | Full status history |
| `registration_periods` | `registration_id`, `payment_id` (unique), `starts_at`, `ends_at`, `amount_cents`, `currency`, `is_renewal` | One row per paid term. The unique `payment_id` makes applying a payment idempotent. |

### Casting and communication
| Table | Key columns | Notes |
|---|---|---|
| `casting_requirements` | `title`, `production`, `production_type`, `description`, `role_id`, `location_city`, `location_province`, `age_min`, `age_max`, `genders[]`, `skills[]`, `experience_level`, `shoot_start`, `shoot_end`, `shoot_details`, `compensation`, `additional_requirements`, `deadline`, `status` (draft/open/closed/archived), `cover_image_url`, `published_at` | Casting calls |
| `applications` | `requirement_id`, `user_id`, `registration_id`, `status` (submitted/shortlisted/declined/withdrawn), `note` | Unique `(requirement_id, user_id)` |
| `threads` | `talent_user_id`, `subject`, `category` (casting_inquiry/info_request/production/audition/opportunity/support/general), `requirement_id`, `status` (open/closed), `talent_unread`, `staff_unread`, `last_message_at` | |
| `messages` | `thread_id`, `sender_id`, `sender_role`, `sender_name`, `body` | |
| `settings` | `key`, `value` (JSONB), `updated_by` | Defaults in `DEFAULT_SETTINGS` (`hiring-service/src/modules/admin.ts`): `supportEmail`, `defaultCurrency`, `defaultExpiringSoonDays`, `allowNewRegistrations`, `castingVisibilityNotice` |

## ccs_payment (payment-service)

| Table | Key columns | Notes |
|---|---|---|
| `payments` | `user_id`, `registration_id`, `role_id`, `purpose` (registration/registration_renewal), `description`, `currency`, `subtotal_cents`, `discount_cents`, `tax_cents`, `total_cents`, `refunded_cents`, `status` (created/pending/succeeded/failed/cancelled/refunded/partially_refunded), `provider`, `provider_ref` (e.g. Stripe Checkout Session), `provider_payment_id` (e.g. PaymentIntent), `checkout_url`, `receipt_number` (unique), `idempotency_key`, `failure_reason`, `metadata`, `succeeded_at` | Unique `(provider, provider_ref)` |
| `payment_events` | `payment_id`, `type`, `data` | Append-only log of every state change and provider interaction |
| `webhook_events` | `(provider, event_id)` PK, `type`, `received_at`, `processed_at`, `error` | Webhook idempotency |
| `refunds` | `payment_id`, `amount_cents`, `reason`, `status`, `provider_ref`, `created_by` | |
| sequence `receipt_seq` | starts at 1001 | Receipt numbers look like `CCS-2026-001001` |

## ccs_media (media-service)

| Table | Key columns | Notes |
|---|---|---|
| `media_assets` | `owner_user_id`, `context` (profile/registration/general/identity/role/requirement), `registration_id`, `field_key`, `category` (image/video/pdf/document), `classification` (public/private/restricted), `s3_key`, `original_filename`, `extension`, `declared_mime`, `detected_mime`, `size_bytes`, `status` (pending_upload/uploaded/processing/ready/failed/rejected/deleted), `approved`, `moderation_note`, `label`, `sort_order`, `width`, `height`, `duration_sec`, `variants` (JSONB: S3 keys for thumb/small/medium/large, poster, hls, renditions, progressive), `error`, `scan_status` | Metadata only; the bytes live in private S3 under `public-approved-media/`, `private-media/` or `sensitive-documents/`, then `<userId>/<assetId>/…` |
