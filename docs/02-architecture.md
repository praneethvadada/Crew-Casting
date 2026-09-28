# Architecture

## Overview

```mermaid
flowchart LR
  B[Browser<br/>React app] -->|/api/v1/*| N[Nginx<br/>TLS, static web]
  B -->|presigned PUT/GET| S3[(AWS S3<br/>private bucket)]
  N --> G[API Gateway :4000<br/>JWT · roles · rate limits]
  G --> A[Auth :4001]
  G --> AC[Account :4002]
  G --> H[Hiring :4003]
  G --> P[Payment :4004]
  G --> M[Media :4005]
  A --- DA[(ccs_auth)]
  AC --- DAC[(ccs_account)]
  H --- DH[(ccs_hiring)]
  P --- DP[(ccs_payment)]
  M --- DM[(ccs_media)]
  A & AC & H & P & M --- R[(Redis<br/>events · jobs · cache · OTP)]
  M --> S3
  P <-->|checkout, webhooks| ST[Stripe]
  AC -->|SMTP| MAIL[Email provider]
```

In production, the Nginx in front is either our own container on 80/443 (standalone) or the server's own Nginx forwarding to our web container on `127.0.0.1:18080` (shared server). See [11-deployment.md](11-deployment.md#edge-modes-standalone-or-shared-server). In local development Nginx is replaced by the Vite dev server, which proxies `/api` to the gateway. S3 is SeaweedFS and email is Mailpit.

## Repository layout

```
apps/web/                  React 19 + Vite web app (public site, studio, admin)
packages/shared/           @ccs/shared — used by every service and by the web app
  src/config.ts            env schema (zod) + service URLs
  src/http.ts              createService(): internal-key check, identity headers, error envelope
  src/db.ts                pg pool, withTx, forward-only SQL migrations (advisory lock)
  src/events.ts            EventBus (BullMQ), event payload contracts, SUBSCRIPTIONS
  src/audit.ts             hash-chained audit log
  src/client.ts            ServiceClient for /internal calls
  src/pricing.ts           quote(), addValidity(), formatValidity()
  src/form-engine/         field types, conditions, validation, completion, projection
services/
  api-gateway/             routing + policy (src/policy.ts)
  auth-service/            users, sessions, OTP, password reset, staff
  account-service/         master profile, legal docs, consents, notifications, email, privacy
  hiring-service/          forms, roles, registrations, talent search, messages, settings, image library
  payment-service/         payments, providers, webhooks, refunds, receipts
  media-service/           uploads, processing worker, signed access, moderation
infra/
  postgres/init-databases.sh   creates the 5 databases + extensions
  scripts/                     env, keys, dev runner, seed, smoke test, brand assets
  brand/ccs-logo-source.png    official logo (never redraw)
docker-compose.dev.yml     local infrastructure only
docs/                      this documentation
```

## Services

| Service | Port | Owns | Talks to |
|---|---|---|---|
| api-gateway | 4000 | none | every service (HTTP proxy), Redis (rate limits) |
| auth-service | 4001 | users, refresh tokens, auth audit | account (current legal versions), Redis (OTP, reset tokens), events |
| account-service | 4002 | profiles, legal docs, consents, notifications, preferences, privacy requests | hiring (master form), media (asset lookup), SMTP, events |
| hiring-service | 4003 | forms and versions, roles, registrations, periods, threads, messages, settings, image library (`brand_images`) and website image slots | account (profiles), payment (create checkout), media (lookup/resolve), events |
| payment-service | 4004 | payments, payment events, webhook events, refunds, receipt sequence | provider API, events |
| media-service | 4005 | media assets (metadata only) | S3, ffmpeg/sharp, ClamAV (optional), events |

Every service is built with `createService()` from `@ccs/shared`, which gives it:
- `/health` (open);
- `x-internal-key` required on everything else;
- `req.auth` populated from the gateway's `x-user-*` headers;
- a common error envelope `{ error: { code, message, details?, requestId } }`;
- request IDs propagated as `x-request-id`.

Each service runs its own SQL migrations at startup (`services/*/migrations/*.sql`, recorded in `schema_migrations`).

## Request flow

1. The browser calls `/api/v1/<service>/<path>` with `Authorization: Bearer <access token>`.
2. The gateway (`services/api-gateway/src/index.ts`):
   - applies the global rate limit (300/min per IP) and strict limits:

     | Endpoint | Limit |
     |---|---|
     | login | 10/min |
     | signup | 5/min |
     | OTP / forgot password | 5/min |
     | upload | 60/min |

   - returns 404 for `/internal/*`;
   - verifies the JWT unless the route is public (see `PUBLIC` in `policy.ts`);
   - on `/admin/*`, requires `admin`/`super_admin`, or `casting` for the talent-search and messaging paths (`hiring/admin/{talent,threads}`);
   - requires a verified email for checkout and free activation;
   - strips client identity headers, injects `x-internal-key`, `x-user-id`, `x-user-role`, `x-user-email`, `x-user-name`, `x-request-id`, `x-real-ip`, and proxies with the prefix removed.
3. The service does fine-grained authorisation (`requireAuth`, `requireAdmin`, `requireRole`, ownership checks).

Services call each other directly on the private network with `ServiceClient` (`/internal/*`), passing the internal key and, when relevant, the acting identity.

## Events

Events are published with `bus.publish(name, payload)` and delivered to each subscribing service's BullMQ inbox (`events-<service>`). Delivery is at-least-once, with 8 attempts and exponential backoff. Handlers are idempotent via `processed_events`.

| Event | Published by | Consumed by | Effect |
|---|---|---|---|
| `UserRegistered` | auth | account | Create profile, record consents, "Welcome" notification |
| `EmailVerified` | auth | account | Mark profile email verified |
| `EmailRequested` | auth | account | Send templated email (OTP, reset) |
| `NotificationRequested` | hiring, account | account | In-app notification (+ email if requested and allowed by preferences) |
| `PaymentSucceeded` | payment | hiring, account | Apply payment → paid / under_verification / active; "Payment received" notice |
| `PaymentFailed` | payment | hiring, account | Registration back to `form_completed`; notice |
| `PaymentRefunded` | payment | hiring, account | Full refund removes the paid term / cancels; notice |
| `RoleActivated` | hiring | account | "Registration active" notice + email |
| `RegistrationVerificationRequired` | hiring | account | "Under review" notice |
| `RegistrationExpiring` / `RegistrationExpired` | hiring (job) | account | Renewal reminders |
| `MessageSent` | hiring | account | "New message" notice + email |
| `MediaProcessingCompleted` | media | account | Notice when processing fails or a file is rejected |
| `RolePublished` | hiring | account | Reserved (subscribed, no-op) |
| `UserStatusChanged`, `ProfileCompleted`, `RoleCreated`, `RoleRegistrationStarted`, `PaymentCreated`, `MediaUploaded` | various | none yet | Available for future consumers |

Contracts live in `EventPayloads` and routing lives in `SUBSCRIPTIONS`, both in `packages/shared/src/events.ts`.

## Background jobs (BullMQ, Redis)

| Queue | Service | Schedule | What it does |
|---|---|---|---|
| `hiring-scheduler` / `registration-expiry` | hiring | every 15 min, plus once at startup | active → expiring_soon inside the warning window; → expired when the term ends; `payment_pending` older than 24 h → `form_completed`; re-resolves cover image URLs (`syncImageUrls`) so expired licences stop showing |
| `payment-reconcile` / `reconcile-pending` | payment | every 10 min | Re-checks pending payments with the provider (in case a webhook was missed) |
| `media-processing` / `media-retention` | media | on upload complete; retention hourly | `process` (sniff, scan, variants, HLS, metadata-free original), `purge` (deletes S3 objects 60 s after an asset is deleted) and `retention` (removes abandoned, rejected and failed uploads) |

The media worker can run inside the API process (`MEDIA_ROLE=all`) or as a separate container (`MEDIA_ROLE=worker`, with the API on `MEDIA_ROLE=api`).

## Caching and ephemeral state (Redis)

| Key | Purpose | TTL |
|---|---|---|
| `otp:verify:<userId>`, `otp:cooldown:<userId>` | Email verification code (hashed), resend cooldown | 15 min / 60 s |
| `pwreset:<sha256(token)>`, `pwreset:cooldown:<userId>` | Password reset token | 30 min / 60 s |
| `cache:master-form` | Published Master Profile form (account-service) | 60 s |
| `rl:*`, `rl:strict:*` | Gateway rate limits | 1 min |
| mock provider sessions | Development test checkout | — |

Redis runs with `appendonly yes` and `noeviction`, because queues must never be evicted.

## Portability

- All configuration comes from env vars validated with zod at startup; an invalid config exits the process.
- Services are stateless (state lives in Postgres, Redis and S3). They shut down gracefully on SIGTERM and expose `/health`.
- The same images can run on the Hostinger VPS (Docker Compose), on EC2, or on Kubernetes.
