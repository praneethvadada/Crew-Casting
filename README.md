# Canada Casting Studio Inc. — Casting Platform

TypeScript / Node.js monorepo: Dockerized microservices behind an API gateway, React web app.

```
services/api-gateway      :4000  routing, JWT verification, role checks, rate limits, CORS, security headers
services/auth-service     :4001  signup/login, argon2id, ES256 access tokens, rotating refresh tokens, OTP, resets
services/account-service  :4002  master profile, versioned consents, legal docs, notifications, email, privacy requests
services/hiring-service   :4003  roles, dynamic form engine (versioned), registrations lifecycle, casting calls, messaging
services/payment-service  :4004  provider abstraction (mock / Stripe / Moneris stub), webhooks, idempotency, refunds, receipts
services/media-service    :4005  presigned direct-to-S3 uploads, content sniffing, image variants, HLS video, signed access
packages/shared                  config, errors, db/migrations, event bus (BullMQ), hash-chained audit log, form engine
apps/web                  :5173  React 19 + Vite — public site, talent studio, admin panel
```

## Run locally

```bash
npm install
npm run keys          # writes .env with fresh dev secrets
npm run infra:up      # Postgres (5 DBs), Redis, SeaweedFS (S3), Mailpit
npm run seed          # super admin, legal docs, master form, 8 roles + forms, casting calls
npm run dev           # all services + web with hot reload
node infra/scripts/smoke.mjs   # end-to-end test (56 checks)
```

Mail: http://localhost:8025 · Admin login: `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` in `.env`.

## Documentation
Full project documentation lives in [`docs/`](docs/README.md). Start with [`docs/STATUS.md`](docs/STATUS.md), which covers what's built, what's pending and the open decisions.
[`docs/CHANGELOG.md`](docs/CHANGELOG.md) records every change and is updated with each piece of work.

## Status
Local v1 is feature-complete: backend, talent studio and admin panel are built. Production deployment is not built yet.
See [`docs/STATUS.md`](docs/STATUS.md) for the current, detailed status and pending work.

## Brand
The official logo lives at `infra/brand/ccs-logo-source.png`. `node infra/scripts/brand-assets.cjs apps/web/public/brand`
regenerates every logo, mark, wordmark and icon file from it (trim/crop/resize only).

Photography is Unsplash-licensed placeholder imagery — replace with commissioned photography (role covers are admin-editable).
Legal documents are drafts for review by Canadian privacy counsel.
