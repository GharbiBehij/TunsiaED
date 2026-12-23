# 003 — One shared contract package for web, backend and mobile

Status: Proposed
Date: 2026-12-23
Supersedes: none

> Only the human sets `Status: Accepted`. CI rejects architecture changes without an Accepted ADR.

## Context
The web app and the backend each guess the other's payloads, and they have already drifted:
- The web creates courses with `POST /api/v1/course`, but the backend only accepts `POST /api/v1/course/onboard`. **Course creation from the web fails today.**
- Only course creation and course update have a schema (zod, backend only). Chapters, lessons, quizzes, payments and cart have none.
- `shared/api-contracts.md` is empty, and the Flutter app has no contract at all.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Separate schemas in web and bff, plus a test proving they agree | Each app owns its own code | Two copies to maintain; drift is caught after the fact, not prevented |
| **One shared zod package imported by bff and web; JSON Schema generated for Flutter** | One source, so it can't drift; the backend validates with the same schema the web builds requests from | A new workspace package; the web build must resolve it |
| OpenAPI document with generated clients | Language-neutral | A second source to keep in step with zod validation; heavier tooling |

## Decision
Add `packages/contracts/` (ESM, zod), an npm workspace imported by `bff/` and `web/e-platform-web/`:
- `routes.js`: method and path for every endpoint, so web services build URLs from it instead of string literals.
- Request and response schemas per resource: course, chapter, lesson, quiz, attempt, payment/checkout, cart.
- `npm run contracts:json` writes `packages/contracts/dist/*.schema.json` for the Flutter app.

The backend validates every write body with the request schema and returns 400 with the zod issues. Each response is checked against its response schema in tests.

## Changes to the source of truth
- `docs/architecture/snapshot.md`: add `packages/contracts` as a leaf that every layer may import and that imports nothing from the apps.
- `.dependency-cruiser.cjs`: `packages/contracts` must not import from `bff/` or `web/`; controllers validate only through contract schemas.
- `shared/api-contracts.md`: replaced by a pointer to `packages/contracts` plus the list of routes.
- `docs/business-rules.md`: no change.

## Consequences
- Course creation on the web is fixed by making the route come from `routes.js` (the backend keeps `/onboard` as the contract path).
- Changing a payload becomes an architecture change (Pipeline B), on purpose.
- The Flutter app is checked against the generated JSON Schema in its own tests, which run outside the backend kit.

## Test impact
Conformance tests, written red first:
1. **Contract self-tests** (`packages/contracts/test`): valid and invalid examples per schema.
2. **Backend conformance** (`bff/test/contracts/`): for each route in `routes.js`, the route exists in the Express app with that method and path; the controller rejects a body the schema rejects (400); the response for a valid request parses with the response schema.
3. **Web conformance** (`web/e-platform-web/src/services/*.contract.test.js`): each service calls the URL from `routes.js`, and the body it sends parses with the request schema.
