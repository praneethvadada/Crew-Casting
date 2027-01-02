# Local Development

## Prerequisites

- **Node.js ≥ 22.** Developed on Node 26 / npm 11.
- **Docker** with Compose v2.
- **Optional:** `ffmpeg` and `ffprobe` on `PATH` for real HLS video transcoding. Without them, videos are stored and played progressively.

## First-time setup

```bash
npm install
npm run keys          # writes .env from .env.example with fresh dev secrets (JWT keys, DB/S3 passwords, admin password)
npm run infra:up      # Postgres 17 (5 DBs), Redis 7, SeaweedFS (S3 on :9000), Mailpit (:1025 SMTP, :8025 UI)
npm run seed          # migrations + super admin, legal docs, master form, 8 roles with forms
npm run dev           # all 6 backend services (tsx watch) + web (Vite :5173)
```

- **Web app:** http://localhost:5173. Admin sign-in is at http://localhost:5173/admin/login.
- **Admin credentials:** `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` in `.env`. These are development only; never reuse them.
- **Mail inbox:** http://localhost:8025. Verification codes and reset links arrive here.
- **Gateway health:** http://localhost:4000/health

`npm run keys` refuses to overwrite an existing `.env`; use `node infra/scripts/gen-keys.mjs --force`. If you regenerate `.env` after the infrastructure has been created, the Postgres password changes. Recreate the volumes with `docker compose -f docker-compose.dev.yml down -v`, then run `infra:up` and `seed` again.

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | All services + web with hot reload, logs prefixed per service |
| `node infra/scripts/dev.mjs auth hiring web` | Run only some of them. Names: `auth account hiring payment media gateway web`. |
| `npm run seed` | Idempotent. Safe to re-run. |
| `node infra/scripts/smoke.mjs` | End-to-end test through the gateway. It needs the dev stack running and uses Mailpit and the mock payment provider. |
| `npm run typecheck` | Typecheck every workspace |
| `npm test --workspaces --if-present` | Unit tests (Stripe webhook signature verification) |
| `npm run build` | Build shared, then all services and the web app |
| `npm run infra:down` | Stop the infrastructure containers (data is kept in volumes) |
| `node infra/scripts/gen-prod-env.mjs --domain <d> --admin-email <e> [--standalone]` | Production settings file with fresh secrets. Shared-server mode by default (see 12-go-live-setup). |
| `./infra/aws/setup-aws.sh --domain <d> --env prod --ses` | One-time AWS setup in Canada (run with your AWS admin login) |
| `node infra/scripts/brand-assets.cjs apps/web/public/brand` | Regenerate every logo and icon file from `infra/brand/ccs-logo-source.png` |

**Claude preview:** `.claude/launch.json` defines a `web` configuration that runs Vite on port 5173.

**Smoke test against another stack:** `ENV_FILE=<settings file> API=<url>/api/v1 MAILPIT=<mailbox url> node infra/scripts/smoke.mjs`. The test reads S3 settings from `ENV_FILE` (default `.env`), using `S3_PUBLIC_ENDPOINT` when set.

**Replace the super admin** (any environment, run inside the auth service): `NEW_ADMIN_EMAIL=… NEW_ADMIN_PASSWORD=… node dist/set-admin.js`, or `npx tsx src/set-admin.ts` in `services/auth-service` for development. Other super admins are deactivated. See 09.

**Preview on a server:** `sh infra/preview/preview.sh up <server-ip> [port]` (see [11-deployment.md](11-deployment.md#preview-on-the-servers-ip-and-a-port-test-data-only)).

## What the smoke test covers (92 checks)

1. **Public catalogue:**
   - roles and legal documents load;
   - anonymous users are rejected from protected routes;
   - `/internal` is unreachable.
2. **Signup:** outdated consent versions are rejected; a valid signup issues an access token and refresh cookie.
3. **Email and session:** the OTP email arrives in Mailpit and verifies; refresh rotation works.
4. **Master Profile:**
   - headshot upload produces image variants;
   - a mislabelled file is rejected by content sniffing;
   - role registration is **blocked until the profile is complete**;
   - partial-save errors are reported, and the profile reaches 100%.
5. **Role registration:**
   - the pricing quote is correct (CAD 300 + 13% HST = 339.00);
   - you can't pay before the form is complete, and required media is enforced;
   - video processing runs;
   - checkout is idempotent;
   - the mock checkout completes and the registration becomes **active** with a receipt number.
6. **Casting preview:** contact data is hidden, signed media is included, casting calls are confirmed removed (404), notifications exist.
7. **Admin:**
   - talent are forbidden from admin routes; admin login, stats and revenue work;
   - the form builder flow works: create, add fields with conditions, duplicate, publish v1;
   - a new role is created, published and visible in the catalogue;
   - published versions are read-only; editing creates a draft v2 while v1 stays live;
   - archiving the test role works, and the audit trail is recorded.
8. **Announcements, messaging, consent:**
   - a role audience;
   - a broadcast reaches the talent in-app, and its history is recorded;
   - staff close a thread, and a reply reopens it;
   - withdrawing Casting Visibility hides the talent from casting, and re-accepting restores them;
   - list paging for CSV export.
9. **Image rights:**
   - website image slots are public;
   - a library image without a rights record is refused;
   - a licensed image is added;
   - a role cover is served from the library;
   - an in-use image can't be archived;
   - an expired licence stops the image being served.

The smoke test creates a test user and a "Horse Rider Registration …" form and role on every run, and archives the role at the end. The strict signup rate limit is 5 per minute per IP. If you run the test repeatedly, clear it with:

```bash
docker compose -f docker-compose.dev.yml exec redis redis-cli --scan --pattern 'rl:strict:*' | xargs -r docker compose -f docker-compose.dev.yml exec -T redis redis-cli del
```

## Configuration reference (`.env`)

Every service validates its env with zod at startup and exits on invalid config. `infra/scripts/env.mjs` maps each service to its `PORT` and `DATABASE_URL` in development.

| Variable | Used by | Default / example | Notes |
|---|---|---|---|
| `APP_ENV` | all | `development` | `development`, `staging` or `production`. Production enables HSTS and secure cookies, and forbids the mock payment provider. |
| `NODE_ENV` | all | `development` | |
| `LOG_LEVEL` | all | `info` | pino levels |
| `PUBLIC_WEB_URL` | auth, hiring, payment, account | `http://localhost:5173` | Used for links in emails and for checkout success/cancel URLs |
| `PUBLIC_API_URL` | — | `http://localhost:4000` | Reserved |
| `CORS_ORIGINS` | gateway | `http://localhost:5173` | Comma-separated |
| `RATE_LIMIT_PER_MINUTE` | gateway | `300` | Global per-IP limit |
| `INTERNAL_API_KEY` | all | generated | ≥ 24 chars. Shared secret for service-to-service calls. |
| `JWT_PRIVATE_KEY_B64` | auth | generated | Base64 PEM (PKCS8, P-256). **Only the auth service has it.** |
| `JWT_PUBLIC_KEY_B64` | auth, gateway | generated | Base64 PEM (SPKI) |
| `JWT_ISSUER` / `JWT_AUDIENCE` | auth, gateway | `https://api.canadacastingstudio.com` / `ccs-platform` | |
| `ACCESS_TOKEN_TTL` | auth | `15m` | |
| `REFRESH_TOKEN_TTL_DAYS` | auth | `30` | |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` | infra | `ccs` / generated | |
| `AUTH_DATABASE_URL` … `MEDIA_DATABASE_URL` | each service | `postgres://ccs:…@localhost:5432/ccs_<svc>` | Passed to each service as `DATABASE_URL` |
| `REDIS_URL` | all | `redis://localhost:6379` | |
| `AUTH_SERVICE_URL` … `MEDIA_SERVICE_URL` | gateway and callers | `http://localhost:400x` | Internal service URLs (defaults in `serviceUrlSchema`) |
| `S3_REGION` | media | `ca-central-1` | |
| `S3_BUCKET` | media | `ccs-media-dev` | Created automatically in development |
| `COOKIE_SECURE` | auth | `auto` | `Secure` flag on the refresh cookie. `auto` means on in staging and production. `false` exists only for the plain-HTTP preview (`infra/preview`); auth refuses to start with it in production. |
| `S3_ENDPOINT` | media | `http://localhost:9000` | **Empty for real AWS S3** |
| `S3_PUBLIC_ENDPOINT` | media | `http://localhost:9000` | The host browsers use for presigned URLs; it can differ inside Docker |
| `S3_FORCE_PATH_STYLE` | media | `true` | `false` for AWS |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | media | dev values | In production, an IAM user limited to the bucket |
| `S3_SSE` | media | empty | `AES256` or `aws:kms` in production |
| `SIGNED_URL_TTL_SECONDS` | media | `600` | Lifetime of presigned GET URLs |
| `DATA_RESIDENCY_CHECK` | media | `on` | Staging only: `off` allows an S3-compatible test store, and the media service then creates the bucket at startup (as in development). Production always requires AWS S3 in Canada with SSE. |
| `MEDIA_ROLE` | media | `all` | `all`, `api` or `worker` |
| `MEDIA_AUTO_APPROVE` | media | `true` | Whether media is approved without moderation |
| `MALWARE_SCANNER` | media | `none` | `clamav` to scan every upload |
| `CLAMAV_HOST` / `CLAMAV_PORT` | media | `clamav` / `3310` | |
| `FFMPEG_PATH` / `FFPROBE_PATH` | media | `ffmpeg` / `ffprobe` | |
| `PAYMENT_PROVIDER` | payment | `mock` | `stripe` (the gateway) or `mock` (development only; refused in production) |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | payment | empty | Required when the provider is `stripe` |
| `DEFAULT_CURRENCY` | hiring | `CAD` | |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` | account | Mailpit `localhost:1025` | Production and the live preview: the Hostinger mailbox, `smtp.hostinger.com`, `465`, `true`, the mailbox `admin@canadacastingstudio.com` and its password (D-39). The account service logs `mail server ready` or `mail server check failed` at start-up. |
| `MAIL_FROM` | account | `Canada Casting Studio <otp@canadacastingstudio.com>` | The sender. In production `otp@`, an alias of the `SMTP_USER` mailbox; the mail server refuses a sender that is neither the mailbox nor one of its aliases. |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | auth seed | generated | For development and staging bootstrap only |
| `VITE_API_URL` | web | empty | Empty means same origin, via the Vite proxy or Nginx |

**Production-only variables** (in `.env.production.example`, used by `docker-compose.yml`):

| Variable | Purpose |
|---|---|
| `COMPOSE_PROFILES` | **Required.** Edge mode: `shared` (behind the server's own Nginx, on `127.0.0.1:${CCS_HTTP_PORT}`) or `standalone` (our Nginx on 80/443). Add `clamav` to enable the scanner, e.g. `shared,clamav`. |
| `CCS_HTTP_PORT` | Shared mode: the loopback port the web container listens on (default `18080`) |
| `CCS_SUBNET` | The project's private Docker network (default `172.30.50.0/24`); must not overlap other networks on the server |
| `DOMAIN` | Nginx server name (standalone mode) |
| `REGISTRY` / `IMAGE_TAG` | Which images to run; `deploy.sh` sets `IMAGE_TAG` |
| `CSP_EXTRA_SOURCES` | Extra image hosts allowed by the CSP (only needed if photographs from another host are ever shown; the current theme shows none) |
| `BACKUP_S3_BUCKET`, `BACKUP_PREFIX`, `BACKUP_HOUR_UTC`, `BACKUP_SSE`, `BACKUP_AWS_*`, `BACKUP_S3_ENDPOINT` | Nightly backups |

`S3_SSE` and `BACKUP_SSE` default to `AES256` in production. Set them to an empty value to disable encryption for S3-compatible test stores.

To run the production images locally, use `docker compose build`, then `docker compose --env-file <file> up -d`. In standalone mode you need `certs/origin.pem` and `origin.key` (a self-signed certificate is fine locally), then point the smoke test at them with `API=https://localhost/api/v1 NODE_TLS_REJECT_UNAUTHORIZED=0 node infra/scripts/smoke.mjs`.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Invalid configuration: …` at service start | A required env var is missing. Compare `.env` with `.env.example`. |
| `UPSTREAM_UNAVAILABLE` (503) from the gateway | That service isn't running. Check the `npm run dev` output for its crash. |
| Upload PUT fails with `BadDigest` or a signature error | The S3 client must use `requestChecksumCalculation: 'WHEN_REQUIRED'`, which is already set in `media-service/src/storage.ts`. Check `S3_PUBLIC_ENDPOINT`. |
| CORS error on upload to :9000 | SeaweedFS `-s3.allowedOrigins` comes from `PUBLIC_WEB_URL`. Restart the `s3` container after changing it. |
| Videos have no quality ladder | `ffmpeg` isn't installed; progressive fallback is used |
| `429 RATE_LIMITED` during repeated tests | Clear the `rl:strict:*` keys (see above) |
| `409` when editing a form | Published versions are read-only. Create a draft first (`POST /admin/forms/:id/draft`); the builder does this for you. |
| Registration start returns `422 profile_incomplete` | This is by design: complete the Master Profile first |
| Checkout returns `403 email_not_verified` | Verify the email; the code is in Mailpit |
| Port 5432, 6379 or 9000 is already in use | Another local Postgres, Redis or MinIO is running. Stop it, or change the host ports in `docker-compose.dev.yml` and `.env`. |

## Smoke test: monetization (2026-12-03)
The test now has 92 checks. It turns monetization on for the paid journey, tests the free path at the end, and leaves it off. It expects the seeded forms: extra required fields published on the local Master Profile make it fail at "master profile complete".

## Second stack for demos (optional)

The web dev server reads `API_PROXY` (default `http://localhost:4000`). To run a second, clean copy of the stack next to your normal one (for example to show the standard seeded forms while your main dev database has test fields), create separate databases, seed them, run the services on other ports (4101–4105, gateway 4100), and start Vite with `API_PROXY=http://localhost:4100 vite --port 5174`. Use a different Redis database number (`redis://localhost:6379/7`) so the job queues do not mix. Drop the extra databases when finished.

