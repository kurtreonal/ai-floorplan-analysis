# VED Electrical Services

AI-driven floor plan analysis, 2D/3D visualization, electrical routing, material
quantification and cost estimation for VED Electrical Services.

> **New PC or onboarding?** Start with
> [`docs/MIGRATION_HANDOFF.md`](docs/MIGRATION_HANDOFF.md). It lists the private
> data Git doesn't carry (database dump, `.env`, uploaded drawings, detector
> weights) and how to restore it. AI agents: read [`AGENTS.md`](AGENTS.md) (rules).
> Claude Code also loads [`CLAUDE.md`](CLAUDE.md).

## Current Status (November 2026)

The local Client–Admin–Designer planning app works end to end:

- managed password and Google sign-in;
- Admin projects and assignments;
- floor-plan upload and AI room/wall/symbol/wiring proposals;
- Designer review and correction;
- a synchronized Konva 2D / Three.js 3D workspace and 3D Studio;
- A* routing and wiring;
- catalog-driven BOM pricing with brand/model selection;
- Admin publication to Clients, a contact inbox and PDF exports.

All outputs are **planning and estimation results**, not professionally approved
electrical designs.

- Active branch: `codex/vlm-localization-experiment`.
- Latest summary: [`docs/MIGRATION_HANDOFF.md` §6](docs/MIGRATION_HANDOFF.md#6-where-development-stands-as-of-5-november-2026).
- Integration checkpoint: [`docs/PUBLICATION_20261030.md`](docs/PUBLICATION_20261030.md).
- Production hosting: frontend-only on Vercel. The FastAPI backend runs locally.

## Developer Quick Start (Windows 11)

**Prerequisites:** Git, Python **3.13.7**, Node.js **22.19.0** (npm 10.9), and
XAMPP with MySQL/MariaDB on `127.0.0.1:3306`.

```powershell
git clone https://github.com/kurtreonal/ai-floorplan-analysis.git
cd ai-floorplan-analysis
git checkout codex/vlm-localization-experiment
```

1. **Configuration.** Copy `.env.example` to `.env` at the repo root and fill in
   `DATABASE_URL`, the OAuth keys, `SESSION_SECRET`, SMTP and storage paths. Copy
   `frontend/.env.example` to `frontend/.env.local` and set
   `VITE_AUTH_ENABLED=true`. Never commit either file.
2. **Database.** Create `ved_electrical` (utf8mb4) and an app user. On an existing
   install, restore the team's dump as in
   [`docs/MIGRATION_HANDOFF.md` §3.3](docs/MIGRATION_HANDOFF.md#33-restore-the-database).
   There is no first-Admin command for an empty database.
3. **Backend.**

   ```powershell
   cd backend
   py -3.13 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m app.core.schema   # create missing tables only
   ```

4. **Frontend.**

   ```powershell
   cd frontend
   npm.cmd ci
   ```

5. **Private assets.** AI symbol detection needs the Git-ignored trained weights
   in `storage/training/`. Uploaded drawings live in the folders the `.env` `*_DIR`
   keys point to. Copy both from an existing install.
6. **Git hooks.** Run `powershell -File scripts/install_git_hooks.ps1` once per clone.

**Run** in two terminals:

```powershell
# backend/
$env:APP_ENV='development'; $env:AUTO_START_INTERPRETATION_WORKER='true'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
# frontend/
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://localhost:5173/`. API docs: `http://localhost:8000/docs`.

**Verify:**

```powershell
backend\.venv\Scripts\python.exe scripts\validate_env.py
backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py   # needs the isolated ved_electrical_verify DB
```

```powershell
cd frontend; npm.cmd run lint; npm.cmd test; npm.cmd run build
```

In PowerShell use `npm.cmd`; the execution policy may block the `npm.ps1` shim.
Never run backend tests against the live database.

---

## Tech Stack

- **Frontend:** JavaScript/JSX (**not TypeScript**), React, Vite, React Router,
  Axios and/or TanStack Query, Konva.js / React-Konva, Three.js / React Three
  Fiber, React Hook Form, Zod.
- **Backend:** Python, FastAPI, Uvicorn, Pydantic, SQLAlchemy, PyMySQL, MySQL. The
  prototype creates missing tables through SQLAlchemy metadata. Alembic and
  production schema migrations stay deferred unless the architecture is explicitly
  changed.
- **AI / computer vision:** OpenCV; a locally hosted open-weight multimodal VLM
  chosen through a measured hardware and quality bake-off; Transformers plus
  PEFT/TRL for offline LoRA or QLoRA adapter training; local OCR/document parsing
  and optional specialist grounding helpers; NumPy; Pillow; PDF-to-image
  processing. Ultralytics YOLO remains the legacy benchmark and rollback during the
  controlled migration. A text-only LLM cannot replace image interpretation.

---

## Documentation Map

| File | Purpose | How to use it |
|---|---|---|
| `AGENTS.md` | Repository-wide coding and agent rules | Read first. These rules govern all work. |
| `CLAUDE.md` | Claude Code entry point (imports `AGENTS.md`) | Windows run and verify commands, and pitfalls. |
| `docs/MIGRATION_HANDOFF.md` | New-machine setup, private-data restore, current status | Read first on a new PC or at a handoff. |
| `docs/FUNCTIONAL_SPEC.md` | Requirements, modules, tickets, acceptance criteria, development order | Primary implementation plan; use the relevant ticket. |
| `docs/ARCHITECTURE.md` | FastAPI architecture, workflow, technology choices, APIs, database and AI design | When a ticket needs architectural context. |
| `docs/PRE_VLM_FOUNDATION_PLAN.md` | Evidence-backed non-model foundations required before U1 | Governing PRE0–PRE12 ticket plan. |
| `docs/LOCAL_VLM_MIGRATION_PLAN.md` | Local multimodal model selection, private corpus workflow, training, evaluation, rollout, U1–U14 tickets | Governing plan for the AI migration. |
| `docs/CODEX_PRE_VLM_FOUNDATION_PROMPT.md` | Ready-to-paste Codex execution prompt | Implements and publishes PRE0–PRE12 with progress checkpoints. |
| `docs/CODEX_U_VLM_MIGRATION_PROMPT.md` | Complete U1–U14 execution handoff | Per-ticket publication, human/data gates, final release evidence. |
| `docs/FLOOR_PLAN_INTERPRETATION_CANDIDATE_V1.md` | Strict U2 advisory machine-output contract | Host provenance, source-pixel evidence, validation, future review/projection identities. |
| `docs/PRE_VLM_READINESS_REPORT.md` | Consolidated PRE12 verification and stopping evidence | Confirms the non-model gate; does not authorize U1 or model work. |
| `docs/decisions/0001-canonical-geometry-compatibility.md` | Accepted K1/versioned-extension compatibility decision | Binding input for U2 and U11 contracts. |
| `docs/THESIS_SOURCE.md` | Markdown conversion of the original thesis/source manuscript | Reference for scope and academic requirements only. Its Flask references are not implementation instructions; the app uses FastAPI. |

When documents disagree, this priority applies:

```text
1. Current user instruction / active ticket
2. AGENTS.md
3. docs/FUNCTIONAL_SPEC.md
4. docs/ARCHITECTURE.md
5. docs/PRE_VLM_FOUNDATION_PLAN.md for PRE0-PRE12 work
6. docs/LOCAL_VLM_MIGRATION_PLAN.md for U1-U14 work
7. docs/THESIS_SOURCE.md
```

---

## Core System Flow

```text
Login
  ↓
Create/Open Project
  ↓
Upload Floor Plan
  ↓
Validate and Preserve Original File
  ↓
Page Rendering, Image Normalization, and Quality Assessment
  ↓
Multi-Resolution Pages/Tiles plus OCR and Line Evidence
  ↓
Local Multimodal Floor-Plan Interpretation
  ↓
Strict Candidate Validation and Fusion
  ↓
Designer Review, Correction, and Approval
  ↓
Canonical Geometry
  ├──→ Konva 2D Editor
  ├──→ Three.js 3D Viewer
  ├──→ A* Spatial Routing
  └──→ Material Quantification
              ↓
        Cost Estimation
              ↓
          PDF Report
```

Verified canonical geometry is the single source of truth for 2D, 3D, routing,
material quantities, estimates and reports.

The local model produces advisory candidate JSON, never canonical geometry or
renderer state. Observed wiring copied from a drawing is recorded separately from
any system-generated A* route. If no wiring is visibly supported, the model must
return an empty observed-route collection.

---

## How to Work With Codex

Work is ticket-based. For each ticket:

1. Read `AGENTS.md`.
2. Read the relevant ticket in `docs/FUNCTIONAL_SPEC.md`.
3. Read only the relevant parts of `docs/ARCHITECTURE.md` when needed.
4. Inspect the repository before changing files.
5. Implement only the current ticket.
6. Run the required verification/tests.
7. Report each acceptance criterion as `PASS`, `FAIL`, `BLOCKED` or `NOT TESTED`.
8. Continue only within an explicitly authorized sequence, after the current
   ticket passes and is published; otherwise stop.
9. Review the diff before committing.
10. Commit the completed ticket before starting the next.

Example request:

```text
Implement TICKET A1 from docs/FUNCTIONAL_SPEC.md.

First read AGENTS.md and the relevant ticket.
Inspect the repository before making changes.

Implement only A1.
Do not begin A2 or later tickets.

Run the required verification and report:
- files changed
- commands/tests run
- each acceptance criterion as PASS/FAIL/BLOCKED/NOT TESTED
- known limitations
```

For larger or risky tickets, ask first for an inspection-only plan.

---

## Roadmap Position

Implemented: A1–A4, B1–B5, C1–C6, D1–D4, E1–E4 with the E3A project-floor
prerequisite, F1–F4, G1–G3, H1–H3, I1–I4, J1 with the J1A review-image
prerequisite, J2, J3 with the J3A approved-symbol-legend prerequisite, J4, J5,
K1–K5 and L1–L5. M-series and later application epics remained unimplemented at
that checkpoint (see Current Status for later work).

Pre-VLM foundations, all complete:

- PRE0: maintained migration docs and a privacy-focused Git ignore baseline.
- PRE1 floor-plan and PRE2 bounded processing-job history discovery.
- PRE3 reload-safe workspace reconciliation.
- PRE4 immutable source/page identity; PRE5 derived-artifact provenance.
- PRE6 Designer-reviewed elevation/scale settings; PRE7 legend administration.
- PRE8 conditional/idempotent layout saving; PRE9 engine-neutral execution controls.
- PRE10 dataset-approver authority; PRE11 canonical compatibility decision.
- PRE12's readiness gate passes, published in `docs/PRE_VLM_READINESS_REPORT.md`.

U1 requirements measurement is published in `docs/U1_HARDWARE_PRIVACY_BASELINE.md`.
U2 implements the strict advisory candidate contract without selecting or running
a model. Later U work and pending real-data/model gates are in
`docs/U_VLM_PROGRESS.md`. L2–L5 were authorized and completed on 2026-09-19;
later epics were outside that authorization.

---

## Inputs Needed by Later Tickets

- Approved VED electrical symbol legend/classes
- Representative private VED-approved scanned floor plans, kept Git-ignored
- Drawing-specific legends and traceable PEC 2017/2020 reference metadata
- A VED-reviewed gold validation/test subset with symbols, structure, scale, and
  observed wiring where present
- A locally evaluated base VLM and a versioned VED LoRA/QLoRA adapter release
- Official material catalog and company pricing data
- Validated electrical routing/domain rules
- UI/Figma references if the frontend must match an approved design

Users may upload ordinary unannotated scans for inference and corpus intake, but
raw scans are not supervised training truth. Model pseudo-labels must be reviewed,
corrected and approved before entering a training or evaluation release.
Production uploads never update model weights automatically.

---

## Repository Structure

| Directory | Responsibility |
|---|---|
| `frontend/` | React and Vite frontend. |
| `backend/` | FastAPI backend. |
| `storage/` | Runtime uploads and generated artifacts; contents are not committed. |
| `docs/` | Functional, architecture and project documentation. |
| `models/` | Local AI model artifacts and related resources. |
| `scripts/` | Development and operational helper scripts. |

```text
ved-electrical-services/
├── AGENTS.md
├── README.md
├── docs/
│   ├── FUNCTIONAL_SPEC.md
│   ├── ARCHITECTURE.md
│   ├── PRE_VLM_FOUNDATION_PLAN.md
│   ├── LOCAL_VLM_MIGRATION_PLAN.md
│   ├── CODEX_PRE_VLM_FOUNDATION_PROMPT.md
│   └── THESIS_SOURCE.md
├── frontend/
├── backend/
├── models/
├── storage/
├── scripts/
├── docker/
├── .env.example
├── .gitignore
└── docker-compose.yml
```

Folders that don't exist yet are created by the ticket that needs them, not
pre-filled with unrelated code.

---

## Important Boundaries

- Frontend uses JavaScript/JSX, not TypeScript. Backend uses FastAPI, not Flask.
- Original uploaded floor plans stay unchanged.
- AI detections need Designer review before becoming authoritative geometry.
- 2D and 3D share the same canonical geometry.
- Electrical routing rules are explicit and validated, never guessed.
- Material prices come from the database; historical estimates keep the price
  snapshot used when generated.
- Generated layouts and estimates are planning outputs that still need appropriate
  professional validation.

---

## Production Deployment Checklist

The Vercel project deploys the static React frontend only. Production sign-in also
needs a separately deployed HTTPS FastAPI backend; never point a public frontend
build at `localhost`.

Before deploying:

- Use a dedicated production environment and database; never reuse local XAMPP credentials.
- Set `APP_ENV=production` and `APP_DEBUG=false` explicitly on the backend host.
- Generate unique production `OAUTH_CLIENT_SECRET` and `SESSION_SECRET` values; never prefix secrets with `VITE_`.
- Keep `VITE_AUTH_ENABLED=false` for a frontend-only Vercel deployment. Set it to `true` only when a public HTTPS FastAPI backend is ready, and then set `VITE_API_BASE_URL` in Vercel to that origin before building.
- Set `FRONTEND_URL` and `CORS_ALLOWED_ORIGINS` to the exact public frontend origin; never use `*` with credentialed requests.
- Register the exact production `/api/auth/callback` HTTPS URL with the OAuth/OIDC provider.
- Keep database, OAuth and session secrets only in the platforms' encrypted environment settings.
- Run `python scripts/validate_env.py`, backend tests, frontend lint and the frontend production build.
- On the deployed origins, confirm `/health`, login, callback, `/api/auth/me`, role authorization, logout, and `401` after logout.
- Inspect the built bundle for `localhost`, private URLs, source maps and secret names.
- Confirm HTTPS, HSTS, credentialed CORS, secure cookies, logging redaction and rollback procedures.

Repository protection:

- Enable GitHub secret scanning and push protection under **Settings → Security → Code security and analysis**.
- Protect `main` under **Settings → Branches**: require pull requests, at least one approval, dismissal of stale approvals, conversation resolution, and the `Environment validation` and `Secret scan` checks.
- Enable the tracked pre-commit hook once per clone: `powershell -File scripts/install_git_hooks.ps1`.
- Treat automated scanning as defense in depth. Rotate any exposed credential immediately, even after removing it from Git history.

Local OAuth development stays enabled through the ignored `frontend/.env.local`:

```env
VITE_AUTH_ENABLED=true
VITE_API_BASE_URL=http://localhost:8000
```

---

## Development History

The record of earlier checkpoints (September–October 2026). A module described
here as "not implemented" was so at the time; later work has superseded it. For
the current state see Current Status and `docs/MIGRATION_HANDOFF.md`.

### Development Status (historical, September 2026)

**Roadmap implemented through M7; the PRE0–PRE12 readiness gate passes.**

- **M1–M7 routing (2026-09-19):** open a saved floor's **3D planning workspace →
  Electrical routing → Generate / recalculate route**. Enter panel coordinates,
  absolute elevations, a saved target and wall attachments where needed. Results
  use obstacle-aware A*, are versioned in MySQL and display in saved 2D/3D views.
  Reload to fetch the latest route; changed layouts need recalculation. The form
  handles one floor; the typed routing API also supports aligned multi-floor risers
  and extra obstacles. No quantities, costing or professionally approved designs.
  Manual visual acceptance was pending user testing. Public Vercel deployment stays
  frontend-only.
- **L2–L5 (2026-09-19):** render saved metric floor/room geometry, verified walls
  and confirmed/manual symbol markers. Open the 3D viewer, use **Compare saved 2D
  layout**, save edits, then **Reload saved layout** in 3D. Both views read the same
  versioned canonical snapshot. U11 extended snapshots are read-only in the base
  editor; use interpretation review to keep their extra data. Routing, costing,
  model-quality acceptance and a hosted backend were not complete.

The backend then exposed 34 OpenAPI operations. The repository included:

- repository and environment foundations; a React/Vite JavaScript frontend and FastAPI backend;
- SQLAlchemy/PyMySQL connectivity and the twenty-three-table MySQL prototype schema;
- OAuth 2.0/OpenID Connect authentication with signed local sessions;
- database-authoritative `ADMIN` and `DESIGNER` roles;
- project create/list/detail APIs and the project dashboard; project-floor list/create APIs;
- JPEG, PNG and PDF validation; collision-safe original-file storage with compensating cleanup;
- the floor-plan upload API and workspace upload UI;
- ownership-aware floor-plan discovery with safe metadata and an optional project-floor filter;
- processing-job records with constrained status and progress fields;
- an owning-Designer start-processing API that creates a durable queued job, and a
  read-only status API for owning Designers and Admins;
- a Designer status UI with sequential, abortable polling and safe terminal-state
  retry for uploads returned in the current session;
- engine-neutral processing claim, bounded lease, named-stage heartbeat,
  attempt/retry recovery and owning-Designer cancellation, without a worker or
  automatic AI/CV execution;
- history-preserving, Admin-managed VED AI Dataset Approver authority with a
  privacy-reduced current-assignment view and no dataset review decisions yet;
- backend PDF-to-PNG conversion through bundled PDFium (`pypdfium2`), with safe
  job-failure persistence and separate derived storage;
- Pillow image normalization of uploaded JPEG/PNG images and G1 pages into
  metadata-free RGB PNG input for G3;
- isolated OpenCV preprocessing and deterministic wall-line detection;
- explicit pixel-to-meter wall-coordinate normalization;
- atomic persistence and read-only retrieval of detected or verified wall geometry
  with floor-plan and processing-job provenance;
- isolated YOLO model loading and validated in-memory symbol inference from G3
  binary images;
- immutable confidence classification and processing-job-versioned symbol persistence;
- an ownership-aware, read-only detection-results API with explicit symbol-job
  version selection and current wall geometry;
- an authenticated, read-only review-image API serving the G2 normalized RGB PNG
  aligned with wall and symbol pixel coordinates;
- a protected, read-only React-Konva review canvas with separate blueprint, wall,
  symbol and selection layers plus accessible inspection;
- append-only, owner-scoped Designer confirm/reject decisions with immutable
  machine provenance, latest-review retrieval and a distinct visible rejected state;
- a database-backed, active-only approved symbol legend catalog behind an
  authenticated read-only API. No production VED classes are guessed or seeded, so
  an empty catalog validly returns an empty array;
- append-only, owner-scoped classification corrections from that catalog, keeping
  the original AI provenance and returning the latest corrected class as
  authoritative;
- owner-scoped, idempotent placement of missing symbols from the catalog on the
  normalized review image, with separate manual provenance, J1 retrieval and a
  source-pixel authoritative-symbol handoff;
- a versioned, renderer-independent canonical geometry contract with strict Python
  and JavaScript validation, pure H2-wall/J5-symbol adapters, explicit floor
  elevation and one shared cross-runtime fixture;
- an accepted canonical-compatibility decision: K1 version 1 stays native and
  strict, Python and JavaScript share a version matrix, and an additive version-2
  extension is reserved for approved source-plane references, openings, panels,
  optional symbol orientation/bounds, and observed/generated route provenance;
- append-only canonical layout snapshots with per-floor sequential versions, one
  nullable current marker, reconstruction validation and transactional
  current-version switching;
- an ownership-aware layout API returning the current snapshot and letting an
  owning Designer conditionally save a complete validated K1 document as the next
  K2 version, without touching the original floor-plan file;
- a protected canonical 2D layout page with strict K3 GET validation, responsive
  meter-to-source-pixel rendering, six stable React-Konva layers, accessible
  visibility controls, and aligned-blueprint loading only when processing-job
  provenance is unambiguous;
- detected/manual symbol selection and Designer-only repositioning by drag or
  accessible meter inputs, with explicit save/cancel and K3 append-only persistence;
- a protected, lazy-loaded Three.js/React Three Fiber viewer at
  `#/app/projects/{project_id}/floors/{project_floor_id}/viewer-3d`: demand-rendered
  saved room/floor surfaces, verified walls and symbol markers, orbit/pan/zoom,
  top/perspective views, reset and reload, WebGL fallback and error isolation.
  Missing wall dimensions block metric 3D.

Work continues incrementally through the tickets in `docs/FUNCTIONAL_SPEC.md`. The
September demo brought forward only the bounded floor/wall/symbol rendering subset
of L2–L5; the full tickets, routing, estimation and reporting were incomplete.

The approved AI direction is a **locally hosted multimodal vision-language model
(VLM)** rather than a YOLO-only production pipeline. The I1–I4 YOLO code is the
implemented baseline and stays available for comparison and rollback until the
local-VLM migration gates pass. Architecture, training method, privacy controls,
evaluation gates and the isolated U1–U14 tickets are in
[`docs/LOCAL_VLM_MIGRATION_PLAN.md`](docs/LOCAL_VLM_MIGRATION_PLAN.md). This
decision does not mean a VLM runtime or trained adapter is present.

PRE0–PRE12 close the non-model foundations in
[`docs/PRE_VLM_FOUNDATION_PLAN.md`](docs/PRE_VLM_FOUNDATION_PLAN.md); the execution
handoff is
[`docs/CODEX_PRE_VLM_FOUNDATION_PROMPT.md`](docs/CODEX_PRE_VLM_FOUNDATION_PROMPT.md).
The U1–U14 handoff is
[`docs/CODEX_U_VLM_MIGRATION_PROMPT.md`](docs/CODEX_U_VLM_MIGRATION_PROMPT.md). One
explicit authorization may cover that sequence, but implementation, verification,
publication and reporting stay separate per ticket. Its active section 0
authorizes the bounded demo rendering subset, not the remaining 3D, routing,
estimation or report epics.

### Local September demo startup

Admins open **Manage symbol legends** on the project dashboard to add classes from
reviewed drawing legends or to activate/deactivate entries. Designers use active
classes in correction controls. Registering a class neither trains a detector nor
approves project geometry.

The U4 offline reference-pack command and its private provenance requirements are
in `backend/README.md`. It snapshots approved catalog state but cannot create
classes, approve unknown glyphs or expose private references.

Start configured MySQL first, then use two PowerShell terminals. The backend
environment and frontend dependencies must exist; the CV provider needs no
downloaded weights. Never start a second server on an occupied port.

```powershell
# API
cd backend
$env:APP_ENV = 'development'
$env:AUTO_START_INTERPRETATION_WORKER = 'true'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
# Frontend
cd frontend
$nodeDir = Join-Path $env:LOCALAPPDATA 'Programs\node-v22.19.0-win-x64'
$env:Path = "$nodeDir;$env:Path"
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

1. Open `http://localhost:5173/`, sign in as the owning Designer, create/select a
   project and floor, upload a readable PNG/JPEG/PDF and click Analyze.
2. The auto-started durable worker processes the job's selected pages (all known
   pages when no narrower selection is requested) and records a separate outcome
   per page.
3. Open **Review floor-plan proposals**. The workspace starts with rooms over the
   original image. Select a room to move its corner handles, add a missing room, or
   exclude a wrong proposal.
4. **3D · Draft preview** shows the same draft boundaries as raised outlines at a
   relative display height, so it needs no scale approval or legend. **Save
   unfinished draft** keeps edits for later. Wall and symbol layers are optional
   for previewing rooms.

Accepted symbols need an approved active VED legend entry, configured by an
authorized Admin through the legend API. An empty catalog blocks symbol mapping;
the demo seeds no invented classes.

For an approved measured layout, use **Review scale and elevation** on the project
page to approve scale for the exact normalized dimensions and the floor elevation.
On the review page enter wall height/thickness, record notes, explicitly approve
placements, save the review revision, then save the shared canonical layout. Open
2D or 3D from the saved result; a symbol moved and saved in 2D appears at the same
persisted position after reloading 3D. Human review and browser demonstration were
pending; measured counts and remaining gates are in `docs/U_VLM_PROGRESS.md`.

### Local workspace UI (September 28)

The authenticated app adopts the reference design's sidebar and canvas-first
tool/canvas/inspector layout, keeping VED's charcoal/orange/cyan/cream palette and
Space Grotesk/IBM Plex fonts. JavaScript shadcn/ui-style Button, Input and Sheet
components use Radix primitives, Tailwind (already installed), Lucide icons, CVA
and class-merging utilities. No new rendering or state engine.

- **Projects:** metadata search, backend-status filtering, last-update/name sorting.
- **Saved 2D:** Select/Pan/Zoom/Fit change only the viewport; coordinate edits
  still need conditional versioned saves. Sidebar links cannot bypass the
  unsaved-position guard. Read-only extension protections remain.
- **Saved 3D:** camera tools and the provenance inspector use the same canonical
  snapshot; visual mounting defaults change neither canonical coordinates nor
  approvals.
- **Proposal review:** vertical Select/Pan/wall/device tool rail, floating viewport
  controls and a persistent 2D/3D inspector. Devices show detector names as
  proposals, or their linked VED legend names. Drag, classify, remove, undo/redo,
  save draft and reload keep the original candidate and review history. New devices
  stay unresolved until reviewed. Removal stores a rejected record, not a
  destructive delete. Strict saves exclude visual metadata and keep untouched
  review extension layers.
- **3D equipment:** schematic troffer/linear and round fixtures,
  faceplates/switches, panel cabinets, alarms/detectors and pull stations replace
  generic spheres. Unknowns stay neutral glyphs; homeruns are annotations, not
  equipment. Draft planar dragging updates the same source-pixel positions as 2D.
  Typical-size presets place 600 × 1200 mm troffers at wall-top height, outlets at
  0.3 m, switches at 1.2 m and panels at 1.5 m; these are illustrative defaults,
  not stored specifications. Unscaled drafts expose adjustable page-length and
  wall-height settings (defaults 40 m / 3 m); saved layouts keep metric scale.
  Show/Hide roof toggles a preview cover, hidden at first. Room footprints are
  preferred; the wall-envelope fallback infers no courtyards or roof openings.
- **Connect walls:** undoable source-pixel repair joins nearby T/corner
  intersections and merges overlapping collinear segments. Rejected duplicates keep
  their IDs; original candidates stay unchanged. Save draft persists the repair for
  both views. Doorway gaps and distant gaps are not bridged automatically. Manual
  wall tools also snap endpoints onto segment interiors.
- **Cost estimation:** project sidebar or `#/app/projects/{id}/estimates`. Captured
  backend totals/history and explicit material/conductor mappings use the estimate
  APIs. Admin is read-only; stale routes and unpriced materials cannot produce a
  valid snapshot. Uncertain saves retry with the same request identity.

Dependencies are in `frontend/package.json`; run `npm.cmd ci` in `frontend` on a
new checkout. Browser visual acceptance was pending a connected session; frontend
tests do not prove WebGL or responsive appearance in a real browser. This UI task
changed no backend schema or API.

### Limitations at the September checkpoint

- PRE1–PRE3 recover persisted floor plans and bounded processing-job history after
  reload and resume active polling.
- Designer upload cards start processing and poll status. The bounded September
  demo worker claims queued jobs through PRE9, validates the unchanged original,
  normalizes page 1, runs local deterministic OpenCV room, wall and circular-symbol
  proposals, and stores one immutable U2 candidate. It is a separately started
  local process, not an external queue or upload-triggered task. Other PDF pages
  are not processed.
- The unified demo review keeps machine proposals separate from append-only
  Designer revisions. Accepted symbols need a live approved VED legend; exact
  scale, floor elevation, wall thickness and wall height need explicit review
  before the server can create a shared K1/K2 canonical snapshot.
- **G1** converts one selected PDF page to a separate PNG when backend code calls
  it; F2 does not invoke it. Pages are one-based, page 1 is the default, default
  resolution 150 DPI.
- **G2** normalizes uploaded JPEG/PNG images or a validated G1 page when called
  directly: applies EXIF orientation, composites transparency onto white, converts
  to RGB PNG, never upscales, and caps the longest edge at 4096 pixels. No worker
  invokes it. PRE5 registers G1/G2 provenance in `processing_artifacts`; U7 must
  keep higher-resolution evidence separately instead of upscaling this reference.
- **G3** runs grayscale, median denoising, optional Gaussian blur and Otsu or fixed
  binary thresholding on a validated G2 PNG. Debug images are optional and isolated
  under `storage/processed/preprocessed`. No worker invokes it, and it does no wall
  detection or YOLO inference.
- **H1** detects unverified straight wall-line candidates from G3's in-memory
  binary image (Canny edges, probabilistic Hough transform), with top-left-origin
  pixel coordinates and deterministic IDs. Results are not persisted, scaled,
  merged into walls or rendered.
- **H2** converts those candidates to meters when the caller supplies
  `pixels_per_meter`; raw pixels stay attached for overlay alignment. Scale is never
  inferred from PDF DPI. Results stay machine candidates, not verified geometry.
- **H3** atomically replaces and retrieves the current detected wall set for a
  floor plan without rerunning OpenCV. It rejects truncated geometry and never
  overwrites verified walls. No HTTP API, review UI, status workflow, worker
  integration, room geometry or complete K1 geometry.
- **I1** lazily loads and caches a local `.pt` model from `YOLO_MODEL_PATH`.
  Relative paths resolve from the repository root; the default example is
  `models/yolo/electrical-symbols.pt`. No trained weights are committed; a missing
  or invalid model gives a controlled, sanitized loader error without blocking
  startup. Classes come from trained-model metadata; none are hard-coded.
- **I2** consumes `PreprocessedImage.thresholded`, validates its binary pixel
  contract and passes a separate contiguous three-channel copy to YOLO with
  `conf=0.0` and `max_det=300`. Immutable predictions keep processed-image pixel
  coordinates, dynamic class ID/name, original confidence, bounding box and derived
  center. Empty inference succeeds; reaching the cap is explicit. Success leaves the
  job unchanged; failure stores only `Floor-plan symbol inference failed.` No
  confidence filtering, persistence, route, worker, UI or automatic pipeline; I3
  owns classification.
- **I3** classifies every I2 prediction against the configured threshold (default
  `0.50`). Confidence at the threshold becomes `detected`; lower becomes
  `needs_review` and is kept. Order, exact confidence, class/geometry, image
  dimensions and detection-limit metadata stay unchanged. In-memory only; no job
  transition, API, worker or review UI.
- **I4** persists complete classified results in `detected_symbols`, keyed by
  processing job as an analysis version. Same-job reruns replace atomically, newer
  jobs keep older versions, and empty results clear only their own job. Original
  class, confidence, pixel geometry, threshold, order, image and detection-limit
  provenance stay retrievable without rerunning I1–I3. No correction workflow, job
  completion, worker or review UI.
- **J1** exposes stored results at
  `GET /api/floor-plans/{floor_plan_id}/detections?processing_job_id={job_id}`.
  Owning Designers and Admins read the exact requested symbol-job version; walls
  remain H3's current set with their own job provenance. Empty results return empty
  arrays. No AI rerun, file write, state change or review action.
- **J1A** serves the G2 normalized blueprint at
  `GET /api/floor-plans/{floor_plan_id}/review-image?processing_job_id={job_id}`,
  validating the authorized job and RGB PNG without creating or changing a file.
- **J2** uses `konva` and `react-konva` to show that blueprint with current H3
  walls and the explicit J1 symbol-job version: read-only selection,
  status/confidence inspection, an accessible DOM table, responsive shared scaling,
  safe retries, and request/object-URL cleanup.
- **J3** adds
  `PUT /api/floor-plans/{floor_plan_id}/detections/{detected_symbol_id}/review`
  with a required `processing_job_id` query. Owning Designers append `confirmed` or
  `deleted` decisions; identical repeats are idempotent and reversals append a new
  sequence. J1 returns only the latest review; the original machine status, class,
  confidence, geometry and timestamps stay unchanged. Reviewed same-job I4 results
  cannot be replaced.
- **J3A** adds the tenth prototype table, `symbol_legends`, and authenticated
  `GET /api/symbol-legends` for Designers and Admins, returning only active rows in
  deterministic class order. No approved production VED classes are committed, so
  the live catalog may be empty. PRE7 implements the P3 Admin API with append-only
  actor/time history; P4 owns the future management UI.
- **J4** adds the eleventh table, `detection_class_corrections`, and a
  Designer-only classification PUT. Corrections append old/new class snapshots,
  keep the original AI class and are independent of J3 decisions. J1 returns the
  latest correction and authoritative class. Choosing the current class is
  idempotent; returning to the original class removes no history and makes the
  original authoritative again. Correction history blocks same-job I4 replacement.
  The review UI loads active legend values and disables correction when the catalog
  is empty. J5 extends replacement protection to manual symbols.
- **J5** adds the twelfth table, `manual_symbols`, and owning-Designer
  `POST /api/floor-plans/{floor_plan_id}/manual-symbols`. Placement needs an active
  approved legend and uses the exact J1A RGB PNG dimensions as source-pixel
  authority. Retry UUIDs make identical requests idempotent; conflicting reuse
  returns `409`. J1 returns manual records in a separate `manual_symbols` array.
  Confirmed detections with J4 authoritative classes, plus all manual records, feed
  a renderer-independent source-pixel handoff for K1. With no seeded classes, an
  empty catalog disables placement.
- **K1** defines canonical schema version 1 for one project floor: shared walls,
  rooms, authoritative symbols, routes, coordinate metadata and an explicit,
  non-inferred floor elevation. Pure backend/frontend adapters only; no API,
  database column, renderer or persistence. See `docs/geometry.md`.
- **K2** adds the thirteenth table, `layout_versions`. Its backend service stores
  complete K1 documents as append-only JSON snapshots, assigns positive sequential
  versions while locking the project-floor row, and keeps exactly one current
  snapshot per floor via `TRUE`/`NULL` markers. History and prior geometry survive
  marker changes. No HTTP operation, editor, renderer, or change to originals.
- **K3** exposes the current snapshot at
  `GET /api/projects/{project_id}/floors/{project_floor_id}/layouts` to the owning
  Designer or an Admin. The matching `POST` takes a complete K1 document in PRE8's
  expected-version/idempotency envelope from the owning Designer and creates the
  next K2 snapshot. No history or current-version-selection operation.
- **K4** adds the protected read-only route
  `#/app/projects/{project_id}/floors/{project_floor_id}/layout`, rendering the
  current K3 snapshot in six always-mounted layers: blueprint, walls, rooms,
  symbols, wiring/conduit previews, and a separate selection/editing UI layer (K5
  uses it for non-authoritative selection outlines). Layer toggles are
  presentation-only and never alter canonical data or call K3 `POST`.
- K4 shows the J1A aligned review image only when every non-null wall/symbol
  processing provenance value identifies one safe job and the decoded image
  dimensions exactly match the canonical source plane. Missing or mixed provenance
  leaves a neutral blueprint layer and an accessible warning; guaranteed display
  needs a later explicit blueprint-source contract.
- **K5** lets an owning Designer select and reposition confirmed detected or manual
  canonical symbols. Dragging and accessible X/Y meter inputs update an immutable
  draft K1 document; an explicit save sends the complete document through K3 and
  adopts the returned append-only K2 version. Admins may inspect/select but not
  move or save. Walls, rooms, routes, scale, elevation, floor identity,
  class/status/provenance, deletion, resizing, undo/redo, 3D and routing are
  outside K5.
- **PRE8** wraps K3 POST geometry with the version the edit was based on and a
  client UUIDv4. The server locks the floor, rejects stale saves with a sanitized
  `409`, and records an identical retry once in `layout_save_requests`; conflicting
  UUID reuse is also `409`. K5 keeps the same UUID across uncertain reconciliation
  and retry.
- `ultralytics-opencv-headless` is AGPL-3.0 with a separate Enterprise license
  option. Review licensing before commercial or production deployment.
- **L1** introduced the empty viewer foundation. DEMO-3 reads the saved K1 layout
  and renders floor/room surfaces, verified walls and symbol markers. L2–L5
  complete saved base-geometry rendering and explicit reload with tested coordinate
  mapping. Openings and production reconstruction quality are out of scope.
- The Konva 2D layout repositions canonical symbols only; other geometry is
  read-only. `project_floors` has no elevation column; PRE6 persists reviewed
  elevation and page-scale revisions separately, and each K2 snapshot keeps its
  explicit elevation inside its canonical document.
- Routing, BOM/costing and PDF export have since been implemented; see Current
  Status.
- The Vercel deployment is frontend-only unless a separately hosted HTTPS FastAPI
  backend is configured.
