# Repository Reference — VED Electrical Services

A map of the repository: what each part does, how the parts connect, and how to run and verify them. It is written by hand; for exact, current lists use the sources named in §9 instead of copying them here.

| Item | Value |
|---|---|
| Last reviewed | 22 December 2026 |
| Companion graph | graphify code graph, refreshed 22 December 2026 (see §8) |
| Related docs | `docs/MIGRATION_HANDOFF.md` (machine setup, §6 current status), `AGENTS.md` (binding rules), `CLAUDE.md` (Windows quick start) |

---

## 1. What the system is

A web app for VED Electrical Services that turns an uploaded floor plan (JPG, PNG or PDF) into an editable electrical layout, a synchronized 3D view, wiring routes, a bill of materials and a PDF cost estimate. It is a **planning and estimation tool**. Its outputs are not permit-ready or professionally approved designs.

Three roles, all enforced by FastAPI:

| Role | Can do |
|---|---|
| `ADMIN` | Manage users and sign-up requests, create projects and assign Designers, approve proposals (which publishes the plan and its BOM), site visits, quotations and the final bid, legends, materials, prices and defaults |
| `DESIGNER` | Work on assigned projects: upload plans, run analysis, review detections, edit the 2D/3D draft, route wiring, check the BOM and submit proposals; draw symbol labels |
| `CLIENT` | Send and correct project requests, see the plans, BOMs and quotations Admin published, and approve or reject each version once |

## 2. Repository layout

| Path | Contents |
|---|---|
| `backend/` | FastAPI API (`app/`), pytest suite (`tests/`), `requirements.txt` (API venv, Python 3.13) and `requirements-vlm-training.txt` (separate Python 3.11 env for offline VLM experiments only) |
| `frontend/` | React 19 + Vite 8 single-page app, JavaScript/JSX only (no TypeScript). Konva for 2D, Three.js / React Three Fiber for 3D, Vitest + Testing Library for tests |
| `scripts/` | Environment validation, isolated test runner, private-transfer create/restore, DB provisioning and maintenance, dataset preparation, detector training/evaluation, catalog tools, Blender models |
| `docs/` | Feature docs, plans and guides, plus thesis deliverables: DFD/ERD/Gantt sources, manuscript and presentations |
| `fixtures/` | Small synthetic test fixtures |
| `models/` | Git-ignored local model files: `models/yolo/` (older detector path) and `models/vlm/` (retired experiment) |
| `storage/` | Git-ignored runtime data inside the repo. `storage/training/` holds the trained detector weights and legend artwork, and is required |
| `.github/`, `.githooks/` | The GitHub security workflow, and the pre-commit hook that blocks `.env*` files |
| `vercel.json` | Frontend-only hosting config. There is no hosted backend |

Private data that Git does not carry: `.env`, `frontend/.env.local`, the private data root (`*_DIR` keys in `.env`), `storage/training/`, `models/vlm/` and the MySQL dump. See `docs/MIGRATION_HANDOFF.md` §2.

## 3. Architecture

```text
Browser (http://localhost:5173, hash routes)
   │  fetch(..., credentials: 'include')   ← session cookie "ved_session" (SameSite=Lax)
   ▼
FastAPI  app.main:create_app()  (http://localhost:8000)
   ├─ middleware: SessionMiddleware (signed cookie) → CORS (credentialed, origins from CORS_ALLOWED_ORIGINS)
   ├─ api/routes/    HTTP routes under /api/... (live list at /docs)
   ├─ services/      business rules, pricing, BOM, approvals, workflow
   ├─ repositories/  SQLAlchemy queries
   ├─ models/        MySQL tables (§9)
   ├─ geometry/ + routing/   canonical geometry, A* routing, measurements
   ├─ ai/            preprocessing, wall_detection, symbol_detection (YOLO power80),
   │                 floor_plan_interpretation, ocr
   └─ workers/       interpretation_worker (AUTO_START_INTERPRETATION_WORKER), baseline_worker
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

### Where the plan code lives

| Work | Files |
|---|---|
| Running a plan-reading job | `services/interpretation_processing_service.py` runs it; `interpretation_job_storage.py` keeps its claim, pictures and result; `interpretation_page_reading.py` reads one page or marked area |
| Finding walls | `ai/wall_detection/`: `detector.py` runs it; `strokes.py`, `paired_bands.py` and `outlines.py` hold the rules; `results.py` holds the result and its errors |
| Reviewing a plan | `services/interpretation_records.py` reads it, `interpretation_review_service.py` saves a review, `approved_layout_service.py` makes the canonical layout |
| Planning BOM | `services/draft_bom_service.py` puts it together from `draft_takeoff.py` (counts and lengths), `wire_conduit_choices.py`, `draft_prices.py` and `paper_scale.py` |
| Furniture | `frontend/src/features/furniture/`: `catalog.json` is the only place that describes a piece (name, size, model, plan symbol), and `symbol.js` turns its shapes into lines. The models are in `frontend/public/furniture/`, made by `scripts/author_furniture_models.py` from the same catalog; `catalog.test.js` checks that model, symbol and catalog match. `placing.js` says where a piece stands and how it goes against a wall, for 2D and 3D alike. The plan draws it with `detection-review/canvas/FurnitureLayer.jsx`; its list and its card are `editor/FurnitureFlyout.jsx` and `editor/FurnitureCard.jsx`. In 3D, `viewer-3d/furnitureModels.js` loads the models, and `PlacedFurniture3D.jsx` shows and moves them. `viewer-3d/furnishRooms.js` chooses sample furniture for a room by its name, and `landing/houseModel.js` furnishes the house on the landing page, with the same models. On the server, `geometry/furniture.py` lists the same ids and `PlanFurniture` in `schemas/plan_interpretation.py` checks a piece; it is saved in the review of the plan, not in the canonical layout |
| 2D plan canvas | `frontend/src/features/detection-review/canvas/`: one file per layer (paper, rooms, walls, wires, devices, tools), `useCanvasView.js` for zoom and `useCanvasKeys.js` for the keyboard |

## 4. Frontend map

Entry: `src/main.jsx` → `App.jsx`. `useHashRoute()` reads `window.location.hash`. When `VITE_AUTH_ENABLED=true`, `#/signin`, `#/forgot` and `#/register` show `AuthPages`, and `#/app...` shows `ProtectedAppPage`; anything else shows `LandingPage` (`src/features/landing/`). `src/routes/projectRoutes.js` maps workspace routes to views:

| Hash route | View |
|---|---|
| `#/app` | home: what needs the Admin or the Designer (Clients: their projects) |
| `#/app/projects`, `#/app/clients`, `#/app/clients/{client}/projects` | project list; the client links preset its search |
| `#/app/projects/new` | new project (Admin) |
| `#/app/settings` | Your account (every role) |
| `#/app/settings?section=rates\|defaults\|process-terms\|workspace-data` | Settings (Admin) |
| `#/app/admin[/users\|reviews\|activity\|labelling\|prices\|assemblies\|pairs\|legends]` | People, Reviews, the Settings parts Activity log and Symbol labelling, and Prices and materials (Admin; Designers open Symbol labelling only). `users?show=clients\|designers\|new` opens a tab of People |
| `#/app/projects/{id}` | project detail (floors, uploads, processing jobs) |
| `#/app/projects/{id}/estimates` | estimates / BOM |
| `#/app/projects/{id}/floors/{floor}/floor-plans/{plan}/interpretation/{run}` | plan editor, 2D and 3D. `?measure=devices`, `?measure=wiring` and the other `EDITOR_ACTIONS` open a list or a setting |
| `…/detections/{job}`, `…/layout`, `…/viewer-3d` | removed pages: an old address opens the project's Plans tab |

API access lives in `src/api/*.js`. All of them call `${VITE_API_BASE_URL}/api/...` with `credentials: 'include'`. Each folder in `src/features/` is one area of the app.

## 5. Authentication and sessions

- **Methods:** Admin-managed username/password (`POST /api/auth/password-login`, memory-hard hashes in `local_credentials`) and Google OIDC (`/api/auth/login` → `/api/auth/callback`, registered for `http://localhost:8000/api/auth/callback`). Existing users link Google from User settings after a password sign-in. An unknown Google identity gets no session; it becomes a sign-up request that an Admin activates as a Client or rejects.
- **Session check** (`app/api/dependencies.py:get_current_user`): the session must hold an integer `user_id`, and the user must exist with a role, be enabled (`account_access.disabled`), and match `account_revision` (sessions are revoked by bumping the revision). **Every non-Admin user must have a `local_credentials` row** (`app/services/authentication.py:resolve_current_user`). Unmanaged legacy Designer/Client rows are rejected with 401.
- **Email codes** (`app/api/routes/email_security.py`): forgot password (`/api/auth/recover` → `/verify-code` → `/reset-password`), change password (`/api/auth/password-code`, then `PUT /api/auth/credentials` with the code) and change email (`POST /api/auth/emails` → `/verify-code`). Codes go to the account email; SMTP is configured in `.env`. Sign-in accepts a username or the account email and never asks for a code.
- **Browser origin:** the cookie and the OAuth callback belong to the host in `VITE_API_BASE_URL` (`localhost`). Browsers treat `localhost`, `127.0.0.1` and `[::1]` as different sites. `src/api/loopbackOrigin.js` redirects a page opened on another loopback name (Vite prints `http://127.0.0.1:5173`) to the matching name before the app renders.

## 6. Run and verify

One command starts MySQL (if needed), the API and the frontend in the background, behind a VED icon beside the clock (`scripts/dev-tray.ps1`): `.\start-dev.cmd` (options `-NoBrowser`, `-SkipMySql`, `-XamppDir`, `-Restart`, `-Stop`, `-Quit`). The manual equivalent:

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

| Check | Command | Current result (22 Dec 2026) |
|---|---|---|
| Env templates | `backend\.venv\Scripts\python.exe scripts\validate_env.py` | PASS |
| Compile | `backend\.venv\Scripts\python.exe -m compileall -q backend/app backend/tests scripts` | PASS |
| Backend tests | `backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py` (isolated `ved_electrical_verify` only) | 2060 passed / 4 skipped |
| Frontend lint / build | `npm.cmd run lint`, `npm.cmd run build` | PASS (known large-chunk warnings) |
| Frontend tests | `npm.cmd test` | 1514 passed / 0 failed |

Node 22.19.0 (documented) and Node 24.22.3 give identical lint, build and test results.

## 7. Known problems

Open issues and test status are tracked in `docs/AUDIT.md`.

## 8. Code graph (graphify)

[graphify](https://github.com/Graphify-Labs/graphify) (PyPI `graphifyy` 0.9.124) is installed in its own venv at `D:\Tools\graphify-venv`, separate from the API venv. The graph was built **offline from code only** (tree-sitter AST, no API key, nothing sent anywhere), and it honors `.gitignore`, so private data is excluded. Output lives outside the repo in `D:\VED-graphify\graphify-out\`: `GRAPH_REPORT.md`, `graph.html` and `graph.json`.

```powershell
D:\Tools\graphify-venv\Scripts\graphify.exe extract . --code-only --out D:\VED-graphify   # rebuild (about 75 s)
D:\Tools\graphify-venv\Scripts\graphify.exe cluster-only D:\VED-graphify                   # report + HTML
D:\Tools\graphify-venv\Scripts\graphify.exe explain "resolve_current_user" --graph D:\VED-graphify\graphify-out\graph.json
D:\Tools\graphify-venv\Scripts\graphify.exe path "SignInPage" "get_current_user" --graph D:\VED-graphify\graphify-out\graph.json
```

What the graph shows: the most-connected project abstractions are `User`, `FloorPlan`, `ProcessingJob`, `Settings` and `get_engine()`. (`ha()` and `ja()` are the vendored minified Draco decoder in `frontend/public/studio-devices/draco/`; ignore them.) There is one import cycle, between `connectedWiring.js` and `wireJunctions.js` in `features/detection-review/`. The weakest-cohesion areas are the shared UI kit (`Button`), the 3D/test community and `PlanEditorPage.jsx`, which are the candidates for splitting later.

## 9. Exact lists: where to get them

Counts and lists go stale when copied by hand. Use the live sources:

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
