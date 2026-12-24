# LEVEL UP — Vercel Deployment Checklist

This is the Vercel-adapted copy of the LEVEL UP source project. It is not a one-click deployment: the owner must connect the required database, Blob storage, and API credentials.

## A. Replace the GitHub repository contents

1. Extract this ZIP on your computer.
2. Open your existing `LEVEL-UP` GitHub repository.
3. Replace the old project files with the extracted files (keep the same repository root; do not upload the ZIP itself).
4. Confirm `.env` files and real credentials are not uploaded. Only `.env.example` should be present.
5. Commit the changes to the `main` branch.

## B. Configure Vercel

1. Return to the Vercel project import/configuration page.
2. Use Root Directory `./`, Framework Preset `Vite`, Build Command `npm run build`, Output Directory `dist`, Install Command `npm install`.
3. The repository contains `vercel.json` and root `index.ts` for the Express API function.
4. Create/connect a **Private** Vercel Blob store from the project's Storage section. Ensure `BLOB_READ_WRITE_TOKEN` is added to Production.

## C. Configure PostgreSQL

Create a hosted PostgreSQL database. Add `DATABASE_URL` to Vercel Production Environment Variables. Also set `SQL_SSL=true` if your provider requires TLS (recommended for hosted PostgreSQL).

To create/update the schema, run `npm run db:push` from a trusted local terminal with `DATABASE_URL` set. Do not expose the database URL publicly.

## D. Add Vercel environment variables

Required for the core application:

- `DATABASE_URL` — hosted PostgreSQL connection string.
- `SQL_SSL` — `true` for TLS-enabled hosted PostgreSQL.
- `GEMINI_API_KEY` — Gemini API key; server-side only.
- `SESSION_SECRET` — long random secret; keep it private and stable.
- `ADMIN_INITIAL_USERNAME` — initial admin username.
- `ADMIN_INITIAL_PASSWORD` — new strong initial admin password.
- `APP_URL` — exact production URL, e.g. `https://your-project.vercel.app`.
- `ALLOWED_ORIGINS` — optional comma-separated allowed frontend origins.
- `BLOB_READ_WRITE_TOKEN` — automatically added when the private Blob store is connected.

If Google Sign-In is enabled:

- `FIREBASE_SERVICE_ACCOUNT_JSON` — Firebase Admin service-account JSON as one-line JSON.
- Add the production Vercel domain to Firebase Authentication's authorized domains.

Never put server secrets in Vite variables (for example `VITE_*`) because browser variables are public.

## E. Deploy and test

After setting variables, redeploy from Vercel. Check `https://your-project.vercel.app/api/health` and test:

1. Student registration and login.
2. Admin login and admin-only pages.
3. Subject and exam creation.
4. AI question generation and answer evaluation.
5. PYQ PDF upload (up to 4 MB per file; up to five selected files upload sequentially).
6. PYQ AI analysis and persistence after a new deployment.
7. Analytics and saved results.

## Platform notes

- PYQ PDFs use private Vercel Blob storage rather than the function's temporary local filesystem.
- On this Vercel configuration, each PDF is limited to 4 MB to remain below the Function request-body limit. The admin interface sends selected PDFs one at a time.
- Gemini PDF analysis runs inside a Vercel Function and must complete within the configured function duration. If a provider response takes longer than the function limit, a background-job design will be needed.
- The code package has been adapted but must still be built and tested after installing dependencies and configuring real service credentials. No deployment can be considered production-verified until the checklist above passes.
