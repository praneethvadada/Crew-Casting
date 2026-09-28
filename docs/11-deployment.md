# Deployment & CI/CD

> **Setting up for the first time?** Follow [12-go-live-setup.md](12-go-live-setup.md): it lists every account, key and secret in order.

> **Status (2026-09-28):** everything needed to deploy is built and tested locally. That means the Dockerfile, production compose, Nginx, backups, the deploy script with auto-rollback, and the GitHub Actions CI/CD. The production images passed the full end-to-end test (69 checks) through Nginx over HTTPS, and a backup and restore were tested. **Still to do:** get the VPS, set up the AWS/Stripe/SMTP accounts, and add the GitHub secrets. See the [first-time setup](#first-time-setup-once) below.

> ⚠️ **Hosting location:** the Privacy Policy states that personal data is stored in Canada. **Hostinger VPS has no Canadian data centre**, so the database would be outside Canada. Use a Canadian VPS (OVHcloud Beauharnois, DigitalOcean Toronto, Vultr Toronto) or AWS Lightsail/EC2 in `ca-central-1`. Every file here works unchanged on any Ubuntu server.

## How an update goes live

```mermaid
flowchart LR
  DEV[git push to main] --> CI[CI workflow<br/>typecheck · build · full stack · smoke test]
  CI -->|passes| IMG[Deploy workflow<br/>build 8 images → GHCR<br/>tag = git SHA + latest]
  IMG --> SSH[copy compose + deploy.sh to VPS]
  SSH --> DEP[deploy.sh SHA<br/>pull · up -d · migrations run on start]
  DEP -->|/healthz ok| LIVE[Live ✓]
  DEP -->|unhealthy| RB[auto-rollback to previous SHA]
```

- **Everyday update:** push (or merge a pull request) to `main`. CI runs; if it passes, the new version is built and deployed automatically, usually within 10–15 minutes. Nothing needs doing on the server.
- **Pull requests** run CI (typecheck, build, the end-to-end smoke test, and a check that the Docker images build). Nothing is deployed.
- **Redeploy an older version:** GitHub → Actions → **Deploy** → *Run workflow* → `tag` = a git SHA.
- **Roll back:** the same, with `tag` = `rollback`. On the server, `./deploy.sh rollback` also works.
- **Automatic safety:** `deploy.sh` waits up to about 3 minutes for `/healthz`. If the new version isn't healthy, it prints the logs and redeploys the previous version.
- **Database migrations** run automatically when each service starts, under an advisory lock. They are forward-only, so write them to be backward-compatible (add columns first, remove them in a later release) so that a rollback still works.

## Topology: Hostinger VPS + Docker Compose

```mermaid
flowchart TB
  CF[Cloudflare<br/>DNS · TLS · WAF] --> NX
  subgraph VPS [Hostinger VPS — /opt/ccs — docker compose]
    NX[nginx: ccs-web image<br/>:80 :443 · web app · /api proxy · CSP] --> GW[gateway]
    GW --> AU[auth] & AC[account] & HI[hiring] & PA[payment] & MA[media · api]
    MW[media-worker<br/>ffmpeg · sharp]
    PG[(postgres 17 · 5 DBs)]
    RD[(redis 7 · AOF)]
    BK[backup · nightly pg_dump]
    CL[clamav · optional profile]
  end
  MA & MW --> S3[(S3 ca-central-1<br/>private media)]
  BK --> S3B[(S3 backups bucket)]
  PA <--> STRIPE[Stripe]
  AC --> SMTP[SMTP]
```

The whole site is served from **one domain**: the web app at `/` and the API at `/api/`. So there is no CORS, the refresh cookie stays first-party, and `VITE_API_URL` is empty.

## Files

| File | Purpose |
|---|---|
| `Dockerfile` | One multi-stage build (Node 22 Alpine). `--target service --build-arg SERVICE=<dir>` produces any backend service; `media-service` also gets ffmpeg. Images run as the non-root `node` user. `--target web` produces Nginx with the built web app. |
| `infra/nginx/templates/default.conf.template` | Port 80 serves `/healthz` and redirects everything else to HTTPS. Port 443 uses the Cloudflare origin certificate, serves the web app with SPA fallback, proxies `/api/` to the gateway, caches `/assets` for a year, and sets HSTS, the **CSP** and other security headers. It also forwards the real client IP from `CF-Connecting-IP`. |
| `docker-compose.yml` | The production/staging stack. **Only Nginx publishes ports.** Each service receives only its own secrets (only auth has the JWT private key). All containers have healthchecks, restart policies, log rotation, `no-new-privileges` and dropped capabilities. |
| `.env.production.example` | Every production variable (the template for `/opt/ccs/.env`) |
| `infra/backup/` | Backup image: `backup.sh` runs a nightly `pg_dump -Fc` of all 5 DBs and uploads them to S3 with SSE. `restore.sh` restores a set, or a single DB. |
| `infra/deploy/deploy.sh` | Runs on the server: pull, restart, health check, auto-rollback. Records `.deployed-tag` and `.previous-tag`. |
| `infra/deploy/server-setup.sh` | One-time Ubuntu setup: Docker, firewall (22/80/443), fail2ban, unattended upgrades, deploy user, SSH hardening (applied only once a key is installed). |
| `.github/workflows/ci.yml` | CI for every push and pull request |
| `.github/workflows/deploy.yml` | CD from `main`: build and push 8 images to `ghcr.io/<owner>/ccs-*`, then SSH deploy. Writes `.env` and the origin certificate from the GitHub secrets `PRODUCTION_ENV`, `CF_ORIGIN_CERT` and `CF_ORIGIN_KEY` when present. Manual redeploy and rollback; a **Seed initial data** option for the first deploy; public `/healthz` check. |
| `infra/scripts/gen-prod-env.mjs` | Creates `.env.production` with fresh production secrets |
| `infra/aws/setup-aws.sh` | Creates the Canadian S3 buckets (media and backups), encryption, TLS-only policy, CORS, lifecycle, least-privilege IAM keys, and optionally SES. Writes the values into `.env.production`. |

## First-time setup (once)

### 1. Cloud accounts
- **AWS S3 (media):**
  - bucket `ccs-media-prod` in **`ca-central-1` (required: the service refuses non-Canadian buckets)**, with Block Public Access on, versioning on, default encryption on, and a lifecycle rule that **expires non-current versions after 30 days** (the Privacy Policy promises this);
  - CORS: `PUT`, `GET`, `HEAD` from `https://<domain>`; headers `content-type`, `content-length`; expose `ETag`;
  - an IAM user limited to this bucket (`GetObject`, `PutObject`, `DeleteObject`, `ListBucket`, **`GetBucketLocation`**).
- **AWS S3 (backups):** bucket `ccs-backups-prod` with a separate IAM user (`PutObject`, plus `GetObject`/`ListBucket` for restores). Lifecycle rule: keep 30 days, move older sets to Glacier or expire them.
- **Stripe:**
  - API keys;
  - a webhook to `https://<domain>/api/v1/payments/webhooks/stripe` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`.
- **Email:** SMTP credentials, and SPF, DKIM and DMARC records for the sending domain.
- **Cloudflare:**
  - the domain on Cloudflare, SSL mode **Full (strict)**;
  - create an **Origin Certificate** and save it as `origin.pem` + `origin.key`.

### 2. The VPS (Ubuntu 24.04)
```bash
scp infra/deploy/server-setup.sh root@<vps>:/root/ && ssh root@<vps> sh /root/server-setup.sh
```
Then:
1. Add your own SSH key and the CI deploy key to `/home/deploy/.ssh/authorized_keys`, and re-run the script so SSH hardening is applied.
2. Copy the certificate to `/opt/ccs/certs/origin.pem` and `origin.key`.
3. Create `/opt/ccs/.env` from `.env.production.example`, with fresh secrets (never the development ones).
4. **Recommended:** restrict ports 80/443 to [Cloudflare's IP ranges](https://www.cloudflare.com/ips/) in `ufw`.

### 3. GitHub
- Repository → Settings → Secrets and variables → Actions:
  - **Secrets:**
    - `VPS_HOST`;
    - `VPS_SSH_KEY` (the private key of the CI deploy key pair);
    - optional: `VPS_USER` (default `deploy`), `VPS_SSH_PORT`, `VPS_KNOWN_HOSTS`.
  - **Variables:** `DEPLOY_ENABLED` = `true`, and `PUBLIC_WEB_URL`.
- Settings → Environments → `production`: optionally add required reviewers, so each deploy waits for a click.
- **Image access:** GHCR packages are private by default. The deploy logs the VPS in with the workflow's short-lived token each time, so no extra secret is needed.

### 4. First deploy
1. Push to `main`, or run **Deploy** manually.
2. Once it's up, create the first data on the server:
   ```bash
   cd /opt/ccs
   docker compose run --rm auth node dist/seed.js      # first super admin (SEED_ADMIN_* in .env)
   docker compose run --rm account node dist/seed.js   # legal documents (drafts — replace after legal review)
   docker compose run --rm hiring node dist/seed.js    # master form, roles, image placeholders
   ```
3. Sign in at `/admin/login`, change the admin password, then remove `SEED_ADMIN_PASSWORD` from `.env`.
4. **Placeholder images** are hidden in production. Upload approved photography under **Imagery & rights**.

## Environments

| | Development | Staging | Production |
|---|---|---|---|
| Runs with | `docker-compose.dev.yml` + `npm run dev` | `docker-compose.yml`, `APP_ENV=staging` | `docker-compose.yml`, `APP_ENV=production` |
| Payments | mock | Stripe **test** mode (mock also allowed) | Stripe live (mock refused) |
| Placeholder images | shown | shown (add `CSP_EXTRA_SOURCES=https://images.unsplash.com`) | hidden |
| S3 | SeaweedFS | `ccs-media-staging` | `ccs-media-prod` |
| Secrets | `npm run keys` | own set | own set |

A staging server uses the same files. Add a second GitHub environment (`staging`) with its own `VPS_*` secrets, and point it at a `staging` branch if you want both.

## Operations cheat-sheet (on the server, in `/opt/ccs`)

| Task | Command |
|---|---|
| Status / health | `docker compose ps` · `curl -s localhost/healthz` |
| Logs | `docker compose logs -f --tail=100 gateway hiring` |
| Deploy a version / roll back | `./deploy.sh <sha>` · `./deploy.sh rollback` |
| Backup now | `docker compose exec backup backup.sh once` |
| Restore (stop app services first) | `docker compose stop gateway auth account hiring payment media media-worker && docker compose run --rm backup restore.sh <timestamp> [db] && docker compose up -d` |
| More transcoding capacity | `docker compose up -d --scale media-worker=3` |
| Malware scanning | set `MALWARE_SCANNER=clamav`, then `docker compose --profile clamav up -d` |

## Monitoring (minimum)
- **External uptime check** (e.g. UptimeRobot or Better Stack) on `https://<domain>/healthz`. It returns 503 if any service or Redis is down.
- **Built in:** container healthchecks and `restart: unless-stopped`; Docker log rotation (10 MB × 5 per container).
- **Watch for:**
  - `amount_mismatch` payment events;
  - repeated `auth.refresh_reuse_detected` audit entries;
  - failed media jobs;
  - disk usage above 80%.
- **Next step when needed:** ship logs to a hosted service (Better Stack, Grafana Cloud) and add alerting.

## Verified locally (2026-09-28)
- All 8 images built with `docker compose build`. sharp and argon2 native modules load, ffmpeg is present, and containers run as `node`.
- The stack ran with `APP_ENV=staging` and a self-signed certificate. All services became healthy; the seeds ran inside the containers.
- The smoke test passed through Nginx over HTTPS (69 checks, including real HLS transcoding). The security headers and CSP were present.
- `backup.sh once` uploaded all 5 dumps, and `restore.sh` restored `ccs_payment`.

## Scaling path
- **Transcoding:** add `media-worker` replicas, or move them to a second machine.
- **Postgres and Redis:** move to managed Postgres (RDS) and managed Redis. Only the connection URLs change.
- **Hosting:** the same images run on EC2 or Kubernetes.
