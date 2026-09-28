# Go-Live Setup — step by step

Everything outside the code that production needs, in the order to do it. Work through the sections top to bottom; each ends with what goes where.

**Time needed:** about half a day, plus waiting for Stripe account approval and Amazon SES production access (usually within a day).

| You need | What it is for | Cost (approx.) |
|---|---|---|
| A domain (e.g. `canadacastingstudio.com`) | The website address | ~$15–25/year |
| A **Canadian** VPS (Ubuntu 24.04, 4 GB RAM or more) | Runs the platform and the database | ~$10–30/month |
| Cloudflare (free plan) | DNS, HTTPS, protection | Free |
| AWS account | Media storage (S3), backups, email (SES) — all in Montréal | A few $/month to start |
| Stripe account (Canada) | Card payments | Per transaction |
| GitHub (this repository) | CI/CD — tests and deploys | Free for private repos (with minutes limits) |

> **Keep secrets safe:** you will collect several keys. Put them in a password manager and in the GitHub secrets below. Never commit them, email them or paste them into chat.

---

## 1. The server (VPS)

**Location must be in Canada.** Our Privacy Policy says personal data is stored in Canada, and the database runs on this server. Hostinger has no Canadian location, so use one of these instead:
- OVHcloud (Beauharnois, QC);
- DigitalOcean (Toronto);
- Vultr (Toronto);
- AWS Lightsail (Montréal).

Choose **Ubuntu 24.04**, at least **2 vCPU / 4 GB RAM** (8 GB if you expect many video uploads), and 80 GB+ disk.

1. On your computer, create the key GitHub will use to deploy:
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/ccs_deploy -C "github-actions-deploy" -N ""
   ```
   This creates `~/.ssh/ccs_deploy` (private key, for GitHub) and `~/.ssh/ccs_deploy.pub` (public key, for the server).
2. Log in to the new server as root. Use the password or key your provider gave you.
3. Prepare the server by running the setup script. It installs Docker, sets up the firewall (only 22/80/443), automatic security updates and fail2ban, and creates a `deploy` user:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/praneethvadada/Crew-Casting/main/infra/deploy/server-setup.sh -o setup.sh && sh setup.sh
   ```
   If the repository is private, copy the file over instead: `scp infra/deploy/server-setup.sh root@<server-ip>:setup.sh`.
4. Allow the deploy key, and your own key, to log in as `deploy`:
   ```bash
   echo "<contents of ~/.ssh/ccs_deploy.pub>" >> /home/deploy/.ssh/authorized_keys
   echo "<contents of your own ~/.ssh/id_ed25519.pub>" >> /home/deploy/.ssh/authorized_keys
   sh setup.sh      # run again: now that a key exists, password and root login are switched off
   ```
5. From your computer, check that key login works: `ssh -i ~/.ssh/ccs_deploy deploy@<server-ip> docker ps`.

**Goes to GitHub:**
- `VPS_HOST` = server IP;
- `VPS_SSH_KEY` = the full contents of `~/.ssh/ccs_deploy`;
- optional `VPS_KNOWN_HOSTS` = output of `ssh-keyscan <server-ip>`.

## 2. Domain and Cloudflare

1. Add the domain to Cloudflare (free plan) and change the nameservers at your registrar to the two Cloudflare gives you.
2. In **DNS**, add two records, both **Proxied** (orange cloud):
   - `A` record `@` → your server IP;
   - `CNAME` `www` → `@`.
3. In **SSL/TLS → Overview**, choose **Full (strict)**.
4. In **SSL/TLS → Edge Certificates**, turn on **Always Use HTTPS**.
5. In **SSL/TLS → Origin Server**, choose **Create Certificate**. Keep the defaults (RSA, your domain and `*.domain`, 15 years). Save both parts:
   - **Origin Certificate** → the `CF_ORIGIN_CERT` secret;
   - **Private Key** → the `CF_ORIGIN_KEY` secret. It is shown only once.

**Goes to GitHub:** `CF_ORIGIN_CERT`, `CF_ORIGIN_KEY`.

## 3. Production settings file

On your computer, in the project folder:
```bash
node infra/scripts/gen-prod-env.mjs --domain canadacastingstudio.com --admin-email you@yourcompany.ca
```
This creates **`.env.production`** (private, not committed). It has:
- fresh secrets: the internal API key, the sign-in token keys, the database password and the first admin password;
- the domain, and email set up for Amazon SES in Montréal.

It prints what is still missing; the next steps fill those in.

## 4. AWS — media storage, backups and email (all in Canada)

1. Create an AWS account (https://aws.amazon.com). Turn on MFA for the root user, then create an admin user for yourself (IAM Identity Center or IAM).
2. Install the AWS CLI and log in: `aws configure` (region `ca-central-1`) or `aws sso login`.
3. Run the setup script. It creates everything in **ca-central-1 (Montréal)** and writes the bucket names and access keys straight into `.env.production`:
   ```bash
   ./infra/aws/setup-aws.sh --domain canadacastingstudio.com --env prod --ses
   ```
   It creates:
   - **media bucket:** private, encrypted, HTTPS-only, versioned, CORS for your domain only, deleted copies purged after 30 days;
   - **backup bucket:** private, encrypted, backups kept 30 days;
   - **two access keys with the minimum rights:** the media key works only on the media bucket; the backup key can add backups but cannot delete them;
   - **email (with `--ses`):** an SES sending identity for your domain. The script prints the DNS records to add.
4. **Email (Amazon SES):**
   1. Add the printed DNS records in Cloudflare as **DNS only** (grey cloud): three DKIM `CNAME`s, the SPF `TXT` and the DMARC `TXT`.
   2. SES console (region **Canada (Central)**) → **SMTP settings** → **Create SMTP credentials**. Put the username and password into `SMTP_USER` and `SMTP_PASS` in `.env.production`.
   3. SES console → **Account dashboard** → **Request production access**, so you can email any address rather than only verified ones.

**Result:** `S3_*`, `BACKUP_*` and `SMTP_*` are filled in `.env.production`. The platform refuses to store media or backups outside Canada, so nothing else is needed for residency.

## 5. Stripe — payments

1. Create a Stripe account at https://stripe.com, with **Canada** as the country. Complete the business verification for Canada Casting Studio Inc.: business number, bank account for payouts, and a representative.
2. In **Settings → Public details**, set the statement descriptor (e.g. `CANADA CASTING`) and support email.
3. **Start in test mode:** this is the "Test mode" toggle.
   1. **Developers → API keys → Create restricted key** with only:

      | Permission | Access |
      |---|---|
      | Checkout Sessions | **Write** |
      | PaymentIntents | **Read** |
      | Refunds | **Write** |
      | Everything else | None |

      Copy the key (`rk_test_…`) into `STRIPE_SECRET_KEY` on a *staging* copy of the settings.
   2. **Developers → Webhooks → Add endpoint:**
      - URL: `https://<your-domain>/api/v1/payments/webhooks/stripe`
      - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`

      Copy the **Signing secret** (`whsec_…`) into `STRIPE_WEBHOOK_SECRET`.
4. **When ready to take real payments:** switch off Test mode and repeat step 3 in **live mode**. That gives an `rk_live_…` key and a new webhook signing secret. Put both in `.env.production`.
   - Production refuses test keys and the development "mock" payments.
   - Use Stripe's test card `4242 4242 4242 4242` only in test mode.

## 6. GitHub — CI/CD

In the repository on GitHub: **Settings → Secrets and variables → Actions**.

**Secrets:**

| Name | Value |
|---|---|
| `VPS_HOST` | Server IP address |
| `VPS_SSH_KEY` | Contents of `~/.ssh/ccs_deploy` (private key) |
| `PRODUCTION_ENV` | The **entire contents** of `.env.production` |
| `CF_ORIGIN_CERT` | Cloudflare origin certificate |
| `CF_ORIGIN_KEY` | Cloudflare origin private key |
| `VPS_KNOWN_HOSTS` *(optional)* | Output of `ssh-keyscan <server-ip>` |
| `VPS_USER` / `VPS_SSH_PORT` *(optional)* | Only if not `deploy` / `22` |

**Variables:**

| Name | Value |
|---|---|
| `DEPLOY_ENABLED` | `true`. Until this is set, pushes only build and publish images. |
| `PUBLIC_WEB_URL` | `https://<your-domain>` (used for the post-deploy health check) |

Optional: **Settings → Environments → production → Required reviewers** adds yourself, so every deploy waits for your approval.

To change a setting later, update `.env.production`, paste it into the `PRODUCTION_ENV` secret again, and re-run **Deploy**.

## 7. First deploy

1. Push the code to `main`. **CI** runs typecheck, build, unit tests and the full end-to-end test. When it passes, **Deploy** builds the images and deploys them.
2. Then **Actions → Deploy → Run workflow**, tick **"Seed initial data"**, and run it once. This creates the first admin, the legal documents, the Master Profile form and the casting roles.
3. Open `https://<your-domain>`. Sign in at `/admin/login` with `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` from `.env.production`, and **change the password immediately** (Settings).
4. In the admin panel:
   - **Imagery & rights:** upload approved photography (placeholders never show in production).
   - **Casting roles:** set real prices and validity periods.
   - **Privacy & legal:** publish counsel-reviewed legal text as a new version.
5. Run one real payment in Stripe test mode end to end before switching to live keys.

## 8. Everyday use

- **Updating the site:** push to `main`. It is tested, built and deployed automatically, with an automatic rollback if the new version is unhealthy.
- **Rolling back:** Actions → Deploy → Run workflow → `tag` = `rollback`, or an earlier commit SHA.
- **Server commands** (as `deploy`, in `/opt/ccs`):
  - `docker compose ps`
  - `docker compose logs -f gateway`
  - `docker compose exec backup backup.sh once` (backup now)
- **Monitoring:** add a free uptime check (e.g. UptimeRobot) on `https://<your-domain>/healthz`.

## Checklist

- [ ] Canadian VPS created, `server-setup.sh` run, deploy key working
- [ ] Domain on Cloudflare, DNS proxied, SSL Full (strict), origin certificate saved
- [ ] `.env.production` generated
- [ ] AWS: `setup-aws.sh` run; SES DNS records added, SMTP credentials created, production access requested
- [ ] Stripe: account verified; restricted key and webhook secret created (test first, then live)
- [ ] GitHub: the 5 secrets and 2 variables set
- [ ] First deploy done with "Seed initial data"; admin password changed
- [ ] Real photography uploaded; prices confirmed; legal text reviewed by counsel
