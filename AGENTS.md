# AGENTS.md

# VED Electrical Services — Agent Instructions

Repository-wide instructions for AI coding agents working on **VED Electrical
Services: AI-Driven Floor Plan Analysis and 3D Visualization System for Automated
Layout and Cost Estimation**. They apply everywhere unless a deeper `AGENTS.md`
explicitly overrides a rule for its subdirectory.

---

## 0. Before You Start (machine setup and current state)

- **New or migrated machine:** follow `docs/MIGRATION_HANDOFF.md` before coding.
  Git does not carry the database, `.env` secrets, uploaded drawings
  (`C:/VED-private/app-storage`) or trained detector weights (`storage/training/`).
  Without them the app cannot analyze plans.
- **Active branch:** `codex/vlm-localization-experiment` (ahead of `main`).
- **Latest status:** `docs/MIGRATION_HANDOFF.md` §6. Per-feature docs are in `docs/*.md`.
- **Claude Code:** `CLAUDE.md` imports this file and adds Windows run and verify commands.
- **Tests:** run backend tests only through `scripts/run_isolated_backend_tests.py`,
  against the isolated `ved_electrical_verify` database, never the live
  `ved_electrical` database.

---

# 1. Project Purpose

A web-based electrical planning and estimation system for VED Electrical Services.

```text
User Login → Create/Open Project → Upload Floor Plan → Validate Input
→ Preprocess Image → Detect Walls / Boundaries → Detect Electrical Symbols
→ User Reviews / Corrects AI Results → Generate Shared Canonical Geometry
→ Render Editable 2D Layout → Render Synchronized 3D Layout
→ Calculate Electrical Routing → Calculate Material Quantities
→ Generate Cost Estimate → Generate PDF Report
```

It is a **planning and estimation tool**. Never present generated layouts as
permit-ready or professionally approved electrical plans.

---

# 2. Required Technology Stack

Keep this stack unless the user explicitly requests a change.

## Frontend

JavaScript, React, Vite, React Router, Axios and/or TanStack Query,
Konva.js / React-Konva, Three.js / React Three Fiber, React Hook Form, Zod.

### Important JavaScript Rule

The project uses **JavaScript, not TypeScript**. Do not migrate it. Do not create
`.ts` or `.tsx` files, `tsconfig.json`, TypeScript interfaces or TypeScript-only
syntax. Frontend source files are `.js` and `.jsx`.

For type-like validation, prefer runtime validation (Zod; Pydantic on the backend),
documented object shapes and clear naming.

## Backend

Python, FastAPI, Uvicorn, Pydantic, Pydantic Settings, SQLAlchemy, MySQL.

- FastAPI is required. Do not introduce Flask unless the user explicitly asks.
- PyMySQL is the intended SQLAlchemy MySQL driver once database connectivity is
  introduced in B1. Do not claim it is installed before that ticket.

## AI / Computer Vision

Target stack for new AI-migration work: Python, OpenCV, a local open-weight
multimodal vision-language model (VLM), Transformers, PEFT / TRL for LoRA or QLoRA
fine-tuning, local OCR/document parsing, NumPy, Pillow, PDF-to-image processing.

- The implemented Ultralytics YOLO path (I1–I4) is the legacy benchmark and
  rollback path during migration. Do not delete it before the U14 release gate.
- Choose the production VLM and local runtime through the measured U1/U6 hardware,
  privacy, license, quality and latency evaluation in
  `docs/LOCAL_VLM_MIGRATION_PLAN.md`.
- A text-only LLM cannot interpret scanned pixels.
- Keep the AI/CV pipeline, local model process and training environment separate
  from HTTP route logic.

Before U1, complete and publish PRE0–PRE12 from `docs/PRE_VLM_FOUNDATION_PLAN.md`.
They are required foundations, not optional refactors. Do not hide floor-plan/job
recovery, source-page/artifact identity, scale/elevation approval, legend
administration, save concurrency, worker execution controls, reviewer authority or
canonical compatibility work inside a VLM ticket. PRE12 must report a passing
readiness gate before any model download or U1 branch.

## 2D Visualization

Konva.js / React-Konva. The 2D editor displays and edits the original blueprint
reference, walls, room boundaries, electrical symbols, wiring routes, conduits, and
selections/editing controls.

## 3D Visualization

Three.js, React Three Fiber, WebGL. The 3D viewer consumes the same canonical
geometry as the 2D editor. Never maintain a separate, unrelated 3D geometry model.

---

# 3. Repository Architecture

Preferred root structure:

```text
ved-electrical-services/
│
├── frontend/
├── backend/
├── models/
│   ├── yolo/                 # legacy comparison/rollback artifacts
│   └── vlm/                  # ignored local base/adapters and manifests
├── storage/
├── docs/
├── scripts/
├── docker/
├── .env.example
├── .gitignore
├── AGENTS.md
├── README.md
└── docker-compose.yml
```

Do not reorganize the repository without a specific reason and explicit task scope.

---

# 4. Frontend Structure

```text
frontend/
│
├── src/
│   ├── app/
│   ├── routes/
│   ├── components/
│   ├── features/
│   │   ├── auth/
│   │   ├── dashboard/
│   │   ├── projects/
│   │   ├── floor-plans/
│   │   ├── processing/
│   │   ├── detection-review/
│   │   ├── editor-2d/
│   │   ├── viewer-3d/
│   │   ├── routing/
│   │   ├── estimation/
│   │   ├── reports/
│   │   └── admin/
│   ├── api/
│   ├── hooks/
│   ├── stores/
│   ├── utils/
│   └── assets/
│
├── package.json
└── vite.config.js
```

Use JavaScript files such as `App.jsx`, `main.jsx`, `ProjectPage.jsx`, `api.js`,
`projectService.js` and `geometryUtils.js`. Never convert them to `.tsx`.

---

# 5. Backend Structure

```text
backend/
│
├── app/
│   ├── main.py
│   ├── core/
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── security.py
│   │   ├── logging.py
│   │   └── exceptions.py
│   ├── api/
│   │   ├── dependencies.py
│   │   └── routes/
│   │       ├── auth.py
│   │       ├── users.py
│   │       ├── projects.py
│   │       ├── floor_plans.py
│   │       ├── processing.py
│   │       ├── symbols.py
│   │       ├── layouts.py
│   │       ├── routing.py
│   │       ├── materials.py
│   │       ├── estimates.py
│   │       ├── reports.py
│   │       └── admin.py
│   ├── models/
│   ├── schemas/
│   ├── repositories/
│   ├── services/
│   ├── ai/
│   │   ├── preprocessing/
│   │   ├── wall_detection/
│   │   ├── symbol_detection/
│   │   ├── floor_plan_interpretation/
│   │   ├── ocr/
│   │   └── local_model_gateway/
│   ├── geometry/
│   │   ├── coordinates.py
│   │   ├── walls.py
│   │   ├── rooms.py
│   │   └── transforms.py
│   ├── routing/
│   │   ├── graph.py
│   │   ├── astar.py
│   │   ├── route_rules.py
│   │   └── measurements.py
│   └── reports/
│       ├── generator.py
│       └── templates/
├── tests/
└── requirements.txt
```

---

# 6. Backend Layering Rules

Keep FastAPI route files thin:

```text
FastAPI Router → Service Layer → Repository Layer → SQLAlchemy → MySQL
```

Routes handle authentication dependencies, request validation, calling services,
returning responses and HTTP status codes. Large blocks of SQL, image processing,
AI inference, A* pathfinding, cost calculations or PDF generation belong in
dedicated modules.

---

# 7. Canonical Geometry Is the Core Data Contract

The 2D editor, 3D viewer, routing engine and material estimator use one shared
geometry model:

```text
AI Detection → User Verification → Canonical Geometry
    ├──→ Konva 2D
    ├──→ Three.js 3D
    ├──→ Routing Engine
    └──→ Material Calculation
```

Never create independent geometry data for each module. Example shape:

```json
{
  "project_id": 15,
  "floor_id": 2,
  "coordinate_system": {
    "unit": "meter",
    "pixels_per_meter": 100
  },
  "walls": [],
  "rooms": [],
  "symbols": [],
  "routes": []
}
```

The schema may evolve through documented schema and API changes, but every
dependent module must stay synchronized.

---

# 8. Original Floor Plan Rule

Never overwrite or destructively edit the original uploaded floor plan. Store it
separately from processed and thresholded images, detection previews, AI result
JSON, 2D layout snapshots, 3D metadata and reports.

```text
storage/
├── uploads/
│   └── originals/
├── processed/
├── detections/
├── previews/
└── reports/
```

---

# 9. Supported Upload Formats

JPEG, JPG, PNG and PDF. Validate file extension, MIME type, file integrity, file
size, image dimensions and PDF page availability; never rely on the extension
alone. The original file stays unchanged after validation and processing.

---

# 10. AI Processing Pipeline

Keep the pipeline modular:

```text
Input Validation → PDF-to-Image Conversion when needed → Image Normalization
→ Page Quality Assessment → Whole-Page, Legend, and Overlapping Tile Views
→ Local OCR and Deterministic Line/Geometry Evidence
→ Local Multimodal Floor-Plan Interpretation → Strict Candidate-Schema Validation
→ Coordinate, Class, and Cross-Tile Fusion → Designer Review / Correction / Approval
→ Canonical Geometry Adaptation → Persist Versioned Results
```

Never put the full pipeline in one FastAPI endpoint function. The existing
G3/H1/I1–I4 services remain valid legacy components and possible specialist
evidence providers during migration. They do not prove that the end-to-end local
VLM pipeline is implemented.

---

# 11. Symbol Detection Rules

Initial symbol categories come from the approved VED symbol dataset, for example
power outlets, wall switches, lighting fixtures and data connection ports.

- Do not invent AI classes in application code, prompts or training targets that
  the approved VED symbol legend does not represent. The drawing-specific approved
  legend controls first; PEC references support review but never silently create
  project classes.
- The legacy YOLO confidence threshold is `0.50` and stays configurable.
- The VLM migration must not treat token probability or a self-reported score as a
  calibrated detection confidence. Use explicit evidence, deterministic validation,
  review state and the release metrics defined by the candidate contract.
- Low-confidence detections stay reviewable; never accept them silently. Useful
  states: `detected`, `confirmed`, `needs_review`, `corrected`, `manually_added`,
  `deleted`.
- When a user corrects a detection, keep the original AI class and confidence so
  accuracy can still be evaluated.

---

# 12. Detection Review Rules

AI results are suggestions until the Electrical Designer verifies them. The UI must
support: confirm detection, reject/delete detection, correct classification, move a
detected symbol, add a missing symbol.

User-corrected project geometry is the authoritative source for later 2D
rendering, 3D rendering, routing, material quantities, cost estimates and reports.
Never calculate final quantities from unverified raw AI output when verified
layout data exists.

Production uploads must not retrain or mutate model weights automatically.
Unannotated scans may enter a private intake corpus, but pseudo-labels become
training truth only after the VED AI Dataset Approver corrects and approves them.
Keep a project-separated frozen test set outside training and class design.

---

# 13. Konva 2D Rules

Use separate layers where practical:

1. Original blueprint
2. Walls
3. Room boundaries
4. Electrical symbols
5. Wiring
6. Conduits
7. Selection/editing UI

Never bake overlays into the uploaded blueprint image. Persist model coordinates,
not only temporary Konva node state. When the user moves a symbol:

```text
Konva interaction → Canonical geometry update → Backend persistence
→ 3D viewer consumes updated geometry
```

---

# 14. Three.js Rules

Geometric accuracy comes first. Floor scale, wall coordinates, wall height and
thickness, door/window positioning, electrical symbol placement, 2D/3D
synchronization and routing visualization must work before decorative furniture,
complex materials, photorealistic lighting, post-processing or visual effects.

Required camera capabilities: orbit, pan, zoom, reset view, top view, perspective
view.

---

# 15. 2D-to-3D Mapping Rules

| 2D | 3D |
|---|---|
| Wall line | Wall mesh |
| Room polygon | Floor area |
| Symbol coordinate | Device placement |
| 2D / canonical route points | Conduit/wire path |

Three.js never parses raw YOLO or VLM results.

```text
Correct:
Local VLM or legacy YOLO → Strict candidate validation and deterministic
normalization → Verified canonical geometry → Three.js

Avoid:
Local VLM / legacy YOLO → Three.js-specific detection logic
```

---

# 16. Electrical Routing Rules

Use A* or the project's selected spatial pathfinding for automated routes. Never
draw a direct diagonal line from the panel to a device.

- **Inputs** may include: panel position, device position, walls, room boundaries,
  obstacles, floor, elevation, vertical connectors, routing rules.
- **Outputs:** ordered route points, route segments, horizontal length, vertical
  length, total length, floor references, segment type, connected components.

---

# 17. Ceiling and Wall Routing Behavior

| Movement | Route |
|---|---|
| Horizontal | Ceiling/service level where applicable |
| Vertical | Up/down along or inside the relevant wall |
| Device drop | Ceiling/service route, then vertical wall drop |
| Device rise | Wall rise toward ceiling/service level |
| Cross-room | Ceiling/service-level paths, not arbitrary diagonals |

Do not invent electrical engineering rules the project does not define. Isolate an
ambiguous rule as configuration or mark it for professional validation instead of
guessing.

---

# 18. Multi-Floor Routing

Support explicit vertical connections between floors, using concepts such as
`floor_id`, `floor_number`, `elevation`, `vertical_connector`, `riser`,
`route_start` and `route_end`. Vertical movement adds to measured wire/conduit
length. Never shortcut through floors without a valid vertical connector.

---

# 19. Material and Pricing Rules

Material prices come from the database. Never hard-code official prices in React
components, JavaScript constants, FastAPI routes, AI modules, routing code or PDF
templates. Recommended data areas: `materials`, `material_prices`, `price_history`.

An estimate captures the unit price used at that moment. Later Admin price changes
must not silently modify earlier estimate totals.

---

# 20. Cost Calculation Rules

```text
line_total = quantity × captured_unit_price
```

Estimate inputs: verified symbol quantities, calculated wire lengths, calculated
conduit lengths, material mapping rules, stored material prices. Never cost from
visual Three.js mesh lengths when canonical route geometry is available.

The backend calculation is authoritative. The frontend displays backend results and
keeps no separate hidden calculation.

---

# 21. Database Rules

MySQL, SQLAlchemy, and PyMySQL once database connectivity is introduced. Do not
scatter raw SQL; use SQLAlchemy models, repository methods and service-layer logic.

MySQL is required. XAMPP is the preferred Windows local MySQL workflow but not a
production dependency. Host, port, user, password and database name stay
configurable through `DATABASE_URL`; never hard-code credentials.

```text
XAMPP Control Panel → Start MySQL → MySQL at the configured host and port
→ FastAPI → SQLAlchemy → PyMySQL driver → ved_electrical database
```

FastAPI connects directly to MySQL, not through phpMyAdmin. phpMyAdmin is optional
administration tooling; FastAPI needs neither Apache nor PHP.

SQLAlchemy models define the prototype schema. Development may initialize it with
`Base.metadata.create_all()`, and the database may be reset or recreated while the
schema is experimental. `create_all()` creates missing tables but never migrates or
transforms existing ones. Do not introduce Alembic, migration files or migration
commands in the prototype phase unless the user explicitly changes the
architecture. Production schema migration is deferred.

---

# 22. Core Database Areas

Tables may resemble: `roles`, `users`; `projects`, `project_floors`, `floor_plans`;
`processing_jobs`, `processed_images`; `rooms`, `walls`, `doors`, `windows`;
`symbol_legends`, `detected_symbols`, `manual_corrections`; `layout_versions`;
`electrical_panels`, `wiring_routes`, `route_segments`; `materials`,
`material_prices`, `price_history`; `estimates`, `estimate_items`; `reports`;
`audit_logs`.

Inspect the existing schema before creating a table that might duplicate a domain
concept.

---

# 23. Authentication and Authorization

Sign-in uses Admin-managed username/password accounts alongside OAuth 2.0 with
OpenID Connect, as the Client–Admin–Designer workflow requires. Both methods use
the existing signed server session.

- Store only salted, memory-hard password hashes.
- Link a Google identity only after an authenticated account-ownership check; never
  merge accounts by email alone.
- Do not introduce local JWT authentication.
- Access is invitation-only; never auto-create users from OAuth. Admin creates
  Designer or Client accounts with an initial username/password, and the user may
  link Google after signing in.
- Unmanaged legacy Designer/Client records need Admin setup. Existing explicitly
  assigned Admin identities keep bootstrap access.
- Removing a user's access revokes their sessions and both sign-in methods while
  keeping project authorship and estimate history.

Authentication and authorization stay separate:

```text
OAuth/OIDC → establishes the external user identity
Local MySQL user record → maps the external identity to VED
Application role → determines authorization inside VED
```

Required roles: `ADMIN`, `DESIGNER`, `CLIENT`. FastAPI enforces authorization;
hiding frontend controls is only a convenience. An OAuth/OIDC provider never
implicitly grants VED roles unless a future ticket explicitly defines and validates
that mapping.

- **DESIGNER:** open assigned clients and projects (Admin creates projects and
  assigns designers); upload floor plans; edit authorized project layouts; generate
  routes, estimates and reports.
- **ADMIN:** create client accounts and project information; associate projects
  with clients and assign designers; approve specific saved layouts and estimate
  snapshots for client publication; delete projects from active lists while keeping
  originals and history; manage users, symbol legends and materials; update
  material prices; inspect administrative records.
- **CLIENT:** read only the Admin-published layout and estimate versions for
  associated projects; manage their own sign-in methods; never access designer
  drafts or mutation endpoints.

Never trust user IDs, project owner IDs or role names supplied by the frontend
without server-side validation.

---

# 24. API Design Rules

Use resource-oriented APIs, for example:

```text
/api/auth
/api/users
/api/projects
/api/projects/{project_id}/floors
/api/projects/{project_id}/floor-plans
/api/floor-plans/{floor_plan_id}/process
/api/processing-jobs/{job_id}
/api/floor-plans/{floor_plan_id}/detections
/api/projects/{project_id}/layouts
/api/projects/{project_id}/routes
/api/materials
/api/projects/{project_id}/estimates
/api/projects/{project_id}/reports
/api/admin
```

Use Pydantic request and response schemas. Do not return raw SQLAlchemy models when
a response schema exists.

---

# 25. Processing Job Rules

Long-running AI work uses explicit job states: `queued`, `processing`,
`completed`, `failed`, `cancelled`. Do not hold a normal HTTP request open for a
long-running pipeline; the frontend checks job progress/status. Never pretend
progress is exact when the backend cannot measure it.

---

# 26. Error Response Rules

Use a consistent error structure where possible:

```json
{
  "error": {
    "code": "INVALID_FLOOR_PLAN",
    "message": "The uploaded floor plan does not meet processing requirements.",
    "details": {}
  }
}
```

Never expose to normal frontend users: database credentials, OAuth/OIDC client
secrets, provider tokens and authorization codes, Python stack traces, private
filesystem paths, model filesystem internals, or SQL errors containing sensitive
data.

---

# 27. Environment Configuration

Configuration comes from environment variables, for example:

```env
APP_ENV=development

API_HOST=0.0.0.0
API_PORT=8000

DATABASE_URL=mysql+pymysql://root:change_me@127.0.0.1:3306/ved_electrical

OAUTH_CLIENT_ID=change_me
OAUTH_CLIENT_SECRET=change_me
OAUTH_REDIRECT_URI=http://localhost:8000/api/auth/callback
OAUTH_DISCOVERY_URL=change_me
SESSION_SECRET=change_me

UPLOAD_DIR=storage/uploads
PROCESSED_DIR=storage/processed
REPORT_DIR=storage/reports

# Existing legacy comparison/rollback configuration
YOLO_MODEL_PATH=models/yolo/electrical-symbols.pt

# Planned local-VLM configuration; add only in the ticket that implements it
LOCAL_VLM_MODEL_PATH=models/vlm/base-model
LOCAL_VLM_ADAPTER_PATH=models/vlm/adapters/ved-approved
LOCAL_VLM_RUNTIME_URL=http://127.0.0.1:8081
LOCAL_VLM_ALLOW_NETWORK=false

FRONTEND_URL=http://localhost:5173
```

Never commit real credentials. Keep `.env.example` safe for public version control.

---

# 28. JavaScript Coding Rules

Use clear object shapes and consistent naming:

```javascript
export function normalizeWall(wall) {
  return {
    id: wall.id,
    start: {
      x: Number(wall.start.x),
      y: Number(wall.start.y),
    },
    end: {
      x: Number(wall.end.x),
      y: Number(wall.end.y),
    },
  };
}
```

Avoid TypeScript syntax such as:

```typescript
interface Wall {}
type Project = {}
const value: string = ""
function foo(input: Wall): Project {}
```

Validate at runtime where needed: Zod at frontend boundaries, Pydantic at backend
boundaries, explicit guards in JavaScript utilities. Do not add JSDoc type
complexity just to imitate TypeScript unless it clearly improves an existing module.

---

# 29. React Rules

Use functional components and hooks for local behavior. Do not put all project
state in one giant component; split features by responsibility (project workspace,
upload panel, processing status, detection review, 2D editor, 3D viewer, routing
controls, estimate panel, report panel). Keep API calls in dedicated API/service
modules, not scattered `fetch`/Axios calls in visual components.

---

# 30. State Management Rules

Use the simplest existing state strategy that satisfies the feature, and prefer
installed server-state tools for API-backed data. Check the repository before adding
a global state library.

Canonical project data persisted by FastAPI/MySQL is authoritative. Frontend state
may be optimistic or temporary but must sync with the backend for saved changes.

---

# 31. Testing Rules

Inspect the existing test setup before introducing a framework.

- **Backend:** pytest, plus the FastAPI test client / HTTPX where already used.
- **Frontend:** follow the existing setup. If none exists and a ticket requires one,
  keep the choice minimal and document it.

Important areas: authentication, authorization, upload validation, image
preprocessing, coordinate transformations, AI output normalization, 2D-to-3D
alignment, A* routing, horizontal/vertical/multi-floor route length, material
quantities, estimate calculations, historical price snapshots, report generation.

Never claim a test passed unless it was run.

---

# 32. Ticket-Based Development Rule

Split large features into small, isolated tasks. Never implement upload, AI, 2D,
3D, routing, costing and reports in one change. A ticket normally has one primary
responsibility, clear dependencies, explicit files/modules, acceptance criteria,
relevant tests and a defined stopping point.

When the requested task is complete, stop. Do not continue into the next roadmap
phase unless the user explicitly asks.

---

# 33. Acceptance Criteria Rule

Identify the task's acceptance criteria before editing. Afterwards report each
applicable criterion as `PASS`, `FAIL`, `NOT TESTED` or `BLOCKED`. Never mark
`PASS` from visual inspection alone when the criterion needs a build, test, API
call, schema-initialization check or calculation.

---

# 34. Required Agent Workflow

## Step 1 — Inspect

Read the relevant files first. Determine which feature owns the behavior, which
files implement it, the API/data contract, the database tables, the existing tests,
and what could break.

## Step 2 — Plan

Establish the smallest implementation plan. Do not rewrite unrelated modules.

## Step 3 — Implement

Make the smallest coherent change that satisfies the ticket.

## Step 4 — Verify

Run the relevant commands: frontend build and tests, backend tests, FastAPI
endpoint checks, schema-initialization checks when the ticket requires them, and
linting if configured.

## Step 5 — Report

Files changed, what changed, tests run, acceptance criteria status, known
limitations.

For a multi-ticket authorized sequence, publish a progress checkpoint after every
separately committed/merged ticket: branch and commit state, acceptance criteria,
focused/full verification, OpenAPI/table counts, data and original-file integrity,
documentation alignment, cleanup, warnings, the next ticket, and whether it has
started. A progress update never permits silently skipping a failed gate.

---

# 35. Do Not Perform Unrelated Refactors

When fixing one feature, do not rename unrelated files, rewrite the folder
structure, change API route naming globally, change database naming conventions,
replace installed libraries, migrate JavaScript to TypeScript, or replace FastAPI,
MySQL or the 2D/3D libraries unless the task requires it. Preserve working features.

---

# 36. Dependency Rules

Before adding a dependency:

1. Check whether an installed package already solves the need.
2. Confirm it belongs to the required tech stack.
3. Avoid large overlapping libraries.
4. Keep frontend dependencies in `frontend/package.json`.
5. Keep Python dependencies in the backend dependency file the project uses.
6. Document new required environment/system dependencies.

Never replace Konva or Three.js with another 2D/3D engine without explicit
instruction.

---

# 37. PDF Report Rules

Reports use stored project and estimate data and reference a specific
estimate/version. Downloading an old report never regenerates historical costs with
the newest material prices. Report language identifies outputs as planning and
estimation results. Never state or imply professional approval unless that approval
is explicitly stored and implemented as a real workflow.

---

# 38. Audit Rules

Important actions should be audit-ready, for example `USER_LOGIN`,
`PROJECT_CREATED`, `FLOOR_PLAN_UPLOADED`, `ANALYSIS_STARTED`, `ANALYSIS_COMPLETED`,
`ANALYSIS_FAILED`, `SYMBOL_CONFIRMED`, `SYMBOL_CORRECTED`, `SYMBOL_ADDED`,
`SYMBOL_REMOVED`, `ROUTE_RECALCULATED`, `PRICE_UPDATED`, `ESTIMATE_GENERATED`,
`REPORT_GENERATED`.

Never log passwords, OAuth/OIDC client secrets, provider tokens and authorization
codes, raw authentication tokens or private environment variables.

---

# 39. Performance Rules

Do not optimize blindly. Correctness comes first in geometry, AI result
persistence, 2D/3D alignment, routing, measurements and cost calculations.

- Avoid unnecessary React rerenders in large Konva/Three.js scenes.
- Do not rebuild the whole 3D scene for a trivial UI-only change when the structure
  supports targeted updates.
- Never reload the YOLO model or local VLM for every symbol, tile or request. Use a
  bounded, isolated local inference service with explicit startup, health, timeout
  and memory controls.

---

# 40. Security Rules

Always validate authentication, authorization, project ownership/access, uploaded
file type and path, database input, API request schema and admin-only actions.
Never trust the frontend for authorization.

- Prevent path traversal in uploaded filenames and file-serving endpoints.
- OAuth client secrets stay server-side. Never log OAuth/OIDC provider tokens,
  authorization codes or raw authentication tokens, or expose them to normal users.
- Validate OAuth callback state. Validate OIDC identity claims according to the
  selected provider.
- FastAPI enforces local authorization; hiding React controls is not enough.
- Keep secrets outside version control.

---

# 41. Development Priority

When several improvements are possible, prioritize:

1. Correct data model
2. Backend validation
3. Authentication / authorization
4. Original-file safety
5. Canonical geometry correctness
6. AI detection persistence
7. 2D accuracy
8. 3D alignment
9. Routing accuracy
10. Measurement accuracy
11. Cost-estimation accuracy
12. Report accuracy
13. UX refinement
14. Visual polish

Never choose visual polish over broken geometry or calculations.

---

# 42. MVP Boundary

The MVP is complete only when the whole workflow functions:

```text
Login → Create project → Upload plan → Process plan → Detect symbols
→ Review/correct detections → Save authoritative geometry → Render 2D
→ Render synchronized 3D → Calculate routes → Calculate material quantities
→ Generate estimate → Generate PDF report
```

Attractive individual screens do not make the project functionally complete.

---

# 43. When Requirements Are Ambiguous

Do not guess important domain behavior, especially electrical routing rules,
material conversion factors, safety allowances, wire sizing, conduit sizing,
engineering compliance rules, official company prices and AI model class mappings.
If the repository or ticket does not define the behavior, make it configurable,
document the gap, or ask.

---

# 44. Final Agent Principle

```text
Floor Plan → AI Interpretation → Designer Verification → Canonical Geometry
→ 2D + 3D Visualization → Spatial Routing → Material Quantification
→ Cost Estimation → PDF Report
```

Verified canonical project geometry is the shared source for downstream modules.
Raw AI detections, Konva-specific state and Three.js-specific state must never
become competing sources of truth.

Local multimodal output is advisory candidate data. It must pass a strict
application-owned schema and deterministic coordinate validation before a Designer
can approve it for canonical geometry. Wiring visibly copied from a drawing is
`observed`; later A*-generated wiring is `generated`. Never hallucinate observed
wiring when the scan has none.

Most importantly:

- Use JavaScript for the frontend; do not migrate to TypeScript.
- Use FastAPI for the backend.
- Keep 2D and 3D synchronized through shared geometry.
- Keep electrical-routing rules explicit and configurable.
- Preserve original uploaded floor plans.
- Keep cost calculations backend-authoritative.
- Keep private drawings and model training artifacts local and Git-ignored.
- Require VED review before pseudo-labels enter a training release.
- Version, evaluate and approve model adapters offline; never learn directly from a
  production request.
- Implement work as small, verifiable tickets.
