# TunisiaED — system overview and what's missing

Date: 2026-12-22 · Branch `claude/nice-euler-vwm9tz` · Backend tests: 55 passing · Companion to `production-failures.md`.

## 1. The system in one page

```
 Web (React 19, Firebase Hosting)      Mobile (Flutter)
        │  Firebase Auth ID token              │
        └──────────────┬───────────────────────┘
                       ▼
   bff (Node 20, Express 5, Render)  /api/v1/*
   ├─ middlewares: auth (verifyIdToken + profile, 10 min cache), requireRole, rate limiter
   ├─ Modules/*: api → service → repository → dao   (15 modules)
   ├─ orchestrators/*: cross-module flows (purchase, enrollment, dashboards, certificates)
   ├─ adapters: stripeGateway (Checkout + webhook), firebase, smtp
   └─ core/cache: optional Redis
                       ▼
   Firestore (Admin SDK only; client rules deny all) · Stripe (test mode) · SMTP
```

**Money path (after Phase 3):** `POST /payment/purchase/initiate` or `POST /cart/checkout` creates a pending payment, priced on the server → `POST /payment/checkout` returns a Stripe Checkout URL → Stripe calls `POST /payment/stripe/webhook` (signed) → `fulfillPayment` writes the transaction, enrollments and subscription, then marks the payment completed. The web result page polls `GET /payment/purchase/:paymentId/status`.

**Access model:** roles come from Firebase custom claims mirrored in `User` docs. Instructors need `instructorStatus: 'approved'`. Paid enrollment only happens through fulfillment; free courses through `POST /enrollment/enroll`.

## 2. Backend bugs: status

Fixed in this PR (each with a failing test first):
- #30 promo DAO imports `firebase-admin`: codes can be created and redeemed.
- #31 lessons store `content`, `videoUrl`, `resources`; `GET /api/v1/lesson/:id/content` serves them only to admins, the course instructor, enrolled students, and active subscribers (system courses). Public lesson routes return metadata only. The web player loads content from the new route.
- #32 course completion is derived on the server from the course's published lessons; clients can't PATCH completion fields, and made-up item ids are refused.
- #33 promo codes are priced on the server (`promoCode` on `/payment/checkout` and `/cart/checkout`), stored on the payment, and counted once on fulfillment. Also fixed: new payments dropped `planId`, so subscriptions could never activate.
- #34 banned profiles get 403 on every request (bans already clear the cached profile, #14).
- #35 a subscription past `subscriptionExpiresAt` reads as inactive everywhere; content access is checked by the API.
- Error handler: 5xx responses no longer include internal messages; 4xx keep theirs.

Still open:
| Where | Issue | Priority |
|---|---|---|
| `auth.middleware.js` | `verifyIdToken` without `checkRevoked`: with #34 a banned user is refused anyway, so this only matters for deleted accounts | Low |
| Payment simulator | Logs request body and email (only runs with `ENABLE_PAYMENT_SIMULATION=true`) | Low: remove with the simulator before go-live |
| Quizzes | No quiz engine: completion counts lessons only | Feature, see §3 |
| Web app | Promo field not yet sent to `/cart/checkout`; course editor has no content/video fields | Frontend work |

## 3. What the system is missing (beyond bugs)

**Payments**
- Refunds and disputes: no handling of `charge.refunded` / `charge.dispute.created`, so a refunded course stays enrolled.
- Reconciliation: if a webhook is never delivered (misconfigured endpoint), nothing finds paid sessions and fulfills them. A daily job listing `checkout.sessions` with `payment_status=paid` would close that.
- Currency decision: prices are plain numbers charged in `STRIPE_CURRENCY`. Going live needs a Stripe-supported account country and currency (TND and a Tunisia-based account are unverified).
- Recurring subscriptions: plans are one-time 30/365-day passes. Real renewals need Stripe Billing (`mode: 'subscription'`).
- Invoices/receipts: only an email.

**Product**
- Lesson content storage and delivery (#31), including video hosting (signed URLs from Firebase Storage, whose rules currently deny everything).
- Quiz engine (questions, attempts, grading).
- Trustworthy progress tracking (#32).
- Instructor payouts and revenue share: revenue dashboards exist, but no payout model.
- Course review/publishing workflow for admins, and reviews and ratings.

**Engineering and operations**
- CI is not active yet: the workflow YAML is in the PR description for the owner to add, along with branch protection.
- Integration tests against the Firestore emulator and the Stripe CLI (`stripe listen`). Today's tests use fakes at the repository boundary, so DAO-level mistakes need emulator tests to catch.
- Frontend tests: none. The web checkout changes in Phase 3 are untested.
- Shared API contract: `shared/api-contracts.md` is empty. Web and mobile call the API from hand-written fetches, and several call routes that don't exist (`/cart/promo`, `/payment/subscriptions/cancel`).
- Observability: no error tracking, metrics or alerting. The health check doesn't check Firestore.
- Graceful shutdown (SIGTERM on Render deploys) and request timeouts.
- Rate limiter and cache are per instance: scaling past one instance needs Redis for both.
- Backups and an export schedule for Firestore.
- Data migration for records created before these fixes (e.g. enrollments without `enrolledAt`).
- Secrets: the Firebase service account is in env vars (fine). Rotate the Gmail SMTP app password into a transactional email provider.

**Governance (owner actions)**
- Accept or reject ADR 001 (Express 5) and ADR 002 (Stripe).
- Move the kit drafts into place (snapshot, boundary rules), confirm the business rules, add the CI workflow, protect `main`.
- On Render: set `TRUST_PROXY=1`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CURRENCY` and `FRONTEND_BASE_URL`; never set `ENABLE_PAYMENT_SIMULATION`. Create the webhook endpoint in Stripe (test mode) for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`.
- Run `firebase deploy --only firestore:indexes`.

## 4. Suggested order
1. Web: content/video fields in the course editor, promo field at checkout.
2. Quiz engine, then include quizzes in completion.
3. Emulator integration tests and CI (on hold).
5. Refunds, reconciliation, emulator tests, CI.
