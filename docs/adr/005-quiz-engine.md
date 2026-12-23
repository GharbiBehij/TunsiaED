# 005 — Quiz engine linked to lessons, by difficulty

Status: Proposed
Date: 2026-12-23
Supersedes: none

> Only the human sets `Status: Accepted`. CI rejects architecture changes without an Accepted ADR.

## Context
A quiz today is a shell: `title`, `totalQuestions`, `passingScore`, `lessonId`. There are no questions, no attempts and no grading, so course completion (#32) counts lessons only, and certificates don't prove anything was learned.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Fixed quiz per lesson, one difficulty | Simple | Same questions every time; easy to share answers |
| **Phase 1: a question bank per lesson tagged easy/medium/hard; the server draws a mix and grades. Phase 2: adaptive selection** | Useful early; Phase 2 reuses the same bank and attempt records | Instructors must tag questions; Phase 2 needs enough questions per level |
| Adaptive from the start | Best experience | Needs a large bank up front; harder to test and to explain to instructors |

## Decision
**Model** (Quiz module):
- `Question`: `{ questionId, quizId, lessonId, courseId, type: single | multiple | true_false, prompt, options[], correctOptionIds[], explanation, difficulty: easy | medium | hard }`.
- `correctOptionIds` and `explanation` are never sent to students before they submit.
- `Quiz` keeps `lessonId`, `passingScore` (percent) and adds `draw: { easy, medium, hard }` (how many questions of each level an attempt gets) and `maxAttempts`.
- `QuizAttempt`: `{ attemptId, quizId, userId, questionIds[], startedAt, submittedAt, answers, score, passed }`, with the questions fixed when the attempt starts.

**Flow** (new `QuizAttempt.orchestrator`):
1. `POST /quiz/:id/attempts` checks content access (#31 rules) and the attempt limit, draws the questions on the server and returns them without answers.
2. `POST /quiz/attempts/:attemptId/submit` grades on the server, stores the score and returns it with explanations.
3. A passed attempt marks the quiz item completed in Progress. Course completion becomes: every published lesson **and** every published quiz passed.

**Phase 2 (adaptive), later:** the next question's difficulty steps up after a correct answer and down after a wrong one, drawn from the same bank. That needs one question per request, so it gets its own ADR when it starts.

## Changes to the source of truth
- `docs/business-rules.md`: BR-QUIZ-1 grading happens on the server only; BR-QUIZ-2 answers are never sent before submission; BR-QUIZ-3 an attempt's questions are fixed when it starts; BR-QUIZ-4 completion requires every published quiz passed; BR-QUIZ-5 the attempt limit.
- `docs/architecture/snapshot.md`: add the `QuizAttempt` orchestrator (Quiz, Progress, Enrollment, Course).
- `packages/contracts`: question (instructor and student views), attempt and submission schemas.
- Firestore: `Questions` and `QuizAttempts` collections; indexes `Questions(quizId, difficulty)` and `QuizAttempts(userId, quizId, startedAt desc)`.

## Consequences
Quiz writes follow ADR 004: questions are part of the content that is reviewed before students see it.

## Test impact
- Invariant tests (BR-QUIZ-*): a student-view response never contains `correctOptionIds`; a submitted score is recomputed on the server (a client-sent score is ignored); a resubmitted attempt is refused; the draw honours the difficulty mix; completion needs the quizzes.
- Scenario test: an enrolled student starts, submits, fails, retries and passes; progress reaches 100%; a certificate is granted.
