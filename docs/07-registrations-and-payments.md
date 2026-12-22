# Registrations & Payments

## Registration lifecycle

A registration is one user's application to one casting role. Status belongs to the **registration**, never to the user; a person can be active as a Dancer and expired as a Fighter at the same time.

```mermaid
stateDiagram-v2
  [*] --> draft: POST /me/registrations (Master Profile must be 100%)
  draft --> form_completed: submit (full validation)
  form_completed --> draft
  form_completed --> payment_pending: checkout started
  payment_pending --> form_completed: payment failed / abandoned > 24h
  payment_pending --> paid: PaymentSucceeded
  paid --> active: role needs no verification
  paid --> under_verification: role.requires_verification
  under_verification --> active: admin approves
  under_verification --> form_completed: admin returns it (note sent)
  active --> expiring_soon: inside warning window
  expiring_soon --> active: renewed
  active --> expired
  expiring_soon --> expired: term ended
  expired --> active: renewed
  expired --> form_completed
  draft --> cancelled
  form_completed --> cancelled
  payment_pending --> cancelled
  active --> cancelled: full refund / admin
  expiring_soon --> cancelled
  expired --> cancelled
  under_verification --> cancelled
  cancelled --> draft: restart
```

- **Transitions** are enforced by `TRANSITIONS` in `services/hiring-service/src/modules/lifecycle.ts`. Anything else throws. Every change writes a `registration_events` row.
- **Effective status:** the API reports `status`, which is computed from `expires_at`, so a registration shows `expiring_soon` or `expired` even before the 15-minute job runs. The raw DB value is in `storedStatus`.
- **Editable statuses:**
  - Talent can edit answers in `draft`, `form_completed`, `payment_pending`, `active`, `expiring_soon` and `expired`.
  - They can cancel only before payment (`draft`, `form_completed`, `payment_pending`).
- **Admin overrides:** `POST /admin/registrations/:id/status` (cancel, activate with an expiry, expire), with a mandatory note. It is audited.

## Pricing

Each role is configured in admin. All amounts are integer cents.

| Setting | Column | Example |
|---|---|---|
| Currency | `currency` | `CAD` |
| Fee | `fee_cents` | `30000` (= 300.00) |
| Renewal fee (optional) | `renewal_fee_cents` | `null` means the same as the fee |
| Tax rate (basis points) and label | `tax_rate_bps`, `tax_label` | `1300` / `HST` (13%) |
| Discount | `discount_type` (none/percent/fixed), `discount_value` (bps or cents), `discount_ends_at` | 10% until 31 Dec |
| Validity | `validity_value` + `validity_unit` (day/month/year) | 12 months |
| Warning window | `expiring_soon_days` | 30 |

`quote()` in `packages/shared/src/pricing.ts` is the single formula, mirrored on the client in `apps/web/src/lib/pricing.ts`:

```
base      = renewal && renewalFee != null ? renewalFee : fee
discount  = active discount ? (percent: round(base × bps / 10000) | fixed: value) : 0, clamped to [0, base]
tax       = round((base − discount) × taxRateBps / 10000)
total     = base − discount + tax
```

`addValidity()` adds days, months or years in UTC. Month arithmetic clamps to the last day of the month, so Jan 31 + 1 month = Feb 28/29.

**Snapshot at checkout:** `currency`, `fee_cents`, `discount_cents`, `tax_cents`, `total_cents`, `validity_value` and `validity_unit` are copied onto the registration. Later price changes never affect a checkout already started or paid.

## Checkout flow

```mermaid
sequenceDiagram
  participant W as Web (talent)
  participant G as Gateway
  participant H as Hiring
  participant P as Payment
  participant X as Provider (Stripe / mock)
  W->>G: POST /hiring/me/registrations/:id/checkout
  G->>G: JWT valid + email verified?
  G->>H: proxy
  H->>H: status ok? profile 100%? role published? quote()
  H->>P: POST /internal/payments (amounts, success/cancel URLs)
  P->>P: reuse open checkout (same reg+amount, <1h) or create payment
  P->>X: createCheckout (idempotency key = payment id)
  X-->>P: providerRef + checkoutUrl
  P-->>H: payment {id, checkoutUrl}
  H->>H: snapshot price/validity, → payment_pending
  H-->>W: { payment, quote }
  W->>X: redirect to hosted checkout
  X-->>P: webhook (signature verified, stored once)
  P->>X: retrieve(providerRef) — authoritative
  P->>P: settle(): amount & currency match? → succeeded + receipt number
  P--)H: event PaymentSucceeded
  H->>H: applyPayment(): period row, paid → active / under_verification
  H--)W: (notification + email via Account)
  X-->>W: redirect to /studio/registrations/:id/activation?payment=…
  W->>G: GET /payments/me/payments/:id (polls; also reconciles)
```

**Rules:**
- **`settle()` is the only path to `succeeded`.** Webhooks, the redirect status poll, the 10-minute reconcile job and admin "reconcile" all call it. It re-reads the provider's state, and refuses to settle if the amount or currency differs (logged as `amount_mismatch`).
- **Idempotency:**
  - one payment per open checkout;
  - Stripe idempotency key `checkout_<paymentId>`;
  - `webhook_events (provider, event_id)` is unique;
  - `registration_periods.payment_id` is unique, so a payment is applied only once;
  - event handlers use `processed_events`.
- **Receipt numbers:** `CCS-<year>-<6-digit sequence>`, starting at `001001`.
- **Abandoned checkouts:** a `payment_pending` registration older than 24 h returns to `form_completed`, and the talent can start again.

## Activation, verification, renewal

- **Normal role:** the payment moves the registration `paid → active`. The term runs from now to `now + validity`, and `RoleActivated` sends a notification and email.
- **Verified role** (`requires_verification`, e.g. Stunt Performer):
  - The payment moves it `paid → under_verification`.
  - An admin opens `/admin/registrations/:id`:
    - **Approve** activates it, and the term starts at approval.
    - **Return** sends it to `form_completed` with a note that is shown to the talent and emailed.
- **Renewal:** renewal opens once the registration is `expiring_soon` or `expired`, and checkout uses the renewal fee. The new term starts at the **current expiry date** if it is still in the future, otherwise now. So renewing early never loses paid days.
- **Free activation** (`POST /me/registrations/:id/activate-free`), used for fee-0 roles and for every role while monetization is off: `payment_pending → paid → active`, or `→ under_verification` if the role requires verification. It also renews an expiring or expired registration, extending from the current expiry. No payment or paid-term record is created.

## Casting roles switch
**Admin → Settings → Casting roles and registrations** (`castingRolesEnabled`), **off by default** (D-36).

| | Off | On |
|---|---|---|
| Casting roles, role forms, registrations, validity, renewals | Hidden everywhere (public site, studio, admin); `GET /roles*` empty or 404, `POST /me/registrations` 404 | Shown; the lifecycle below applies |
| Talent visibility to casting | Completed Master Profile + Casting Visibility consent in effect; found by category, place, gender, age | An active registration is also required |
| Prices and payments | Hidden (monetization counts as off) | Governed by the Monetization switch |

Nothing is deleted when it is off: roles, forms, prices, registrations and payment records stay and work again when it is switched on. Existing registrations and payments still process while off, so nothing in flight is stranded.

## Monetization switch
**Admin → Settings → Monetization** (`monetizationEnabled`), **off by default**.

| | Off | On |
|---|---|---|
| Prices, fees, receipts, revenue | Hidden everywhere (public site, studio, admin, CSV export); payment pages redirect | Shown |
| Public API amounts | Zeroed | Real |
| Checkout | Refused (409) | Normal payment flow |
| Registration | Free activation | Paid (fee-0 roles stay free) |

Role prices are kept while off and apply again when switched on. Past payment records are only hidden. Legal documents and notifications already sent are not rewritten.

## Refunds

Admins refund from `/admin/payments` (drawer) → `POST /payments/admin/payments/:id/refund { amountCents?, reason }`.
- **Amount:** full when `amountCents` is omitted; partial refunds are allowed up to the remaining amount. The payment becomes `partially_refunded` or `refunded`.
- **Full refund:** hiring deletes the `registration_periods` row for that payment. If other paid time remains, `expires_at` is reset to the latest remaining period end; otherwise the registration is `cancelled`.
- **Partial refund:** leaves the term unchanged.
- Every refund is audited and emits `PaymentRefunded` (notification + email).

## Providers

| Provider | Status | Notes |
|---|---|---|
| `mock` | ✅ development | The checkout URL is the app's own `/checkout/test?session=…` page, with **Approve test payment** and **Simulate a declined card** buttons that simulate the provider and its webhook. **The payment service refuses to start with `mock` when `APP_ENV=production`.** |
| `stripe` | ✅ **the payment gateway** (built; webhook verification unit-tested; not yet run with real keys) | Stripe Checkout (hosted, PCI SAQ-A). Webhook events handled: `checkout.session.completed`, `async_payment_succeeded`, `async_payment_failed`, `expired`. Refunds are made against the PaymentIntent. |

To switch to Stripe, set:
- `PAYMENT_PROVIDER=stripe`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`

Then register the webhook endpoint `https://<api-domain>/api/v1/payments/webhooks/stripe` in the Stripe dashboard for the four event types above.

**Stripe is the only payment gateway** (decision D-24).
- **Production safeguards:** production refuses `PAYMENT_PROVIDER=mock` and refuses a Stripe test key (`sk_test_…`).
- **Checkout behaviour:** the checkout shows in English or French automatically (`locale: auto`), and sessions expire after 30 minutes, which releases the registration through the `checkout.session.expired` webhook.
- **Test:** `npm test -w @ccs/payment-service` signs webhook events with the Stripe library and checks that tampered, unsigned and foreign-signed events are rejected. It runs in CI.
