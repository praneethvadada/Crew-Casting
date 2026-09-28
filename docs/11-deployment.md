# Deployment (Production Plan)

> **Status: planned, not built yet.** None of the production files exist. The only compose file is `docker-compose.dev.yml`, which holds local infrastructure. This document is the target design. Update it as each piece is implemented, and tick the items off in [STATUS.md](STATUS.md).

## Target topology: Hostinger VPS + Docker Compose

```mermaid
flowchart TB
  CF[Cloudflare<br/>DNS · TLS · WAF · caching of static assets] --> NX
  subgraph VPS [Hostinger VPS — Docker Compose]
    NX[nginx<br/>:443 / :80<br/>serves web build · proxies /api] --> GW[api-gateway]
    GW --> AU[auth] & AC[account] & HI[hiring] & PA[payment] & MA[media-api]
    MW[media-worker<br/>ffmpeg · sharp]:::w
    CL[clamav]:::opt
    PG[(postgres 17<br/>5 databases)]
    RD[(redis 7<br/>AOF)]
    AU & AC & HI & PA & MA & MW --- PG
    AU & AC & HI & PA & MA & MW --- RD
    MW --- CL
    BK[backup job<br/>pg_dump → S3]:::w --- PG
  end
  MA & MW --> S3[(AWS S3 ca-central-1<br/>private media bucket)]
  BK --> S3B[(S3 backups bucket<br/>separate credentials)]
  PA <--> STRIPE[Stripe]
  AC --> SMTP[SMTP provider]
  classDef w fill:#f4ecde,stroke:#b8862b
  classDef opt stroke-dasharray: 4 4
```

**Domains (proposed):**

| Domain | Serves |
|---|---|
| `canadacastingstudio.com` | Web app |
| `api.canadacastingstudio.com` | API |

The API can also be served on the same origin under `/api`, which avoids CORS entirely. That is the recommended setup: then `CORS_ORIGINS` = the web origin and `VITE_API_URL` = empty.

## Files to create

| File | Contents |
|---|---|
| `services/*/Dockerfile` (or one shared parameterised Dockerfile) | Multi-stage: `node:22-alpine` build (`npm ci`, build `@ccs/shared` + the service) → slim runtime with only `dist/` and production dependencies. Runs as a non-root user, with a `HEALTHCHECK` on `/health`. |
| `services/media-service/Dockerfile` | As above, plus `ffmpeg` and the native deps for `sharp`. The same image runs as `MEDIA_ROLE=api` or `worker`. |
| `apps/web/Dockerfile` or an Nginx stage | `vite build` → static files copied into the Nginx image |
| `docker-compose.yml` | Every service; internal network; only Nginx publishes ports; restart policies; resource limits; named volumes for Postgres and Redis |
| `infra/nginx/nginx.conf` | TLS (Cloudflare origin certificate); `/api/` → gateway; SPA fallback for web; gzip/brotli; long-cache hashed assets; security headers and **CSP for the web app**; `client_max_body_size` small (uploads go to S3 directly) |
| `infra/scripts/backup.sh` + schedule | Nightly `pg_dump -Fc` for each DB → encrypted upload to the backups bucket; retention (e.g. 30 daily, 12 monthly) |
| `.env.production.example` | Every production variable, with no values |

## Environments

| | Development | Staging | Production |
|---|---|---|---|
| `APP_ENV` | development | staging | production |
| Payments | mock | Stripe **test** mode | Stripe live |
| S3 | SeaweedFS | `ccs-media-staging` | `ccs-media-prod` |
| Email | Mailpit | SMTP (sandbox or a restricted recipient list) | SMTP + SPF/DKIM/DMARC |
| Secrets | `npm run keys` | Generated per environment, stored outside git | Generated per environment, stored outside git (password manager or secrets store) |

Every environment gets its own: `INTERNAL_API_KEY`, JWT key pair, database passwords, S3 credentials, Stripe keys and SMTP credentials. **Never reuse them across environments.**

## Setup checklist

### AWS S3 (media)
- [ ] Bucket `ccs-media-prod` in `ca-central-1`: Block Public Access **on**, versioning on, default encryption (SSE-S3 or KMS). Set `S3_SSE` to match.
- [ ] CORS: allow `PUT`, `GET` and `HEAD` from the web origin; headers `content-type`, `content-length`; expose `ETag`.
- [ ] IAM user or role with `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` and `s3:ListBucket` on this bucket only.
- [ ] Lifecycle rule: abort incomplete multipart uploads; expire non-current versions after N days.
- [ ] Env: `S3_ENDPOINT` = empty, `S3_PUBLIC_ENDPOINT` = empty, `S3_FORCE_PATH_STYLE=false`.

### Stripe
- [ ] `PAYMENT_PROVIDER=stripe`, `STRIPE_SECRET_KEY`.
- [ ] Webhook endpoint `https://<api>/api/v1/payments/webhooks/stripe` with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`. Set `STRIPE_WEBHOOK_SECRET`.
- [ ] Run a full registration in test mode on staging: pay, fail, refund (full and partial), renewal.

### Email
- [ ] SMTP provider credentials (`SMTP_*`) and `MAIL_FROM` on our domain.
- [ ] SPF, DKIM and DMARC DNS records; test deliverability.
- [ ] Restyle the email template to the light brand (STATUS P1).

### VPS
- [ ] Only ports 22 (SSH keys only, no root or password login), 80 and 443 open; Cloudflare-only on 80/443 if possible.
- [ ] Automatic security updates; fail2ban or an equivalent; Docker log rotation.
- [ ] Containers run as non-root, with read-only filesystems where possible.

### Data
- [ ] Postgres and Redis are not exposed publicly (internal network only).
- [ ] Nightly backups to a **separate** S3 bucket with separate credentials. **Test a restore** before launch, then monthly.
- [ ] Bootstrap: run migrations (each service does this on start), then `seed` **only** for the first super admin and the initial legal documents, roles and forms. Change the admin password after first login.

### Monitoring
- [ ] Uptime check on the gateway's `/health`, which aggregates every service and Redis. Expose it through Nginx as, for example, `/healthz`.
- [ ] Centralised logs: pino JSON → Loki/Grafana or a hosted log service.
- [ ] Alerts: health down, 5xx rate, disk > 80%, memory, BullMQ queue depth and failed jobs, `amount_mismatch` payment events, repeated `auth.refresh_reuse_detected`.

## Deploy procedure (to be scripted)

1. Build and tag images (CI), and push them to a registry (e.g. GHCR).
2. On the VPS: `docker compose pull && docker compose up -d`. Services apply migrations under an advisory lock on start.
3. Check the gateway's `/health`, then smoke-test on staging (`node infra/scripts/smoke.mjs` works against staging with the mock provider only; on Stripe, walk the flow by hand).
4. **Rollback:** re-deploy the previous image tags. Migrations are forward-only, so write them to be backward-compatible (expand, then contract).

## Scaling path

- **Heaviest load:** video transcoding. Run more `media-worker` replicas, or move them to a separate machine.
- **Postgres:** move to managed Postgres (RDS). Each service only needs its `DATABASE_URL` changed.
- **Redis:** managed Redis (ElastiCache). Events can move to SQS/SNS behind the same `EventBus` API.
- **Hosting:** the same images run on EC2 or Kubernetes. Services are stateless, configured by env vars, and shut down gracefully.
