# Production failure audit — TunisiaED backend (`bff/`)

Date: 2026-12-19 · Scope: `bff/src` money, access and reliability paths · Method: code reading, each finding traced to the line that causes it. Nothing was run against a live deployment.

Context at time of audit: hosted on Render, no real users, Paymee not live, decision to migrate payments to **Stripe (sandbox)**.

---

## 1. Findings

Severity: **S1** = paid content obtainable for free / data exposure, **S2** = wrong state under real traffic, **S3** = outage or broken endpoint.

### S1 — free access and data exposure

| # | Location | Failure | How it is triggered |
|---|---|---|---|
| 1 | `Modules/payment/Api/Payment.routes.js` → `CoursePurchase.orchestrator.js#completePurchase` | `POST /payment/purchase/complete` marks the caller's pending payment `completed` and enrolls them. The gateway is never consulted. | `POST /purchase/initiate` then `POST /purchase/complete {paymentId}` → enrolled, nothing paid. |
| 2 | `orchestrators/Enrollment.orchestrator.js:60` | Paid-course check is `price > 0 && !data.paymentId`. Any non-empty string passes. | `POST /enrollment/enroll {"courseId":X,"paymentId":"x"}`. |
| 3 | `Modules/Cart/service/Cart.service.js:76`, `Cart.controller.js#checkout` | Cart stores the **client-supplied** `price`; checkout charges `cart.subtotal`. Survives a correct gateway integration. | `POST /cart {courseId, price: 0.001}` → checkout → real payment of 0.001. |
| 4 | `Modules/payment/service/PaymeeService.js#verifyChecksum` | Checksum covers `token+status+key` only. `order_id` is unsigned and not matched to the stored token; amount never compared. | Replay one genuine success webhook with another `order_id`. (Removed by the Stripe migration, but the same mistakes must not be repeated: see §3.) |
| 5 | `middlewares/Role.middleware.js`, `Modules/User/mapper/User.mapper.js#toModel`, `Admin.service.js#approveInstructor` | Instructor approval has no effect. Onboarding with `role: instructor` grants the instructor claim immediately; the middleware's `status` check can never fire because the mapper drops `role`/`status`; approval writes `instructorStatus`, which nothing reads. `/user/onboard` can also be re-called to switch role. | Sign up as instructor → full instructor access, no admin approval. |
| 6 | `Payment.routes.js` `GET /:paymentId` | No ownership check. | Any logged-in user reads any payment by id. |
| 7 | `Modules/payment/service/StripeService.js#processWebhook` (dormant code) | Treats the body as an already-verified event: **no signature check**. Global `express.json()` in `app.js` would also break `constructEvent`, which needs the raw body. | If the old Stripe routes are re-enabled as is, anyone can POST a fake `checkout.session.completed`. |

### S2 — wrong state under real traffic

| # | Location | Failure |
|---|---|---|
| 8 | Subscriptions (whole flow) | No code path ever sets `hasActiveSubscription` / `subscriptionExpiresAt`. A paid subscription never activates. Access is also only checked in the React routes, not on the server. |
| 9 | `Payment.controller.js#processWebhook` (fixed in Phase 3) | Returns 200, then processes fire-and-forget. A crash, restart or thrown error leaves the payment `pending` forever: the gateway won't retry and nothing reconciles. |
| 10 | `PaymeeService.js` | Checksum accepts `payment_status` `1`/`'1'`; success check only accepts `true`/`'True'` → verified payment marked **failed**. |
| 11 | `CoursePurchase.orchestrator.js#completePurchase` | Transaction → payment update → enrollments are separate writes with no Firestore transaction. Partial failure leaves `completed` with no enrollment, and the idempotency branch then reports success without repairing. Concurrent completions create duplicate enrollments (`collection.add()`, no natural key). |
| 12 | `Modules/Enrollement/Repository/Enrollement.repository.js` | Read errors are swallowed into `[]` / `false`: "already enrolled" passes and "has access" fails during a Firestore outage. |
| 13 | `Enrollement.dao.js#createEnrollment` | `paymentId` is passed inside `data` but read from a separate argument → every enrollment stores `paymentId: null`. No audit trail from enrollment to payment. |
| 14 | `middlewares/auth.middleware.js` + `User.service.js#getProfile` | Profile (roles) cached 10 min on the auth path; `verifyIdToken` without `checkRevoked`. Role changes and bans take up to 10 min / 1 h to apply. |

### S3 — outages and broken endpoints

| # | Location | Failure |
|---|---|---|
| 15 | `middlewares/rateLimiter.js`, `app.js` | `trust proxy` not set → behind Render's proxy every client shares one IP → **10 payment requests per 15 min for the entire site**. In-memory map is never pruned (memory leak) and not shared between instances. |
| 16 | `Cart.controller.js#checkout` and other async handlers without try/catch | Express 4 doesn't catch rejected async handlers → unhandled rejection → Node ≥15 **terminates the process**. |
| 17 | `config/firebase.js` | `process.exit(1)` at import when credentials are missing. Also makes every service untestable without mocking the module. |
| 18 | `Payment.controller.js:313` | `paymentRepository` not imported → `GET /paymee/status/:token` always fails. |
| 19 | `User.controller.js#deleteProfile` | Service called without the actor → permission check gets `undefined` → delete never works. |
| 20 | `core/cache/cacheClient.js#delPattern` | Uses `KEYS` (O(N), blocks Redis) and wipes every user's dashboard on each purchase. |
| 21 | `firebase.json` vs `bff/app.js` | Declares `bff` as Cloud Functions, but the app calls `app.listen` and exports no function. A `firebase deploy` would deploy a broken function; the real host is Render. |
| 22 | Repo-wide | No tests, no CI. None of the above could have been caught automatically. |
| 23 | `Modules/Admin/model/dao/Admin.dao.js:43,269` vs `Payment.dao.js:5` | Admin reads collection `Payments`; payments are written to `payments`. Firestore names are case-sensitive → **admin revenue and subscription stats are always 0**. |
| 24 | `firestore.indexes.json` | Composite indexes are declared on `courses` / `enrollments`; the real collections are `Courses` / `Enrollments`. Any query needing those indexes fails in production with `FAILED_PRECONDITION: requires an index`. |
| 25 | `.gitignore:38` | `*.md` is ignored repo-wide, so docs, ADRs and CLAUDE.md were silently untracked. This PR adds exceptions for `CLAUDE.md` and `docs/**`. |
| 26 | `Transaction.controller.js#createTransaction` | Calls `transactionService.createTransaction`, which doesn't exist → `POST /transaction` always fails (400). Phase 4. |
| 27 | `Payment.dao.js#createPayment` | Drops `cartItems`, `promoCode`, `originalAmount` → a paid bundle creates no enrollments: the customer pays and gets nothing. Phase 3 (fulfillment). |
| 28 | `Cart.controller.js#checkout` | `paymentService` never imported → `POST /cart/checkout` always crashed. **Fixed in Phase 2.** |
| 29 | `Enrollement.dao.js`, `Admin.dao.js:86`, `Instructor.dao.js:264` | Dashboards sort enrollments by `enrolledAt`; the DAO wrote only `enrollmentDate`. Firestore leaves out documents missing the sort field, so recent-enrollment lists were empty. **Fixed in Phase 4.** |
| 30 | `PromoCode.dao.js` | `admin` used without import → every promo write crashes. **Fixed: `firebase-admin` imported.** |
| 31 | `Lesson.mapper.js` | Lessons have no content fields → no course content can exist. **Fixed: lessons store content/video/resources; `GET /lesson/:id/content` serves them after an access check; player wired.** |
| 32 | `Progress.service#updateProgress` | Students can set their own progress `completed: true` → self-awarded certificates. **Fixed: completion derived on the server from published lessons.** |
| 33 | Purchase flows | Promo codes are never applied to a price. **Fixed: promo codes priced on the server; usage counted on fulfillment.** |
| 34 | `auth.middleware.js` | Bans not enforced; tokens valid up to 1 h after a ban. **Fixed: banned profiles refused on every request.** |
| 35 | Content access | Subscriptions never checked by the API and never expire. **Fixed: expired subscriptions are inactive; system-course content requires an active subscription on the server.** |

---

## 2. Decisions taken / recommended

| Topic | Decision | Reasoning |
|---|---|---|
| Payment gateway | Migrate to **Stripe, test mode**. Remove Paymee code once Stripe is in. | Owner decision. |
| ⚠️ Stripe going live | **Verify before investing beyond sandbox**: Stripe account availability for a Tunisia-based business and support for TND (a 3-decimal currency). If either is unsupported, live payments need a foreign entity or a different currency, which changes pricing. | Sandbox works regardless; production may not. |
| Hosting | **Stay on Render (or another managed host) until there are users.** Make the app host-agnostic now so self-hosting later is only a deploy change: config from env, `trust proxy` configurable, no in-process state, health check, graceful shutdown. | Self-hosting adds TLS, restarts, patching, backups and monitoring with no benefit at zero users. |
| Testing strategy | **Fakes for unit/scenario tests, real emulators for integration.** Fake only external boundaries (Stripe, email) and the repository layer for unit tests. Run integration tests against the Firestore emulator and Stripe test mode (`stripe listen` + signed test events). | The worst bugs here (raw-body signatures, transactions, idempotency, duplicate writes) are integration bugs that pure mocks hide. A frontend built against a mock API also drifts from the real contract, so mocks should come from `shared/api-contracts`. |
| Firebase Functions entry | Remove `functions` from `firebase.json` (keep hosting/rules). | Prevents deploying a broken function. |

---

## 3. Plan — what will be done

Each phase is its own PR. Behaviour changes go through `feature-pipeline` (test first). Architecture changes (payment flow, deploy target, contracts) go through `architecture-change-pipeline` with an ADR the owner accepts.

### Phase 0 — this PR
- This audit.
- Agentic kit: `CLAUDE.md`, TDD hooks, vitest in `bff/`, baseline test, architecture snapshot, dependency-cruiser rules, CI workflow, CODEOWNERS.

### Phase 1 — make it testable and stop crashes (#16, #17, #15)
- Lazy/injectable Firebase init (no `process.exit` at import); repository fakes for tests.
- Async error wrapper for all Express handlers + one error middleware.
- `app.set('trust proxy', …)` from env; rate limiter moved to Redis or bounded with pruning.

### Phase 2 — close free access (#1, #2, #3, #5, #6)
- Remove client-callable completion: `/purchase/complete` becomes read-only status, fulfillment happens only from a verified gateway event.
- Paid enrollment only through fulfillment; `/enrollment/enroll` allowed for free courses only.
- Cart prices always re-read from the course at add time **and** at checkout.
- Ownership check on payment reads.
- Instructor approval enforced: `instructorStatus` mapped, checked by middleware, onboarding not re-callable to change role.

### Phase 3 — Stripe sandbox (ADR required) (#7, #8, #9, #11, #13)
- Server-created Checkout Session; amount from DB; `metadata.paymentId`, `client_reference_id = uid`.
- Webhook route mounted with `express.raw()` **before** `express.json()`; `stripe.webhooks.constructEvent` with `STRIPE_WEBHOOK_SECRET`.
- Durable, idempotent fulfillment: one Firestore transaction writes the event id (`webhook_events/{event.id}`), the transaction, the payment status and the enrollments; respond 2xx only after commit so Stripe retries on failure.
- Amount and currency in the event must equal the stored payment.
- Enrollment doc id = `${uid}_${courseId}` (no duplicates by construction), `paymentId` stored.
- Subscription activation with expiry, checked server-side.
- Delete Paymee service, adapter and routes.

### Phase 4 — operations (#12, #14, #18–#21)
- Repositories propagate errors; cache invalidation by key instead of `KEYS`; shorter profile cache, or invalidation on role change; `checkRevoked` on sensitive routes.
- Fix `deleteProfile`; drop dead Paymee status route; clean up `firebase.json`.
- One collection-name registry (fixes #23); regenerate `firestore.indexes.json` against the real collection names (#24).

---

## 4. Proposed business rules (need owner confirmation before they go into `docs/business-rules.md`)

| ID | Rule |
|---|---|
| BR-001 | An enrollment in a paid course exists only if it references a payment fulfilled by a verified gateway event. |
| BR-002 | Amounts charged are computed on the server from the current course/plan price. Client-sent prices are ignored. |
| BR-003 | A payment is fulfilled at most once, however many times the event arrives. |
| BR-004 | A user has at most one enrollment per course. |
| BR-005 | Fulfillment (transaction, payment status, enrollments) is all-or-nothing. |
| BR-006 | A paid subscription grants access until its expiry, enforced by the server; an expired one grants nothing. |
| BR-007 | An instructor cannot create or publish courses until an admin approves them. |
| BR-008 | A payment can be read only by its owner or an admin. |
