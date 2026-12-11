# Repository Reference — VED Electrical Services

A map of everything in this repository: what each part does, how the parts connect, how to run and verify them, and the known problems. Sections 1–8 are written by hand. The appendix (§9) is **generated from the code** (the live FastAPI app, SQLAlchemy metadata, module docstrings and `git ls-files`), so its counts and paths are exact for the commit it was built from.

| Item | Value |
|---|---|
| Built from | branch `codex/loopback-signin-and-repo-docs`, based on `6cfb4d1` |
| Generated on | 1 December 2026 |
| Companion graph | graphify code graph: 10,983 nodes, 36,988 edges, 332 communities (see §8) |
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
| `.agents/`, `.github/`, `.githooks/` | Agent skill notes, the GitHub security workflow, and the pre-commit hook that blocks `.env*` files |
| `vercel.json` | Frontend-only hosting config. There is no hosted backend |

Private data that Git does not carry: `.env`, `frontend/.env.local`, the private data root (`*_DIR` keys in `.env`; on this PC `D:/VED-private/app-storage/*`), `storage/training/`, `models/vlm/` and the MySQL dump. See `docs/MIGRATION_HANDOFF.md` §2.

## 3. Architecture

```text
Browser (http://localhost:5173, hash routes)
   │  fetch(..., credentials: 'include')   ← session cookie "ved_session" (SameSite=Lax)
   ▼
FastAPI  app.main:create_app()  (http://localhost:8000)
   ├─ middleware: SessionMiddleware (signed cookie) → CORS (credentialed, origins from CORS_ALLOWED_ORIGINS)
   ├─ 27 routers under /api/...         (§9.A, 139 operations)
   ├─ services/      (95 modules: business rules, pricing, BOM, approvals, workflow)
   ├─ repositories/  (31 modules: SQLAlchemy queries)
   ├─ models/        (44 modules → 51 MySQL tables, §9.B)
   ├─ geometry/ + routing/   canonical geometry, A* routing, measurements
   ├─ ai/            preprocessing, wall_detection, symbol_detection (YOLO power80),
   │                 floor_plan_interpretation (37 modules), ocr, local_model_gateway (VLM, experimental)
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
4. Canonical layout version, then 2D editor and 3D viewer, then circuits and routes, then BOM and estimate (captured prices), then Admin approval and publication to the client.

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
- **Email security:** new-device verification codes and password recovery (`/api/auth/pending`, `/api/auth/reset-password`, trusted devices), with SMTP configured in `.env`.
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

## 7. Problems found (1 December 2026 analysis)

| # | Problem | Evidence | Status |
|---|---|---|---|
| P1 | **Sign-in shows "The sign-in service is temporarily unavailable" when the app is opened at `http://127.0.0.1:5173`** (the URL Vite prints). `CORS_ALLOWED_ORIGINS` only lists `http://localhost:5173`, so the browser blocks the `/api/auth/me` response and `fetch` throws. The API still logs `401`. Allowing the extra origin alone would not help: the session cookie and the OAuth callback are tied to `localhost`. | curl: no `Access-Control-Allow-Origin` for `Origin: http://127.0.0.1:5173`. Browser console: "blocked by CORS policy". `http://localhost:5173` works. | **Fixed.** `frontend/src/api/loopbackOrigin.js` and `src/main.jsx` redirect to the API's loopback host name before rendering. 6 unit tests. Verified in the browser: `127.0.0.1` redirects to `localhost` and the form loads with no error. |
| P2 | `scripts/extend_contact_inbox.py` fails with `ModuleNotFoundError: No module named 'app'` when run from the repo root as `MIGRATION_HANDOFF.md` §3.4 instructs. Its sibling scripts add `backend/` to `sys.path`; this one didn't. | Reproduced on a fresh clone. | **Fixed.** Same `sys.path` line as `provision_contact_inbox.py`. Now prints `{"mode": "read-only", "schema_additions": 0, ...}`. |
| P3 | Backend test backlog: about 324 failing tests. **At least 223 fail with `401 AUTHENTICATION_REQUIRED`** (plus about 104 status-code asserts of the same kind), because old fixtures create Designer/Client users without a `local_credentials` row, and `resolve_current_user` rejects those since the 25 Oct managed-account model. The product rule is correct; the fixtures are stale. About 40 test files are affected. | `-rfE` run grouped by message. `resolve_current_user` lines 39–42. | **Open.** Separate ticket: add managed credentials to fixture users, then re-baseline. One test is flaky (391 vs 392 between runs). |
| P4 | Frontend test backlog: 246 failing tests in 50 files, all UI drift after the 30 Oct–5 Nov work (renamed labels and roles such as `Circuit panel x (m)` and `VED legend class`, incomplete `vi.mock` exports, mock call counts). No load errors. Top files: `DemoInterpretationPage.test.jsx` (37), `processingJobs.test.jsx` (36), `floorPlanUpload.test.jsx` (20), `CircuitPlanningPanel.test.jsx` (18). | Vitest JSON report grouped by message. | **Open.** Separate ticket. Each label change needs a decision on the intended wording. |
| P5 | 2-file import cycle `detection-review/connectedWiring.js ↔ wireJunctions.js`. | graphify import-cycle check. | **Not a bug.** Each module uses the other's exports only inside functions, so ES live bindings resolve. Leave as is or merge later. |
| P6 | Static scan (pyflakes, `backend/app` + `scripts`): 92 messages, mostly unused imports. The 7 bug-shaped ones are redundant local re-imports (`email_security.py:157`, `client_workflow_service.py:222`, `plan_measurement_service.py:252`, `train_symbol_detector_dev.py:150`) and a closure pyflakes can't follow (`train_vlm_symbol_crops.py:184`). | `pyflakes backend/app scripts`. | **No defect.** Cleanup optional. |
| P7 | Machine-specific notes in `CLAUDE.md` and `MIGRATION_HANDOFF.md` say `C:/VED-private`, Node under `%LOCALAPPDATA%` and MariaDB 10.4. This PC uses `D:/VED-private` (set in `.env`), Node 22.19.0 in `D:\Tools` (or the installed Node 24) and MariaDB 10.11. | Migration on 1 Dec 2026. | **Documented here.** The app reads paths only from `.env`; no code depends on C:. |

## 8. Code graph (graphify)

[graphify](https://github.com/Graphify-Labs/graphify) (PyPI `graphifyy` 0.9.124) is installed in its own venv at `D:\Tools\graphify-venv`, separate from the API venv. The graph was built **offline from code only** (tree-sitter AST, no API key, nothing sent anywhere), and it honors `.gitignore`, so private data is excluded. Output lives outside the repo in `D:\VED-graphify\graphify-out\`: `GRAPH_REPORT.md`, `graph.html` and `graph.json`.

```powershell
D:\Tools\graphify-venv\Scripts\graphify.exe extract . --code-only --out D:\VED-graphify   # rebuild (about 75 s)
D:\Tools\graphify-venv\Scripts\graphify.exe cluster-only D:\VED-graphify                   # report + HTML
D:\Tools\graphify-venv\Scripts\graphify.exe explain "resolve_current_user" --graph D:\VED-graphify\graphify-out\graph.json
D:\Tools\graphify-venv\Scripts\graphify.exe path "SignInPage" "get_current_user" --graph D:\VED-graphify\graphify-out\graph.json
```

What the graph shows: the most-connected project abstractions are `User`, `FloorPlan`, `ProcessingJob`, `Settings` and `get_engine()`. (`ha()` and `ja()` are the vendored minified Draco decoder in `frontend/public/studio-devices/draco/`; ignore them.) There is one import cycle (P5). The weakest-cohesion areas are the shared UI kit (`Button`), the 3D/test community and `DemoInterpretationPage.jsx`, which are the candidates for splitting later.

## 9. Generated inventory

> Snapshot from 1 December 2026. On 11 December 2026 the entries for Admin symbol labelling and `start-dev` were added, and the API, table and backend-test counts were re-measured from the live app. Other counts are still the 1 December figures.

### A. HTTP API (149 operations in 28 modules)

Generated from the live FastAPI app (`app.main:app`); 149 of these operations appear in the OpenAPI schema at `/docs`. Authorization is enforced server-side per route; see each route module.


**`routes/analysis_settings`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/projects/{project_id}/floors/{floor_id}/analysis-settings` | `get_settings` |
| PUT | `/api/projects/{project_id}/floors/{floor_id}/analysis-settings/elevation` | `put_elevation` |
| PUT | `/api/projects/{project_id}/floors/{floor_id}/analysis-settings/pages/{page_id}/scale` | `put_scale` |

**`routes/application_defaults`**

| Method | Path | Handler |
|---|---|---|
| PUT | `/api/admin/application-defaults` | `put_defaults` |
| GET | `/api/admin/application-defaults/pairing-proposals` | `pairing_proposals` |
| GET | `/api/application-defaults` | `get_defaults` |

**`routes/auth`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/auth/callback` | `oauth_callback` |
| PUT | `/api/auth/contact-email` | `contact_email` |
| PUT | `/api/auth/credentials` | `save_credentials` |
| DELETE | `/api/auth/link-google` | `unlink_google` |
| POST | `/api/auth/link-google` | `begin_link` |
| GET | `/api/auth/login` | `oauth_login` |
| POST | `/api/auth/logout` | `logout` |
| GET | `/api/auth/me` | `current_user` |
| GET | `/api/auth/methods` | `account_methods` |
| POST | `/api/auth/password-login` | `password_login` |

**`routes/client_workflow`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/admin/accounts` | `accounts` |
| POST | `/api/admin/accounts` | `new_account` |
| DELETE | `/api/admin/accounts/{user_id}` | `delete_account` |
| PUT | `/api/admin/accounts/{user_id}` | `edit_account` |
| GET | `/api/admin/activity` | `activity` |
| POST | `/api/admin/clients` | `new_client` |
| GET | `/api/client/designers` | `preferred_designers` |
| GET | `/api/client/projects` | `portal` |
| POST | `/api/client/projects` | `submit_project` |
| GET | `/api/client/projects/{project_id}/files` | `submitted_files` |
| POST | `/api/client/projects/{project_id}/floor-plans` | `endorse_file` |
| GET | `/api/client/projects/{project_id}/publication` | `publication` |
| GET | `/api/projects/{project_id}/approval` | `choices` |
| POST | `/api/projects/{project_id}/approval` | `approve` |
| POST | `/api/projects/{project_id}/approved-bom` | `publish_approved_bom` |
| PUT | `/api/projects/{project_id}/assignment` | `assign` |

**`routes/contact`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/contact` | `messages` |
| POST | `/api/contact` | `contact` |
| POST | `/api/contact/public` | `public_contact` |
| GET | `/api/contact/recipients` | `recipients` |
| GET | `/api/contact/{identity}` | `message` |
| POST | `/api/contact/{identity}/read` | `read` |
| POST | `/api/contact/{identity}/reply` | `reply` |

**`routes/dataset_approver_assignments`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/admin/dataset-approver-assignments` | `get_dataset_approver_assignment_history` |
| POST | `/api/admin/dataset-approver-assignments` | `post_dataset_approver_assignment` |
| POST | `/api/admin/dataset-approver-assignments/{assignment_id}/deactivate` | `post_dataset_approver_assignment_deactivation` |
| GET | `/api/dataset-approver-assignment` | `get_current_dataset_approver_assignment` |

**`routes/demo_interpretation`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/floor-plans/{floor_plan_id}/interpretation` | `get_interpretation` |
| POST | `/api/floor-plans/{floor_plan_id}/interpretation/reviews` | `post_interpretation_review` |
| POST | `/api/projects/{project_id}/floors/{project_floor_id}/floor-plans/{floor_plan_id}/interpretation/layout` | `post_interpretation_layout` |

**`routes/detections`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/floor-plans/{floor_plan_id}/detections` | `get_detection_results` |
| PUT | `/api/floor-plans/{floor_plan_id}/detections/{detected_symbol_id}/classification` | `put_detection_classification` |
| PUT | `/api/floor-plans/{floor_plan_id}/detections/{detected_symbol_id}/review` | `put_detection_review` |

**`routes/draft_approvals`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/admin/draft-submissions` | `listing` |
| POST | `/api/admin/draft-submissions/{review_id}` | `decide` |
| GET | `/api/projects/{project_id}/floor-plans/{plan_id}/submission` | `status` |
| POST | `/api/projects/{project_id}/floor-plans/{plan_id}/submission` | `submit` |

**`routes/email_security`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/auth/emails` | `emails` |
| POST | `/api/auth/emails` | `enroll` |
| GET | `/api/auth/pending` | `pending` |
| POST | `/api/auth/recover` | `recover` |
| POST | `/api/auth/reset-password` | `reset` |
| POST | `/api/auth/send-code` | `signin_code` |
| POST | `/api/auth/verify-code` | `verify` |

**`routes/estimates`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/projects/{project_id}/bom` | `bom` |
| GET | `/api/projects/{project_id}/bom.csv` | `export_draft_bom` |
| POST | `/api/projects/{project_id}/bom/preview` | `preview_bom` |
| GET | `/api/projects/{project_id}/estimate-options` | `options` |
| GET | `/api/projects/{project_id}/estimates` | `list_estimates` |
| POST | `/api/projects/{project_id}/estimates` | `create_estimate` |
| GET | `/api/projects/{project_id}/estimates/{estimate_id}` | `get_estimate` |
| GET | `/api/projects/{project_id}/estimates/{estimate_id}/bom.csv` | `export_bom` |

**`routes/floor_plans`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/projects/{project_id}/floor-plan-trash` | `removed_plans_endpoint` |
| GET | `/api/projects/{project_id}/floor-plans` | `list_floor_plans_endpoint` |
| POST | `/api/projects/{project_id}/floor-plans` | `upload_floor_plan_endpoint` |
| DELETE | `/api/projects/{project_id}/floor-plans/{floor_plan_id}` | `remove_plan_endpoint` |
| GET | `/api/projects/{project_id}/floor-plans/{floor_plan_id}/layout-type` | `get_plan_layout` |
| PUT | `/api/projects/{project_id}/floor-plans/{floor_plan_id}/layout-type` | `change_plan_layout` |
| GET | `/api/projects/{project_id}/floor-plans/{floor_plan_id}/lifecycle` | `inspect_plan_endpoint` |
| GET | `/api/projects/{project_id}/floor-plans/{floor_plan_id}/measurement-settings` | `get_plan_measurements` |
| PUT | `/api/projects/{project_id}/floor-plans/{floor_plan_id}/measurement-settings` | `put_plan_measurements` |
| PATCH | `/api/projects/{project_id}/floor-plans/{floor_plan_id}/name` | `rename_plan` |
| GET | `/api/projects/{project_id}/floor-plans/{floor_plan_id}/original` | `download_original` |
| POST | `/api/projects/{project_id}/floor-plans/{floor_plan_id}/restore` | `restore_plan_endpoint` |

**`routes/health`**

| Method | Path | Handler |
|---|---|---|
| GET | `/health` | `get_health` |

**`routes/layouts`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/projects/{project_id}/floors/{project_floor_id}/layouts` | `get_current_layout` |
| POST | `/api/projects/{project_id}/floors/{project_floor_id}/layouts` | `post_layout` |

**`routes/manual_floor_plans`**

| Method | Path | Handler |
|---|---|---|
| POST | `/api/projects/{project_id}/manual-floor-plans` | `create_manual_plan` |

**`routes/manual_symbols`**

| Method | Path | Handler |
|---|---|---|
| POST | `/api/floor-plans/{floor_plan_id}/manual-symbols` | `post_manual_symbol` |

**`routes/material_assemblies`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/admin/material-assemblies` | `listing` |
| POST | `/api/admin/material-assemblies` | `create` |
| GET | `/api/admin/material-assemblies/price-list.csv` | `price_list` |
| PUT | `/api/admin/material-assemblies/{material_id}` | `update` |

**`routes/materials`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/admin/materials` | `catalog` |
| POST | `/api/admin/materials` | `create_item` |
| POST | `/api/admin/materials/import/apply` | `apply` |
| POST | `/api/admin/materials/import/preview` | `preview` |
| PUT | `/api/admin/materials/{material_id}/price` | `save_price` |

**`routes/notifications`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/notifications` | `listing` |
| POST | `/api/notifications/read` | `read` |
| GET | `/api/notifications/{identity}` | `detail` |

**`routes/processing`**

| Method | Path | Handler |
|---|---|---|
| POST | `/api/floor-plans/{floor_plan_id}/process` | `start_floor_plan_processing_endpoint` |
| GET | `/api/floor-plans/{floor_plan_id}/processing-jobs` | `list_processing_job_history_endpoint` |
| GET | `/api/processing-jobs/{job_id}` | `get_processing_job_status_endpoint` |
| POST | `/api/processing-jobs/{job_id}/cancel` | `cancel_processing_job_endpoint` |

**`routes/project_floors`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/projects/{project_id}/floors` | `list_project_floors_endpoint` |
| POST | `/api/projects/{project_id}/floors` | `create_project_floor_endpoint` |
| PATCH | `/api/projects/{project_id}/floors/{floor_id}` | `rename_floor` |

**`routes/project_pricing`**

| Method | Path | Handler |
|---|---|---|
| DELETE | `/api/projects/{project_id}/client-pricing` | `remove_uploads` |
| GET | `/api/projects/{project_id}/client-pricing` | `versions` |
| POST | `/api/projects/{project_id}/client-pricing/apply` | `apply` |
| POST | `/api/projects/{project_id}/client-pricing/automatic` | `automatic_upload` |
| POST | `/api/projects/{project_id}/client-pricing/inspect` | `inspect` |
| GET | `/api/projects/{project_id}/client-pricing/item-assignments` | `item_options` |
| POST | `/api/projects/{project_id}/client-pricing/item-assignments/apply` | `item_apply` |
| PUT | `/api/projects/{project_id}/client-pricing/item-assignments/materials` | `save_material_selection` |
| POST | `/api/projects/{project_id}/client-pricing/item-assignments/preview` | `item_preview` |
| POST | `/api/projects/{project_id}/client-pricing/item-assignments/prices` | `manual_prices` |
| POST | `/api/projects/{project_id}/client-pricing/preview` | `preview` |
| GET | `/api/projects/{project_id}/client-pricing/{version_id}` | `detail` |

**`routes/projects`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/projects` | `list_projects_endpoint` |
| POST | `/api/projects` | `create_project_endpoint` |
| DELETE | `/api/projects/{project_id}` | `delete_project` |
| GET | `/api/projects/{project_id}` | `get_project_endpoint` |
| PATCH | `/api/projects/{project_id}` | `update_project_endpoint` |

**`routes/review_images`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/floor-plans/{floor_plan_id}/review-image` | `get_review_image` |

**`routes/routing`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/projects/{project_id}/routes` | `get_routes` |
| POST | `/api/projects/{project_id}/routes` | `post_routes` |

**`routes/symbol_labelling`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/admin/symbol-labelling/capabilities` | `get_capabilities` |
| POST | `/api/admin/symbol-labelling/pages/{page_id}/approval` | `approve_revision` |
| GET | `/api/admin/symbol-labelling/pages/{page_id}` | `get_page` |
| GET | `/api/admin/symbol-labelling/pages/{page_id}/image` | `get_page_image` |
| POST | `/api/admin/symbol-labelling/pages/{page_id}/revisions` | `save_revision` |
| GET | `/api/admin/symbol-labelling/sets` | `list_sets` |
| POST | `/api/admin/symbol-labelling/sets` | `create_set` |
| GET | `/api/admin/symbol-labelling/sets/{set_id}` | `get_set` |
| GET | `/api/admin/symbol-labelling/sets/{set_id}/export` | `export_set` |
| POST | `/api/admin/symbol-labelling/sets/{set_id}/pages` | `upload_page` |

**`routes/symbol_legends`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/admin/symbol-legends` | `get_all_symbol_legends` |
| POST | `/api/admin/symbol-legends` | `post_symbol_legend` |
| PUT | `/api/admin/symbol-legends/availability` | `update_availability` |
| POST | `/api/admin/symbol-legends/import-trained` | `post_trained_symbol_legends` |
| GET | `/api/admin/symbol-legends/reference-images` | `reference_images` |
| PUT | `/api/admin/symbol-legends/{legend_id}` | `put_symbol_legend` |
| POST | `/api/admin/symbol-legends/{legend_id}/artwork` | `upload_legend_artwork` |
| POST | `/api/admin/symbol-legends/{legend_id}/reference-artwork` | `save_reference_image` |
| GET | `/api/symbol-legends` | `get_symbol_legends` |
| GET | `/api/symbol-legends/reference-images/{reference_id}.png` | `reference_image` |
| GET | `/api/symbol-legends/{legend_id}/glyph.png` | `legend_glyph` |

**`routes/workspace_reset`**

| Method | Path | Handler |
|---|---|---|
| GET | `/api/admin/workspace-reset` | `preview` |
| POST | `/api/admin/workspace-reset` | `schedule` |
| GET | `/api/admin/workspace-reset/status` | `status` |
| POST | `/api/admin/workspace-reset/{identity}/cancel` | `cancel` |


### B. Database tables (54, SQLAlchemy metadata, created by `python -m app.core.schema`)

| Table | Columns | Foreign keys → |
|---|---|---|
| `account_access` | 4 | users |
| `account_emails` | 5 | users |
| `admin_activity` | 7 | users |
| `application_defaults` | 5 | users |
| `contact_messages` | 14 | contact_messages, users |
| `dataset_approver_assignments` | 10 | users |
| `detected_symbols` | 21 | floor_plans, processing_jobs |
| `detection_class_corrections` | 11 | detected_symbols, symbol_legends, users |
| `detection_reviews` | 6 | detected_symbols, users |
| `email_challenges` | 9 | account_emails, users |
| `estimate_items` | 10 | estimates, materials |
| `estimate_sources` | 5 | estimates, projects |
| `estimates` | 7 | projects, users |
| `floor_elevation_settings` | 6 | project_floors, users |
| `floor_plan_interpretation_reviews` | 9 | floor_plan_interpretation_runs, users |
| `floor_plan_interpretation_runs` | 10 | floor_plan_pages, floor_plans, processing_artifacts, processing_jobs |
| `floor_plan_lifecycle_events` | 7 | floor_plans, users |
| `floor_plan_pages` | 3 | floor_plan_sources |
| `floor_plan_sources` | 4 | floor_plans |
| `floor_plans` | 8 | project_floors |
| `generated_route_versions` | 8 | projects, users |
| `interpretation_page_outcomes` | 15 | floor_plan_pages, processing_artifacts, processing_jobs |
| `interpretation_releases` | 20 | — |
| `item_price_assignments` | 8 | projects, users |
| `labelling_pages` | 13 | labelling_sets, users |
| `labelling_revisions` | 9 | labelling_pages, users |
| `labelling_sets` | 6 | users |
| `layout_save_requests` | 8 | layout_versions, project_floors, users |
| `layout_versions` | 9 | floor_plans, project_floors, projects |
| `legend_artwork` | 6 | symbol_legends, users |
| `linked_identities` | 4 | users |
| `local_credentials` | 5 | users |
| `manual_symbols` | 14 | floor_plans, processing_jobs, symbol_legends, users |
| `material_assemblies` | 9 | materials, users |
| `material_prices` | 9 | materials, users |
| `materials` | 8 | — |
| `page_scale_settings` | 8 | floor_plan_pages, users |
| `plan_measurement_settings` | 7 | floor_plans, users |
| `processing_artifacts` | 11 | floor_plan_pages, processing_jobs |
| `processing_drawing_selections` | 11 | floor_plan_interpretation_runs, processing_jobs, users |
| `processing_job_attempts` | 12 | processing_jobs |
| `processing_job_cancellations` | 6 | processing_jobs, users |
| `processing_jobs` | 8 | floor_plans |
| `project_assignments` | 4 | projects, users |
| `project_floors` | 4 | projects |
| `project_price_versions` | 12 | projects, users |
| `project_publications` | 6 | estimates, projects, users |
| `projects` | 13 | users |
| `roles` | 2 | — |
| `symbol_legend_history` | 12 | symbol_legends, users |
| `symbol_legends` | 6 | — |
| `trusted_devices` | 4 | users |
| `users` | 8 | roles |
| `walls` | 19 | floor_plans, processing_jobs |


### C. Backend modules (`backend/app`)


<details><summary><code>app/</code> — 2 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | — |
| `main.py` | — |

</details>

<details><summary><code>app/ai/</code> — 1 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Computer-vision modules kept independent from HTTP routes |

</details>

<details><summary><code>app/ai/floor_plan_interpretation/</code> — 37 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Strict local-VLM floor-plan interpretation boundary |
| `automatic_wiring.py` | Automatic visible-ink proposals, not inferred circuits or installation routes |
| `candidate.py` | — |
| `chromatic_walls.py` | Guarded structural colour evidence; monochrome drawings retain the CV path |
| `corpus_intake.py` | — |
| `demo_cv.py` | — |
| `device_contact_evidence.py` | Source-backed device contacts; no proximity-only circuit completion |
| `drawing_region.py` | Explicit drawing scope, without replacing source identity or approving results |
| `evaluation_harness.py` | U6 Local VLM Bake-Off Evaluation Harness |
| `experimental_pull_station.py` | Frozen, development-only Pull station template proposals |
| `experimental_symbol_detector.py` | Pinned, local-only supervised symbol proposals for development review |
| `fixture_wiring.py` | Source-ink observations between adjacent fixture axes, never circuit inference |
| `gold_evaluation.py` | Private U5 gold-set bootstrap and deterministic metric contracts |
| `input_profile.py` | Descriptive raster capabilities, never a deskew or source-coordinate change |
| `legend_equivalence.py` | Conservative universal meanings; source identities and model indices survive |
| `legend_reference_pack.py` | Immutable, local-only U4 legend/reference-pack construction |
| `multiclass_symbol_detector.py` | One pinned local development detector; not a promoted release |
| `observed_wiring.py` | U12: Extract and distinguish observed wiring without electrical design |
| `orientation_consensus.py` | Bounded quarter-turn recognition; pixels/geometry stay in the source plane |
| `pdf_evidence.py` | Bounded PDF primitives, not wall/device classifications or CAD layers |
| `pdf_observed_wiring.py` | Periodic native strokes and supported open curves, not inferred circuits |
| `pdf_views.py` | Conservative floor-view proposals from native captions and visual anchors |
| `pdf_wall_evidence.py` | Reject only source-identified repeated hatch strokes, never all angled walls |
| `pdf_wall_recognition.py` | Advisory wall bands from native boundaries and confined transverse texture |
| `preparation.py` | Multi-resolution page, tile, and OCR context preparation for local VLM |
| `pseudo_labeling.py` | — |
| `reviewed_reference.py` | Source-bound manual replacement drafts, never detector or training truth |
| `scoped_analysis.py` | One coordinated envelope from independently processed source views |
| `short_device_leads.py` | Bounded source-ink evidence for curved outlet links and homerun leaders |
| `source_corners.py` | Join only independently traced, continuously inked dashed-wire corners |
| `stroke_axis.py` | Refine already-supported traces inside their own contiguous source ink band |
| `stroke_centerlines.py` | Bounded raster geometry, not an electrical junction classifier |
| `switch_semantics.py` | Reviewable gang-count proposals; never rewrite the trained prediction |
| `symbol_quality.py` | Exclude unreliable development predictions without manufacturing a class |
| `trace_cleanup.py` | Source-only proposal cleanup; never called on saved designer geometry |
| `training.py` | VED Electrical Services — Local LoRA/QLoRA Training Scaffold & Adapter Registry (U10) |
| `wiring_recovery.py` | Bounded, resumable source inspection, not circuit completion or training |

</details>

<details><summary><code>app/ai/local_model_gateway/</code> — 4 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Isolated schema-constrained local VLM gateway boundary |
| `config.py` | Configuration and data contracts for the isolated local VLM gateway |
| `diagnostics.py` | Diagnostics, redaction, and error sanitization for the local VLM gateway |
| `gateway.py` | Isolated schema-constrained local VLM gateway implementation |

</details>

<details><summary><code>app/ai/ocr/</code> — 2 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `dimensions.py` | Add dimension evidence without promoting OCR to calibrated measurements |
| `local_words.py` | Bounded, offline text recognition. Coordinates always return to source pixels |

</details>

<details><summary><code>app/ai/preprocessing/</code> — 3 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Floor-plan image preprocessing primitives |
| `config.py` | — |
| `pipeline.py` | — |

</details>

<details><summary><code>app/ai/symbol_detection/</code> — 6 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | — |
| `confidence_filter.py` | — |
| `inference.py` | — |
| `model_loader.py` | — |
| `partial_label_training.py` | Experimental YOLO loss for positive-only review sheets |
| `reviewed_set_training.py` | Offline reviewed-box training with explicit allowed subtype sets |

</details>

<details><summary><code>app/ai/wall_detection/</code> — 6 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Candidate wall-line detection from G3 binary images |
| `band_geometry.py` | Fit already-qualified filled bands, not arbitrary image lines |
| `config.py` | — |
| `detector.py` | — |
| `junctions.py` | Join already-detected wall ends using original strokes, not proximity alone |
| `paired_boundaries.py` | Recover outlined partitions anchored to qualified walls, not arbitrary edges |

</details>

<details><summary><code>app/api/</code> — 2 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | — |
| `dependencies.py` | — |

</details>

<details><summary><code>app/api/routes/</code> — 28 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | — |
| `analysis_settings.py` | — |
| `application_defaults.py` | — |
| `auth.py` | — |
| `client_workflow.py` | — |
| `contact.py` | — |
| `dataset_approver_assignments.py` | — |
| `demo_interpretation.py` | — |
| `detections.py` | — |
| `draft_approvals.py` | — |
| `email_security.py` | — |
| `estimates.py` | — |
| `floor_plans.py` | — |
| `health.py` | — |
| `layouts.py` | — |
| `manual_floor_plans.py` | — |
| `manual_symbols.py` | — |
| `material_assemblies.py` | — |
| `materials.py` | — |
| `notifications.py` | — |
| `processing.py` | — |
| `project_floors.py` | — |
| `project_pricing.py` | — |
| `projects.py` | — |
| `review_images.py` | — |
| `routing.py` | — |
| `symbol_labelling.py` | Admin symbol-labelling sets, uploads, revisions, approval and export |
| `symbol_legends.py` | — |
| `workspace_reset.py` | — |

</details>

<details><summary><code>app/core/</code> — 8 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | — |
| `auth_errors.py` | Browser-friendly OAuth failures; JSON API contracts remain unchanged |
| `config.py` | — |
| `database.py` | — |
| `oauth.py` | — |
| `schema.py` | — |
| `seed.py` | — |
| `source_backfill.py` | — |

</details>

<details><summary><code>app/geometry/</code> — 13 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Shared geometry contracts independent from rendering and persistence |
| `calibration.py` | Known-dimension calibration and explicit similarity-transform propagation |
| `canonical.py` | — |
| `canonical_extension.py` | — |
| `canonical_takeoff.py` | Read-only physical paths from the saved canonical snapshot, not fresh CV |
| `coordinates.py` | — |
| `device_mounting.py` | VED-confirmed AFF defaults. These are not universal electrical-code rules |
| `draft_scale.py` | Physical source scale shared by draft views and takeoff; display paper is independent |
| `observed_connections.py` | Canonical installation connections, not a second viewer-side route graph |
| `path_lengths.py` | Unique physical centerline spans within an explicitly supplied path/network |
| `route_measurement.py` | Backend physical centerline measurement, independent of display geometry |
| `walls.py` | — |
| `wire_network.py` | Explicit draft junction topology; coincident pixels never imply connectivity |

</details>

<details><summary><code>app/models/</code> — 44 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | — |
| `account_security.py` | Verified email, one-use challenges and revocable device trust |
| `analysis_settings.py` | Append-only human approvals; existing layout snapshots remain self-contained |
| `application_defaults.py` | — |
| `base.py` | — |
| `client_workflow.py` | Additive prototype models for managed accounts and project publication |
| `contact_message.py` | Contact requests are separate from project records and public identities |
| `dataset_approver_assignment.py` | — |
| `detected_symbol.py` | — |
| `detection_class_correction.py` | — |
| `detection_review.py` | — |
| `estimate.py` | Stored estimate snapshots; generation and rounding policy belong to O2 |
| `estimate_source.py` | — |
| `floor_plan.py` | — |
| `floor_plan_interpretation_review.py` | — |
| `floor_plan_interpretation_run.py` | — |
| `floor_plan_lifecycle.py` | Append-only removal/restore history; uploaded rows and files are never deleted |
| `floor_plan_page.py` | — |
| `floor_plan_source.py` | — |
| `generated_route.py` | — |
| `interpretation_page_outcome.py` | — |
| `interpretation_release.py` | Durable local interpretation release controls and rollback history |
| `item_price_assignment.py` | Append-only item price choices, separate from uploaded quotes and geometry |
| `layout_save_request.py` | — |
| `layout_version.py` | — |
| `legend_artwork.py` | — |
| `manual_symbol.py` | — |
| `material.py` | Company material identities; prices belong to the separate pricing domain |
| `material_assembly.py` | Admin-maintained device assemblies, backed by existing priced materials |
| `material_price.py` | Append-only price revisions also serve as price history |
| `plan_measurement_setting.py` | Append-only plan inputs, separate from approved page scales and floor datum |
| `processing_artifact.py` | — |
| `processing_drawing_selection.py` | Immutable development reprocessing scope; never replaces a review/layout |
| `processing_job.py` | — |
| `processing_job_attempt.py` | — |
| `processing_job_cancellation.py` | — |
| `project.py` | — |
| `project_floor.py` | — |
| `project_price_version.py` | Immutable, project-owned client imports. Never write the shared catalog |
| `role.py` | — |
| `symbol_labelling.py` | Labelling sets, pages and append-only revisions |
| `symbol_legend.py` | — |
| `symbol_legend_history.py` | — |
| `user.py` | — |
| `wall.py` | — |

</details>

<details><summary><code>app/repositories/</code> — 31 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Database repositories |
| `analysis_settings_repository.py` | — |
| `contact_repository.py` | — |
| `dataset_approver_assignment_repository.py` | — |
| `detected_symbol_repository.py` | — |
| `detection_class_correction_repository.py` | — |
| `detection_result_repository.py` | — |
| `detection_review_repository.py` | — |
| `estimate_repository.py` | — |
| `floor_plan_interpretation_repository.py` | — |
| `floor_plan_lifecycle_repository.py` | — |
| `floor_plan_repository.py` | — |
| `floor_plan_source_repository.py` | — |
| `interpretation_page_outcome_repository.py` | — |
| `item_price_repository.py` | — |
| `layout_version_repository.py` | — |
| `manual_symbol_repository.py` | — |
| `material_assembly_repository.py` | — |
| `material_catalog_repository.py` | — |
| `material_price_repository.py` | — |
| `plan_measurement_repository.py` | — |
| `processing_artifact_repository.py` | — |
| `processing_execution_repository.py` | — |
| `processing_job_repository.py` | — |
| `project_floor_repository.py` | — |
| `project_pricing_repository.py` | — |
| `project_repository.py` | — |
| `routing_repository.py` | — |
| `symbol_labelling_repository.py` | — |
| `symbol_legend_repository.py` | — |
| `user_repository.py` | — |
| `wall_repository.py` | — |

</details>

<details><summary><code>app/routing/</code> — 14 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Deterministic routing over saved, reviewed canonical geometry |
| `astar.py` | — |
| `circuit.py` | Bounded planning preview for one explicitly assigned service circuit |
| `contracts.py` | Metric routing inputs; heights and alignment are explicit designer choices |
| `draft_wiring.py` | Unmeasured A* draft paths. Never observations, circuits, or takeoff inputs |
| `endpoint_connections.py` | Advisory endpoint contacts, never crossing-based junctions or circuit merging |
| `engine.py` | — |
| `geometric_draft.py` | Independent unassigned pixel alternatives, never an electrical circuit |
| `graph.py` | Bounded orthogonal graph, derived exclusively from metric canonical layouts |
| `homerun_proposals.py` | Bounded A* proposals for power homeruns with an unambiguous in-view panel |
| `measurements.py` | Measure generated metric routes without inventing engineering allowances |
| `missing_devices.py` | Complete explicit circuit assignments without inferring source connectivity |
| `network_measurements.py` | Selected, explicit circuit geometry; not a purchase/engineering approval |
| `observed_network.py` | Explicit, version-pinned observed-network reuse; no nearest-circuit inference |

</details>

<details><summary><code>app/schemas/</code> — 25 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | — |
| `analysis_settings.py` | — |
| `auth.py` | — |
| `client_workflow.py` | — |
| `dataset_approver_assignment.py` | — |
| `demo_interpretation.py` | — |
| `detection.py` | — |
| `drawing_selection.py` | — |
| `estimate.py` | — |
| `floor_plan.py` | — |
| `floor_plan_lifecycle.py` | — |
| `item_pricing.py` | — |
| `layout.py` | — |
| `manual_floor_plan.py` | — |
| `manual_symbol.py` | — |
| `material_assembly.py` | — |
| `material_import.py` | — |
| `material_price.py` | — |
| `material_selection.py` | — |
| `plan_measurement.py` | — |
| `processing_job.py` | — |
| `project.py` | — |
| `project_floor.py` | — |
| `project_pricing.py` | — |
| `symbol_labelling.py` | Label items, revisions, set creation and approval contracts |
| `symbol_legend.py` | — |

</details>

<details><summary><code>app/services/</code> — 95 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Application services |
| `activity_log.py` | Administrative history without passwords, tokens, codes or private payloads |
| `activity_presentation.py` | Human-readable audit projection. Machine payloads remain intact for recovery/read cursors |
| `analysis_settings_service.py` | — |
| `application_defaults_service.py` | Admin-controlled defaults. Explicit project measurements always win |
| `approved_bom_publication.py` | Immutable client BOMs captured from explicitly Admin-approved draft revisions |
| `approved_draft_presentation.py` | Read-only, immutable Admin-reviewed drafts for the assigned Client |
| `authentication.py` | — |
| `authoritative_symbol_service.py` | — |
| `automatic_client_pricing.py` | One upload prices existing items from the client's own products, not VED prices |
| `automatic_plan_setup.py` | Snapshotted planning assumptions; never detected or professionally verified heights |
| `bom_display.py` | Compact read-only BOM groups; never merge electrical identities or geometry |
| `bom_export.py` | Supplier-facing BOM presentation; diagnostic provenance stays in the API |
| `bom_service.py` | Reviewed component takeoff, separate from unresolved detection proposals |
| `bom_spreadsheet.py` | Dependency-free XLSX rendering of authoritative, captured BOM values |
| `canonical_extension_storage.py` | — |
| `client_intake_service.py` | Client submissions are originals for Admin review, never designer publications |
| `client_workbook.py` | Bounded source cells for explicit column mapping; never evaluate a workbook |
| `client_workflow_service.py` | Assignments and immutable, Admin-approved client publications |
| `connection_estimates.py` | Budget-only connection assumptions; never persist inferred junctions/geometry |
| `connectivity_summary_service.py` | Analysis completion is not electrical connectivity or designer approval |
| `contact_service.py` | Account-scoped conversations; visitor requests stay in the shared Admin inbox |
| `dataset_approver_assignment_service.py` | — |
| `demo_interpretation_service.py` | — |
| `demo_processing_service.py` | — |
| `designer_notifications.py` | Assignment-scoped notification projections over the existing activity log |
| `detection_classification_service.py` | — |
| `detection_result_service.py` | — |
| `detection_review_service.py` | — |
| `draft_approval_service.py` | Review saved planning drafts without promoting unmeasured geometry to canonical |
| `draft_bom_service.py` | Read-only planning takeoff. No review/approval or model state is modified |
| `draft_device_pricing.py` | Explicit approved-product choices for the live draft, not historical estimates |
| `draft_scale_service.py` | One read model for draft 2D, 3D and takeoff; no calibration writes |
| `drawing_selection_service.py` | Hash-bound drawing reprocessing through existing jobs/artifacts and review |
| `email_security.py` | Five-digit email verification; codes are never logged, stored or returned |
| `estimate_service.py` | Explicit planning estimates; no inferred material or electrical rules |
| `floor_plan_lifecycle_service.py` | — |
| `floor_plan_storage.py` | — |
| `floor_plan_upload.py` | — |
| `image_normalization.py` | — |
| `intake_schema.py` | Keep existing work readable while Admin provisions additive prototype fields |
| `interpretation_job_configuration_service.py` | — |
| `interpretation_page_outcome_service.py` | — |
| `interpretation_processing_service.py` | — |
| `interpretation_release_service.py` | Versioned local interpretation release, shadow, promotion and rollback controls |
| `item_pricing_service.py` | Price existing identities with explicit compatible products; never infer circuits or quantities |
| `layout_materials.py` | Layout-specific catalogue choices; geometry and historical estimates are untouched |
| `layout_service.py` | — |
| `layout_version_service.py` | — |
| `legend_artwork_service.py` | — |
| `legend_glyph_service.py` | Read exact, source-bound legend artwork without changing originals |
| `legend_identity.py` | Display equivalence only; source IDs and model classes remain distinct |
| `local_accounts.py` | Password sign-in shares the existing signed session with OIDC |
| `manual_floor_plan_service.py` | Blank Designer workspace using the existing source, draft and BOM contracts |
| `manual_item_prices.py` | Versioned, item-scoped price overrides; no catalog or quantity mutation |
| `manual_symbol_service.py` | — |
| `material_assembly_service.py` | Flat, fully costed device recipes. No shipping, labor, hidden sizing or nested totals |
| `material_import_service.py` | Admin-only, all-or-nothing price import with optimistic revision checks |
| `material_price_service.py` | Price changes append history; the caller owns commit/rollback |
| `material_quantity_service.py` | Reproducible quantities from saved canonical geometry, never raw detections |
| `material_selection_service.py` | Live material choices in the existing append-only item-price document |
| `material_workbook.py` | Bounded XLSX price extraction. Never execute formulas or follow workbook links |
| `measurement_bindings.py` | Source-bound view settings inside the existing append-only JSON document |
| `pdf_conversion.py` | — |
| `pdf_legend_catalog.py` | Pinned authored definitions for catalog use, independent of model activation |
| `pdf_source_evidence_service.py` | Immutable, hash-bound JSON sidecar, without altering the PNG artifact contract |
| `pec_legend_artwork.py` | Pinned source crops from the supplied PEC reference; never model promotion |
| `plan_material_setup.py` | Snapshot floor/plan material defaults in the existing append-only price document |
| `plan_measurement_service.py` | Paper/nominal-scale inputs never substitute for approved pixel calibration |
| `plan_naming_service.py` | Display names never rename or replace the immutable uploaded file |
| `processing_artifact_service.py` | — |
| `processing_execution_service.py` | — |
| `processing_job_service.py` | — |
| `product_compatibility.py` | Conservative product-family and explicit-rating checks, not electrical sizing |
| `project_budget.py` | Allocated PHP budget in existing intake JSON; estimates remain immutable |
| `project_comments.py` | Keep full Designer handoff comments in assignment JSON, with audit identities |
| `project_floor_service.py` | — |
| `project_pricing_auto.py` | Conservative column and exact-product recognition for one-step pricing uploads |
| `project_pricing_service.py` | Explicit client mappings and immutable quotes; no catalog updates or quantity replacement |
| `project_service.py` | — |
| `review_annotation_capture.py` | Immutable capture of saved human corrections, separate from inference and training |
| `review_image_service.py` | — |
| `routing_service.py` | — |
| `source_identity.py` | — |
| `symbol_labelling_service.py` | Labeller/approver rules, verified private page storage, export |
| `symbol_legend_service.py` | — |
| `symbol_persistence.py` | — |
| `upload_validation.py` | — |
| `wall_persistence.py` | — |
| `wiring_bom_components.py` | One physical path, two purchase components; never infer product specifications |
| `wiring_legend_service.py` | Approved catalog line-pattern semantics, not conductor or price inference |
| `wiring_material_pairing.py` | Use Admin-defined product pairs; never infer conduit fill from conductor area |
| `wiring_recovery_service.py` | Private hash-bound recovery checkpoints under the existing worker lease |
| `workspace_cleanup.py` | Cancellable account cleanup and project archiving; project files stay intact |
| `workspace_products.py` | Source-bound, per-device and connected-network products for the live workspace |
| `workspace_reset.py` | Compatibility entry point for the preservation-first workspace cleanup |

</details>

<details><summary><code>app/workers/</code> — 3 files</summary>

| File | Purpose (module docstring) |
|---|---|
| `__init__.py` | Local bounded worker entry points |
| `demo_worker.py` | — |
| `interpretation_worker.py` | — |

</details>


### D. Backend tests: 142 files in `backend/tests` (run only via `scripts/run_isolated_backend_tests.py`)


### E. Scripts (`scripts/`, 106 tracked files)

| Script | Purpose (docstring / header) |
|---|---|
| `.gitkeep` | — |
| `acquire_vlm_training_model.py` | Controlled public-only acquisition; no private data is read by this command |
| `audit_vlm_crop_evaluation.py` | Audit historical crop splits without turning workspace groups into projects |
| `author_brand_devices.py` | Reproducible, source-referenced device previews: Blender -> glTF -> Three.js |
| `author_brand_devices_v3.py` | Source-referenced, detailed Blender housings for the saved VED catalog |
| `author_studio_devices.py` | Build original VED representative device meshes with Blender (no downloaded meshes) |
| `build_linked_symbol_manifest.py` | Prepare a reviewed-symbol detector input from one immutable local link revision |
| `build_vlm_gold_manifest.py` | Build a private U5 gold manifest using database-backed PRE10 authority |
| `build_vlm_reference_pack.py` | Build a private U4 legend/reference pack from the active local catalog |
| `capture_reviewed_draft.py` | Capture an existing saved annotation revision; does not train or reanalyse |
| `check_vlm_localization_baseline.py` | Read-only local detector probe on reviewed positives; not a gold evaluation |
| `check_vlm_memorization.py` | Bounded offline two-class memorization check; never a generalization score |
| `collect_ph_electrical_sources.py` | Bounded official-PH source discovery, not training or a rights grant |
| `create_private_transfer.py` | Create the encrypted private device-transfer archive (see docs/MIGRATION_HANDOFF.md) |
| `diagnose_multiclass_symbol_detector.py` | Bounded per-entry head/preprocessing diagnosis on original training tiles |
| `diagnose_observed_wiring.py` | Read-only raster wiring replay with frozen symbol/wall proposals |
| `diagnose_pull_station_false_matches.py` | Compare reviewed Pull-station crops with frozen cross-page matches (local only) |
| `diagnose_vlm_crop_learning.py` | Build a small, project-separated diagnostic from an immutable crop manifest |
| `evaluate_reviewed_plan_detector.py` | Offline paired detector evidence; partial labels never imply full precision |
| `experiment_symbol_localization.py` | Bounded, positive-only template localization probe for one reviewed legend class |
| `extend_contact_inbox.py` | Add nullable inbox routing/thread fields to the existing prototype table |
| `filter_vlm_review.py` | Create an immutable, private review subset; never imply training approval |
| `inspect_public_electrical_pages.py` | Render explicit inspection pages without granting training eligibility |
| `inspect_switch_sources.py` | Read-only source inspection, saved separately from original drawings |
| `inspect_vlm_crop_learning.py` | Offline, read-only audit of the twelve-example crop learning check |
| `inspect_wall_detection.py` | Private, reproducible before/after wall diagnostic; originals are read-only |
| `install_git_hooks.ps1` | — |
| `intake_vlm_corpus.py` | Build a private U3 corpus manifest without printing source metadata |
| `prepare_authored_legend_extension.py` | Replay the existing classes plus synthetic targets from authorized PDF legends |
| `prepare_authorized_pdf_detection.py` | Append delegated development annotations without claiming independent review |
| `prepare_detector_review_queue.py` | Prepare a private, unapproved review queue from a frozen detector probe |
| `prepare_native_symbol_context.py` | Prepare bounded native-context diagnostics, never a complete-page dataset |
| `prepare_pdf_training_source.py` | Prepare an immutable, authorized PDF source; never invent reviewed labels |
| `prepare_pec_context_replay.py` | Native source-context revision of the frozen 129-class development replay |
| `prepare_pec_reference.py` | Extract the owner's requested reference entries, not real-page detections |
| `prepare_pec_replay.py` | Bounded all-class replay; unchanged real labels, construction-known references |
| `prepare_power_quality_replay.py` | Replay inspected power symbols and explicit non-device regions, locally only |
| `prepare_real_lamp_replay.py` | Append inspected real-layout lamps to the complete existing development head |
| `prepare_reviewed_plan_training.py` | Hash-bound local development positives from the latest saved review |
| `prepare_studio_premade.py` | Adapt Kenney CC0 ceiling housing in Blender; export representative fixtures |
| `prepare_switch_replay.py` | Add hash-bound real switch views to the existing complete development head |
| `prepare_symbol_detector_dev.py` | Build positive-only, source-verified local detector diagnostics |
| `prepare_symbol_quality_experiment.py` | Versioned replay of all existing classes plus recovered placements and reviewed negatives |
| `prepare_vlm_symbol_crops.py` | Prepare reviewed-object classification, never incomplete-page detection truth |
| `private_transfer_common.py` | Shared streaming AES-256-GCM container used by the private device-transfer tools |
| `probe_authorized_pdf_detection.py` | Same-source delegated-label learning check; never independent accuracy |
| `probe_pec_reference.py` | Reference-table context check and per-entry learning report, never accuracy |
| `probe_power_quality.py` | Frozen power-panel checks; same-source development evidence, not accuracy |
| `probe_real_lamps.py` | Frozen, partial-label source-panel check; not independent accuracy |
| `probe_recognition_robustness.py` | Private-source stage ablation, not approved ground truth or an upload API |
| `probe_switch_replay.py` | Full drawing-panel switch probes; partial-label precision stays unscored |
| `probe_symbol_detector_dev.py` | Probe a local detector on full, partially labeled source pages |
| `probe_symbol_quality_experiment.py` | Compare checkpoints through the shared tiler, without activating either one |
| `probe_whole_pdf_development.py` | Bounded frozen-model whole-PDF diagnostic; partial labels, not accuracy |
| `probe_wiring_recovery.py` | Read-only private-source comparison. Output overlays are proposals, not gold |
| `provision_client_workflow.py` | Create only additive client-workflow/access tables; preserve existing data |
| `provision_contact_inbox.py` | Explicit, additive prototype setup for the contact inbox; no record changes |
| `publish_brand_reference_quotes.py` | Append missing exact-SKU quote prices, preserving every existing VED price |
| `publish_planning_catalog.py` | Publish a reviewed local quote file and flat recipes; never replace existing SKUs |
| `register_labelling_set.py` | Register a split's pages as an Admin symbol-labelling set (dry run unless --commit) |
| `reconcile_pec_reference_catalog.py` | Source-bound reference/catalog reconciliation and full reference diagnostic |
| `render_brand_device_review.py` | Render a local visual review of representative authored brand meshes |
| `repair_saved_wiring.py` | Preview/apply source-backed wiring repairs as a NEW saved draft revision |
| `repair_symbol_class_tail.py` | Bounded frozen-feature class-row diagnostic; never changes a serving profile |
| `report_multiclass_symbol_detector.py` | Hash-bound per-entry coverage, not an independent accuracy claim |
| `reset_local_accounts.py` | Backed-up local account/profile or explicitly selected project-only reset |
| `restore_private_transfer.py` | Verify and restore the encrypted private device-transfer archive |
| `run_isolated_backend_tests.py` | Run backend tests only against the empty, restricted verification database |
| `score_labelling_set.py` | Score detector proposals against an approved labelling export (SD0) |
| `serve_synthetic_pricing_fixture.py` | Synthetic testing only. Local browser fixture; exact fixture rows removed on exit |
| `test_authored_legend_extension.py` | — |
| `test_build_linked_symbol_manifest.py` | Synthetic, source-preserving tests for development link manifest construction |
| `test_evaluate_reviewed_plan_detector.py` | Matching and audit semantics; no private test drawing or accuracy claim |
| `test_filter_vlm_review.py` | — |
| `test_inspect_wall_detection.py` | Diagnostics must observe inference, not alter it or its source pixels |
| `test_pec_context_replay.py` | — |
| `test_pec_reference_catalog.py` | — |
| `test_pec_replay.py` | — |
| `test_ph_electrical_sources.py` | — |
| `test_power_quality_replay.py` | — |
| `test_prepare_authorized_pdf_detection.py` | — |
| `test_prepare_detector_review_queue.py` | — |
| `test_prepare_native_symbol_context.py` | — |
| `test_prepare_pdf_training_source.py` | — |
| `test_prepare_reviewed_plan_training.py` | — |
| `test_prepare_symbol_detector_dev.py` | — |
| `test_prepare_symbol_quality_experiment.py` | — |
| `test_probe_power_quality.py` | Source-bound probe regressions without loading a checkpoint or running CV |
| `test_probe_symbol_quality_experiment.py` | Comparison reports must not turn partial review into accuracy claims |
| `test_probe_whole_pdf_development.py` | — |
| `test_real_lamp_replay.py` | — |
| `test_repair_symbol_class_tail.py` | Frozen-row repair invariants using synthetic tensors, never real checkpoints |
| `test_report_multiclass_symbol_detector.py` | — |
| `test_reset_local_accounts.py` | Reset regression: preserve authority and every referenced account identity |
| `test_score_labelling_set.py` | Matching, skip-area and Wilson-interval rules of the labelling scorer |
| `test_switch_replay.py` | — |
| `test_symbol_localization_experiment.py` | — |
| `test_train_reviewed_multiclass.py` | Immutable fixture datasets exercise audit guards without real annotations |
| `test_train_wall_wire_diagnostic.py` | Offline diagnostic guard tests; do not touch datasets, production weights or DB |
| `test_vlm_symbol_training.py` | — |
| `train_reviewed_multiclass.py` | Bounded offline multi-class adaptation from hash-bound reviewed annotations |
| `train_symbol_detector_dev.py` | Bounded local YOLO training diagnostic; not a production detector release |
| `train_vlm_symbol_crops.py` | Bounded real CPU LoRA experiment; never activate or claim full-plan quality |
| `train_wall_wire_diagnostic.py` | Bounded source-verified wall/wiring patch check; never a production detector |
| `update_switch_display_artwork.py` | Apply the owner's S1/S2/S3 display convention; preserve classes and artwork history |
| `validate_env.py` | Validate public environment templates and prevent tracked private env files |


### F. Frontend source (`frontend/src`, JavaScript/JSX only)

| Folder | Source files | Test files | Main components / modules |
|---|---|---|---|
| `.` | 2 | 0 | App |
| `api` | 29 | 22 | — |
| `components` | 10 | 2 | MutationNotifications, NotificationCenter, ViewportFrame, WorkspacePanel, WorkspaceSidebar |
| `features/admin` | 24 | 5 | AdminActivity, AdminAssemblies, AdminClients, AdminDashboard, AdminDefaults, AdminDraftReviews, AdminLegendPanel, AdminLegendPreview, AdminSymbolLabelling, LabellingCanvas (+11) |
| `features/auth` | 5 | 3 | AuthRecoveryScreen, ProtectedAppPage, SignInPage, SignInVerification |
| `features/contact` | 5 | 0 | ContactCenter, ContactForm, MessageReader, RecipientPicker |
| `features/detection-review` | 65 | 34 | BatchSelectionEditor, CanvasMeasurements, DemoInterpretationCanvas, DemoInterpretationPage, DetectionInspector, DetectionReviewCanvas, DetectionReviewPage, DeviceBrandEditor (+26) |
| `features/editor-2d` | 6 | 4 | CanonicalLayoutCanvas, LayoutEditorPage, LayoutLayerControls, LayoutSymbolEditor |
| `features/estimation` | 16 | 7 | ApplyClientPrices, BOMPanel, BOMPricingControls, BOMTable, ClientPricingPanel, CompactBOMTable, ConduitProductInput, DeviceProductChoice (+4) |
| `features/projects` | 27 | 7 | AnalysisSettingsPanel, ApprovedClientBOM, ClientDirectoryTable, ClientPlanSubmission, ClientPortal, ClientProjectTable, CreateProjectFloorForm, CreateProjectForm (+18) |
| `features/routing` | 11 | 11 | CircuitPlanningPanel, RouteLines3D, RoutingObstacles, RoutingPanel, WiringTube3D |
| `features/settings` | 8 | 1 | AccountDialog, AccountSignInSettings, EmailAuthenticationRow, PasswordFields, UserPreferences, UserSettingsPage |
| `features/viewer-3d` | 32 | 24 | CanonicalScene, DeviceBody, DeviceMesh, DraftWiring3D, DrawingPlane3D, JoinedWallMesh, SpatialDrawingControls, StudioBenchmark (+9) |
| `geometry` | 3 | 6 | — |
| `lib` | 1 | 0 | — |
| `routes` | 3 | 1 | — |
| `utils` | 2 | 1 | — |


### G. Documentation files (68 Markdown files under `docs/`)

| File | Title |
|---|---|
| `docs/ADMIN_DASHBOARD.md` | Admin dashboard |
| `docs/ADMIN_REVIEW_NOTIFICATIONS_AND_RESET.md` | Proposal review, notifications and workspace reset |
| `docs/ADMIN_UX_REFINEMENTS.md` | Admin configuration and comment UX |
| `docs/ARCHITECTURE.md` | Implementation Architecture |
| `docs/CODEX_PRE_VLM_FOUNDATION_PROMPT.md` | Codex execution prompt: PRE0–PRE12 foundations |
| `docs/CODEX_U_VLM_MIGRATION_PROMPT.md` | Codex execution prompt: U1–U14 development, datasets deferred |
| `docs/CONTACT_AND_PDF_EXPORTS.md` | Contact forms and PDF exports |
| `docs/CREATE_FROM_SCRATCH.md` | Projects without an available floor plan |
| `docs/DETECTION_GENERALIZATION_CORRECTIONS.md` | New-upload detection corrections — 2026-11-05 |
| `docs/DEVICE_BRAND_OPTIONS.md` | Device brand options |
| `docs/DEVICE_BRAND_REFINEMENTS.md` | Device brands, authored previews and exact-SKU pricing |
| `docs/FLOOR_PLAN_INTERPRETATION_CANDIDATE_V1.md` | Floor-Plan Interpretation Candidate Contract v1 |
| `docs/FUNCTIONAL_SPEC.md` | VED Electrical Services — Functional Specification & Codex Project Guide |
| `docs/INBOX_UX_UPDATE.md` | Inbox and Client project-request UX |
| `docs/LEGEND_ARTWORK_AND_FLOOR_UI.md` | Legend artwork and floor-plan controls |
| `docs/LOCAL_VLM_MIGRATION_PLAN.md` | Local Multimodal Floor-Plan AI Migration Plan |
| `docs/MIGRATION_HANDOFF.md` | Device Migration Handoff — 29 November 2026 |
| `docs/PRE_VLM_FOUNDATION_PLAN.md` | Pre-VLM Foundation Plan |
| `docs/PRE_VLM_READINESS_REPORT.md` | PRE12 Pre-VLM Foundation Readiness Report |
| `docs/PROCESSING_RELIABILITY_FIX.md` | New-upload processing reliability |
| `docs/PUBLICATION_20261030.md` | Workspace integration and publication — 30 October 2026 |
| `docs/THESIS_SOURCE.md` | VED Electrical Services: AI-Driven Floor Plan Analysis and 3D Visualization System for Automated Layout and Cost Estimat |
| `docs/U1_HARDWARE_PRIVACY_BASELINE.md` | U1 Hardware, Privacy, and Runtime Baseline |
| `docs/U3_PRIVATE_CORPUS_INTAKE_REPORT.md` | U3 Private Corpus Intake Report |
| `docs/U_VLM_PROGRESS.md` | Local VLM Migration Progress |
| `docs/WORKSPACE_DEVICE_LIBRARY.md` | Workspace device library |
| `docs/WORKSPACE_SELECTION_AND_BRAND_VISUALS.md` | Workspace selection, legend transparency and brand visuals |
| `docs/decisions/0001-canonical-geometry-compatibility.md` | ADR 0001: Canonical Geometry Compatibility After K1 |
| `docs/dfd/README.md` | VED Electrical Services — data flow diagrams |
| `docs/dfd/compact/README.md` | Compact VED data flow diagram |
| `docs/dfd/paper-revision/README.md` | VED DFD — original-design paper revision, 31 October 2026 |
| `docs/dfd/reference-rebuild/README.md` | Reference-style VED DFD |
| `docs/dfd/update-20261031/README.md` | Updated VED Data Flow Diagram — 31 October 2026 |
| `docs/erd/README.md` | VED Electrical Services — four compact ERD parts |
| `docs/erd/update-20261031/README.md` | Updated VED Electrical Services ERD - 31 October 2026 |
| `docs/framework/README.md` | Theoretical framework (four modules, current Figure 1) |
| `docs/gantt/README.md` | VED Gantt chart |
| `docs/gantt/combined-update-20261104/README.md` | VED Gantt chart — combined update |
| `docs/gantt/diagram-dates-corrected-20261104/README.md` | VED Gantt chart — diagram creation dates corrected |
| `docs/gantt/larger-text-rebalanced-20261104/README.md` | VED Gantt chart — enlarged text and revised month grouping |
| `docs/gantt/original-design-update-20261104/README.md` | VED Gantt chart — original design with added features |
| `docs/gantt/update-20261104/README.md` | VED Gantt update - 4 November 2026 |
| `docs/geometry.md` | Canonical Geometry Schema v1 |
| `docs/planning/AUTOMATIC_MATERIAL_SETUP_AND_RESPONSIVE_UX_20261027.md` | Automatic materials and workspace usability — 27 October 2026 |
| `docs/planning/CLIENT_ADMIN_DESIGNER_WORKFLOW.md` | Client, Admin and Designer workflow |
| `docs/planning/CLIENT_INTAKE_ROOMS_AND_BOM_PRODUCTS_20261026.md` | Client intake, rooms and BOM product choices — 26 October 2026 |
| `docs/planning/GROUPED_HEIGHTS_AND_ADMIN_CLIENT_UX_20261028.md` | Grouped wiring heights and Admin / Client UX |
| `docs/planning/LAYOUT_BOM_AND_SUPPLIED_PVC_THHN_20261026.md` | Layout-specific BOM and supplied PVC / THHN prices |
| `docs/planning/OCR_MULTIPLE_LAYOUTS_AND_BUDGET_20261028.md` | Additive OCR, multiple layout types and project budgets |
| `docs/planning/PEC_LEGEND_IMAGES_AND_COMBINED_LIBRARY_20261028.md` | PEC images and the combined legend library |
| `docs/planning/README.md` | VED sprint planning boards |
| `docs/planning/SUPPLIER_PRICING_AND_ESTIMATED_CONNECTIONS_20261026.md` | Supplier pricing and estimated connections |
| `docs/planning/VED_3D_STUDIO_CHECKPOINT.md` | VED 3D Studio implementation checkpoint |
| `docs/planning/WIRING_ACCESS_AND_EXPORT_CHECKPOINT_20261026.md` | Wiring, Client access, pricing removal and Admin presentation |
| `docs/planning/WIRING_RENDER_AND_SAVE_FIX_20261026.md` | Plan 9379: wiring save and 3D presentation |
| `docs/planning/WORKFLOW_UX_AND_WORKSPACE_PRODUCTS_20261027.md` | Client workflow and workspace product editing |
| `docs/planning/WORKSPACE_SECURITY_AND_BOM_CHECKPOINTS.md` | Workspace follow-up checkpoints |
| `docs/planning/diagram-dates-corrected-20261104/README.md` | VED Sprint Planning Board — aligned to the current Gantt chart |
| `docs/planning/gantt-aligned-20261104/README.md` | VED Sprint Planning Board — aligned to the current Gantt chart |
| `docs/planning/update-20261104/README.md` | VED sprint planning board - 4 November 2026 |
| `docs/presentations/ved-thesis-20261104/README.md` | VED Chapters 1–3 presentation |
| `docs/presentations/ved-thesis-20261104/context/CANVA-ASSET-CREDITS.md` | Canva assets used in the visual redesign |
| `docs/presentations/ved-thesis-20261104/context/SOURCE-MAP.md` | Context and source map |
| `docs/presentations/ved-thesis-20261104/outline/DESIGN-BRIEF.md` | Original VED presentation design |
| `docs/presentations/ved-thesis-20261104/outline/SLIDE-OUTLINE.md` | VED Electrical Services — Draft Presentation Outline |
| `docs/use-case/README.md` | VED use case diagram |
| `docs/use-case/SYSTEM_AUDIT.md` | System audit before revising the use case diagram |


### H. Configuration keys (names only, from the `.env.example` templates)

- Root `.env` (37): `APP_ENV`, `APP_NAME`, `APP_DEBUG`, `API_HOST`, `API_PORT`, `API_PREFIX`, `FRONTEND_URL`, `DATABASE_URL`, `OAUTH_PROVIDER`, `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET`, `OAUTH_REDIRECT_URI`, `OAUTH_DISCOVERY_URL`, `OAUTH_SCOPES`, `SESSION_SECRET`, `UPLOAD_DIR`, `PROCESSED_DIR`, `DETECTION_DIR`, `PREVIEW_DIR`, `REPORT_DIR`, `MAX_UPLOAD_SIZE_MB`, `ALLOWED_UPLOAD_EXTENSIONS`, `YOLO_MODEL_PATH`, `YOLO_CONFIDENCE_THRESHOLD`, `DEVELOPMENT_SYMBOL_PROFILE`, `AUTO_START_INTERPRETATION_WORKER`, `AUTO_START_DEMO_WORKER`, `WIRING_RECOVERY_MAXIMUM_WINDOWS`, `WIRING_RECOVERY_MAXIMUM_SECONDS`, `CORS_ALLOWED_ORIGINS`, `LOG_LEVEL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_IMPLICIT_TLS`
- `frontend/.env.local` (2): `VITE_AUTH_ENABLED`, `VITE_API_BASE_URL`


### I. Tracked files

By top-level folder: `frontend` 660, `docs` 625, `backend` 472, `scripts` 103, `.agents` 13, `fixtures` 11, `.env.example` 1, `.githooks` 1, `.github` 1, `.gitignore` 1, `AGENTS.md` 1, `CLAUDE.md` 1, `README.md` 1, `THIRD_PARTY_NOTICES` 1, `models` 1, `storage` 1, `vercel.json` 1

By extension (top 12): `.py` 608, `.png` 258, `.glb` 227, `.jsx` 205, `.js` 170, `.json` 107, `.svg` 90, `.md` 83, `.css` 32, `.drawio` 30, `.html` 17, `.jpeg` 16
