# Production Deployment

The Vercel project deploys the static React frontend only. Production sign-in also
needs a separately deployed HTTPS FastAPI backend; never point a public frontend
build at `localhost`.

## Before deploying

- Use a dedicated production environment and database; never reuse local XAMPP credentials.
- Set `APP_ENV=production` and `APP_DEBUG=false` explicitly on the backend host.
- Generate unique production `OAUTH_CLIENT_SECRET` and `SESSION_SECRET` values; never prefix secrets with `VITE_`.
- Keep `VITE_AUTH_ENABLED=false` for a frontend-only Vercel deployment. Set it to `true` only when a public HTTPS FastAPI backend is ready, and then set `VITE_API_BASE_URL` in Vercel to that origin before building.
- Set `FRONTEND_URL` and `CORS_ALLOWED_ORIGINS` to the exact public frontend origin; never use `*` with credentialed requests.
- Register the exact production `/api/auth/callback` HTTPS URL with the OAuth/OIDC provider.
- Keep database, OAuth and session secrets only in the platforms' encrypted environment settings.
- Run `python scripts/validate_env.py`, backend tests, frontend lint and the frontend production build.
- Schema changes: `python -m app.core.schema` creates missing tables but runs only with
  `APP_ENV=development`, and production schema migration is deferred (`AGENTS.md` §21).
  Plan how a production database gets new tables before deploying a version that adds them.
- On the deployed origins, confirm `/health`, login, callback, `/api/auth/me`, role authorization, logout, and `401` after logout.
- Inspect the built bundle for `localhost`, private URLs, source maps and secret names.
- Confirm HTTPS, HSTS, credentialed CORS, secure cookies, logging redaction and rollback procedures.

## Repository protection

- Enable GitHub secret scanning and push protection under **Settings → Security → Code security and analysis**.
- Protect `main` under **Settings → Branches**: require pull requests, at least one approval, dismissal of stale approvals, conversation resolution, and the `Environment validation` and `Secret scan` checks.
- Enable the tracked pre-commit hook once per clone: `powershell -File scripts/install_git_hooks.ps1`.
- Treat automated scanning as defense in depth. Rotate any exposed credential immediately, even after removing it from Git history.

## Local development

Local OAuth development stays enabled through the ignored `frontend/.env.local`:

```env
VITE_AUTH_ENABLED=true
VITE_API_BASE_URL=http://localhost:8000
```
