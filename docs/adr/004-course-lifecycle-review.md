# 004 — Course lifecycle: draft, review, publish

Status: Proposed
Date: 2026-12-23
Supersedes: none

> Only the human sets `Status: Accepted`. CI rejects architecture changes without an Accepted ADR.

## Context
- A course is visible and purchasable the moment it is created: there is no status field.
- Instructors will now add lesson text, video links and resources (#31). Nothing stops a link to a phishing or malware page, or text that sends students elsewhere.
- Chapter, lesson and quiz writes go from controllers straight to services. `CourseContentOrchestrator` has `createChapter`, `createLesson` and `createQuiz` with ownership checks, but no route uses them, and `getCourseContent` (the whole course tree in one call) has no route either.
- The web has no screen to add chapters, lessons or quizzes, so every web-created course is an empty shell ("boilerplate") by default.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Publish immediately; moderate after reports | No admin work | Harmful content reaches students first |
| **Draft → in_review → published, with admin approval; edits to published content go back to review** | Nothing reaches students unreviewed | Admin workload; instructors wait |
| Automatic link scanning only | No waiting | Misses content-level abuse; needs an external service |

## Decision
1. **Status on courses:** `draft | in_review | published | rejected | archived`. A new course starts as `draft`.
2. **Allowed transitions** (server-enforced, in the Course module):
   - The instructor (owner) moves `draft → in_review` (only if the course has at least one chapter with one lesson) and `rejected → draft`.
   - An admin moves `in_review → published` and `in_review → rejected` (with a reason).
   - The owner or an admin moves `published → archived`.
3. **Edits to a published course:** changing a lesson's content, videoUrl, resources or a quiz writes a pending revision. Students keep seeing the approved version until an admin approves the revision. Title and price changes go live directly; price changes don't affect paid payments.
4. **Visibility:** catalogue, purchase, enrollment and content routes serve `published` only. The owner and admins see every status.
5. **One write path:** every chapter, lesson and quiz write goes through `CourseContentOrchestrator`, which checks ownership and status. Controllers stop calling these services directly. A new route `GET /api/v1/course/:id/content` returns the course tree: metadata always, lesson content only to users with access (#31 rules).
6. **Boilerplate:** `POST /course/onboard` accepts an optional `outline` (chapter titles, each with lesson titles), so the instructor starts from a skeleton and fills the lessons in later.

## Changes to the source of truth
- `docs/business-rules.md`: rules BR-COURSE-1 to 5 (the transitions above; published-only visibility; revision approval; submission needs content).
- `docs/architecture/snapshot.md`: Chapter, Lesson and Quiz writes only through `CourseContentOrchestrator`.
- `.dependency-cruiser.cjs`: Chapter, Lesson and Quiz controllers must not import their services' write methods (they import the orchestrator).
- `packages/contracts` (ADR 003): course `status`, `outline`, revision and review schemas.

## Consequences
- Admins get a review queue (backend first; the web screen is a frontend task).
- Existing courses: a one-off migration sets them to `published` (there are no users yet, so this is a script, not a live migration).
- Mobile and web hide non-published courses from students.
- Link safety beyond human review (a video host allowlist, safe Markdown rendering, a report button) is not in this ADR. It can be added later as its own ADR.

## Test impact
- Invariant tests (BR-COURSE-*), red first: each allowed and refused transition by role; a draft course can't be bought, enrolled in or read; a published course's lesson edit is invisible to students until approved.
- Scenario test: an instructor creates a course with an outline, fills lessons, submits; an admin approves; a student buys it and reads the content; the instructor edits a lesson; the student still sees the old text until approval.
