# Changelog

Newest first. Each entry says what changed, why, and how it was verified.

---

## 2026-09-28: Project documentation

- Added `docs/`, a full documentation set: status, changelog, decisions, product, architecture, local development, API reference, data model, form engine, registrations and payments, media, security and privacy, frontend, deployment plan.
- Added `CLAUDE.md` at the repo root. It carries the standing rule to update the docs with every change.
- The README now points to `docs/`, and its smoke-test count is corrected to 56.
- Recorded a newly found gap: transactional emails still use the first, dark design (STATUS P1).

## 2026-09-28: Official logo replaced

- The new official logo supplied by the business is stored at `infra/brand/ccs-logo-source.png`.
- Every brand file in `apps/web/public/brand/` was regenerated with `node infra/scripts/brand-assets.cjs apps/web/public/brand`. The script only trims, crops and resizes; the artwork is never redrawn.
- Layout fixes that came with the new logo:
  - the admin sidebar logo no longer overlaps its caption;
  - the mobile header shows the wordmark;
  - the builder's responsive CSS order is fixed;
  - the inspector sticks while scrolling;
  - the roles table no longer cramps.

## 2026-09-28: Redesign to a light editorial system, and profile-first flow

- The first dark "cinematic" UI was rejected as looking AI-generated. The whole design system was rebuilt:
  - warm ivory base with the logo's gold;
  - large, readable type (body 17px);
  - sentence-case labels;
  - no pills, glass effects or decorative gradients;
  - photography-led, editorial layouts.
- The mandatory talent flow is enforced: account → Master Profile (must be 100%) → register as → role requirements → role form + media → review (with media thumbnails) → payment → active.
  - Backend: `POST /hiring/me/registrations` returns `422 profile_incomplete` until the Master Profile is complete.
  - Frontend: a profile gate, an onboarding journey, and a locked navigation.
- The smoke test gained a check for this rule, bringing it to 56 checks.

## 2026-09-28: Admin panel

- Built:
  - dashboard;
  - users and staff creation;
  - casting roles (pricing, validity, imagery, requirements);
  - the visual form builder (steps, sections and fields; inspector; conditional logic; preview; publish, versions and restore);
  - registrations and verification;
  - payments with a refund drawer;
  - casting calls with matching;
  - talent search and profiles;
  - messages, media review, privacy & legal, audit log and settings.

## 2026-09-28: Web app v1 and backend v1

- Monorepo with npm workspaces:
  - `packages/shared`: config, errors, database/migrations, event bus, audit, pricing, form engine;
  - five services plus the API gateway;
  - `apps/web`.
- Local infrastructure: `docker-compose.dev.yml` runs Postgres 17 (5 databases), Redis 7, SeaweedFS (S3-compatible) and Mailpit.
- Seed data:
  - a super admin;
  - three legal documents (v2026.1);
  - the Master Profile form;
  - 8 casting roles with forms, priced in CAD with 13% HST;
  - 4 open casting calls.
- End-to-end smoke test `infra/scripts/smoke.mjs`.
