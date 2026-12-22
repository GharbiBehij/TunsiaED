# Architecture snapshot

Status: Draft (pending owner approval) · Version: 1 · Last ADR: none

> Source of truth for the system's structure, describing the code **as it is on 2026-12-19**, not as it should be.
> Destination: `docs/architecture/snapshot.md`. Section 3 is enforced by `.dependency-cruiser.cjs`.
> Changes go through an Accepted ADR (Pipeline B).

## 1. System context
| Actor / external system | Interaction | Owner |
|---|---|---|
| Student | Browses, buys courses/subscriptions, learns, takes quizzes, gets certificates (web + mobile) | — |
| Instructor | Creates courses, chapters, lessons, quizzes; sees revenue | — |
| Admin | Approves instructors, manages plans, promotions, users | — |
| Firebase Auth | Identity; ID tokens verified by `bff`; roles as custom claims | Google |
| Firestore | Only database (accessed only by `bff` via Admin SDK; client rules deny all) | Google |
| Paymee | Payment gateway (current code, not live). Being replaced by Stripe (test mode) | Paymee |
| Stripe | Dormant code in `StripeService.js` / `stripeAdapter.js`; routes commented out | Stripe |
| SMTP (nodemailer) | Transactional emails | — |
| Redis (optional) | Cache, enabled with `REDIS_ENABLED=true`; no-op otherwise | — |

## 2. Apps / containers
| App | Tech | Responsibility | Owns data? |
|---|---|---|---|
| `bff/` | Node (ESM), Express 5 (ADR 001, Proposed), firebase-admin | All business logic and data access; REST API under `/api/v1` | Yes (Firestore) |
| `web/e-platform-web/` | React 19 (CRA), React Query | Web UI; calls `bff` only (Firebase SDK used for auth) | No |
| `mobile/e_platform_mobile/` | Flutter | Mobile UI | No |
| Hosting | Render (`bff`), Firebase Hosting (web build) | `firebase.json` also declares `bff` as Functions, which is not used | — |

## 3. Modules and allowed dependencies (`bff/src`)
Layering inside a module: `api` (routes, controllers) → `service` → `repository` → `model/dao` → `config/firebase`.

| Module | Responsibility | May depend on | Must not depend on | Rule |
|---|---|---|---|---|
| `orchestrators/*` | Cross-module flows (purchase, enrollment, dashboards, certificates, progress) | Module services, `core`, `utils` | DAOs | `no-dao-outside-modules` |
| `Modules/*/api` | HTTP routes and controllers | Own service, other modules' services, orchestrators, `middlewares` | — | — |
| `Modules/*/service`, `repository`, `model`, `mapper` | Single-module business logic and persistence | Own lower layers, other modules' **repositories/mappers** (tolerated, §7), `core`, `utils`, `adapters` | Orchestrators | `orchestrators-only-from-controllers` |
| `Modules/*/model/dao` | Firestore access for one collection | `config/firebase` | Being imported outside its module's repository/model | `dao-only-from-repository`, `no-cross-module-dao` |
| `core`, `utils`, `adapters`, `config` | Cache, shared permissions, gateways, Firebase init | Each other, npm packages | `Modules`, `orchestrators` | `infrastructure-is-a-leaf` |
| everything | — | — | Circular imports | `no-circular` |

Modules: Admin, Cart, Certificate, Chapter, Course, Enrollement, Instructor, Lesson, Progress, PromoCode, Quiz, Student, Transaction, User, payment.

## 4. Data and state
- Runtime state lives in Firestore. Collections: `User`, `Courses`, `Chapters`, `Lessons`, `Quizzes`, `Enrollments`, `Progress`, `Certificates`, `Transactions`, `payments`, `carts`, `PromoCodes`, `Promotions`, `SubscriptionPlans`.
- Known inconsistency: Admin reads `Payments` (capital P) — see audit #23.
- Single writer: none enforced. Payment status is written by `payment` service, `CoursePurchase` and `TransactionPayment` orchestrators, and the admin `PUT /payment/:id`.
- Roles: Firebase custom claims (`isAdmin`, `isInstructor`, `isStudent`) mirrored in `User` docs.
- Cache: optional Redis; keys in `core/cache/cacheClient.js#REDIS_KEY_REGISTRY`.

## 5. Contracts
| Contract | Producer | Consumers |
|---|---|---|
| REST API `/api/v1/*` | `bff` | web, mobile |
| `shared/api-contracts.md` | — (empty placeholder) | — |
| Request validation | zod schemas in `Modules/User/Validators`, `Modules/Course/Validators`; hand-written `validate*` in mappers elsewhere | `bff` |

## 6. Cross-cutting rules
- Auth: `middlewares/auth.middleware.js` verifies the Firebase ID token and loads the profile (cached 10 min). `requireRole(...)` checks role flags.
- Errors: each controller catches and maps to status codes by message text; rejected handlers reach the global handler in `src/app.js` (Express 5). See `docs/error-policy.md`.
- Logging: `morgan` + `console.log`. Config and secrets: env vars via `dotenv`; `.env.example` in `bff/`.
- Rate limiting: in-memory sliding window per client IP, swept each window; `trust proxy` from `TRUST_PROXY` (default one hop in production). Single instance only.

## 7. Known, tolerated deviations
Agents must not "fix" these unless a task says so. The production defects themselves are tracked in `docs/audit/production-failures.md`.
- Services import other modules' repositories/mappers: Admin→Course, User; Cart→Course; Chapter→Course; Lesson→Chapter, Course; Quiz→Course, Lesson; Progress→Lesson (completion is derived from published lessons).
- `core/mappers/index.js` re-exports every module's mapper (exception in `infrastructure-is-a-leaf`).
- `Modules/Progress/index.js` and `Modules/Enrollement/index.js` re-export their DAO (exception in `dao-only-from-repository`).
- Module folder casing is inconsistent (`Api`/`api`, `Model`/`model`, `Repository`/`repository`, `Enrollement`); rules accept both.
- No single writer for payment status (§4).
