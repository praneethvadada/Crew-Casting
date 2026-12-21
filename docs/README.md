# Canada Casting Studio — Project Documentation

This folder is the single source of truth for the platform: what it is, how it's built, where it stands, and what's next.
**Start with [STATUS.md](STATUS.md).**

| Document | What it covers |
|---|---|
| [STATUS.md](STATUS.md) | Where the project stands today: built, pending (prioritised), open decisions, known limitations |
| [CHANGELOG.md](CHANGELOG.md) | Dated log of every change made to the platform |
| [DECISIONS.md](DECISIONS.md) | Architecture and design decisions, with the reason for each |
| [01-product.md](01-product.md) | Product scope, users, the mandatory talent flow, business rules |
| [02-architecture.md](02-architecture.md) | Services, data ownership, events, background jobs, request flow |
| [03-local-development.md](03-local-development.md) | Setup, running, seeding, testing, configuration reference, troubleshooting |
| [04-api-reference.md](04-api-reference.md) | Every HTTP endpoint, grouped by service, with its access level |
| [05-data-model.md](05-data-model.md) | Databases and tables for each service |
| [06-form-engine.md](06-form-engine.md) | Dynamic form builder: structure, field types, conditional logic, versioning |
| [07-registrations-and-payments.md](07-registrations-and-payments.md) | Registration lifecycle, pricing, validity, checkout, renewals, refunds |
| [08-media.md](08-media.md) | Uploads, classification, processing (images/HLS video), access control |
| [09-security-and-privacy.md](09-security-and-privacy.md) | Authentication, authorisation, audit log, PIPEDA, data classification |
| [10-frontend.md](10-frontend.md) | Web app structure, routes, design system rules |
| [11-deployment.md](11-deployment.md) | Deployment and CI/CD: Docker images, production compose, Nginx, backups, deploy with auto-rollback, operations |
| [12-go-live-setup.md](12-go-live-setup.md) | **Step-by-step go-live:** Canadian VPS, Cloudflare, AWS (S3, backups, SES), Stripe keys and webhook, GitHub secrets, first deploy |
| [13-forms-catalogue.md](13-forms-catalogue.md) | **Every form a member fills in** (sign-up, Master Profile, the eight role registration forms), question by question, generated from the seed definitions |

## How these docs are maintained

Every change to the platform updates the docs **in the same piece of work**:

1. **CHANGELOG.md**: add a dated entry saying what changed and why.
2. **STATUS.md**: tick off finished items, add newly discovered work, and update the snapshot (date, test results).
3. **Reference docs**: update whichever documents the change touches. For example:
   - a new endpoint goes in `04-api-reference.md`;
   - a new table or column goes in `05-data-model.md`;
   - a new env var goes in `03-local-development.md`;
   - a significant choice goes in `DECISIONS.md`.

Docs describe the code as it is, not as it was planned. When the two disagree, fix the doc (or the code) straight away.
