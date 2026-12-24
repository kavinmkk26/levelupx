# LEVEL UP REST API Reference

Base URL: `/api`

All protected routes require `Authorization: Bearer <token>`.

## Authentication (`/api/auth`)

- `GET /api/auth/admin/setup-status` — Returns `{ hasAdmin, needsSetup, envConfigured }`.
- `POST /api/auth/admin/bootstrap` — One-time initial admin creation (locked once an admin exists or env credentials are set).
- `POST /api/auth/admin/login` — Administrator sign-in.
- `POST /api/auth/register` — Student registration (enforces `STUDENT` role).
- `POST /api/auth/login` — Student login (username or email + password).
- `POST /api/auth/firebase` — Verifies Firebase ID token and syncs `STUDENT` user in PostgreSQL.
- `GET /api/auth/me` — Returns sanitized profile for current authenticated user.
- `POST /api/auth/change-password` — Updates password and clears `mustChangePassword`.
- `POST /api/auth/forgot-password` — Generates time-limited password reset token hash.
- `POST /api/auth/reset-password` — Resets password using valid token.

## Subjects & Syllabus (`/api/subjects`)

- `GET /api/subjects` — List subjects (students see enabled only; admins see all).
- `GET /api/subjects/:id` — Subject details including units and syllabus.
- `POST /api/subjects` *(Admin)* — Create subject.
- `PUT /api/subjects/:id` *(Admin)* — Update or enable/disable subject.
- `DELETE /api/subjects/:id` *(Admin)* — Safe delete (blocked if mock tests exist).
- `POST /api/subjects/:id/units` *(Admin)* — Add unit.
- `DELETE /api/subjects/units/:unitId` *(Admin)* — Delete unit.
- `POST /api/subjects/:id/syllabus` *(Admin)* — Add syllabus entry.
- `DELETE /api/subjects/syllabus/:syllabusId` *(Admin)* — Delete syllabus entry.

## PYQ Management (`/api/pyq`, Admin Only)

- `GET /api/pyq` — List uploaded PYQ documents.
- `POST /api/pyq/upload` — Upload up to 5 PDF files (max 15 MB each, magic byte verified).
- `POST /api/pyq/:id/analyze` — Analyze PDF via Gemini Interactions API and extract structured questions + report.
- `GET /api/pyq/:id/extracted` — View extracted questions for review.
- `PATCH /api/pyq/extracted/:questionId` — Edit, approve (adds to `question_bank`), or reject extracted question.
- `DELETE /api/pyq/:id` — Delete document and file on disk.

## Mock Examinations (`/api/exams`)

- `GET /api/exams/tests` — List published mock tests (admin sees drafts/rejected too).
- `POST /api/exams/generate` — Generate blueprint-validated mock paper via Gemini.
- `POST /api/exams/tests/:testId/start` — Start or resume an examination session.
- `GET /api/exams/sessions/:sessionId` — Load session questions and saved answers (answer keys stripped while active).
- `PUT /api/exams/sessions/:sessionId/answer` — Auto-save answer & review flag to PostgreSQL.
- `POST /api/exams/sessions/:sessionId/submit` — Submit or auto-submit; grades MCQs server-side and descriptive answers via Gemini rubric.
- `GET /api/exams/history` — Current student's active and completed sessions.
- `GET /api/exams/results/:sessionId` — Detailed result and question-wise review (ownership verified).

## Analytics (`/api/analytics`)

- `GET /api/analytics/dashboard` — Real PostgreSQL-computed stats, trends, weekly/monthly activity, strong/weak topics.

## AI Study Assistant (`/api/assistant`)

- `GET /api/assistant/history` — Persistent chat history for current user.
- `POST /api/assistant/chat` — Contextual Gemini tutor with active-examination integrity protection.
- `DELETE /api/assistant/history` — Clear conversation history.

## Administration (`/api/admin`, Admin Only)

- `GET /api/admin/reports` — Aggregate KPIs, subject stats, and recent exam activity.
- `GET /api/admin/students` — List/search students.
- `GET /api/admin/students/:id` — Student profile and exam history.
- `PATCH /api/admin/students/:id/status` — Activate/deactivate student account.
- `GET /api/admin/question-bank` — Filter/search approved questions.
- `POST /api/admin/question-bank` — Create question.
- `PUT /api/admin/question-bank/:id` — Update question.
- `DELETE /api/admin/question-bank/:id` — Delete question.
- `PATCH /api/admin/mock-tests/:id/status` — Publish/reject mock test.
- `DELETE /api/admin/mock-tests/:id` — Safe delete mock test.

## Archive Download

- `GET /api/download-zip` — Downloads `LEVEL_UP_COMPLETE_PROJECT.zip` (excludes `node_modules`, `.env`, and secrets).
