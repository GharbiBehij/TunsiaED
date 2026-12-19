# CLAUDE.md

TunisiaED: e-learning platform. `bff/` = Express backend (modular monolith on Firestore), `web/e-platform-web/` = React app, `mobile/` = Flutter app. Backend hosted on Render. Payments: migrating to Stripe (test mode).

## How we work here (agentic kit)
- Feature, bugfix or refactor inside the current architecture → use the `feature-pipeline` skill.
- Anything that changes architecture, module boundaries, `shared/api-contracts.md`, business rules or the error policy → use the `architecture-change-pipeline` skill.
- TDD skill: `superpowers:test-driven-development` only (do not use other TDD skills).
- Bugs: `superpowers:systematic-debugging` first, then a failing test that reproduces the bug.
- Run tests ONLY through `.claude/tdd/run-tests.sh` (add a spec path to run one file). This is how red/green is recorded.
- Implementation tasks run one at a time: the TDD gate state is shared, so no parallel implementation agents.
- Never edit `.claude/tdd/`, `.claude/hooks/` or `.claude/settings.json`. Never run `kit.sh approve-arch` or `kit.sh clear-escalation`: those are human-only.
- If a hook blocks you, do not work around it. Follow its message, or escalate.

## Source of truth (read before brainstorming or planning)
@docs/architecture/snapshot.md
@docs/business-rules.md
@docs/error-policy.md
- Open production issues and the fix plan: `docs/audit/production-failures.md`.
- Decisions live in `docs/adr/`. Never contradict an Accepted ADR without a new ADR.

## Hard rules
- No production code (`bff/src/`) without a failing test first, and the failure must be an assertion, not an error.
- Three test layers: invariant tests (business rules, hard-coded), conformance tests (API contracts), scenario tests (real-life flows with fakes).
- Fake only external boundaries (Stripe, email/SMTP, Firebase Auth) and, in unit tests, the repository layer. Never call real ones in tests. Integration tests use the Firestore emulator and Stripe test mode.
- `bff/src/config/firebase.js` exits the process on import without credentials: in tests, mock it or depend on repositories, never import it directly.
- Money and access are decided on the server only: never trust a price, status, role or paymentId sent by the client.
- On escalation: stop, write the escalation report, hand back to the human.

## Commands
- Tests: `.claude/tdd/run-tests.sh` (full) · `.claude/tdd/run-tests.sh test/payment/payment.mapper.test.js` (one file, path relative to `bff/`)
- Kit: `.claude/tdd/kit.sh status | task <id> | mode tdd|refactor | pipeline A|B`
- Architecture check: `npm --prefix bff run depcruise`
