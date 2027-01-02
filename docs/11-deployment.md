# Deployment & CI/CD

> **Setting up for the first time?** Follow [12-go-live-setup.md](12-go-live-setup.md): it lists every account, key and secret in order.

> **Status (2026-09-28):** everything needed to deploy is built and tested locally:
> - the Dockerfile, production compose, Nginx, backups, the deploy script with auto-rollback, and the GitHub Actions CI/CD;
> - a **shared-server mode** for the owner's existing Hostinger VPS, which already runs other sites (see [Edge modes](#edge-modes-standalone-or-shared-server)).
>
> The production images passed the full end-to-end test (69 checks) through Nginx over HTTPS, and a backup and restore were tested. **Still to do:** set up the AWS/Stripe/SMTP accounts, add the GitHub secrets, and prepare the VPS. See [12-go-live-setup.md](12-go-live-setup.md).

> ⚠️ **Hosting location:** Hostinger has no Canadian data centre, and the owner has chosen the existing Hostinger VPS. So the **database (account and profile data) is stored outside Canada**. Media and backups are still enforced to AWS Montréal.
> - Before launch, the Privacy Policy's storage-location wording must say this, and name the country, instead of "stored in Canada".
> - To bring everything into Canada later, move to a Canadian VPS or AWS in `ca-central-1`. Every file here works unchanged on any Ubuntu server.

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
  subgraph VPS [Hostinger VPS — /opt/ccs — docker compose project ccs]
    NX[web: ccs-web image<br/>shared: 127.0.0.1:18080 behind the host Nginx<br/>standalone: :80 :443<br/>web app · /api proxy · CSP] --> GW[gateway]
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

## Edge modes: standalone or shared server

`COMPOSE_PROFILES` in `.env` chooses how traffic reaches the platform. It is required: `deploy.sh` refuses to guess.

| | `shared` (the owner's Hostinger VPS) | `standalone` (a server used only for this platform) |
|---|---|---|
| Who owns ports 80/443 | The server's own Nginx, which keeps serving every other site | Our `nginx` container |
| Our entry point | The `web` container, published **only on `127.0.0.1:${CCS_HTTP_PORT}`** (default 18080), plain HTTP | The `nginx` container on `:80` and `:443` |
| TLS | The host Nginx, with the Cloudflare origin certificate from `/opt/ccs/certs` | Our container, with the same certificate |
| Host setup | One site file: `infra/nginx/host-site.conf.template`, then `nginx -t` and a graceful `systemctl reload nginx` | `infra/deploy/server-setup.sh` (Docker, ufw, fail2ban, SSH hardening) |
| Server preparation | `infra/deploy/shared-server-setup.sh`: deploy user, key, `/opt/ccs` only | `server-setup.sh` |
| Nginx template in the image | `infra/nginx/templates-shared/` | `infra/nginx/templates-standalone/` |

The same `ccs-web` image serves both modes; `NGINX_ENVSUBST_TEMPLATE_DIR` selects the template when the container starts.

**Safety rules on a shared server** (all built in):
- Everything belongs to compose project `ccs`, so `docker compose` commands in `/opt/ccs` (including `--remove-orphans`) only affect our containers.
- The project has its own private network, pinned to `CCS_SUBNET` (default `172.30.50.0/24`), so it cannot collide with other projects' Docker networks.
- Every container has a CPU and memory cap. The total is about 5 GB of RAM at most, and each service is capped at between 0.5 and 1.5 CPU cores.
- Our images carry the label `com.canadacastingstudio.project=ccs`. `deploy.sh` prunes only images with that label, never anyone else's.
- The only published port is `127.0.0.1:18080`, which is not reachable from the internet. Postgres and Redis are never published.
- `shared-server-setup.sh` never installs packages or touches ufw, SSH settings, the Docker daemon, Nginx or other containers.
- `server-setup.sh` is for dedicated servers only. **Never run it on a shared server:** it changes the firewall and SSH.

## Files

| File | Purpose |
|---|---|
| `Dockerfile` | One multi-stage build (Node 22 Alpine). `--target service --build-arg SERVICE=<dir>` produces any backend service; `media-service` also gets ffmpeg. Images run as the non-root `node` user. `--target web` produces Nginx with the built web app. |
| `infra/nginx/templates-standalone/default.conf.template` | Standalone mode. Port 80 serves `/healthz` and redirects everything else to HTTPS. Port 443 uses the Cloudflare origin certificate, serves the web app with SPA fallback, proxies `/api/` to the gateway, caches `/assets` for a year, and sets HSTS, the **CSP** and other security headers. It also forwards the real client IP from `CF-Connecting-IP`. |
| `infra/nginx/templates-shared/default.conf.template` | Shared mode: plain HTTP on port 80 inside the container, with the same routes, headers and CSP. The client IP comes from `CF-Connecting-IP`, then `X-Real-IP` (set by the host Nginx). |
| `infra/nginx/host-site.conf.template` | Shared mode: the one site file for the server's own Nginx. It terminates HTTPS for our domain and proxies to `127.0.0.1:18080`, redirecting HTTP to HTTPS. It includes install and undo commands. It is installed as **`zz-ccs.conf`**, so it loads last and never becomes the default site for 80/443. It has **no `http2`** on its `listen` lines: in nginx 1.24 that flag would switch HTTP/2 on for every site on the port. |
| `docker-compose.yml` | The production/staging stack (compose project `ccs`). **Only the edge container publishes a port**: `nginx` (standalone profile) or `web` (shared profile). Every service has `cpus`/`mem_limit` caps, and the private network uses a pinned subnet. Each service receives only its own secrets (only auth has the JWT private key). All containers have healthchecks, restart policies, log rotation, `no-new-privileges` and dropped capabilities. |
| `.env.production.example` | Every production variable (the template for `/opt/ccs/.env`) |
| `infra/backup/` | Backup image: `backup.sh` runs a nightly `pg_dump -Fc` of all 5 DBs and uploads them to S3 with SSE. `restore.sh` restores a set, or a single DB. |
| `infra/deploy/deploy.sh` | Runs on the server: pull, restart, health check (`127.0.0.1:${CCS_HTTP_PORT}/healthz` in shared mode, `127.0.0.1/healthz` in standalone), and auto-rollback. It records `.deployed-tag` and `.previous-tag`, requires `COMPOSE_PROFILES`, and prunes only images labelled `ccs`. |
| `infra/deploy/shared-server-setup.sh` | Shared servers: creates the `deploy` user (in the docker group), installs the deploy key, and creates `/opt/ccs`. Nothing else. |
| `infra/deploy/server-setup.sh` | **Dedicated servers only.** One-time Ubuntu setup: Docker, firewall (22/80/443), fail2ban, unattended upgrades, deploy user, SSH hardening (applied only once a key is installed). |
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
**Shared server (the Hostinger VPS):** follow [12-go-live-setup.md §1](12-go-live-setup.md#1-the-server-vps). It uses `shared-server-setup.sh` and the host site file, and changes nothing else on the server.

**Dedicated server:**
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
   docker compose run --rm hiring node dist/seed.js    # master form and roles
   ```
3. Sign in at `/admin/login`, change the admin password, then remove `SEED_ADMIN_PASSWORD` from `.env`.
4. The website shows no photographs, so there is nothing to upload. The image library under **Imagery & rights** is kept for later use.

## Environments

| | Development | Staging | Production |
|---|---|---|---|
| Runs with | `docker-compose.dev.yml` + `npm run dev` | `docker-compose.yml`, `APP_ENV=staging` | `docker-compose.yml`, `APP_ENV=production` |
| Payments | mock | Stripe **test** mode (mock also allowed) | Stripe live (mock refused) |
| Website photographs | none | none | none |
| S3 | SeaweedFS | `ccs-media-staging` | `ccs-media-prod` |
| Secrets | `npm run keys` | own set | own set |

A staging server uses the same files. Add a second GitHub environment (`staging`) with its own `VPS_*` secrets, and point it at a `staging` branch if you want both.

## Preview on the server's IP and a port (test data only)

> ⚠️ Approved by the owner on 2026-09-29 as a **throwaway demo**. It is not the production setup:
> - it runs over **plain HTTP**, so passwords travel unencrypted;
> - photos and videos are stored **on the server, not in Canada**;
> - anyone who finds the address can open it.
>
> Use made-up accounts and test files only. Remove it once the real site is live.

| | Preview | Production |
|---|---|---|
| Address | `http://<server-ip>:<port>` (default port 18090) | `https://<domain>` through Cloudflare and the host Nginx |
| Compose project | `ccs-preview`: own containers, volumes and network (`172.30.51.0/24`) | `ccs` (`172.30.50.0/24`) |
| Images | built on the server from the git checkout | pulled from GHCR by CI |
| `APP_ENV` | `staging`, with `COOKIE_SECURE=false` and `DATA_RESIDENCY_CHECK=off` | `production` (both refused) |
| Media | SeaweedFS container, proxied at `/<bucket>/` on the same port | AWS S3 Montréal |
| Email | Mailpit test mailbox at `/mailpit/`, password-protected, unless `.env.preview` points `SMTP_*` at the Hostinger mailbox (then real emails go out) | Hostinger mailbox `admin@canadacastingstudio.com`, sent as the alias `otp@` (D-39) |
| Payments | mock | Stripe |
| Backups | none | nightly to S3 |

**Files:**
- `infra/preview/docker-compose.preview.yml` is the override on top of `docker-compose.yml`.
- `infra/preview/nginx/default.conf.template` is the shared-mode config plus the S3 and mailbox routes and `X-Robots-Tag: noindex`.
- `infra/preview/preview.sh` is the one-command runner.

**On the server** (as root, in the git checkout, e.g. `/root/Crew-Casting`, after `git pull`):

| Task | Command |
|---|---|
| Start, or rebuild after `git pull` | `sh infra/preview/preview.sh up <server-ip> [port]` |
| Address and test logins | `sh infra/preview/preview.sh info` |
| Replace the admin (asks for the password; the old admin is deactivated) | `sh infra/preview/preview.sh admin <email>` |
| Status / logs | `sh infra/preview/preview.sh status` · `sh infra/preview/preview.sh logs gateway` |
| Stop (keep test data) / remove everything | `sh infra/preview/preview.sh down` · `sh infra/preview/preview.sh destroy` |

**What `up` does:**
1. On first run, it writes `.env.preview` (git-ignored) with fresh test secrets, a generated admin password and a mailbox password.
2. It refuses a port that anything else on the server already uses.
3. It builds the images, then starts only project `ccs-preview`, and waits for `/healthz`.
4. It seeds once.
5. It prunes only dangling images labelled `ccs`.

**Server load:** the first build takes 5–10 minutes of CPU, and other services keep running. The running containers use the same CPU and memory caps as production.

### Preview on the real domain (HTTPS)

Since 2026-12-02 the preview is also served at `https://canadacastingstudio.com` and `https://www.canadacastingstudio.com`. It is still the test-data preview (mock payments, Mailpit, media on the server), so **do not use it for real customers**. Port 18090 stays published (`0.0.0.0:18090`) but the app now only accepts the domain as its origin.

How it is wired (server-side only, nothing in the repository):
- **DNS:** GoDaddy is the DNS host (nameservers `ns31/ns32.domaincontrol.com`). Records added: `A @ → 200.141.2.165` and `CNAME www → @`. The default NS and SOA records are untouched.
- **Host Nginx:** `/etc/nginx/sites-available/zz-ccs.conf`, linked into `sites-enabled`, listening on 80 and 443 for both names. It proxies to `http://127.0.0.1:18090` with `Host`, `X-Real-IP`, `X-Forwarded-For` and `X-Forwarded-Proto $scheme`, and `client_max_body_size 100m`. The preview serves S3 uploads on the same port, so the 6 MB limit of the production template is too small here. The file name starts with `zz-` so it loads last.
- **TLS:** Let's Encrypt, made by `certbot --nginx -d canadacastingstudio.com -d www.canadacastingstudio.com --redirect`. Certbot edited only `zz-ccs.conf` (adds the 443 block and the HTTP→HTTPS redirect). Certificates are in `/etc/letsencrypt/live/canadacastingstudio.com/` and renew automatically. Check with `certbot renew --dry-run`.
- **App settings** in `.env.preview`: `PUBLIC_WEB_URL=https://canadacastingstudio.com`, `S3_PUBLIC_ENDPOINT=https://canadacastingstudio.com`, `CORS_ORIGINS=https://canadacastingstudio.com,https://www.canadacastingstudio.com`. `JWT_ISSUER` was left as the old URL. Use the bare domain (not `www`) to sign in or upload, since cookies and S3 URLs are tied to it. `COOKIE_SECURE` stays `false` in the preview.
- **Other things on this server (not ours, never touch):** other sites in `sites-enabled` (`rchat-*`, `rw`) and `conf.d/castingstudio.conf` (a static design page on port 13009).

**Fixed 2026-12-03: HTML 502 on sign-in after `preview.sh up`.** `up` now force-recreates `web` itself. If you see it on a server that still has the older script (run `git pull`), the cause and manual fix are below. When `up` recreates the backend containers but not `web`, the web container's Nginx keeps the gateway's old internal IP. Every `/api` call then returns an HTML `502 Bad Gateway`, the sign-in page shows `Unexpected token '<' … is not valid JSON`, and `up` ends with "Not healthy yet". Fix, which only touches `ccs-preview`:

```bash
docker restart ccs-preview-web-1
# if that is not enough (for example after editing .env.preview):
docker compose -p ccs-preview --env-file .env.preview -f docker-compose.yml -f infra/preview/docker-compose.preview.yml up -d --force-recreate --no-deps web
```

To change the preview's address in future: edit the three variables above (keep a backup of `.env.preview`), run `sh infra/preview/preview.sh up`, then restart `web` as above.

**Undo the domain setup:** `rm /etc/nginx/sites-enabled/zz-ccs.conf && nginx -t && systemctl reload nginx`. The certificate can stay (or `certbot delete --cert-name canadacastingstudio.com`), and the DNS records are removed in GoDaddy.

## Operations cheat-sheet (on the server, in `/opt/ccs`)

| Task | Command |
|---|---|
| Status / health | `docker compose ps` · `curl -s 127.0.0.1:18080/healthz` (shared) · `curl -s localhost/healthz` (standalone) |
| Resource use | `docker stats --no-stream $(docker compose ps -q)` |
| Logs | `docker compose logs -f --tail=100 gateway hiring` |
| Deploy a version / roll back | `./deploy.sh <sha>` · `./deploy.sh rollback` |
| Backup now | `docker compose exec backup backup.sh once` |
| Replace the super admin | `read -rs NEW_ADMIN_PASSWORD && export NEW_ADMIN_PASSWORD && NEW_ADMIN_EMAIL=<email> docker compose run --rm -T -e NEW_ADMIN_EMAIL -e NEW_ADMIN_PASSWORD auth node dist/set-admin.js` |
| Restore (stop app services first) | `docker compose stop gateway auth account hiring payment media media-worker && docker compose run --rm backup restore.sh <timestamp> [db] && docker compose up -d` |
| More transcoding capacity | `docker compose up -d --scale media-worker=3` |
| Malware scanning | set `MALWARE_SCANNER=clamav` and add `clamav` to `COMPOSE_PROFILES` (e.g. `shared,clamav`), then `docker compose up -d` |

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
- **Shared mode:**
  - `docker compose config` resolves both profiles. `shared` publishes only `127.0.0.1:18080`; `standalone` publishes 80/443.
  - Both edge templates pass `nginx -t` in the built image.
  - The shared web container, pointed at a running gateway, served `/healthz`, the SPA and `/api` on `127.0.0.1:18080`, with HSTS and the CSP.
  - `host-site.conf.template` passes `nginx -t` on `nginx:1.24`.
  - On 2026-09-29 the owner's Nginx layout was simulated on `nginx:1.24`, with the same `listen` lines as the existing sites (including `[::]:443 ssl ipv6only=on`). Before and after adding `zz-ccs.conf`, every existing site answered the same, the bare IP and unknown names still reach the same default site, and ALPN/HTTP2 was unchanged. Only our domain reaches our site.
  - `deploy.sh` mode detection was tested: missing profile → refuses; shared → port 18080 or `CCS_HTTP_PORT`; standalone → requires the certificates.

## Scaling path
- **Transcoding:** add `media-worker` replicas, or move them to a second machine.
- **Postgres and Redis:** move to managed Postgres (RDS) and managed Redis. Only the connection URLs change.
- **Hosting:** the same images run on EC2 or Kubernetes.

## Site passcode (removed 2026-12-31)
The site passcode was removed (D-38), so the site is open to everyone after the next deploy. `SITE_PASSCODE` is no longer read; a value left in `.env.preview` or `/opt/ccs/.env` is ignored and can be deleted.

## Sending email through Hostinger (2027-01-02)
Every email the platform sends (sign-up codes, password resets, notifications) goes out through the Hostinger mailbox `admin@canadacastingstudio.com`, sent as its alias `otp@canadacastingstudio.com` (D-39). The login is the mailbox; the sender is the alias. Set these in `/opt/ccs/.env` for production, or in `.env.preview` for the live preview, replacing the Mailpit values:
```
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=admin@canadacastingstudio.com
SMTP_PASS=<the admin@ mailbox password>
MAIL_FROM="Canada Casting Studio <otp@canadacastingstudio.com>"
```
Then recreate the stack (`sh infra/preview/preview.sh up` for the preview; the deploy for production). Check with `preview.sh logs account` (or `docker compose logs account`): it should say `mail server ready`; `mail server check failed` means the host, port or password is wrong. **"Sent" on the page but nothing arrived:** the page says sent only when a mail server accepted the email. Check which server the running container uses: `docker compose -p ccs-preview exec account printenv SMTP_HOST SMTP_USER MAIL_FROM` (production: `-p ccs`). `mailpit` means the email is in the test mailbox at `/mailpit/`; edit `.env.preview` and run `preview.sh up` so the container is recreated. The log line `email sent` shows the `host` and the server's `response` for every email (`preview.sh logs account`). If it says `smtp.hostinger.com` with `250`, Hostinger took it: look in the spam folder, and in the `admin@` inbox for a bounce. If the login works but sends fail with a sender error, `otp@` is not an alias of that mailbox (hPanel → Emails → the mailbox → Aliases). The password lives only in the server's env file (and the `PRODUCTION_ENV` GitHub secret), never in the repository. The domain's DNS already has Hostinger's MX, SPF (`include:_spf.mail.hostinger.com`), DKIM (`hostingermail-a/b/c`) and DMARC records (checked 2027-01-02).
