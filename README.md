# VED Electrical Services

AI-driven floor plan analysis, 2D/3D visualization, electrical routing, material quantification, and cost estimation system for VED Electrical Services.

> **Moving to a new PC or onboarding?** Start with
> [`docs/MIGRATION_HANDOFF.md`](docs/MIGRATION_HANDOFF.md). It lists the
> private data Git doesn't carry (database dump, `.env`, uploaded drawings,
> detector weights) and how to restore it. AI agents: read [`AGENTS.md`](AGENTS.md)
> (rules). Claude Code also loads [`CLAUDE.md`](CLAUDE.md).

## Current Status (November 2026)

The local Client–Admin–Designer planning app works end to end: managed
password and Google sign-in, Admin projects and assignments, floor-plan upload,
AI room/wall/symbol/wiring proposals, Designer review and correction,
synchronized Konva 2D / Three.js 3D workspace and 3D Studio, A* routing and
wiring, catalog-driven BOM pricing with brand/model selection, Admin
publication to Clients, a contact inbox and PDF exports. All outputs are
**planning and estimation results**, not professionally approved electrical
designs.

- Active branch: `codex/vlm-localization-experiment`.
- Latest summary: [`docs/MIGRATION_HANDOFF.md` §6](docs/MIGRATION_HANDOFF.md#6-where-development-stands-as-of-5-november-2026).
- Integration checkpoint: [`docs/PUBLICATION_20261030.md`](docs/PUBLICATION_20261030.md).
- Production hosting: frontend-only on Vercel. The FastAPI backend runs locally.

## Developer Quick Start (Windows 11)

**Prerequisites:** Git, Python **3.13.7**, Node.js **22.19.0** (npm 10.9),
and XAMPP with MySQL/MariaDB running on `127.0.0.1:3306`.

```powershell
git clone https://github.com/kurtreonal/ai-floorplan-analysis.git
cd ai-floorplan-analysis
git checkout codex/vlm-localization-experiment
```

1. **Configuration.** Copy `.env.example` to `.env` at the repo root and fill
   in `DATABASE_URL`, the OAuth keys, `SESSION_SECRET`, SMTP and storage
   paths. Copy `frontend/.env.example` to `frontend/.env.local` and set
   `VITE_AUTH_ENABLED=true`. Never commit either file.
2. **Database.** Create `ved_electrical` (utf8mb4) and an app user. On an
   existing install, restore the team's dump as described in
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

5. **Private assets.** AI symbol detection needs the Git-ignored trained
   weights in `storage/training/`. Uploaded drawings live in the folders that
   `.env` `*_DIR` points to. Copy both from an existing install.
6. **Git hooks.** Run `powershell -File scripts/install_git_hooks.ps1` once per
   clone.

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

Open `http://localhost:5173/`. API docs are at `http://localhost:8000/docs`.

**Verify:**

```powershell
backend\.venv\Scripts\python.exe scripts\validate_env.py
backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py   # needs the isolated ved_electrical_verify DB
```

```powershell
cd frontend; npm.cmd run lint; npm.cmd test; npm.cmd run build
```

In PowerShell, use `npm.cmd`; the `npm.ps1` shim may be blocked by the
execution policy. Don't run backend tests against the live database.

---

## Development History

The sections below are kept as the ticket-by-ticket record of earlier
checkpoints (September–October 2026). Where they say a module is "not
implemented", that was true at the time, and later work has since superseded
it. Use the Current Status section above and `docs/MIGRATION_HANDOFF.md` for
the current state.

## Development Status (historical, September 2026)

**Application roadmap implemented through M7; the PRE0-PRE12 readiness gate passes.**

M1-M7 routing (2026-09-19): open a saved floor's **3D planning workspace →
Electrical routing → Generate / recalculate route**. Enter panel coordinates,
absolute elevations, a saved target and wall attachments where needed. Results
use obstacle-aware A*, are versioned in MySQL, and display in saved 2D/3D views.
Reload the view to fetch the latest route. Changed layouts require recalculation.
The form handles one floor; the typed routing API additionally supports aligned
multi-floor risers and extra obstacles. This does not implement quantities,
costing or professionally approved electrical designs. Manual visual acceptance
is pending user testing. Public Vercel deployment remains frontend-only.

L2-L5 (2026-09-19) render saved metric floor/room geometry, verified walls and
confirmed/manual symbol markers. Open the floor's 3D viewer, use **Compare saved
2D layout**, save edits, then **Reload saved layout** in 3D. Both views read the
same versioned canonical snapshot. U11 extended snapshots are read-only in the
base editor; use interpretation review to preserve their extra data. This does
not complete routing, costing, model-quality acceptance or a hosted backend.

The current backend surface contains 34 OpenAPI operations.

The repository currently includes:

- repository and environment foundations;
- a React/Vite JavaScript frontend and FastAPI backend;
- SQLAlchemy/PyMySQL connectivity and the twenty-three-table MySQL prototype schema;
- OAuth 2.0/OpenID Connect authentication with signed local sessions;
- database-authoritative `ADMIN` and `DESIGNER` roles;
- project create, list, and detail APIs plus the project dashboard;
- project-floor list/create APIs;
- JPEG, PNG, and PDF validation;
- collision-safe original-file storage and compensating cleanup;
- the floor-plan upload API and project-workspace upload UI;
- ownership-aware persisted floor-plan discovery with safe metadata and an
  optional project-floor filter;
- persisted processing-job records with constrained status and progress fields;
- an owning-Designer start-processing API that creates a durable queued job;
- a read-only processing-status API for owning Designers and Admins; and
- a Designer processing-status UI with sequential, abortable polling and safe
  terminal-state retry paths for uploads returned during the current session;
- engine-neutral processing claim, bounded lease, named-stage heartbeat,
  attempt/retry recovery, and owning-Designer cancellation controls, without a
  worker or automatic AI/CV execution;
- history-preserving, Admin-managed VED AI Dataset Approver authority with a
  privacy-reduced current-assignment view and no dataset review decisions yet;
- a backend-only PDF-to-PNG conversion service using bundled PDFium through
  `pypdfium2`, with safe job-failure persistence and separate derived storage;
- a Pillow-based image-normalization service for uploaded JPEG/PNG images and
  G1-rendered pages, producing metadata-free RGB PNG input for later G3 work;
- isolated OpenCV preprocessing and deterministic wall-line detection;
- explicit pixel-to-meter wall-coordinate normalization;
- atomic persistence and read-only retrieval of detected or verified wall
  geometry with floor-plan and processing-job provenance; and
- isolated YOLO model loading plus validated in-memory symbol inference from G3
  binary images; and
- immutable confidence classification and processing-job-versioned detected
  symbol persistence; and
- an ownership-aware, read-only detection-results API with explicit symbol-job
  version selection and current persisted wall geometry; and
- an authenticated, read-only review-image API that serves the existing G2
  normalized RGB PNG aligned with wall and symbol pixel coordinates; and
- a protected, read-only React-Konva detection-review canvas with separate
  blueprint, wall, symbol, and selection layers plus accessible inspection; and
- append-only, owner-scoped Designer confirmation/rejection decisions with
  immutable machine provenance, persisted latest-review retrieval, and a
  distinct visible rejected state; and
- a database-backed, active-only approved symbol legend catalog exposed through
  an authenticated read-only API. No production VED classes are guessed or
  seeded, so an unpopulated catalog validly returns an empty array; and
- append-only, owner-scoped Designer classification corrections selected from
  that approved catalog, with original AI provenance retained and the latest
  corrected class returned as authoritative for review; and
- owner-scoped, idempotent placement of missing symbols from the approved
  catalog on the normalized review image, with separate manual provenance,
  J1 retrieval, and a source-pixel authoritative-symbol handoff; and
- a versioned, renderer-independent canonical geometry contract with strict
  Python and JavaScript validation, pure H2-wall/J5-symbol adapters, explicit
  floor elevation, and one shared cross-runtime fixture; and
- an accepted canonical-compatibility decision that keeps K1 version 1 native
  and strict, shares a Python/JavaScript version matrix, and reserves an
  additive version-2 extension
  for approved source-plane references, openings, panels, optional symbol
  orientation/bounds, and observed/generated route provenance; and
- append-only canonical layout snapshots with per-floor sequential versions,
  one nullable current marker, reconstruction validation, and transactional
  current-version switching; and
- an ownership-aware layout API that returns the current canonical snapshot and
  lets an owning Designer conditionally save a complete validated K1 document
  as the next K2 version without modifying the original floor-plan file; and
- a protected canonical 2D layout page with strict K3 GET validation,
  responsive meter-to-source-pixel rendering, six stable React-Konva layers,
  accessible local visibility controls, and conservative aligned-blueprint
  loading only when processing-job provenance is unambiguous; and
- canonical detected/manual symbol selection and Designer-only repositioning by
  drag or accessible meter inputs, with explicit save/cancel controls and K3
  append-only snapshot persistence; and
- a protected, lazy-loaded Three.js/React Three Fiber viewer at
  `#/app/projects/{project_id}/floors/{project_floor_id}/viewer-3d`, with a
  demand-rendered saved canonical room/floor surfaces, verified walls and symbol
  markers, orbit/pan/zoom, top/perspective views, reset and reload controls,
  WebGL fallback and error isolation. Missing wall dimensions block metric 3D.

Implementation must continue incrementally through the tickets in
`docs/FUNCTIONAL_SPEC.md`. The September demo brings forward only the bounded
canonical floor/wall/symbol rendering subset of L2-L5; the full tickets,
routing, estimation and reporting remain incomplete.

The approved target AI direction is now a **locally hosted multimodal
vision-language model (VLM)** rather than a YOLO-only production pipeline. The
existing I1-I4 YOLO code is still the implemented baseline and must remain
available for comparison and rollback until the local-VLM migration gates pass.
The target architecture, training method, privacy controls, evaluation gates,
and isolated U1-U14 tickets are defined in
[`docs/LOCAL_VLM_MIGRATION_PLAN.md`](docs/LOCAL_VLM_MIGRATION_PLAN.md). This
documentation decision does not imply that a VLM runtime or trained adapter is
already present.

PRE0-PRE12 close the non-model foundations documented in
[`docs/PRE_VLM_FOUNDATION_PLAN.md`](docs/PRE_VLM_FOUNDATION_PLAN.md). The
copy/paste execution handoff is maintained in
[`docs/CODEX_PRE_VLM_FOUNDATION_PROMPT.md`](docs/CODEX_PRE_VLM_FOUNDATION_PROMPT.md).

The U1-U14 execution handoff is maintained in
[`docs/CODEX_U_VLM_MIGRATION_PROMPT.md`](docs/CODEX_U_VLM_MIGRATION_PROMPT.md).
One explicit authorization may cover that sequence, but implementation,
verification, publication, and reporting remain separate for every ticket.
Its active section 0 authorizes the bounded demo rendering subset. It does not
complete the remaining 3D, routing, estimation or report epics.

---

## Required Tech Stack

### Local September demo startup

Admins can open **Manage symbol legends** on the project dashboard to add
classes from reviewed drawing legends or activate/deactivate existing entries.
Designers use active classes in correction controls. Catalog registration does
not train a detector or approve project geometry.

The U4 offline reference-pack command and its private provenance requirements
are documented in `backend/README.md`. It snapshots approved catalog state but
cannot create classes, approve unknown glyphs, or expose private references.

Use two PowerShell terminals. Start configured MySQL first. The existing
backend environment and frontend dependencies are required; the CV provider
needs no downloaded weights. Do not start a second server on an occupied port.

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

Open `http://localhost:5173/`, sign in as the owning Designer, create/select a
project and floor, upload a readable PNG/JPEG/PDF, and click Analyze. The
automatically started durable worker processes the job's explicitly selected
pages (all known pages when no narrower selection is requested) and records a
separate outcome for every page. After processing completes, open **Review
floor-plan proposals**. The workspace starts
with rooms over the original image. Select a room to move its corner handles,
add a missing room, or exclude an incorrect proposal. Switch to **3D · Draft
preview** to inspect the same draft boundaries as raised outlines. These use
relative display height, so scale approval and symbol legends are unnecessary
for this preview. **Save unfinished draft** preserves edits for later review.
Wall and symbol layers are optional; neither is required to preview rooms.

Accepted symbols require an approved active VED legend entry, configured
by an authorized Admin through the existing legend API. An empty catalog blocks
symbol mapping; the demo does not seed invented classes.

For an approved measured layout, use **Review scale and elevation** on the project page to approve scale for the
exact normalized dimensions and floor elevation. In the review page enter wall
height/thickness, record review notes, explicitly approve the placements, save
the review revision, then save the shared canonical layout. Open 2D or 3D from
the saved result. Save a moved symbol in 2D, then reload the 3D layout to see the
same persisted position. Human review and browser demonstration are still
pending; see `docs/U_VLM_PROGRESS.md` for measured counts and remaining gates.

### Local workspace UI (September 28)

The authenticated app adopts the reference design's sidebar and canvas-first
tool/canvas/inspector arrangement, retaining VED's charcoal/orange/cyan/cream
palette and Space Grotesk/IBM Plex fonts. JavaScript shadcn/ui-style Button,
Input and Sheet components use Radix primitives, Tailwind (already installed),
Lucide icons, CVA and class-merging utilities. No new rendering or state engine.

- Projects: metadata search, backend-status filtering and last-update/name sorting.
- Saved 2D: Select/Pan/Zoom/Fit are viewport-only; Designer coordinate edits still
  require conditional versioned saves. Sidebar links cannot bypass the unsaved
  position guard. Read-only extension protections remain.
- Saved 3D: camera tools and provenance inspector consume the same canonical
  snapshot; visual mounting defaults do not change canonical coordinates or approvals.
- Proposal review: vertical Select/Pan/wall/device tool rail, floating viewport
  controls and a persistent inspector in 2D/3D. Devices show detector names as
  proposals or their linked VED legend names; drag, classify, remove, undo/redo,
  save draft and reload preserve the original candidate and review history.
  New devices remain unresolved until reviewed. Removal stores a rejected
  record, not a destructive deletion. Strict saves exclude visual metadata and
  preserve untouched review extension layers.
- 3D equipment: schematic troffer/linear and round fixtures, faceplates/switches,
  panel cabinets, alarms/detectors and pull stations replace generic spheres.
  Unknowns remain neutral glyphs; homeruns are annotations, not equipment.
  Draft planar dragging updates the same source-pixel positions used by 2D.
  Typical-size preview presets place 600 × 1200 mm troffers at wall-top height,
  outlets at 0.3 m, switches at 1.2 m and panels at 1.5 m. These are illustrative
  equipment defaults, not stored specifications. Unscaled drafts expose adjustable
  page-length/wall-height settings (40 m/3 m defaults); saved layouts retain metric
  scale. Show/Hide roof controls a preview cover, hidden initially. Room footprints
  are preferred; a wall-envelope fallback does not infer courtyards or roof openings.
- Connect walls: undoable source-pixel repair joins nearby T/corner intersections
  and merges overlapping collinear segments. Rejected duplicates retain their IDs;
  original candidates remain unchanged. Save draft persists the repair for both views.
  Doorway gaps and distant gaps are not automatically bridged. Manual wall tools also
  snap endpoints onto segment interiors.
- Cost estimation: project sidebar or `#/app/projects/{id}/estimates`. Captured
  backend totals/history and explicit material/conductor mappings use the existing
  estimate APIs. Admin is read-only; stale routes and unpriced materials cannot
  generate a valid snapshot. Uncertain saves retry the same request identity.

Dependencies are in `frontend/package.json`; use `npm.cmd ci` in `frontend` on a
new checkout. Existing local startup commands above remain valid. Browser visual
acceptance is pending a connected session; frontend tests do not prove WebGL or
responsive appearance in a real browser. No backend schema/API changes in this UI task.

### Frontend

- JavaScript / JSX
- React
- Vite
- React Router
- Axios and/or TanStack Query
- Konva.js / React-Konva
- Three.js / React Three Fiber
- React Hook Form
- Zod

> This project uses **JavaScript, not TypeScript**.

### Backend

- Python
- FastAPI
- Uvicorn
- Pydantic
- SQLAlchemy
- PyMySQL
- MySQL

The prototype creates missing tables explicitly through SQLAlchemy metadata.
Alembic and production schema migrations remain deferred unless the project
architecture is explicitly changed.

### AI / Computer Vision

- OpenCV
- A locally hosted open-weight multimodal VLM selected through a measured
  hardware and quality bake-off
- Transformers plus PEFT/TRL for offline LoRA or QLoRA adapter training
- Local OCR/document parsing and optional specialist grounding helpers
- NumPy
- Pillow
- PDF-to-image processing

Ultralytics YOLO remains a legacy benchmark and rollback implementation during
the controlled migration. A text-only LLM is not an acceptable replacement for
image interpretation.

---

## Documentation Map

Codex and contributors should use the documentation in this order:

| File | Purpose | How Codex should use it |
|---|---|---|
| `AGENTS.md` | Repository-wide coding and agent rules | Read automatically / first. These rules control how work is performed. |
| `CLAUDE.md` | Claude Code entry point (imports `AGENTS.md`) | Windows run and verify commands, and pitfalls. |
| `docs/MIGRATION_HANDOFF.md` | New-machine setup, private-data restore, current status | Read first on a new PC or at the start of a handoff. |
| `docs/FUNCTIONAL_SPEC.md` | Functional requirements, modules, tickets, acceptance criteria, development order | Primary implementation plan. Use the relevant ticket/section for the current task. |
| `docs/ARCHITECTURE.md` | FastAPI architecture, workflow, technology choices, APIs, database and AI design | Use when a ticket needs architectural context. |
| `docs/PRE_VLM_FOUNDATION_PLAN.md` | Evidence-backed non-model foundations required before U1 | Governing PRE0-PRE12 ticket plan. |
| `docs/LOCAL_VLM_MIGRATION_PLAN.md` | Local multimodal model selection, private corpus workflow, training, evaluation, rollout, and U1-U14 tickets | Governing plan for the current AI migration initiative. |
| `docs/CODEX_PRE_VLM_FOUNDATION_PROMPT.md` | Ready-to-paste Codex execution prompt | Use to implement and publish PRE0-PRE12 with progress checkpoints. |
| `docs/CODEX_U_VLM_MIGRATION_PROMPT.md` | Complete U1-U14 execution handoff | Includes per-ticket publication, human/data gates, and final release evidence. |
| `docs/FLOOR_PLAN_INTERPRETATION_CANDIDATE_V1.md` | Strict U2 advisory machine-output contract | Defines host provenance, source-pixel evidence, validation, and future review/projection identities. |
| `docs/PRE_VLM_READINESS_REPORT.md` | Consolidated PRE12 verification and stopping evidence | Confirms the non-model gate; it does not authorize U1 or model work. |
| `docs/decisions/0001-canonical-geometry-compatibility.md` | Accepted K1/versioned-extension compatibility decision | Binding input for future U2 and U11 contracts. |
| `docs/THESIS_SOURCE.md` | Markdown conversion of the original thesis/source manuscript | Reference-only source for project scope and academic requirements. Do not treat old Flask references as implementation instructions. |

### Documentation Priority

When implementation details differ between documents, use this priority:

```text
1. Current user instruction / active ticket
2. AGENTS.md
3. docs/FUNCTIONAL_SPEC.md
4. docs/ARCHITECTURE.md
5. docs/PRE_VLM_FOUNDATION_PLAN.md for PRE0-PRE12 work
6. docs/LOCAL_VLM_MIGRATION_PLAN.md for U1-U14 work
7. docs/THESIS_SOURCE.md
```

`docs/THESIS_SOURCE.md` is retained as the academic source and may contain earlier architecture terminology such as Flask. The current implementation uses FastAPI.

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

The verified canonical geometry is the shared source of truth for 2D, 3D, routing, material quantities, estimates, and reports.

The local model produces advisory candidate JSON, not canonical geometry and
not renderer state. Observed wiring copied from an uploaded drawing is recorded
separately from any future system-generated A* route. If no wiring is visibly
supported, the model must return an empty observed-route collection.

---

## How to Work With Codex

Development should be ticket-based.

For each ticket:

1. Read `AGENTS.md`.
2. Read the relevant section/ticket in `docs/FUNCTIONAL_SPEC.md`.
3. Read only the relevant parts of `docs/ARCHITECTURE.md` when needed.
4. Inspect the existing repository before changing files.
5. Implement only the current ticket.
6. Run the required verification/tests.
7. Report each acceptance criterion as `PASS`, `FAIL`, `BLOCKED`, or `NOT TESTED`.
8. Continue only within an explicitly authorized sequence after the current ticket passes and is published; otherwise stop.
9. Review the diff before committing.
10. Commit the completed ticket before starting the next one.

Example Codex request:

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

For larger or risky tickets, first ask Codex for an inspection-only plan before authorizing implementation.

---

## Current Roadmap Position

Tickets A1–A4, B1–B5, C1–C6, D1–D4, E1–E4, the E3A project-floor
prerequisite, F1–F4, G1–G3, H1–H3, I1–I4, J1, and the J1A review-image
prerequisite, J2, J3, the J3A approved-symbol-legend prerequisite, J4, J5, and
K1, K2, K3, K4, K5, and L1-L5 are implemented. M-series and later application
epics remain unimplemented.

PRE0 is complete: the maintained migration documentation and privacy-focused
Git ignore baseline are published, and PRE1 floor-plan plus PRE2 bounded
processing-job history discovery, PRE3 reload-safe workspace reconciliation,
PRE4 immutable source/page identity, PRE5 derived-artifact provenance, PRE6
Designer-reviewed elevation/scale settings, PRE7 legend administration, and
PRE8 conditional/idempotent layout saving and PRE9 engine-neutral execution
controls, PRE10 dataset-approver authority, and the PRE11 canonical
compatibility decision are complete. PRE12's readiness gate passes and is
published in `docs/PRE_VLM_READINESS_REPORT.md`. U1 requirements measurement is
complete and published in `docs/U1_HARDWARE_PRIVACY_BASELINE.md`. U2 implements
the strict advisory candidate contract without selecting or running a model.
For subsequent U implementation and pending real-data/model gates, see
`docs/U_VLM_PROGRESS.md`. L2-L5 were authorized and completed on 2026-09-19;
later application epics remain outside that authorization.

---

## Inputs Needed by Later Tickets

Before the corresponding implementation stages, the project will also need real project assets/data such as:

- Approved VED electrical symbol legend/classes
- Representative private VED-approved scanned floor plans, kept Git-ignored
- Drawing-specific legends and traceable PEC 2017/2020 reference metadata
- A VED-reviewed gold validation/test subset with symbols, structure, scale,
  and observed wiring where present
- A locally evaluated base VLM and versioned VED LoRA/QLoRA adapter release
- Official material catalog and company pricing data
- Validated electrical routing/domain rules
- UI/Figma references if the frontend must match a specific approved design

Users may upload ordinary unannotated scans for inference and corpus intake.
However, raw scans alone are not supervised training truth: model-generated
pseudo-labels must be reviewed, corrected, and approved before they enter a
training or evaluation release. Production uploads must never update model
weights automatically.

---

## Repository Structure Target

The application directories established by Ticket A1 are:

| Directory | Responsibility |
|---|---|
| `frontend/` | React and Vite frontend application code. |
| `backend/` | FastAPI backend application code. |
| `storage/` | Runtime uploads and generated artifacts; contents are not committed. |
| `docs/` | Functional, architecture, and project documentation. |
| `models/` | Local AI model artifacts and related resources. |
| `scripts/` | Development and operational helper scripts. |

The active frontend is located in `frontend/`, and the active backend is located
in `backend/`.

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

The folders that do not exist yet should be created by the appropriate development ticket instead of being pre-filled with unrelated implementation code.

---

## Important Boundaries

- Frontend uses JavaScript/JSX, not TypeScript.
- Backend uses FastAPI, not Flask.
- Original uploaded floor plans must remain unchanged.
- AI detections require Designer review before becoming authoritative project geometry.
- 2D and 3D must share the same canonical geometry.
- Electrical routing rules must be explicit and validated instead of guessed.
- Material prices come from the database.
- Historical estimates should preserve the price snapshot used when they were generated.
- Generated layouts and estimates are planning outputs and still require appropriate professional validation.

---

## Current Limitations

- PRE1-PRE3 recover persisted floor plans and bounded processing-job history
  after reload and resume active polling.
- Designer upload cards can start processing and poll job status. The bounded
  September demo worker claims those queued jobs through PRE9, validates the
  unchanged original, normalizes page 1, runs local deterministic OpenCV room,
  wall, and circular-symbol proposals, and stores one immutable U2 candidate.
  It is a separately started local process, not an external queue or an
  upload-triggered background task. Other PDF pages are not processed.
- The unified demo review keeps machine proposals separate from append-only
  Designer revisions. Accepted symbols require a live approved VED legend;
  exact scale, floor elevation, wall thickness, and wall height require explicit
  review before the server can create a shared K1/K2 canonical snapshot.
- G1 can convert one selected PDF page to a separate PNG when called directly by
  backend code, but F2 does not invoke it automatically. Page numbers are
  one-based, page 1 is the default, and the default resolution is 150 DPI.
- G2 can normalize uploaded JPEG/PNG images or a validated G1 page when called
  directly. It applies EXIF orientation, composites transparency onto white,
  converts to RGB PNG, never upscales, and limits the longest edge to 4096
  pixels. No worker invokes it automatically. PRE5 registers G1/G2 image
  provenance in `processing_artifacts`; U7 must preserve higher-resolution
  evidence separately rather than upscale this bounded reference image.
- G3 can run grayscale, median denoising, optional Gaussian blur, and Otsu or
  fixed binary thresholding on a validated G2 normalized PNG. Debug images are
  optional and isolated beneath `storage/processed/preprocessed`; no worker
  invokes G3 automatically. G3 does not perform wall detection or YOLO inference.
- H1 can detect unverified straight wall-line candidates from G3's in-memory
  binary image using Canny edges and a probabilistic Hough transform. Results
  use top-left-origin pixel coordinates and deterministic IDs, but are not
  persisted, scaled, merged into walls, or rendered in the UI.
- H2 can convert those raw candidates into meters when a caller explicitly
  supplies `pixels_per_meter`. Raw pixels remain attached for overlay alignment;
  the scale is never inferred from PDF DPI. These remain machine candidates,
  not automatically verified project geometry.
- H3 can atomically replace and later retrieve the current detected wall set for
  a floor plan without rerunning OpenCV. It rejects truncated geometry and will
  not overwrite verified walls. H3 adds no HTTP API, review UI, status-transition
  workflow, worker integration, room geometry, or complete K1 project geometry.
- I1 can lazily load and cache a configured local `.pt` detection model through
  `YOLO_MODEL_PATH`. Relative paths resolve from the repository root; the
  default example is `models/yolo/electrical-symbols.pt`. The repository does
  not include trained model weights, and a missing or invalid model produces a
  controlled, sanitized loader error rather than preventing application startup.
  Classes come from trained-model metadata; none are hard-coded.
- I2 consumes `PreprocessedImage.thresholded`, validates its binary pixel
  contract, and passes a separate contiguous three-channel copy to YOLO with
  `conf=0.0` and `max_det=300`. Immutable predictions retain processed-image
  pixel coordinates, dynamic class ID/name, original confidence, bounding box,
  and derived center. Empty inference is successful, and reaching the cap is
  explicit. Success leaves a processing job unchanged; failure stores only
  `Floor-plan symbol inference failed.` I2 adds no confidence filtering,
  detection persistence, route, worker, UI, or automatic pipeline; I3 owns the
  separate confidence classification described below.
- I3 classifies every immutable I2 prediction with the configured application
  confidence threshold, which defaults to `0.50`. Confidence equal to the
  threshold becomes `detected`; lower confidence becomes `needs_review` and is
  retained. Prediction order, exact confidence, class/geometry data, image
  dimensions, and detection-limit metadata remain unchanged. I3 is in-memory
  only and adds no job transition, API, worker, or review UI.
- I4 persists complete classified machine results in `detected_symbols`, keyed
  by processing job as an analysis version. Same-job reruns replace atomically,
  newer jobs preserve older versions, and empty results clear only their own
  job. Original class, confidence, pixel geometry, threshold, order, image, and
  detection-limit provenance remain retrievable without rerunning I1-I3. I4
  does not itself add a correction workflow, job completion, worker, or review UI.
- J1 exposes stored results through
  `GET /api/floor-plans/{floor_plan_id}/detections?processing_job_id={job_id}`.
  Owning Designers and Admins may read the exact requested symbol-job version;
  walls remain H3's current floor-plan wall set and retain their own job
  provenance. Empty stored results return empty arrays. J1 performs no AI rerun,
  filesystem write, state mutation, or Designer review action.
- J1A serves the existing G2 normalized blueprint reference through
  `GET /api/floor-plans/{floor_plan_id}/review-image?processing_job_id={job_id}`.
  It validates the authorized job and RGB PNG without generating or changing a
  file.
- J2 uses `konva` and `react-konva` to display that blueprint with current H3
  walls and the explicit J1 symbol-job version. It supports read-only selection,
  status/confidence inspection, an accessible DOM table, responsive shared
  scaling, safe retries, and request/object-URL cleanup.
- J3 adds `PUT /api/floor-plans/{floor_plan_id}/detections/{detected_symbol_id}/review`
  with the required `processing_job_id` query. Owning Designers can append
  `confirmed` or `deleted` decisions; identical repeats are idempotent and
  reversals append a new sequence. J1 returns only the latest review while the
  original machine status, class, confidence, geometry, and timestamps remain
  unchanged. Reviewed same-job I4 results cannot be replaced.
- J3A adds the tenth prototype table, `symbol_legends`, and authenticated
  `GET /api/symbol-legends` access for Designers and Admins. Only active rows
  are returned in deterministic class order. The repository contains no
  approved production VED class values, so the live catalog may remain empty.
  PRE7 implements the P3 Admin API with append-only actor/time history; P4 still
  owns the future management UI.
- J4 adds the eleventh prototype table, `detection_class_corrections`, and a
  Designer-only classification PUT endpoint. Corrections append old/new class
  snapshots, preserve the original AI class, and are independent from J3
  confirmation/rejection. J1 returns the latest correction and authoritative
  class. Selecting the current class is idempotent; returning to the original
  class removes no history and makes the original authoritative again.
  Correction history also blocks same-job I4 replacement. The review UI loads
  active legend values and safely disables correction when the catalog is empty.
  J5 extends same-job replacement protection when manual symbols exist.
- J5 adds the twelfth prototype table, `manual_symbols`, plus owning-Designer
  `POST /api/floor-plans/{floor_plan_id}/manual-symbols`. Placement requires an
  active approved legend and uses the exact existing J1A RGB PNG dimensions as
  source-pixel authority. Retry UUIDs make identical requests idempotent;
  conflicting reuse returns `409`. J1 returns manual records in a separate
  `manual_symbols` array. Confirmed detections with J4 authoritative classes
  and all manual records feed a renderer-independent source-pixel handoff for
  K1. No production classes are seeded, so an empty catalog disables placement.
- K1 defines canonical schema version 1 for one project floor, with shared
  walls, rooms, authoritative symbols, routes, coordinate metadata, and an
  explicit non-inferred floor elevation. It adds pure backend/frontend adapters
  but no API, database column, renderer, or persistence. See `docs/geometry.md`.
- K2 adds the thirteenth prototype table, `layout_versions`. Its backend-only
  service stores complete K1 documents as append-only JSON snapshots, assigns
  positive sequential versions while locking the project-floor row, and keeps
  exactly one current snapshot per floor through `TRUE`/`NULL` markers. History
  and prior geometry remain intact when the current marker changes. K2 adds no
  HTTP operation, editor, renderer, or change to original floor-plan files.
- K3 exposes the current snapshot at
  `GET /api/projects/{project_id}/floors/{project_floor_id}/layouts` to the
  owning Designer or an Admin. The matching `POST` accepts a complete K1
  document in PRE8's expected-version/idempotency envelope from the owning
  Designer and creates the next K2
  snapshot. The API exposes no history or current-version-selection operation.
- K4 adds a protected read-only route at
  `#/app/projects/{project_id}/floors/{project_floor_id}/layout`. It renders the
  current K3 snapshot in six always-mounted layers: blueprint, walls, rooms,
  symbols, wiring/conduit previews, and a separate selection/editing UI layer.
  K5 now uses that final layer for non-authoritative selection outlines. Layer
  toggles are presentation-only and never alter
  canonical data or call the K3 `POST` operation.
- K4 displays the existing J1A aligned review image only when every non-null
  wall/symbol processing provenance value identifies one safe job and decoded
  image dimensions exactly match the canonical source plane. Missing or mixed
  provenance leaves a neutral blueprint layer and an accessible warning; a
  later explicit blueprint-source contract is required for guaranteed display.
- K5 lets an owning Designer select and reposition confirmed detected or
  manually added canonical symbols. Dragging and accessible X/Y meter inputs
  update an immutable draft K1 document; an explicit save sends the complete
  document through K3 and adopts the returned append-only K2 version. Admins
  may inspect/select but cannot move or save. Walls, rooms, routes, scale,
  elevation, floor identity, class/status/provenance, deletion, resizing,
  undo/redo, 3D, and routing remain outside K5.
- PRE8 wraps K3 POST geometry with the current version the edit was based on
  and a client-generated UUIDv4. The server locks the floor, rejects stale
  saves with sanitized `409`, and records an identical retry once in
  `layout_save_requests`; conflicting UUID reuse is also `409`. K5 retains the
  same UUID across uncertain reconciliation and retry.
- `ultralytics-opencv-headless` is distributed under AGPL-3.0 with a separate
  Enterprise license option. Licensing must be reviewed before commercial or
  production deployment.
- L1 introduced the empty viewer foundation. DEMO-3 now reads the saved K1
  layout and renders floor/room surfaces, verified walls and symbol markers.
  L2-L5 now complete saved base-geometry rendering and explicit reload with
  tested coordinate mapping. Openings and production reconstruction quality
  remain outside this viewer's scope.
- The Konva 2D layout can reposition canonical symbols only. Other canonical
  geometry remains read-only.
  `project_floors` has no elevation column; PRE6 persists reviewed elevation
  and page-scale revisions separately, and each K2 snapshot retains its explicit
  elevation inside its complete canonical document.
- (Historical, September.) Routing, BOM/costing and PDF export have since been
  implemented; see Current Status at the top.
- The current Vercel deployment is frontend-only unless a separately hosted
  HTTPS FastAPI backend is configured.

---

## Production Deployment Checklist

The current Vercel project deploys the static React frontend only. A production
authentication flow also requires a separately deployed HTTPS FastAPI backend;
never point a public frontend build at `localhost`.

Before deploying:

- Use a dedicated production environment and database. Do not reuse local XAMPP credentials.
- Set `APP_ENV=production` and `APP_DEBUG=false` explicitly on the backend host.
- Generate unique production values for `OAUTH_CLIENT_SECRET` and `SESSION_SECRET`; never prefix secrets with `VITE_`.
- Keep `VITE_AUTH_ENABLED=false` for a frontend-only Vercel deployment. Set it to `true` only when a public HTTPS FastAPI backend is ready.
- When production authentication is enabled, set `VITE_API_BASE_URL` in Vercel to the public HTTPS FastAPI origin before building the frontend.
- Set `FRONTEND_URL` and `CORS_ALLOWED_ORIGINS` to the exact public frontend origin; never use `*` with credentialed requests.
- Register the exact production `/api/auth/callback` HTTPS URL with the OAuth/OIDC provider.
- Keep database, OAuth, and session secrets only in the deployment platforms' encrypted environment settings.
- Run `python scripts/validate_env.py`, backend tests, frontend lint, and the frontend production build.
- Confirm `/health`, login, callback, `/api/auth/me`, role authorization, logout, and post-logout `401` behavior on the deployed origins.
- Inspect the built frontend bundle for `localhost`, private URLs, source maps, and secret names before release.
- Confirm HTTPS, HSTS, credentialed CORS, secure cookies, logging redaction, and rollback procedures.

Repository protection:

- Enable GitHub secret scanning and push protection under **Settings → Security → Code security and analysis**.
- Protect `main` under **Settings → Branches**. Require pull requests, at least one approval, dismissal of stale approvals, conversation resolution, and the `Environment validation` and `Secret scan` status checks.
- Enable the tracked pre-commit hook once per clone with `powershell -File scripts/install_git_hooks.ps1`.
- Treat automated scanning as defense in depth. Rotate any exposed credential immediately, even if it is later removed from Git history.

Local OAuth development remains enabled through the ignored `frontend/.env.local`:

```env
VITE_AUTH_ENABLED=true
VITE_API_BASE_URL=http://localhost:8000
```
