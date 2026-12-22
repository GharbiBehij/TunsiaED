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

## 2. Bugs still open in the backend

| # | Where | Bug | Effect | Fix |
|---|---|---|---|---|
| 30 | `Modules/PromoCode/model/dao/PromoCode.dao.js` | Uses `admin.firestore.FieldValue` without importing `admin` | Creating, updating or redeeming a promo code always crashes | `import admin from 'firebase-admin'` (the TDD gate blocks fixing it without an assertion-level test; needs a test cycle like the cart checkout one) |
| 31 | `Modules/Lesson/mapper/Lesson.mapper.js` | Lessons store and return only title, order and duration | **No course content exists**: instructors can't add video or text, and the player shows `lesson.content` as empty | Add `content`, `videoUrl`, `resources` to the lesson model, and serve them only to enrolled users, subscribers, the owner or admins |
| 32 | `Progress.service#updateProgress`, `CertificateGranting.orchestrator` | A student can PATCH their own progress with any data (`completed: true`); certificates trust that flag | Self-awarded certificates | Derive completion on the server from completed items vs. total lessons/quizzes; accept only `markItemCompleted` from clients |
| 33 | Purchase flows | Promo codes validate but are never applied to a price (`/cart/promo`, called by the web app, doesn't exist) | Discounts shown in the UI never reach the charge | Apply the code on the server in `initiatePurchase`/`checkoutCart`, store `promoCode`/`originalAmount`, count usage on fulfillment |
| 34 | `middlewares/auth.middleware.js` | Bans aren't checked; `verifyIdToken` without `checkRevoked` | A banned user's existing token works for up to 1 hour | Reject `profile.banned`, and revoke refresh tokens on ban |
| 35 | Server-side content access | `hasActiveSubscription` is only checked in React routes, and nothing ever expires it | Subscription content isn't protected by the API, and subscriptions never end | Check access on content routes; treat `subscriptionExpiresAt < now` as inactive (no cron needed) |
| — | `app.js` error handler | Returns `err.message` to clients | Leaks internal details (Firestore paths, stack hints) | Generic message for 5xx; keep details in logs |
| — | Logging | `console.log` of emails, payment data and request bodies throughout | Personal data in Render logs | Structured logger, redact PII |
| — | Quizzes | No questions, attempts or grading endpoints; the mapper exposes only `totalQuestions` | Quizzes can't be taken | Questions in the model (answers server-only), `POST /quiz/:id/attempt` grading on the server |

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
1. #31 + #35: content model and server-side access. Without them there is nothing to sell, and nothing to protect.
2. #32 and the quiz engine: certificates mean something.
3. #30 + #33: promo codes that work.
4. #34, the error handler, PII logging.
5. Refunds, reconciliation, emulator tests, CI.
