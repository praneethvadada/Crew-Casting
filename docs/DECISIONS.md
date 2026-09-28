# Decision Log

Significant technical and design decisions. Each one has what we chose, why, and the consequences.
Add new decisions at the bottom with the next number; never delete one. If a decision is reversed, mark it "Superseded by D-xx".

---

### D-01: TypeScript + Node.js monorepo (npm workspaces)
- **Chosen by the business owner.** One repository holds `packages/shared`, `services/*` and `apps/web`.
- `@ccs/shared` exports a `development` condition that points at TypeScript source, so services (via `tsx --conditions=development`) and Vite consume it without a build step. Production builds use `dist/`.

### D-02: Microservices with a database per service, behind a single gateway
- Services: gateway, auth, account, hiring, payment, media.
- Each service owns its database (`ccs_auth`, `ccs_account`, `ccs_hiring`, `ccs_payment`, `ccs_media`), and no service reads another's tables.
- Cross-service reads go through `/internal/*` HTTP endpoints, which require `x-internal-key`. Side effects go through events.
- **Why:** the backend architecture brief. Each service can later move to EC2 or Kubernetes on its own.

### D-03: The gateway does authentication; services trust gateway headers
- The gateway verifies the ES256 access token.
- It strips any client-supplied `x-user-*` / `x-internal-key` headers and injects the verified identity.
- Services reject any request that lacks the internal key.
- `/internal/*` is never reachable from outside (it returns 404 at the gateway).

### D-04: Access token in memory + rotating opaque refresh token in an httpOnly cookie
- Access tokens last 15 minutes, are signed ES256 and are held only in JS memory.
- The refresh token is 48 random bytes, stored as a SHA-256 hash and rotated on every use.
- Reuse of a rotated token revokes the whole token family, which detects theft.
- The cookie `ccs_rt` is scoped to `/api/v1/auth`, `SameSite=Lax`, and `Secure` in staging and production.

### D-05: Events over BullMQ (Redis), one inbox queue per consuming service
- `EventBus.publish` fans out to the queues listed in `SUBSCRIPTIONS` (`packages/shared/src/events.ts`).
- Delivery is at-least-once with exponential backoff, so handlers are idempotent (`processed_events` table).
- The transport can later move to SQS/SNS, EventBridge or Kafka without changing handlers.

### D-06: Dynamic forms stored normalised while drafting, frozen as JSON snapshots on publish
- Admins edit only the single draft version of a form.
- Publishing lints the draft, then stores an immutable `snapshot` JSONB. The previously published version is archived.
- Registrations pin `form_version_id`, so later edits never corrupt existing submissions. Drafts follow the latest published version.
- No table is ever created per role. See [06-form-engine.md](06-form-engine.md).

### D-07: The form engine is shared code
- Validation, condition evaluation and completion are the same code on the server (authoritative) and in the browser (instant feedback).

### D-08: Payment outcome is trusted only from the provider, server-side
- `settle()` in payment-service is the only path that marks a payment succeeded.
- Webhooks, redirects, the reconcile job and admin "reconcile" all call it.
- It re-fetches the provider's state and checks amount and currency before settling.
- The hiring service reacts only to the `PaymentSucceeded` event.

### D-09: Direct-to-S3 uploads with presigned PUT
- The browser uploads straight to S3; the API never proxies file bytes.
- The presigned URL signs `content-type` and `content-length`.
- After upload, the service HEADs the object, content-sniffs it (magic bytes), optionally malware-scans it, then processes it.
- S3 SDK clients use `requestChecksumCalculation: 'WHEN_REQUIRED'`, because default flexible checksums break presigned browser uploads.

### D-10: SeaweedFS instead of MinIO for local S3
- MinIO images are no longer available on Docker Hub or quay.
- SeaweedFS provides an S3-compatible API on host port 9000.
- Production uses real AWS S3; only the `S3_*` env vars change.

### D-11: Hash-chained, append-only audit log in every service
- Each row stores the SHA-256 of its content plus the previous row's hash, over canonical JSON (sorted keys).
- A trigger blocks UPDATE and DELETE.
- `verifyAuditChain()` detects any tampering.

### D-12: Light editorial design; the dark design was rejected
- **Business feedback:** the first dark UI "looked AI-generated", and its text was too small.
- **The rule now:**
  - warm ivory base with the logo's gold; dark only in controlled bands (e.g. the footer);
  - body text ≥ 17px, labels ≥ 14px;
  - sentence case; no pills, glassmorphism or decorative gradients;
  - photography-led.
- See [10-frontend.md](10-frontend.md).

### D-13: Master Profile must be complete before any role registration
- **Business requirement:** it is enforced server-side (`422 profile_incomplete`) and in the UI (profile gate, locked navigation).
- The check runs both when a registration is started and again at checkout.

### D-14: The official logo is never redesigned
- The source file is `infra/brand/ccs-logo-source.png`.
- `infra/scripts/brand-assets.cjs` derives every variant by trim, crop and resize only.
- The header lockup (mark and wordmark side by side) is still awaiting business confirmation.

### D-15: Money as integer cents; tax in basis points; discount before tax
- The `quote()` function in `@ccs/shared` (mirrored on the client) is the single pricing formula.
- The price and validity paid are snapshotted onto the registration at checkout.
