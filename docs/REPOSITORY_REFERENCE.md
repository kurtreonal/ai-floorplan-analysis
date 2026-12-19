# Repository Reference — VED Electrical Services

A map of the repository: what each part does, how the parts connect, and how to run and verify them. It is written by hand; for exact, current lists use the sources named in §9 instead of copying them here.

| Item | Value |
|---|---|
| Built from | branch `codex/loopback-signin-and-repo-docs`, based on `6cfb4d1` |
| Last reviewed | 16 December 2026 (hand-made inventory removed) |
| Companion graph | graphify code graph, rebuilt 16 December 2026: 12,595 nodes, 37,123 edges, 527 communities (see §8) |
| Related docs | `docs/MIGRATION_HANDOFF.md` (machine setup, §6 current status), `AGENTS.md` (binding rules), `CLAUDE.md` (Windows quick start) |

---

## 1. What the system is

A web app for VED Electrical Services that turns an uploaded floor plan (JPG, PNG or PDF) into an editable electrical layout, a synchronized 3D view, wiring routes, a bill of materials and a PDF cost estimate. It is a **planning and estimation tool**. Its outputs are not permit-ready or professionally approved designs.

Three roles, all enforced by FastAPI:

| Role | Can do |
|---|---|
| `ADMIN` | Manage users and clients, create projects and assign designers, approve layouts and estimates for client publication, manage legends, materials, prices and application defaults |
| `DESIGNER` | Work on assigned projects: upload plans, run analysis, review detections, edit 2D/3D layouts, route wiring, build estimates |
| `CLIENT` | Read only the layout and estimate versions that Admin published for their projects |

## 2. Repository layout

| Path | Contents |
|---|---|
| `backend/` | FastAPI API (`app/`), pytest suite (`tests/`, 141 files), `requirements.txt` (API venv, Python 3.13) and `requirements-vlm-training.txt` (separate Python 3.11 env for offline VLM experiments only) |
| `frontend/` | React 19 + Vite 8 single-page app, JavaScript/JSX only (no TypeScript). Konva for 2D, Three.js / React Three Fiber for 3D, Vitest + Testing Library for tests |
| `scripts/` | 103 operational scripts: environment validation, isolated test runner, private-transfer create/restore, DB provisioning, dataset preparation, detector training/evaluation, diagnostics, catalog and 3D-asset authoring (§9.E) |
| `docs/` | 68 Markdown docs (feature docs, plans, progress logs) plus thesis deliverables: DFD/ERD/Gantt sources, manuscript and presentations (§9.G) |
| `fixtures/` | Small synthetic test fixtures (11 files) |
| `models/` | `models/yolo/` legacy detector path and `models/vlm/` (Git-ignored local VLM base model and adapters) |
| `storage/` | Git-ignored runtime data inside the repo. `storage/training/` holds the trained detector weights and legend artwork, and is required |
| `.github/`, `.githooks/` | The GitHub security workflow, and the pre-commit hook that blocks `.env*` files |
| `vercel.json` | Frontend-only hosting config. There is no hosted backend |

Private data that Git does not carry: `.env`, `frontend/.env.local`, the private data root (`*_DIR` keys in `.env`; on this PC `D:/VED-private/app-storage/*`), `storage/training/`, `models/vlm/` and the MySQL dump. See `docs/MIGRATION_HANDOFF.md` §2.

## 3. Architecture

```text
Browser (http://localhost:5173, hash routes)
   │  fetch(..., credentials: 'include')   ← session cookie "ved_session" (SameSite=Lax)
   ▼
FastAPI  app.main:create_app()  (http://localhost:8000)
   ├─ middleware: SessionMiddleware (signed cookie) → CORS (credentialed, origins from CORS_ALLOWED_ORIGINS)
   ├─ 30 route modules under /api/...   (§9.A, 153 operations)
   ├─ services/      (95 modules: business rules, pricing, BOM, approvals, workflow)
   ├─ repositories/  (31 modules: SQLAlchemy queries)
   ├─ models/        (44 modules → 51 MySQL tables, §9.B)
   ├─ geometry/ + routing/   canonical geometry, A* routing, measurements
   ├─ ai/            preprocessing, wall_detection, symbol_detection (YOLO power80),
   │                 floor_plan_interpretation (37 modules), ocr
   └─ workers/       interpretation_worker (AUTO_START_INTERPRETATION_WORKER), demo_worker
   ▼
MySQL / MariaDB  ved_electrical  (XAMPP, 127.0.0.1:3306, user ved_app)
Files            UPLOAD/PROCESSED/DETECTION/PREVIEW/REPORT_DIR  (originals are never overwritten)
Weights          storage/training/power-quality-20261007-tail-contrast-v12/weights/last.pt
```

The core data contract is **canonical geometry**: verified walls, rooms, symbols and routes are stored once and consumed by the Konva 2D editor, the Three.js viewer, the routing engine and the BOM/estimate services (`AGENTS.md` §7). Prices always come from the database and are captured on the estimate when it is generated.

### Request flow for a plan

1. Upload (`/api/.../floor-plans`), validated by extension, MIME type, integrity, size and pages. The original is stored unchanged.
2. Processing job (`queued → processing → completed/failed/cancelled`), run by the interpretation worker: normalization, page and legend views, wall detection, symbol detection, candidate validation and fusion.
3. Designer review: confirm, reject, reclassify, move or add symbols, and review observed wiring.
4. The Designer edits the saved draft in the 2D/3D workspace (devices, walls, wiring) with its planning BOM, then submits it. Admin approval publishes the plan and its captured BOM, the Client's only cost (panel audit D1, 18 December 2026).

## 4. Frontend map

Entry: `src/main.jsx` → `App.jsx`. `useHashRoute()` reads `window.location.hash`. When `VITE_AUTH_ENABLED=true`, `#/signin` shows `SignInPage` and `#/app...` shows `ProtectedAppPage`; anything else shows the landing page. `src/routes/projectRoutes.js` maps workspace routes to views:

| Hash route | View |
|---|---|
| `#/app`, `#/app/projects`, `#/app/clients`, `#/app/clients/{client}/projects` | dashboard |
| `#/app/settings` | user settings (password, Google link, contact email, preferences) |
| `#/app/admin[/users\|reviews\|activity\|prices\|assemblies\|pairs\|legends]` | administration (Admin only) |
| `#/app/projects/{id}` | project detail (floors, uploads, processing jobs) |
| `#/app/projects/{id}/estimates` | estimates / BOM |
| `#/app/projects/{id}/floor-plans/{plan}/detections/{job}` | detection review |
| `#/app/projects/{id}/floors/{floor}/floor-plans/{plan}/interpretation/{run}` | interpretation workspace (canvas-first designer studio) |
| `#/app/projects/{id}/floors/{floor}/layout` | 2D layout editor |
| `#/app/projects/{id}/floors/{floor}/viewer-3d` | synchronized 3D viewer |

API access lives in `src/api/*.js` (28 modules). All of them call `${VITE_API_BASE_URL}/api/...` with `credentials: 'include'`. Feature folders are summarized in §9.F.

## 5. Authentication and sessions

- **Methods:** Admin-managed username/password (`POST /api/auth/password-login`, memory-hard hashes in `local_credentials`) and Google OIDC (`/api/auth/login` → `/api/auth/callback`, registered for `http://localhost:8000/api/auth/callback`). Access is invitation-only, and Google must be linked from User settings after a password sign-in.
- **Session check** (`app/api/dependencies.py:get_current_user`): the session must hold an integer `user_id`, and the user must exist with a role, be enabled (`account_access.disabled`), and match `account_revision` (sessions are revoked by bumping the revision). **Every non-Admin user must have a `local_credentials` row** (`app/services/authentication.py:resolve_current_user`). Unmanaged legacy Designer/Client rows are rejected with 401.
- **Email codes** (`app/api/routes/email_security.py`): forgot password (`/api/auth/recover` → `/verify-code` → `/reset-password`), change password (`/api/auth/password-code`, then `PUT /api/auth/credentials` with the code) and change email (`POST /api/auth/emails` → `/verify-code`). Codes go to the account email; SMTP is configured in `.env`. Sign-in accepts a username or the account email and never asks for a code.
- **Browser origin:** the cookie and the OAuth callback belong to the host in `VITE_API_BASE_URL` (`localhost`). Browsers treat `localhost`, `127.0.0.1` and `[::1]` as different sites. Since this branch, `src/api/loopbackOrigin.js` redirects a page opened on another loopback name (Vite prints `http://127.0.0.1:5173`) to the matching name before the app renders (§7, P1).

## 6. Run and verify

One command starts MySQL (if needed), the API and the frontend: `.\start-dev.cmd` (options `-NoBrowser`, `-SkipMySql`, `-XamppDir`). The manual equivalent:

```powershell
# MySQL first (XAMPP Control Panel → Start MySQL)
cd backend
$env:APP_ENV='development'; $env:AUTO_START_INTERPRETATION_WORKER='true'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
cd frontend
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort     # open http://localhost:5173/
```

| Check | Command | Current result (this PC, 1 Dec 2026) |
|---|---|---|
| Env templates | `backend\.venv\Scripts\python.exe scripts\validate_env.py` | PASS |
| Compile | `backend\.venv\Scripts\python.exe -m compileall -q backend/app backend/tests scripts` | PASS |
| Backend tests | `backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py` (isolated `ved_electrical_verify` only) | 391–392 failed / 1593–1594 passed / 4 skipped / 8 errors. Baseline 400 / 1586 (§7, P3) |
| Frontend lint / build | `npm.cmd run lint`, `npm.cmd run build` | PASS (known large-chunk warnings) |
| Frontend tests | `npm.cmd test` | 246 failed / 675 passed + 6 new loopback tests. Baseline 246 / 675 (§7, P4) |

Node 22.19.0 (documented) and Node 24.22.3 give identical lint, build and test results.

## 7. Known problems

Open issues, the test backlog and cleanup decisions are tracked in `docs/AUDIT.md`. The
1 December 2026 problem list that used to be here is in Git history.

## 8. Code graph (graphify)

[graphify](https://github.com/Graphify-Labs/graphify) (PyPI `graphifyy` 0.9.124) is installed in its own venv at `D:\Tools\graphify-venv`, separate from the API venv. The graph was built **offline from code only** (tree-sitter AST, no API key, nothing sent anywhere), and it honors `.gitignore`, so private data is excluded. Output lives outside the repo in `D:\VED-graphify\graphify-out\`: `GRAPH_REPORT.md`, `graph.html` and `graph.json`.

```powershell
D:\Tools\graphify-venv\Scripts\graphify.exe extract . --code-only --out D:\VED-graphify   # rebuild (about 75 s)
D:\Tools\graphify-venv\Scripts\graphify.exe cluster-only D:\VED-graphify                   # report + HTML
D:\Tools\graphify-venv\Scripts\graphify.exe explain "resolve_current_user" --graph D:\VED-graphify\graphify-out\graph.json
D:\Tools\graphify-venv\Scripts\graphify.exe path "SignInPage" "get_current_user" --graph D:\VED-graphify\graphify-out\graph.json
```

What the graph shows: the most-connected project abstractions are `User`, `FloorPlan`, `ProcessingJob`, `Settings` and `get_engine()`. (`ha()` and `ja()` are the vendored minified Draco decoder in `frontend/public/studio-devices/draco/`; ignore them.) There is one import cycle (P5). The weakest-cohesion areas are the shared UI kit (`Button`), the 3D/test community and `DemoInterpretationPage.jsx`, which are the candidates for splitting later.

## 9. Exact lists: where to get them

A hand-copied inventory went stale, so it was removed on 16 December 2026. Use the live
sources instead:

| What | Source |
|---|---|
| HTTP API operations | Run the API and open `http://localhost:8000/docs` (OpenAPI) |
| Database tables | SQLAlchemy models in `backend/app/models/`; `python -m app.core.schema` prints the registered tables |
| Backend modules | `backend/app/` (each module starts with a docstring) |
| Scripts | `scripts/` (each script's docstring says what it does and how to run it) |
| Frontend source | `frontend/src/` |
| Documentation | `docs/` and the table in the root `README.md` |
| Configuration keys | `.env.example` and `frontend/.env.example` |
| Tracked files | `git ls-files` |
