# Plan: course content, contracts, quiz engine, AI tutor

Date: 2026-12-23 · Kit: Pipeline B (architecture change) · ADRs 003–006 (all Proposed)

## How the kit runs this
1. **You review and accept** ADRs 003, 004 and 005 (set `Status: Accepted` on GitHub). ADR 006 stays Proposed until its turn.
2. **You run** `kit.sh approve-arch` (human-only). That unlocks the protected files.
3. For each ADR, the agent first writes the invariant tests (red), then updates the source of truth (`docs/business-rules.md`, `docs/architecture/snapshot.md`, `.dependency-cruiser.cjs`, `packages/contracts`), then implements task by task in Pipeline A, each red → green through `run-tests.sh`.
4. Tasks run one at a time (the TDD gate is shared). Each task is a commit; each ADR is a PR, or a section of PR #1 if you prefer.

## Can start now (Pipeline A, no ADR needed)
| ID | Task | Why now |
|---|---|---|
| A0 | Web course creation posts to `/api/v1/course/onboard` | Course creation from the web is broken today. A one-line frontend fix; ADR 003 later replaces the literal with `routes.js` |

## ADR 003: shared contracts (first, because everything after it uses the schemas)
| ID | Task | Tests (red first) |
|---|---|---|
| C1 | `packages/contracts` workspace: `routes.js`, course/chapter/lesson schemas; JSON Schema export | Contract self-tests: valid and invalid examples |
| C2 | Backend route conformance: every contract route exists with its method and path | Conformance test over the Express app |
| C3 | Controllers validate course/chapter/lesson writes with the contract schemas (400 + issues) | Invalid body → 400 per route |
| C4 | Response conformance: course, chapter, lesson, lesson-content responses parse with response schemas | Scenario tests with fakes |
| C5 | Web services build URLs from `routes.js`, bodies parse with request schemas | Web conformance tests (needs vitest in the web app) |
| C6 | Payment, cart, enrollment, progress schemas (same pattern) | Same as C2–C5 |
| C7 | Flutter: test the app's models against `dist/*.schema.json` | Run in the mobile repo; outside this kit's gate |

## ADR 004: course lifecycle and one write path
| ID | Task | Tests (red first) |
|---|---|---|
| L1 | Course `status`; new courses are `draft`; migration script sets existing courses to `published` | BR-COURSE: default status |
| L2 | Transitions endpoint with role rules (submit, approve, reject, archive) | One invariant test per allowed and refused transition |
| L3 | Published-only visibility in catalogue, purchase, enrollment and content | Draft can't be listed, bought, enrolled in or read |
| L4 | Chapter, lesson and quiz writes only through `CourseContentOrchestrator` (ownership + status) | Other instructor → 403; depcruise rule |
| L5 | `GET /course/:id/content`: course tree; lesson content only with access | Conformance + access tests |
| L6 | `outline` on course creation (boilerplate skeleton) | Scenario: create with outline → chapters and lessons exist as drafts |
| L7 | Revisions for published content; admin approves | Student sees the approved version until approval |
| L8 | Web: chapter and lesson editor (content, video, resources), submit-for-review button, admin review queue | Frontend tests |

## ADR 005: quiz engine (Phase 1)
| ID | Task | Tests (red first) |
|---|---|---|
| Q1 | Question bank per quiz with difficulty; instructor CRUD through the orchestrator | Student view never contains answers |
| Q2 | Start attempt: server draws the difficulty mix, fixes the questions | Draw honours `draw`; attempt limit |
| Q3 | Submit: server grading, score, explanations | Client-sent score ignored; resubmission refused |
| Q4 | Passing marks the quiz completed; course completion needs lessons and quizzes | Completion invariant; certificate scenario |
| Q5 | Firestore indexes for questions and attempts | `firestore.indexes.json` check |
| Q6 | Web: quiz player and instructor question editor | Frontend tests |
| Q7 | Phase 2, adaptive difficulty | Its own ADR when it starts |

## ADR 006: AI tutor (planned, starts after Q4)
T1 `aiGateway` adapter with a fake · T2 tutor conversation after submission, with usage caps · T3 `flag_for_review` → instructor queue → regrade · T4 web chat panel. The invariant that the tutor can't change a score is the first test written.

## Not covered (decide later)
Link safety beyond review: a video host allowlist, safe Markdown rendering, an external-link notice, a report button. You chose review only for now. Without them, a malicious link can still reach students if an admin approves it by mistake. I'd add at least the video host allowlist when L8 lands.

## Owner actions
- Accept ADRs 003–005, then run `kit.sh approve-arch`.
- Decide: one PR per ADR, or keep adding to PR #1 (it is already large; I recommend new PRs from here).
