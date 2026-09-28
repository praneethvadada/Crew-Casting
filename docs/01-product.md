# Product

**Canada Casting Studio Inc.** runs a casting and crew registration platform.

Talent create one **Master Profile**, then register, and pay, separately for each **casting role** they want to be considered for: Actor, Dancer, Stunt Performer and so on. Each registration is valid for a period the admin sets. While at least one registration is active, the person's casting profile is visible to directors and producers, and the studio contacts them if a production is interested.

**Principle: everything is configurable by admins. Nothing is hard-coded.**
- Roles, forms, fields, prices, taxes, discounts, validity periods, requirements, imagery and legal documents are all managed in the admin panel.

## Users

| Role | Who | Access |
|---|---|---|
| `talent` | Performers and crew (self sign-up) | Public site + Talent Studio (`/studio`) |
| `casting` | Directors, producers and casting professionals (created by admins) | Restricted admin area: talent search and talent profiles, messages |
| `admin` | Studio staff | Full admin panel. Can create `casting` staff. |
| `super_admin` | Owners | Everything, including changing user roles and creating admins |

## The mandatory talent flow

The order is fixed by the business and enforced in both backend and UI:

```
1. Sign up / log in          (accept current Terms, Privacy, Casting Visibility versions; verify email by 6-digit code)
2. Master Profile            (admin-built form; must reach 100% before anything else unlocks)
3. Register as               (choose a casting role)
4. Role requirements         (what this role needs: info + media list, price, validity)
5. Role form                 (admin-built, role-specific; conditional logic)
6. Role media                (photos / videos / documents required by the role form)
7. Review                    (all answers + uploaded media thumbnails; edit any step)
8. Payment                   (price quote incl. tax; hosted checkout; email must be verified)
9. Payment success
10. Role active              (or "under verification" for roles that require manual review)
11. Visible to directors and producers; the studio contacts talent through Messages if a production is interested
```

- **Profile gate:** until the Master Profile is complete, "My Casting Roles" is locked in the studio navigation. `POST /hiring/me/registrations` returns `422 { reason: 'profile_incomplete' }`.
- **Email verification** is required before checkout (enforced at the gateway).

## Casting roles (seeded examples, all editable)

| Role | Fee (CAD, + 13% HST) | Validity | Manual verification |
|---|---|---|---|
| Principal Actor | 300.00 | 12 months | – |
| Dancer | 200.00 | 6 months | – |
| Side Character | 150.00 | 12 months | – |
| Fighter | 250.00 | 12 months | – |
| Background Artist | 100.00 | 12 months | – |
| Senior Artist | 150.00 | 12 months | – |
| Body Double | 175.00 | 12 months | – |
| Stunt Performer | 275.00 | 12 months | ✅ |

The seeded **Master Profile** form has four steps:
- **About You:** identity, contact, appearance.
- **Experience & Skills.**
- **Portfolio:** photographs, showreel, résumé.
- **Verification & Consent:** eligibility to work, identity verification, consent.

## Business rules

- **Registrations are independent per role.** Each has its own status, form answers, media, payment and expiry. A user has at most one registration per role.
- **Validity** is set per role in days, months or years. It starts when the registration is activated, which for verified roles means when an admin approves it.
- **Expiring soon:** a registration enters this state inside its role's warning window (`expiring_soon_days`, default 30). The talent is notified and can renew.
- **Renewal** extends from the current expiry date, so no paid time is lost. It uses the role's renewal fee if one is set, otherwise the normal fee.
- **Expiry:** the registration becomes `expired` and the profile stops being visible to casting for that role. Profile and answers are kept.
- **Price changes** apply to new checkouts only. Each registration snapshots the exact price and validity it was paid for.
- **Form changes** never alter submitted registrations: they keep the form version they were completed on.
- **Free roles** (fee 0) activate without a payment step.
- **Refunds** are issued by admins, full or partial. A full refund removes the paid term it bought, and the registration is cancelled if no other paid time remains.
- **Casting visibility:**
  - Casting professionals see only `public` fields and approved public media of talent with an active registration.
  - Contact details, `private` fields and `restricted` documents (such as ID) are never shown to them.
- **No casting calls (by design):** Canada Casting Studio does not publish production requirements or take applications. Directors and producers browse the profiles of talent with an active registration. If a production is interested, the studio contacts the talent through Messages.
- **Messages:** staff can start threads with talent, and talent can reply or open support threads. New messages notify by email and in-app. Staff can close a conversation, and a reply reopens it.
- **Announcements:** admins can notify all talent, the talent active in a role, or selected people, in-app and optionally by email.
- **Consent:** withdrawing the Casting Visibility Consent hides a person from casting professionals until they accept it again.

## Out of scope for v1

- Production self-service portal and production accounts.
- SMS/push notifications.
- Mobile apps.
- In-platform audition scheduling.
- Contracts.
