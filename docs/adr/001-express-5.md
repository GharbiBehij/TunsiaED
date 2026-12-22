# 001 — Upgrade the backend from Express 4 to Express 5

Status: Accepted
Date: 2026-12-19
Supersedes: none

> Only the human sets `Status: Accepted`. CI rejects architecture changes without an Accepted ADR.

## Context
Audit #16 (`docs/audit/production-failures.md`): Express 4 ignores promises returned by route handlers. When an async handler rejects (Firestore down, a bug), the request hangs and Node ≥15 terminates the process on the unhandled rejection. The API has 142 routes, most of them registered as `(req, res) => controller.method(req, res)`, so the error never reaches the error middleware. The Phase 1 plan said "async error wrapper"; this ADR records the switch to a framework upgrade instead.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Wrap every handler in `asyncHandler` | Stays on Express 4 | Edits all 142 routes; any route added without the wrapper silently brings the crash back |
| `express-async-errors` (patches Express 4 internals) | One import | Monkey-patches private Router internals; unmaintained since 2019 |
| **Express 5** | Rejected promises go to the error middleware natively, for every current and future route | Major-version upgrade: path syntax and `req.body` defaults changed |

## Decision
Upgrade `bff` to Express 5 (5.3.0). Adaptations, all in `src/app.js`:
- `app.options('*', …)` removed: `cors()` already answers preflight requests. `app.use('*', 404)` became a path-less `app.use`.
- `req.body` defaults to `{}` when no body is sent (Express 5 leaves it `undefined`; controllers destructure it).
- Checked: no route uses v4-only path syntax (`*`, `?`, regex groups): all 142 routes load under v5 in the test suite. No code uses nested query strings, so the new default `simple` query parser changes nothing.

## Changes to the source of truth
- `docs/architecture/snapshot.md` §2: `bff` tech "Express 4" → "Express 5".
- `.dependency-cruiser.cjs`: none.
- `docs/business-rules.md`: none.

## Consequences
- Any handler that throws or rejects now gets a 500 JSON response from the global error handler, and the process keeps running.
- The error handler still returns `err.message` to the client, which can leak internal details. Tracked for Phase 4.
- Express 5 requires Node ≥18 (Render runs Node 20+).

## Test impact
- `bff/test/http/async-errors.test.js`: when the repository rejects during cart checkout, the response is a 500 JSON error, and the server keeps serving afterwards.
