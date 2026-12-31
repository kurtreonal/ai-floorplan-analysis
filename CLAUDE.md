# CLAUDE.md — Claude Code entry point

The binding repository rules for every agent are in `AGENTS.md`, imported
below. They cover stack, layering, canonical geometry, privacy, pricing,
ticket workflow and reporting. This file only adds a quick start for Claude
Code and the Windows details that are easy to get wrong.

@AGENTS.md

---

## Start here (new machine or new session)

1. **New PC?** Read `docs/MIGRATION_HANDOFF.md` first. It lists the private
   files Git does not carry: the private data root, `.env`,
   `frontend/.env.local`, `storage/training/`, `models/vlm/` and the MySQL
   dump. It also has the restore and verification steps. Don't start feature
   work until its §4 checklist passes.
2. **Branch:** work happens on `codex/vlm-localization-experiment`, not
   `main`. Check `git status` before editing; the user may have uncommitted work.
3. **Current state:** `docs/MIGRATION_HANDOFF.md` §6 is the latest summary,
   `docs/FEATURES.md` describes what the app does, and `docs/AUDIT.md` lists open
   issues.

## Environment facts (Windows 11, PowerShell)

| Thing | Value |
|---|---|
| Python | 3.13.7, venv at `backend/.venv`. Always call `backend\.venv\Scripts\python.exe`, never a bare `python`. |
| Node | 22.19.0 portable at `%LOCALAPPDATA%\Programs\node-v22.19.0-win-x64`. In PowerShell use **`npm.cmd`**, not `npm`. |
| DB | XAMPP MariaDB 10.11 on `127.0.0.1:3306`, database `ved_electrical`, app user `ved_app`. Credentials are only in the root `.env`. |
| Private data root | The `app-storage` folder that the `*_DIR` keys in `.env` point to; the drive can differ per PC |
| Detector weights | `storage/training/power-quality-20261007-tail-contrast-v12/weights/last.pt` (profile `power80`). Git-ignored. |
| GPU | RTX 2060 (6 GB). The venv has the CUDA build `torch 2.15.0+cu132` (optional; see `docs/MIGRATION_HANDOFF.md` §3.4). Detection stays on CPU unless `DEVELOPMENT_SYMBOL_DEVICE=cuda:0` is set. |
| MySQL client tools | `C:\xampp\mysql\bin\mysql.exe`, `mysqldump.exe` |

## Run

One command from the repository root starts everything:

```powershell
.\start-dev.cmd
```

It starts XAMPP MySQL if it isn't running, the API (port 8000) and the frontend
(port 5173) in the background, without windows, then opens the app. A VED icon
beside the clock has a menu to open, restart, stop and quit, and to show the logs
(`logs/dev/api.log`, `logs/dev/website.log`). A server of this folder that already
runs is taken over, not started twice. Options: `-NoBrowser`, `-SkipMySql`,
`-XamppDir <path>`, and `-Restart`, `-Stop` or `-Quit` for a running stack.

Manual equivalent, in two terminals:

```powershell
# Terminal 1 — API (run from backend/; MySQL must already be running)
$env:APP_ENV='development'; $env:AUTO_START_INTERPRETATION_WORKER='true'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
# Terminal 2 — frontend (run from frontend/)
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

App: `http://localhost:5173/`. API docs: `http://localhost:8000/docs`. Health
check: `/health`. Don't start a second server on a port that is already in use.

## Verify

```powershell
backend\.venv\Scripts\python.exe -m compileall -q backend/app backend/tests scripts
backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py   # isolated ved_electrical_verify DB only
```

```powershell
cd frontend; npm.cmd run lint; npm.cmd test; npm.cmd run build
```

- **Never** run backend tests against the real `ved_electrical` database.
  `run_isolated_backend_tests.py` refuses to start unless `TEST_DATABASE_URL`
  points to the restricted, empty `ved_electrical_verify` schema.
- Baseline (29 December 2026): frontend 1581 passed, 0 failed. Backend 2247 passed,
  0 failed. Any failure is new, so check whether your change caused it.
- Report every acceptance criterion as PASS / FAIL / NOT TESTED / BLOCKED
  (AGENTS.md §33). Never claim a run you didn't do.

## Hard rules that are easy to break

- JavaScript/JSX only. No TypeScript files or syntax.
- Never commit `.env*` (except `.env.example`), private drawings, DB dumps,
  `storage/**` or model weights. The pre-commit hook
  (`scripts/install_git_hooks.ps1`) blocks `.env` files only, so check the rest
  yourself.
- Never overwrite original uploads, and never auto-train on production uploads.
- Prices come from the database. No hard-coded prices anywhere.
- No Alembic or migrations. Schema top-up is `python -m app.core.schema`,
  which creates missing tables and is additive only.
- Commit or push only when the user asks. End commit messages with the
  attribution line that the session's system context gives you.
