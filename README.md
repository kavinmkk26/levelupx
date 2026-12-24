# LEVEL UP — Mock Examination Platform

**Tagline:** Learn Smarter. Perform Better.

LEVEL UP is a full-stack student mock examination and performance analytics platform built with React, Vite, TypeScript, Tailwind CSS, Express.js, PostgreSQL (via Drizzle ORM), Firebase Google Sign-In, and server-side Google Gemini integration (`@google/genai`).

## Official Examination Blueprint

| Section | Questions | Marks | Type |
| --- | --- | --- | --- |
| 1 Mark | 15 | 15 | Objective (MCQ) |
| 2 Marks | 6 | 12 | Descriptive |
| 3 Marks | 6 | 18 | Descriptive |
| 5 Marks | 5 | 25 | Descriptive |
| **Total** | **32** | **70** | Full Paper |

Students may select individual sections or the complete 70-mark paper. Counts and total marks are strictly validated on the backend before saving.

## Technology Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Framer Motion, Lucide React, Recharts
- **Backend:** Node.js, Express, TypeScript (`tsx`)
- **Database:** PostgreSQL with Drizzle ORM (`src/db/schema.ts`)
- **AI Integration:** Official `@google/genai` Interactions API (`gemini-helium`), server-side only
- **Authentication:** `scrypt` password hashing + HMAC-SHA256 bearer tokens (held in memory) + Firebase Google Sign-In verified via `firebase-admin`
- **Security:** Helmet headers, scoped CORS allowlist, rate limiting, `zod` input validation, strict PDF upload validation (`%PDF-` magic bytes, 4 MB per-file cap on Vercel, UUID filenames)

## Environment Configuration

Copy `.env.example` to `.env` and populate the required values (never commit real secrets):

- `GEMINI_API_KEY` — Required for PYQ analysis, mock generation, rubric grading, and the Study Assistant
- `APP_URL` — Public URL of the running application
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` — PostgreSQL connection parameters
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` — Schema push credentials used by `src/db/drizzle.config.ts`
- `ADMIN_INITIAL_USERNAME`, `ADMIN_INITIAL_PASSWORD` — Optional initial administrator bootstrap credentials (if unset and no admin exists, the Admin portal renders a one-time setup form)

## Local Development

```bash
npm install
npx drizzle-kit push --config=src/db/drizzle.config.ts --force
npm run dev
```

The server listens on `http://localhost:3000`.

## Production Build

```bash
npm run build
NODE_ENV=production npm start
```

## Administrator Setup

1. Configure `ADMIN_INITIAL_USERNAME` and `ADMIN_INITIAL_PASSWORD` in server environment variables, **or** open the **Admin** tab on first launch to claim the initial administrator account.
2. When initialized from environment variables, the administrator is required to rotate the initial password on first login.
3. Students always register as `STUDENT` and cannot elevate roles or access admin routes.

## API Documentation

See `docs/API_DOCUMENTATION.md` for the complete REST API endpoint reference.

## Security Notes

- The Gemini API key is accessed exclusively on the backend.
- Authentication tokens are held in React memory (not `localStorage`).
- Exam answer keys and rubrics are stripped from session payloads while an examination is `IN_PROGRESS`.
- The floating Study Assistant enforces an active-examination integrity lock and refuses to reveal answers during an ongoing test.


## Vercel Deployment (Full-Stack)

This repository includes a Vercel Express Function entry point (`index.ts`) and `vercel.json`. The Vite frontend is built to `dist`; `/api/*` requests are routed to the Express application. Do not set a separate Root Directory: use the repository root.

### Required hosted services

1. **PostgreSQL:** Create a hosted PostgreSQL database. Add `DATABASE_URL` to Vercel (or configure `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, and `SQL_SSL=true`).
2. **Vercel Blob:** In the Vercel project, open Storage and create a **Private** Blob store. Connect it to the project so `BLOB_READ_WRITE_TOKEN` is added. PYQ PDFs are uploaded to private Blob storage; the server reads them for AI analysis and deletes them when the document is deleted. The Vercel upload endpoint is limited to one PDF (up to 4 MB) per request to stay below the Vercel Function request-body limit; the admin page can upload up to five selected PDFs sequentially.
3. **Gemini:** Add `GEMINI_API_KEY` as a server-side environment variable.
4. **Session signing:** Add a long, randomly generated `SESSION_SECRET`. Production startup fails if this is missing, preventing session keys from changing between serverless invocations.
5. **Admin bootstrap:** Set `ADMIN_INITIAL_USERNAME` and `ADMIN_INITIAL_PASSWORD` to a new strong admin credential pair. Do not reuse passwords from development.
6. **Firebase (Google sign-in):** If Google sign-in is used, configure the Firebase project’s authorized domains for the deployed Vercel domain and add `FIREBASE_SERVICE_ACCOUNT_JSON` containing the service-account JSON if server-side Google sign-in verification is enabled. Email/password authentication remains server-side.
7. **Origins:** Set `APP_URL` to the production Vercel URL and `ALLOWED_ORIGINS` to comma-separated allowed origins if you use additional domains.

### Vercel project settings

- Root Directory: `./`
- Framework Preset: Vite
- Build Command: `npm run build`
- Output Directory: `dist`
- Install Command: `npm install`

After setting the environment variables and connecting Blob, deploy. Then initialize the database schema once from a trusted local terminal with the same database credentials using `npm run db:push` (Drizzle config requires the `SQL_HOST`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, and `SQL_ADMIN_PASSWORD` variables; if using only `DATABASE_URL`, set those admin variables too or adapt the Drizzle config to your provider). Check `/api/health` and test registration, login, exam generation, results, admin workflows, PYQ PDF upload, and PYQ analysis.

**Important:** Vercel Functions are serverless and have execution/body-size limits. PYQ files are limited to 4 MB each in the Vercel deployment. The admin upload UI sends files one at a time to stay below the Vercel Function request-body limit. Long-running Gemini analysis must also fit within the selected Vercel Function duration.
