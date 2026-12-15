> **History (moved 16 December 2026).** This was the original functional spec and Codex
> project guide, with the ticket history up to the VLM work. Current tickets are in
> `docs/PANEL_REVISIONS_PLAN.md` and `docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`; the current
> backend description is `docs/ARCHITECTURE.md`. Statements here may be out of date.

# VED Electrical Services — Functional Specification & Codex Project Guide

> **Purpose:** defines project structure, system responsibilities, development
> boundaries, data flow and implementation order before major coding begins.
>
> Treat this document as the primary implementation guide unless a newer
> specification explicitly replaces a section.

---

# 1. Project Overview

## Project Name

**VED Electrical Services: AI-Driven Floor Plan Analysis and 3D Visualization System for Automated Layout and Cost Estimation**

## Project Type

Web-based electrical planning, floor-plan analysis, visualization, routing and estimation system.

## Primary Goal

The system accepts residential or commercial floor plans and helps Electrical
Designers by:

- uploading floor plans in JPEG, PNG or PDF format;
- processing floor plans with computer vision;
- detecting architectural boundaries and electrical symbols;
- producing editable 2D layouts;
- reconstructing the layout as an interactive 3D environment;
- calculating wire and conduit routes and material quantities;
- generating cost estimates and PDF reports;
- saving project history;
- letting administrators maintain symbols and material prices.

The original thesis architecture specifies React.js, OpenCV, YOLOv8, Konva.js,
Three.js, A* pathfinding, SQL/MySQL and a Python backend. The implementation uses
**FastAPI instead of Flask**. YOLO was implemented in I1–I4, but the approved target
is local multimodal floor-plan interpretation, as defined below and in
the old local VLM migration plan (in Git history).

## Current Prototype Implementation Decisions

### September 9, 2026 priority amendment: next-day development demo

The near-term milestone was an unannotated single-floor upload producing real
room/wall and symbol proposals, explicit review/metric approval, saved canonical
geometry, and aligned Konva 2D plus basic Three/R3F 3D by September 10, 2026
(Asia/Singapore). DEMO-0 through DEMO-4 scope, acceptance rules and the bounded
dependency exception are in the old local VLM migration plan (in Git history); section 0 of
the old U1–U14 Codex prompt (in Git history) is the execution handoff.

- The demo targets ≥50% room recall and ≥50% symbol recall, separately, on reviewed
  development pages, reporting false positives and precision.
- It needs actual detection and real 2D/3D integration, not a 0.50 confidence
  setting or a static annotated sample.
- Wiring, routing, fine-tuning and sealed production evaluation are deferred.
- U3's blocked corpus decisions stay unresolved; this exception neither passes U3
  nor authorizes unreviewed training or production promotion.
- Reuse the existing stack and safety/data contracts. Bring forward only the minimum
  L2–L5 floor/wall/symbol rendering and synchronization the demo needs. U/L
  completion checklists stay unchanged until fully verified.

For the prototype/development phase:

- **MySQL is the required database.** The primary Windows workflow uses **MySQL
  started from XAMPP**.
- FastAPI connects directly through **SQLAlchemy ORM + PyMySQL**; Apache and PHP are
  not backend dependencies. `phpMyAdmin` is an optional local administration tool.
- The development database is `ved_electrical`.
- Schema creation uses SQLAlchemy metadata (for example `Base.metadata.create_all()`).
- **No Alembic or schema-migration workflow in the prototype phase.** Development
  schema reset/recreation is allowed while the data model is being tested.
- Authentication uses **OAuth 2.0 + OpenID Connect (OIDC)** with a configurable
  external identity provider.
- VED stores and verifies no local application passwords. MySQL stores the local
  user record and VED role (`ADMIN` or `DESIGNER`) after external identity
  verification. (The 25 October managed-account model later added Admin-managed
  password accounts; see `AGENTS.md` §23.)

XAMPP is a local-development convenience, not a production requirement. A later
deployment may use another MySQL host without changing the SQLAlchemy domain model.

## Target Local AI Decision

The planned production interpreter is a locally hosted open-weight
**vision-language model (VLM)**. Calling it a "local LLM" does not make a text-only
model suitable for scans: the base model must accept images and support grounded
structured output. Private floor plans, prompts, outputs, reference material,
training examples and adapters stay on VED-controlled storage and compute.

It must accept a normal scanned floor plan without the user drawing training boxes.
That is an inference requirement; it does not mean unannotated scans provide
supervised coordinate or class truth. The migration therefore combines
zero/few-shot local interpretation, pseudo-label generation, Designer correction,
independent VED approval and optional offline LoRA/QLoRA fine-tuning. Production
requests never update model weights.

The local model produces a versioned `FloorPlanInterpretationCandidate`, not K1
canonical geometry. Strict application-owned validation and a deterministic adapter
sit between model output and the Designer review/K1/K2 path. Raw model output never
directly creates Konva state, Three.js state, wiring quantities, routes, estimates or
reports.

The I1–I4 YOLO implementation stays as the legacy comparison and rollback path until
U14 explicitly approves retirement. Documenting the target state does not mean any
dependency, model, worker, API or database migration is complete.

## Current Implementation Status

The roadmap is implemented through L1, including the E3A project-floor prerequisite
between E3 and E4. PRE0–PRE12 are complete.

The verified prototype contract has twenty-three SQLAlchemy/MySQL tables and 34
OpenAPI operations:

- J3A adds the empty-safe `symbol_legends` catalog; J4 adds append-only
  `detection_class_corrections`; J5 adds `manual_symbols`.
- K1 changes neither count; K2 adds `layout_versions`; K3 adds exactly two layout
  operations and no table.
- PRE1 and PRE2 each add one GET operation and no table.
- PRE4 adds `floor_plan_sources` and `floor_plan_pages`; PRE5 adds
  `processing_artifacts`.
- PRE6 adds `floor_elevation_settings`, `page_scale_settings` and three
  analysis-setting operations.
- PRE7 adds `symbol_legend_history` and three Admin legend operations.
- PRE8 adds `layout_save_requests` and no operation.
- PRE9 adds `processing_job_attempts`, `processing_job_cancellations` and one
  cancellation operation.
- PRE10 adds `dataset_approver_assignments` and four authority operations, with no
  global role or review decision.
- K4, K5 and L1 change neither count.
- Later, on 11 December 2026, symbol labelling adds `labelling_sets`,
  `labelling_pages` and `labelling_revisions` and ten Admin operations. The live app
  has 54 tables and 149 operations. See `backend/README.md`, "Symbol labelling".

Completed ticket areas:

```text
A1–A4
B1–B5
C1–C6
D1–D4
E1–E4
E3A — Project Floor API
F1 — Create Processing Jobs Table
F2 — Create Start Processing Endpoint
F3 — Create Processing Status Endpoint
F4 — Build Processing Status UI
G1 — Implement PDF-to-Image Conversion
G2 — Implement Image Normalization
G3 — Implement OpenCV Preprocessing Pipeline
H1 — Implement Wall-Line Detection Prototype
H2 — Normalize Wall Coordinates
H3 — Persist Wall Geometry
I1 — Implement YOLO Model Loader
I2 — Implement Symbol Inference Service
I3 — Implement Confidence Filtering
I4 — Persist Detected Symbols
J1 — Create Detection Results API
J1A — Create Detection Review Image API
J2 — Build Detection Review Canvas
J3 — Confirm or Reject Detection
J3A — Approved Symbol Legend Foundation
J4 — Correct Symbol Classification
J5 — Add Missing Symbol Manually
K1 — Define Canonical Geometry Schema
K2 — Create Layout Snapshot/Version Model
K3 — Create 2D Layout API
K4 — Build Konva Layer Architecture
K5 — Implement Symbol Move/Edit in 2D
L1 — Initialize Three.js / React Three Fiber Viewer
PRE0 — Publish Documentation and Privacy Baseline
PRE1 — Add Ownership-Aware Floor-Plan Discovery API
PRE2 — Add Processing-Job History Discovery API
PRE3 — Reconcile Project Workspace After Reload
PRE4 — Persist Immutable Floor-Plan Source/Page Identity
PRE5 — Register Derived Processing Artifacts
PRE6 — Add Reviewed Scale and Elevation Inputs
PRE7 — Implement Approved Symbol-Legend Administration
PRE8 — Add Conditional and Idempotent Layout Saving
PRE9 — Add Processing Execution Controls
PRE10 — Add Dataset-Approver Authority
PRE11 — Freeze Canonical-Geometry Compatibility Decision
PRE12 — Publish Passing Pre-VLM Readiness Gate
```

Implemented at this checkpoint: authentication and signed sessions;
database-authoritative roles; project and project-floor workflows; upload validation,
original storage, upload API and project upload UI; processing-job records, the
owning-Designer job-creation endpoint, the ownership-aware read-only status endpoint
and a current-session processing UI; backend PDF-to-PNG conversion; Pillow image
normalization; OpenCV preprocessing; wall candidate detection, normalization and
persistence; configured YOLO loading; isolated symbol inference; in-memory confidence
classification; job-versioned detection persistence; read-only detection retrieval;
authenticated serving of the aligned G2 review image; the read-only React-Konva review
canvas; append-only confirm/reject decisions; the database-backed active-only legend
catalog; append-only classification correction; and owner-scoped idempotent manual
placement using trusted review-image dimensions.

- L1 provides a protected, lazy-loaded empty 3D viewer with orbit, pan, zoom,
  deterministic reset and local failure isolation. It does not fetch or render
  K1/K2/K3 geometry.
- K5 provides canonical symbol repositioning, not general geometry editing.
- There is no worker, external queue, automatic OpenCV/YOLO pipeline, canonical 3D
  reconstruction, routing, estimation or report implementation. PRE9 provides
  execution-control records and primitives, not a worker or pipeline.
- There is no local VLM runtime, reviewed VLM gold set, adapter or VLM orchestration.
  PRE0–PRE12 and the U1 requirements baseline pass; U2 implements only the strict
  advisory candidate schema (`docs/FLOOR_PLAN_INTERPRETATION_CANDIDATE_V1.md`).
- L2–L5 were explicitly authorized and implemented on 2026-09-19 (see Epic L's
  checkpoints). The milestone descriptions here are historical; current U
  implementation and pending acceptance gates are in the old VLM progress log (in Git history).

`GET /api/projects/{project_id}/floor-plans` returns authorized safe metadata with an
optional project-scoped floor filter. E4 used current-session upload state before
PRE3; PRE3 consumes persistent discovery and PRE2's bounded job history.

---

# 2. Important Development Rule

**Do not build the application as a collection of disconnected pages.** All modules
work around the shared project model:

```text
Project
   ↓
Floor Plan Upload
   ↓
Image Processing
   ↓
Local Multimodal Interpretation
   ↓
Validated Structure, Symbol, Scale, and Observed-Wiring Candidates
   ↓
User Verification / Correction
   ↓
2D Layout
   ↓
3D Reconstruction
   ↓
Electrical Routing
   ↓
Material Quantification
   ↓
Cost Estimation
   ↓
Report Generation
```

The same project data stays synchronized across the 2D editor, 3D viewer, routing
engine, estimates and reports.

---

# 3. Actors

## Electrical Designer / User

The main project user. Capabilities: log in; create projects; upload floor plans;
start analysis; review AI detections; correct wrongly detected symbols; add missing
and delete incorrect symbols; modify the electrical layout; view 2D and 3D layouts
and routing; adjust wiring/conduits where supported; generate material quantities
and cost estimates; export reports.

The source document requires users to be able to edit the design manually when an
outlet, switch or other component must change.

## Admin / Project Engineer

Capabilities: manage users, symbol legends and material records; update material
prices; review projects and estimates; view generated reports; review system
activity; maintain reference symbol datasets. The source architecture assigns
symbol and material-price management to Admin.

Reference symbol datasets are maintained in Admin → **Symbol labelling**:
- Admins upload floor plans and legend sheets into labelling sets.
- They box every symbol with its approved legend entry, or mark it out of catalog,
  and mark skip areas.
- Each save is an append-only revision; the Admin marks a page complete when done.
- The assigned VED AI Dataset Approver approves a page, never one they labelled.

Only approved pages are exported, and labels never train a model automatically
(AGENTS.md §12).

---

# 4. Technology Stack

## Frontend

```text
React
JavaScript
Vite
React Router
Axios or TanStack Query
Konva.js / React-Konva
Three.js / React Three Fiber
React Hook Form
Zod
```

### Frontend Responsibilities

React handles authentication UI, dashboard, project management, floor-plan upload,
processing status, AI detection review, 2D editing, 3D visualization, wiring
visualization, material tables, cost estimates, report viewing and admin interfaces.

---

# 5. Backend

## Main Backend

```text
Python
FastAPI
Uvicorn
Pydantic
SQLAlchemy
PyMySQL
OAuth 2.0 / OpenID Connect (OIDC)
```

FastAPI replaces the Flask backend in the original theoretical framework. The backend
owns business logic; business rules never go in API route files.

```text
API Router
   ↓
Service
   ↓
Repository
   ↓
Database
```

AI processing follows:

```text
API Router
   ↓
Processing Service
   ↓
AI / CV Pipeline
   ↓
Result Formatter
   ↓
Repository
   ↓
Database
```

---

# 6. AI and Computer Vision Stack

```text
Python
OpenCV
Local open-weight multimodal VLM selected by U6
Transformers
PEFT / TRL for LoRA or QLoRA adapter training
Local OCR/document parsing
Optional specialist grounding model selected by evaluation
NumPy
Pillow
PDF-to-image processing library
```

The implemented baseline uses OpenCV wall extraction and YOLO symbol recognition; new
production work targets the local VLM pipeline. No model family is approved just by
appearing in a plan: U1 sets hardware/privacy constraints and U6 measures feasible
Qwen3-VL/Qwen2.5-VL candidates plus optional Florence-2 or PaddleOCR/PaddleOCR-VL
helpers against reviewed U5 development validation, never the sealed U14 final test
set. Model, runtime, revision, license, hash, prompt, adapter and decoding
configuration must be recorded.

## Processing Pipeline

```text
Original Floor Plan
        ↓
Input Validation
        ↓
PDF → Image Conversion if required
        ↓
Image Normalization
        ↓
Page Classification and Quality Assessment
        ↓
Whole-Page Overview, Legend Region, and Overlapping Tiles
        ↓
Local OCR and Deterministic Line/Geometry Evidence
        ↓
Local Multimodal Interpretation
        ↓
Strict Candidate-JSON Validation
        ↓
Cross-Tile De-duplication and Evidence Fusion
        ↓
Persisted Advisory Machine Result
        ↓
Designer Review / Correction / Approval
        ↓
Deterministic K1 Coordinate and Identity Adaptation
        ↓
Append-Only K2 Canonical Geometry Snapshot
```

The G1–G3, H1–H3 and I1–I4 modules may serve as legacy comparison or specialist
evidence while the migration is evaluated. A VLM must not be limited to a downscaled
page when small glyphs need native-resolution overlapping tiles, but whole-page
context is still required to relate tile candidates to the title block, legend,
scale, floor, rooms, panels and circuits.

---

# 7. AI Detection Scope

The interpreter recognizes only symbols approved for VED Electrical Services, and
also proposes architectural structure, scale evidence, rooms, panels and wiring
visibly present on the sheet. Source-defined examples: power outlets, wall switches,
lighting fixtures, data connection ports. The source states that automatic
recognition targets VED's standardized symbols, not arbitrary symbols from other
firms.

- Never silently expand classes beyond the active approved legend catalog. The
  drawing-specific approved legend is primary.
- PEC Part 1 (2017) and Part 2 (2020) references may support a private retrieval pack
  only with recorded edition/part/page provenance and VED approval; they never
  substitute for the drawing legend or professional review.
- Observed wiring is evidence copied from the uploaded sheet; generated wiring is a
  later A* result. Store their provenance and status separately. A sheet with no
  visible wiring yields no observed routes; never invent a circuit.

---

# 8. Confidence Handling

The implemented I3 YOLO baseline uses:

```text
Confidence threshold = 0.50
```

Detections below the threshold never automatically become confirmed components.

That threshold does not transfer to a VLM. Token probability and model-written
confidence text are not calibrated detection confidence. VLM candidates instead keep
evidence references, ambiguity/warnings, model provenance, deterministic validation
results and Designer review status. A release-specific confidence or calibration
policy may be adopted only after U5/U6 measurements.

Recommended detection states: `detected`, `confirmed`, `needs_review`, `corrected`,
`manually_added`, `deleted`.

[Inference] Keeping the original detection instead of deleting rejected predictions
makes accuracy testing and audit tracking easier.

---

# 9. 2D Layout System

## Technology

Konva.js or React-Konva, as the source architecture specifies for the interactive 2D
canvas.

## Layer Structure

```text
Layer 1 — Original Blueprint
Layer 2 — Detected Walls
Layer 3 — Room Boundaries
Layer 4 — Electrical Symbols
Layer 5 — Wiring
Layer 6 — Conduits
Layer 7 — Selection / Editing UI
```

The original floor plan stays unchanged; the source states the uploaded blueprint is
a reference the system must not modify.

---

# 10. Shared Geometry Model

One of the most important architectural requirements: the 2D and 3D editors must
**not keep unrelated versions of building geometry**. Use one normalized project
coordinate system:

```json
{
  "project_id": 15,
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

[Inference] Konva coordinates for 2D and Three.js coordinates for 3D can both be
derived from this model.

```text
Canonical Geometry
       │
       ├────→ Konva 2D
       │
       ├────→ Three.js 3D
       │
       ├────→ Routing Engine
       │
       └────→ Material Calculation
```

---

# 11. 3D Visualization

## Technology

Three.js, React Three Fiber, WebGL. Three.js is part of the source architecture for
reconstructing detected 2D plans as interactive 3D views.

## 3D Scene

The scene supports floor, walls, doors, windows, rooms, electrical panel, outlets,
switches, lighting fixtures, data ports, wiring and conduits.

## Camera

Required: orbit, pan, zoom, reset view, top view, perspective view.

---

# 12. 2D → 3D Reconstruction

```text
2D wall line
      ↓
3D wall segment

2D room polygon
      ↓
3D floor area

2D symbol coordinate
      ↓
3D fixture position

2D electrical route
      ↓
3D conduit/wire route
```

Each wall carries metadata such as:

```json
{
  "id": 54,
  "start": {
    "x": 2.5,
    "y": 1.2
  },
  "end": {
    "x": 5.8,
    "y": 1.2
  },
  "height": 2.7,
  "thickness": 0.15
}
```

---

# 13. Electrical Routing

The source specifies an A* spatial routing algorithm to determine wiring paths and
total wire lengths.

## Routing Inputs

Electrical panel location, device location, walls, rooms, structural boundaries,
route restrictions, elevation, floor level.

## Routing Output

Route coordinate points, horizontal distance, vertical distance, total route
distance, route type, connected devices, required wire type, required conduit type.

---

# 14. Electrical Routing Rules

A route never simply draws a direct Euclidean line between components; it must
represent realistic building movement.

[Inference] The routing engine should support rules such as:

```text
Horizontal routing → ceiling/service routing level

Vertical movement → inside or directly along wall paths

Device drop → ceiling route down through associated wall

Device rise → wall path upward toward ceiling/service route

Cross-room routing → ceiling/service level rather than diagonal paths through open space
```

These rules stay configurable because final electrical implementation needs
professional validation.

---

# 15. Multi-Floor Routing

The source identifies hidden vertical routes between floors as a key problem with
traditional 2D planning. The routing model therefore needs `floor_id`,
`floor_number`, `elevation`, `vertical_connector`, `route_start` and `route_end`.

```text
Floor 1 Panel
      ↓
Vertical Riser
      ↓
Floor 2 Ceiling Route
      ↓
Wall Drop
      ↓
Outlet
```

Vertical distance must be included in material calculations.

---

# 16. Materials and Cost Estimation

The source cost-estimation module takes detected symbol quantities + calculated
wiring lengths + official material prices, and produces an itemized Bill of
Materials and a total project estimate.

## Basic Formula

```text
Line Total = Quantity × Unit Price
```

Example:

```text
THHN Wire
Length: 135 m
Price: ₱25 / m

135 × 25 = ₱3,375
```

---

# 17. Pricing Rules

Material prices come from the database. Never hard-code prices in React components,
FastAPI endpoints, AI modules, routing modules or PDF templates. Use `materials`,
`material_prices` and `price_history`.

[Inference] Estimates should keep the unit prices used when they were created, so
later Admin price changes don't alter historical estimates.

---

# 18. Report Output

A completed project can produce: project information; floor-plan information;
detected electrical components and their quantities; wire and conduit lengths; Bill
of Materials; unit prices; line totals; overall estimated cost; 2D layout reference;
optional 3D preview; generation date; prepared-by information. The source system
explicitly includes an exportable PDF report in its System Output.

---

# 19. Database

Required database: MySQL. Primary Windows local-development workflow:

```text
XAMPP Control Panel
        ↓
Start MySQL
        ↓
MySQL at configured host/port
        ↓
PyMySQL
        ↓
SQLAlchemy ORM
        ↓
FastAPI
```

Default local assumptions:

```text
Host: 127.0.0.1
Port: 3306
Database: ved_electrical
```

These stay environment-configurable; credentials are never hard-coded in source.
FastAPI connects directly to MySQL. Apache and PHP are not required, and `phpMyAdmin`
is only an optional administration interface.

Use SQLAlchemy ORM, PyMySQL and SQLAlchemy metadata (`Base.metadata.create_all()`).
In the prototype, do not introduce Alembic or another migration framework; while the
schema is being tested, the development database may be reset and tables recreated
from the models. Production-grade migration/versioning is deferred until explicitly
requested. Avoid raw SQL throughout the application unless there is a specific
performance requirement.

---

# 20. Core Database Tables

Recommended initial schema:

```text
roles
users

projects
project_floors
floor_plans

processing_jobs
processed_images

rooms
walls
doors
windows

symbol_legends
detected_symbols
manual_corrections

layout_versions

electrical_panels
wiring_routes
route_segments

materials
material_prices
price_history

estimates
estimate_items

reports

audit_logs
```

---

# 21. Important Relationships

```text
User
 └── Projects

Project
 ├── Project Floors
 ├── Floor Plans
 ├── Layout Versions
 ├── Wiring Routes
 ├── Estimates
 └── Reports

Floor Plan
 ├── Processing Jobs
 ├── Walls
 ├── Rooms
 └── Detected Symbols

Detected Symbol
 └── Symbol Legend

Estimate
 └── Estimate Items

Estimate Item
 └── Material
```

---

# 22. Project States

Recommended lifecycle: `draft` → `uploaded` → `processing` → `needs_review` →
`layout_ready` → `routing_ready` → `estimated` → `report_ready` → `archived`.

Never infer the actual project state from UI assumptions; the backend is the source
of truth.

---

# 23. Processing Job States

AI operations use explicit states: `queued`, `processing`, `completed`, `failed`,
`cancelled`.

```json
{
  "job_id": 218,
  "type": "floor_plan_analysis",
  "status": "processing",
  "progress": 72
}
```

This lets React show meaningful progress instead of blocking the interface.

---

# 24. FastAPI Application Structure

```text
backend/
│
├── app/
│   │
│   ├── main.py
│   │
│   ├── core/
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── security.py
│   │   ├── logging.py
│   │   └── exceptions.py
│   │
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
│   │
│   ├── models/
│   │   ├── user.py
│   │   ├── project.py
│   │   ├── floor_plan.py
│   │   ├── symbol.py
│   │   ├── layout.py
│   │   ├── routing.py
│   │   ├── material.py
│   │   ├── estimate.py
│   │   └── report.py
│   │
│   ├── schemas/
│   │
│   ├── repositories/
│   │
│   ├── services/
│   │   ├── project_service.py
│   │   ├── processing_service.py
│   │   ├── layout_service.py
│   │   ├── routing_service.py
│   │   ├── estimation_service.py
│   │   └── report_service.py
│   │
│   ├── ai/
│   │   ├── preprocessing/
│   │   ├── wall_detection/
│   │   ├── symbol_detection/
│   │   ├── floor_plan_interpretation/
│   │   ├── ocr/
│   │   └── local_model_gateway/
│   │
│   ├── geometry/
│   │   ├── coordinates.py
│   │   ├── walls.py
│   │   ├── rooms.py
│   │   └── transforms.py
│   │
│   ├── routing/
│   │   ├── graph.py
│   │   ├── astar.py
│   │   ├── route_rules.py
│   │   └── measurements.py
│   │
│   └── reports/
│       ├── generator.py
│       └── templates/
│
├── tests/
│
└── requirements.txt
```

---

# 25. Frontend Structure

```text
frontend/
│
├── src/
│   │
│   ├── app/
│   │
│   ├── routes/
│   │
│   ├── components/
│   │
│   ├── features/
│   │   │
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
│   │
│   ├── api/
│   │
│   ├── hooks/
│   │
│   ├── stores/
│   │
│   ├── types/
│   │
│   ├── utils/
│   │
│   └── assets/
│
└── package.json
```

---

# 26. Storage Structure

Local development:

```text
storage/
│
├── uploads/
│   └── originals/
│
├── processed/
│
├── detections/
│
├── previews/
│
├── reports/
│
└── training/       # private, Git-ignored corpus/review/model-release workspace
```

Never overwrite the uploaded original. Every generated resource references its
project and floor plan.

---

# 27. Root Repository Structure

```text
ved-electrical-services/
│
├── frontend/
├── backend/
├── models/
│   └── yolo/
│
├── storage/
│
├── docs/
│   ├── architecture.md
│   ├── api.md
│   ├── database.md
│   ├── geometry.md
│   ├── routing.md
│   └── ai-pipeline.md
│
├── scripts/
│
├── docker/
│
├── .env.example
├── .gitignore
├── README.md
└── docker-compose.yml
```

---

# 28. Core API Groups

Organize FastAPI routes around resources, not UI pages:

```text
/api/auth
/api/users
/api/projects
/api/projects/{project_id}/floors
/api/projects/{project_id}/floor-plans
/api/floor-plans/{id}/process
/api/processing-jobs/{id}
/api/floor-plans/{id}/detections
/api/projects/{id}/layouts
/api/projects/{id}/routes
/api/materials
/api/projects/{id}/estimates
/api/projects/{id}/reports
/api/admin
```

---

# 29. Example Floor-Plan Processing Flow

```text
POST /api/projects/25/floor-plans
  → floor_plan_id = 81
POST /api/floor-plans/81/process
  → processing_job_id = 103
GET  /api/processing-jobs/103
  → status = completed
GET  /api/floor-plans/81/detections?processing_job_id=103
  → React loads review/editor
```

---

# 30. Authentication and Authorization

Authentication uses OAuth 2.0 + OpenID Connect (OIDC). The provider stays
configurable until a concrete one is selected.

```text
React Sign In
      ↓
FastAPI /api/auth/login
      ↓
Configured OAuth/OIDC Provider
      ↓
FastAPI /api/auth/callback
      ↓
Validated External Identity
      ↓
Local MySQL User Record
      ↓
VED Role Authorization
```

VED does not require or store a local application password; the external identity is
mapped to a local `users` record by provider name and subject identifier. (The
25 October managed-account model later added Admin-managed password accounts; see
`AGENTS.md` §23.)

Required local roles: `ADMIN`, `DESIGNER`. [Inference] A `PROJECT_ENGINEER` role
could be added later to separate responsibilities from Admin.

OAuth/OIDC establishes who the user is; the local MySQL role decides what they may do
in VED. The backend controls protected actions; hiding React buttons is not
authorization.

Security requirements:

- OAuth/OIDC client secrets stay server-side.
- Provider tokens and authorization codes never go into normal application logs.
- OAuth state validation is required.
- OIDC nonce/identity-token validation applies when the provider flow uses it.
- Authentication never relies only on frontend state.
- Secrets stay outside version control.

```text
Designer
    can create projects
    can upload plans
    can modify own projects
    can generate estimates
    can generate reports

Admin
    can manage users
    can manage symbols
    can manage material prices
    can inspect project data
    can inspect audit history
```

---

# 31. Audit Requirements

Track important actions, for example: `USER_LOGIN`, `PROJECT_CREATED`,
`FLOOR_PLAN_UPLOADED`, `ANALYSIS_STARTED`, `ANALYSIS_COMPLETED`, `SYMBOL_CORRECTED`,
`SYMBOL_ADDED`, `SYMBOL_REMOVED`, `ROUTE_RECALCULATED`, `PRICE_UPDATED`,
`ESTIMATE_GENERATED`, `REPORT_GENERATED`.

---

# 32. Error Handling

The API has no globally uniform top-level error envelope yet. Errors raised with
FastAPI `HTTPException` use:

```json
{
  "detail": {
    "error": {
      "code": "INVALID_FLOOR_PLAN",
      "message": "The uploaded floor plan does not meet processing requirements.",
      "details": {}
    }
  }
}
```

Request-validation failures use FastAPI's standard validation detail array. A future
error-contract ticket may unify these shapes; until then documentation and clients
reflect the implemented responses.

Never expose SQL errors, filesystem paths, Python stack traces, secret values or model
filesystem locations to normal users.

---

# 33. Upload Validation

Supported formats from the thesis: JPEG, PNG, PDF. Validate extension, MIME type,
file integrity, file size, image dimensions and PDF page availability. The source
places low-resolution and hand-drawn images outside the intended scope.

---

# 34. Development Priorities

Never try to build the whole system in one pass. Follow this dependency order:

```text
01 — Repository Foundation
02 — Database
03 — FastAPI
04 — Authentication
05 — Project Management
06 — File Upload
07 — AI Processing Framework
08 — Symbol Detection
09 — Geometry Representation
10 — 2D Editor
11 — 3D Reconstruction
12 — Spatial Routing
13 — Material Quantification
14 — Cost Estimation
15 — Report Generation
16 — Admin Management
17 — Testing
18 — Deployment
```

---

# 35. Phase 1 — Foundation

- **Build:** `frontend/`, `backend/`, `storage/`, `docs/`.
- **Configure:** React, JavaScript, Vite; FastAPI, SQLAlchemy, PyMySQL; MySQL (XAMPP
  for primary Windows local development).
- **Create:** `.env.example`, `.gitignore`, `README.md`.

No AI yet.

---

# 36. Phase 2 — Data Foundation

Implement users, roles, projects, project floors, floor plans, materials and pricing.
Create and verify the MySQL development schema from SQLAlchemy models before building
dependent modules. In the prototype phase, schema reset/recreation replaces migration
history.

---

# 37. Phase 3 — Project Workflow

Implement login, dashboard, create project, open project, upload floor plan and
project history. Uploaded plans may simply be displayed at this stage.

---

# 38. Phase 4 — AI Pipeline

Implement: image loading; PDF conversion; page normalization and quality assessment;
high-resolution overview/legend/tile preparation; local OCR and deterministic
geometry evidence; local multimodal interpretation; strict candidate validation and
fusion; advisory interpretation persistence; Designer review and deterministic
canonical adaptation.

Don't connect cost estimation yet. The legacy G/H/I implementation stays available
for comparison and rollback while U1–U14 replace the production interpretation path
incrementally; do not remove it in an earlier U ticket.

---

# 39. Phase 5 — Detection Review

Implement: original blueprint, AI bounding boxes, detected symbols, confidence
values, confirm detection, correct detection, delete detection, add missing symbol.
The user-corrected version becomes the authoritative layout input.

---

# 40. Phase 6 — Geometry Engine

Convert accepted detection and structural information into the normalized geometry
model. Three.js never parses raw YOLO or VLM output.

```text
Correct:
Validated and Designer-approved interpretation
 ↓
Normalized Geometry
 ↓
Three.js

Avoid:
Raw model candidate output
 ↓
Three.js-specific custom logic
```

---

# 41. Phase 7 — 2D Editor

Implement: blueprint background, walls, symbols, selection, dragging, adding,
deleting, wiring overlays, save, and undo/redo if included.

---

# 42. Phase 8 — 3D Viewer

Implement: wall extrusion, floor geometry, electrical device placement, camera
controls, layer visibility, 2D/3D synchronization. The first target is accurate
geometry; decorative materials, realistic lighting and furniture wait until
coordinate alignment works.

---

# 43. Phase 9 — Spatial Routing

Implement: routing graph, A*, obstacles, vertical routing, ceiling paths, wall drops,
route measurement. The source objective requires routing to account for vertical
elevation and structural obstructions.

---

# 44. Phase 10 — Cost Engine

- **Inputs:** confirmed electrical components, calculated wire length, calculated
  conduit length, material rules, database prices.
- **Output:** Bill of Materials, material quantities, unit prices, totals.

---

# 45. Phase 11 — Reporting

Generate a PDF with project and estimation information. Reports reference a specific
estimate version; downloading an old report never recalculates with current prices.

---

# 46. Testing Requirements

Current tooling:

```text
Backend:  Python unittest
          Combined pytest discovery includes canonical tests
Frontend: Vitest + Testing Library + jsdom
```

Run the backend suite from `backend/` with:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m pytest tests -q
```

`pytest` is not a direct dependency in `backend/requirements.txt`, though it may be
present through installed tooling or transitive dependencies. The suite has
`unittest`-style and canonical pytest cases; full coverage needs both. PRE12 ran both
commands, and their totals overlap. Ticket S1 below describes a future explicit
pytest foundation, not the current dependency file.

The thesis specifies:

- AI symbol recognition accuracy validation;
- comparison of AI counts against manual counts;
- unit testing;
- 3D spatial alignment validation;
- SQL-based cost calculation validation;
- ISO 25010 evaluation focusing on functional suitability, usability and performance
  efficiency.

Recommended test directories:

```text
backend/tests/unit/
backend/tests/integration/
backend/tests/api/
backend/tests/ai/
backend/tests/routing/
backend/tests/estimation/

frontend/src/**/*.test.jsx
```

---

# 47. System Limitations From the Thesis

Don't expand functionality beyond the declared scope. The thesis states:

```text
The system focuses on residential and commercial floor plans.

Automatic recognition is based on VED Electrical Services' standardized symbols.

Non-standard external symbols are outside automatic recognition.

Original uploaded blueprints must remain unchanged.

The system is a planning and estimation tool.

Generated electrical layouts still require professional review.

Low-resolution and hand-drawn plans are outside the intended detection scope.

Cost information does not automatically represent live market prices unless Admin updates the database.
```

---

# 48. Professional Validation Boundary

Never present generated layouts as final permit-ready engineering documents. The
thesis states that generated layouts and estimates must still be reviewed, validated
and signed by a Licensed Professional Engineer before installation or official permit
use. UI wording therefore uses terms such as "Generated Layout", "Planning Layout",
"Estimated Material Requirement" and "Estimated Project Cost", never wording that
presents outputs as professionally approved construction documents.

---

# 49. Coding Rules for Codex

1. Inspect existing files before creating replacements.
2. Preserve working functionality unless the task explicitly changes it.
3. Don't duplicate business logic between frontend and backend.
4. Keep FastAPI routers thin.
5. Put business logic in services.
6. Put persistence logic in repositories.
7. Keep AI processing isolated from HTTP route code.
8. Keep routing algorithms isolated from UI rendering.
9. Use typed Pydantic schemas for API input/output.
10. Use JavaScript types for frontend domain models.
11. Don't hard-code database IDs.
12. Don't hard-code material prices.
13. Don't hard-code filesystem paths.
14. Use environment variables for configuration.
15. Don't overwrite original floor-plan uploads.
16. Keep 2D and 3D geometry synchronized through the shared geometry model.
17. Run relevant tests after modifying a module.
18. Don't refactor unrelated modules during focused tasks.

---

# 50. Environment Variables

```env
APP_ENV=development

API_HOST=0.0.0.0
API_PORT=8000

# XAMPP-friendly local MySQL example.
# Replace change_me only in the ignored local .env file.
DATABASE_URL=mysql+pymysql://root:change_me@127.0.0.1:3306/ved_electrical

# OAuth 2.0 / OpenID Connect
OAUTH_PROVIDER=configure_me
OAUTH_CLIENT_ID=change_me
OAUTH_CLIENT_SECRET=change_me
OAUTH_REDIRECT_URI=http://localhost:8000/api/auth/callback
OAUTH_DISCOVERY_URL=change_me
OAUTH_SCOPES=openid profile email

# Application session/state protection
SESSION_SECRET=change_me

UPLOAD_DIR=storage/uploads
PROCESSED_DIR=storage/processed
REPORT_DIR=storage/reports

YOLO_MODEL_PATH=models/yolo/electrical-symbols.pt

# Planned local-VLM values. Add them to .env.example only in the implementing
# ticket, after U6 selects and pins a runtime/model.
LOCAL_VLM_MODEL_PATH=models/vlm/base-model
LOCAL_VLM_ADAPTER_PATH=models/vlm/adapters/ved-approved
LOCAL_VLM_RUNTIME_URL=http://127.0.0.1:8081
LOCAL_VLM_ALLOW_NETWORK=false

FRONTEND_URL=http://localhost:5173
```

Never commit real credentials.

---

# 51. Definition of Done

A feature is not complete just because it renders in a browser. A module is complete
when the applicable requirements are met:

```text
UI implemented
API implemented
Validation implemented
Authorization implemented
Database/schema change implemented
Database persistence implemented
Loading state implemented
Error state implemented
Relevant tests implemented
No unrelated regressions found
Project documentation updated
```

---

# 52. MVP Definition

The minimum viable system supports this complete workflow:

```text
User logs in
        ↓
Creates project
        ↓
Uploads floor plan
        ↓
System processes floor plan
        ↓
AI detects electrical symbols
        ↓
User reviews/corrects detections
        ↓
System builds editable 2D representation
        ↓
System generates synchronized 3D layout
        ↓
System calculates wiring routes
        ↓
System calculates material quantities
        ↓
Database pricing is applied
        ↓
System generates cost estimate
        ↓
System generates PDF report
```

If the whole pipeline doesn't work end to end, the system is still under development,
even if individual pages look finished.

---

# 53. Codex Start-Up Checklist

Before a major change, determine:

```text
What module am I changing?
What existing files own this responsibility?
What API does it depend on?
What database entities does it depend on?
Does it affect the shared geometry model?
Does it affect both 2D and 3D?
Does it affect routing?
Does it affect estimates?
Does the MySQL development schema need to change?
What tests need to pass?
```

Then inspect the relevant files before editing.

---

# 54. Architecture Summary

```text
                       ┌───────────────────────┐
                       │         USER          │
                       │ Electrical Designer   │
                       └───────────┬───────────┘
                                   │
                                   ▼
┌──────────────────────────────────────────────────────┐
│                  REACT FRONTEND                      │
│                                                      │
│ Dashboard │ Projects │ Konva 2D │ Three.js 3D        │
│ Routing │ Estimation │ Reports │ Admin UI            │
└─────────────────────────┬────────────────────────────┘
                          │
                    REST / JSON
                          │
                          ▼
┌──────────────────────────────────────────────────────┐
│                    FASTAPI                           │
│                                                      │
│ Auth │ Projects │ Processing │ Layout │ Routing      │
│ Materials │ Estimates │ Reports │ Administration     │
└─────────────┬───────────────────────┬────────────────┘
              │                       │
              ▼                       ▼
┌────────────────────────┐   ┌─────────────────────────┐
│      AI / CV ENGINE    │   │     MYSQL DATABASE      │
│                        │   │                         │
│ Page/Tiles/OCR         │   │ Users                   │
│ Local Multimodal VLM   │   │ Projects                │
│ Schema Validation      │   │ Layouts                 │
│ Evidence Fusion        │   │ Symbols                 │
└─────────────┬──────────┘   │ Routes                  │
              │              │ Materials               │
              ▼              │ Estimates               │
        Geometry Model       │ Reports                 │
              │              └─────────────────────────┘
       ┌──────┴──────┐
       │             │
       ▼             ▼
    Konva 2D     Three.js 3D
       │             │
       └──────┬──────┘
              │
              ▼
      Spatial Routing
              │
              ▼
     Material Quantity
              │
              ▼
      Cost Estimation
              │
              ▼
        PDF Report
```

---

# 55. Final Development Principle

```text
Floor Plan
   ↓
AI Interpretation
   ↓
Verified Geometry
   ↓
2D + 3D Visualization
   ↓
Spatial Routing
   ↓
Material Quantification
   ↓
Cost Estimation
   ↓
Report
```

**AI detection assists the designer; verified project geometry is the authoritative
source for routing, visualization, material computation and reports.**

Uploaded drawings may be unannotated from the user's side; training and release
evidence may not be. Pseudo-labels need VED review, frozen test data stays out of
training, and every promoted adapter must be reproducible and reversible. A model
returns empty/ambiguous evidence rather than fabricating walls, symbols, scale, rooms
or observed wiring.

This separation matters because the project supports manual correction of generated
layouts and uses them as a planning and estimation tool, not as automatically
approved engineering plans.

---

# 56. Codex Ticket Execution Rules

Implement the project through **small, isolated tickets**, never large features in
one pass. Each ticket should:

1. Have one primary responsibility.
2. Touch the smallest reasonable set of files.
3. Define explicit inputs and outputs.
4. List dependencies on earlier tickets.
5. Include acceptance criteria checkable manually or by tests.
6. Avoid unrelated refactors.
7. Preserve existing working functionality.
8. Include or update tests where practical.
9. Update documentation when it changes an API, schema, environment variable or shared
   data contract.
10. Report and publish the completed ticket before continuing, and continue only within
    an explicitly authorized sequence; otherwise stop.

## Ticket Completion Format

```text
Ticket:
Status:
Files changed:
Database/schema changes:
API changes:
Tests added/updated:
Manual verification performed:
Known limitations:
Next dependency:
```

A ticket is not complete until its acceptance criteria are satisfied.

---

# 57. Isolated Development Ticket Breakdown

Completed ticket descriptions record what each ticket introduced at the time.
PRE1–PRE12 supersede older limitations around discovery, reload, artifact manifests,
metric inputs, catalog administration, save concurrency, execution controls and
reviewer authority. Current behavior is summarized above and in the PRE section; do
not rebuild those foundations inside U tickets.

## Epic A — Repository Foundation

### TICKET A1 — Create Root Repository Structure

**Goal:** Create the initial project directories without application features.

**Dependencies:** None.

**Scope:** `frontend/`, `backend/`, `storage/`, `docs/`, `models/`, `scripts/`.

**Acceptance Criteria:**

- [ ] All required root directories exist.
- [ ] No application feature code is added yet.
- [ ] `.gitignore` exists and excludes environment files, Python cache files, Node modules, uploaded files, generated reports and local model artifacts where appropriate.
- [ ] `README.md` identifies the frontend and backend directories.
- [ ] Existing files are not deleted or replaced without a documented reason.

---

### TICKET A2 — Create Environment Configuration Template

**Goal:** Define the environment variables the application needs.

**Dependencies:** A1.

**Acceptance Criteria:**

- [ ] `.env.example` exists.
- [ ] It contains database, API, frontend URL, upload, processed and report directory, OAuth/OIDC, session and YOLO model settings.
- [ ] No real password, secret, API key or private connection string is committed.
- [ ] Backend configuration reads environment variables, not hard-coded paths.
- [ ] Missing variables that the active feature requires produce a clear configuration/startup error.

---

### TICKET A3 — Initialize React + JavaScript + Vite Frontend

**Goal:** Create a minimal runnable frontend.

**Dependencies:** A1.

**Acceptance Criteria:**

- [ ] React runs locally through Vite.
- [ ] JavaScript compilation succeeds.
- [ ] The application has a simple placeholder landing screen.
- [ ] No 2D, 3D, AI or estimation logic yet.
- [ ] `npm run build` completes successfully.

---

### TICKET A4 — Initialize FastAPI Backend

**Goal:** Create a minimal FastAPI application.

**Dependencies:** A1, A2.

**Acceptance Criteria:**

- [ ] FastAPI starts through Uvicorn.
- [ ] `GET /health` returns HTTP 200.
- [ ] The health response follows the documented JSON structure.
- [ ] API routes are separate from `main.py`.
- [ ] No business logic in `main.py`.
- [ ] Backend dependencies are documented.

---

## Epic B — Database Foundation

### TICKET B1 — Configure SQLAlchemy MySQL Connection

**Goal:** Connect FastAPI to MySQL through SQLAlchemy and PyMySQL, with XAMPP-managed MySQL as the primary Windows workflow.

**Dependencies:** A2, A4.

**Acceptance Criteria:**

- [ ] The database URL comes from environment configuration.
- [ ] The application connects to the configured MySQL database.
- [ ] The documented Windows workflow connects to MySQL started from XAMPP.
- [ ] SQLAlchemy engine/session management is isolated in the backend core/database layer.
- [ ] PyMySQL is the MySQL DBAPI driver unless a later ticket changes it.
- [ ] A failed connection gives a clear application error without exposing credentials.
- [ ] No database credentials are hard-coded.
- [ ] Apache and PHP are not required for the connection.
- [ ] No Alembic or migration framework is introduced.

---

### TICKET B2 — Initialize Development Database Schema

**Goal:** Create the MySQL development schema from SQLAlchemy ORM models without migration tooling.

**Dependencies:** B1.

**Acceptance Criteria:**

- [ ] MySQL remains the configured database.
- [ ] Schema definitions come from SQLAlchemy models.
- [ ] A controlled development initialization command/function creates missing tables from SQLAlchemy metadata.
- [ ] Running it against an empty `ved_electrical` development database creates the required tables.
- [ ] Credentials still come from environment configuration.
- [ ] No Alembic dependency, migration directory or migration command.
- [ ] Development schema reset/recreation behavior is documented for the prototype phase.
- [ ] No production schema-migration guarantee is claimed.

---

### TICKET B3 — Create OAuth Users and Roles Tables

**Goal:** Implement the local authorization schema used after OAuth/OIDC identity verification.

**Dependencies:** B2.

**Acceptance Criteria:**

- [ ] `roles` table exists.
- [ ] `users` table exists.
- [ ] A user needs no local password or password-hash field.
- [ ] The user model stores the OAuth/OIDC provider identifier and provider subject/user identifier.
- [ ] Provider + provider subject uniquely identify an external identity.
- [ ] Email and display name can be stored when the provider supplies them.
- [ ] An optional avatar/profile image URL can be stored.
- [ ] A user references a valid local VED role.
- [ ] Initial roles include `ADMIN` and `DESIGNER`.
- [ ] The schema can be created in the MySQL development database through the SQLAlchemy initialization workflow.

---

### TICKET B4 — Create Projects Table

**Goal:** Persist project metadata.

**Dependencies:** B3.

**Acceptance Criteria:**

- [ ] `projects` table exists.
- [ ] Each project references its owner/creator.
- [ ] Project name, status, timestamps and optional client/location metadata are supported.
- [ ] Project status uses a documented set of allowed states.
- [ ] The project model and constraints can be created in the MySQL development schema.

---

### TICKET B5 — Create Project Floors and Floor Plans Tables

**Goal:** Support multiple floors and uploaded source plans.

**Dependencies:** B4.

**Acceptance Criteria:**

- [ ] `project_floors` table exists.
- [ ] `floor_plans` table exists.
- [ ] A project can have multiple floors.
- [ ] A floor can reference one or more uploaded floor-plan records if versioning is required.
- [ ] Original filename, stored filename/path, MIME type, file size and processing status are stored.
- [ ] Original uploads are not overwritten.

---

## Epic C — Authentication and Authorization

### TICKET C1 — Configure OAuth/OIDC Authentication

**Goal:** Establish provider-configurable OAuth 2.0 / OpenID Connect configuration for FastAPI.

**Dependencies:** B3.

**Acceptance Criteria:**

- [ ] OAuth/OIDC configuration comes from environment variables.
- [ ] Client ID is not hard-coded.
- [ ] Client secret is not hard-coded.
- [ ] Redirect URI is configurable.
- [ ] Provider/discovery configuration is configurable.
- [ ] Missing required settings fail clearly when authentication starts.
- [ ] Provider tokens and authorization codes are not logged.
- [ ] No local password authentication or password-hashing utility is introduced.

---

### TICKET C2 — Implement OAuth Login and Callback

**Goal:** Authenticate users through the configured OAuth/OIDC provider and resolve the verified identity to a local MySQL user.

**Dependencies:** C1.

**Acceptance Criteria:**

- [ ] `GET /api/auth/login` starts the OAuth/OIDC authorization flow.
- [ ] `GET /api/auth/callback` handles the provider callback.
- [ ] OAuth state is validated before accepting the callback.
- [ ] OIDC identity validation applies when the provider flow requires it.
- [ ] Invalid or failed authorization returns a controlled authentication error.
- [ ] Successful authentication resolves the external identity to a local MySQL user record.
- [ ] New valid external identities can create/link a local VED user according to the documented rule.
- [ ] No local password is requested or stored.
- [ ] OAuth client secrets are never returned to the frontend.
- [ ] Raw provider tokens and authorization codes are not logged.
- [ ] Login activity can be audited later without changing the endpoint contract.

---

### TICKET C3 — Implement Current User Endpoint

**Goal:** Let the frontend restore an authenticated VED session.

**Dependencies:** C2.

**Acceptance Criteria:**

- [ ] `GET /api/auth/me` exists.
- [ ] Valid authentication returns the local user ID, name/display name, email when available, and VED role.
- [ ] Missing or invalid authentication returns HTTP 401.
- [ ] The protected-route dependency is reusable.
- [ ] Provider tokens are not returned by `/api/auth/me`.

---

### TICKET C4 — Implement Role-Based Authorization

**Goal:** Restrict Admin and Designer actions by local MySQL role after OAuth/OIDC authentication.

**Dependencies:** C3.

**Acceptance Criteria:**

- [ ] A reusable backend role-check dependency exists.
- [ ] An Admin-only sample route rejects Designer accounts.
- [ ] Designer-accessible routes stay accessible to authorized Designers.
- [ ] Provider identity never directly grants VED Admin privileges.
- [ ] Authorization does not rely only on hiding frontend controls.
- [ ] Authorization behavior has automated tests.

---

### TICKET C5 — Build Frontend OAuth Sign-In Screen

**Goal:** Connect the React authentication UI to the FastAPI OAuth/OIDC flow.

**Dependencies:** A3, C2, C3.

**Acceptance Criteria:**

- [ ] The login screen offers a provider-neutral Sign In action.
- [ ] Sign In starts the backend OAuth/OIDC flow instead of collecting a local password.
- [ ] Successful authentication returns the user to the application.
- [ ] OAuth/OIDC errors show a readable error state.
- [ ] Authentication state can be restored with `/api/auth/me`.
- [ ] Protected frontend routes redirect unauthenticated users.
- [ ] OAuth client secrets and raw provider tokens are not exposed in browser logs.

---

### TICKET C6 — Implement Logout

**Goal:** End the local authenticated VED session.

**Dependencies:** C2, C3.

**Acceptance Criteria:**

- [ ] A logout endpoint/action exists.
- [ ] The local authenticated session is invalidated.
- [ ] `/api/auth/me` returns unauthenticated after logout.
- [ ] The frontend returns to the unauthenticated state.
- [ ] Logout does not modify unrelated external provider account data.

---

## Epic D — Project Management

### TICKET D1 — Create Project API

**Goal:** Let authenticated Designers create projects.

**Dependencies:** B4, C4.

**Acceptance Criteria:**

- [ ] `POST /api/projects` exists.
- [ ] The project owner comes from the authenticated user, not a client-supplied user ID.
- [ ] Required fields are validated.
- [ ] The created project is persisted.
- [ ] The response uses a typed Pydantic schema.
- [ ] Unauthorized creation is rejected.

---

### TICKET D2 — List User Projects API

**Goal:** Return the projects the authenticated user can access.

**Dependencies:** D1.

**Acceptance Criteria:**

- [ ] `GET /api/projects` exists.
- [ ] A Designer sees only projects they are authorized to view.
- [ ] Admin behavior is explicitly defined.
- [ ] Results include project status and updated timestamp.
- [ ] An empty project list returns an empty array, not an error.

---

### TICKET D3 — Project Detail API

**Goal:** Load one project workspace.

**Dependencies:** D2.

**Acceptance Criteria:**

- [ ] `GET /api/projects/{project_id}` exists.
- [ ] Unauthorized access returns 403 or 404 according to the chosen policy.
- [ ] Project metadata is returned.
- [ ] The response does not load unrelated large AI or geometry payloads.
- [ ] Invalid IDs are handled cleanly.

---

### TICKET D4 — Project Dashboard UI

**Goal:** Display and open projects from React.

**Dependencies:** D2, D3.

**Acceptance Criteria:**

- [ ] The dashboard lists available projects.
- [ ] The user can create a project.
- [ ] The user can open a project.
- [ ] Empty, loading and error states are visible.
- [ ] The displayed project status comes from the backend.

---

## Epic E — Floor Plan Upload

### TICKET E1 — Implement Upload Validation Service

**Goal:** Validate JPEG, PNG and PDF inputs before storage.

**Dependencies:** B5.

**Acceptance Criteria:**

- [ ] JPEG is supported.
- [ ] PNG is supported.
- [ ] PDF is supported.
- [ ] Unsupported file types are rejected.
- [ ] MIME type and extension are checked.
- [ ] Maximum file size is configurable.
- [ ] Corrupt images/PDFs return a clear validation error.
- [ ] The validation service is testable without an HTTP request.

---

### TICKET E2 — Implement Floor Plan Storage Service

**Goal:** Save original uploads safely.

**Dependencies:** E1, A2.

**Acceptance Criteria:**

- [ ] The original file is saved under the configured upload directory.
- [ ] Stored filenames avoid collisions.
- [ ] User-supplied filenames cannot escape the upload directory.
- [ ] Original files are never modified by later processing.
- [ ] The database stores metadata and the storage reference.
- [ ] Failed storage leaves no inconsistent "successful" database record.

---

### TICKET E3 — Create Floor Plan Upload API

**Goal:** Upload a plan into a specific project/floor.

**Dependencies:** E2, D3.

**Acceptance Criteria:**

- [ ] `POST /api/projects/{project_id}/floor-plans` exists.
- [ ] Upload requires project authorization.
- [ ] A valid file creates a `floor_plans` record.
- [ ] An invalid file returns a clear 4xx response.
- [ ] The response includes floor plan ID and processing status.
- [ ] Existing original uploads stay unchanged.

---

### TICKET E3A — Project Floor API

**Goal:** List and create the project floors the upload workflow needs.

**Dependencies:** B5, C4, D3, E3.

**Acceptance Criteria:**

- [ ] `GET /api/projects/{project_id}/floors` exists.
- [ ] `POST /api/projects/{project_id}/floors` exists.
- [ ] A Designer lists and creates floors only for owned projects.
- [ ] Cross-owner Designer access returns `404`.
- [ ] Admin can list project floors but not create them.
- [ ] An accessible project with no floors returns an empty array.
- [ ] Requests and responses use typed Pydantic schemas.
- [ ] Floor order is deterministic: `sort_order`, then ID.
- [ ] No database schema change.

---

### TICKET E4 — Build Floor Plan Upload UI

**Goal:** Let users upload floor plans from the project workspace.

**Dependencies:** E3, E3A.

**Acceptance Criteria:**

- [ ] JPEG, PNG and PDF are selectable.
- [ ] Unsupported files are blocked or clearly rejected.
- [ ] Upload progress/loading state is visible.
- [ ] A successful upload appears in the workspace.
- [ ] Backend validation errors are shown.
- [ ] Uploading does not modify the original source image.

---

## Epic F — AI Processing Jobs

### TICKET F1 — Create Processing Jobs Table

**Goal:** Track long-running analysis operations.

**Dependencies:** B5.

**Implementation status:** Complete. F1 persists job records only; F2 owns
start-processing.

- `processing_jobs.floor_plan_id` is an indexed required foreign key to
  `floor_plans.id`.
- The `type` column is exposed as Python attribute `job_type` and stays open to future
  job types.
- `status` defaults to `queued`, constrained by `ck_processing_jobs_status`.
- `progress` defaults to `0`, constrained to 0–100 by `ck_processing_jobs_progress`.
- `error_message` is nullable; `created_at` and `updated_at` are server-generated.
- `FloorPlan.processing_jobs` and `ProcessingJob.floor_plan` form the bidirectional
  relationship.

No processing API, upload hook, background worker, queue or AI/CV operation is part
of F1.

**Acceptance Criteria:**

- [ ] `processing_jobs` table exists.
- [ ] A job stores type, status, progress, timestamps and error message.
- [ ] Allowed states include `queued`, `processing`, `completed`, `failed` and `cancelled`.
- [ ] A job references its floor plan.
- [ ] The model can be created in the MySQL development schema.

---

### TICKET F2 — Create Start Processing Endpoint

**Goal:** Start analysis without blocking the initial request.

**Dependencies:** F1, E3.

**Implementation status:** Complete. F2 creates and commits a queued
`floor_plan_analysis` job and returns immediately without running analysis.

- `POST /api/floor-plans/{floor_plan_id}/process` takes no body and returns `202` with
  a typed `job_id` and `queued` status.
- Only the owning Designer may start processing. Admin and unsupported roles get
  `403`; missing, inaccessible and cross-owner records get sanitized responses that
  don't disclose ownership.
- The authorized floor-plan row is locked with `SELECT ... FOR UPDATE` before checking
  active jobs. An existing `queued` or `processing` job returns `409`; terminal jobs
  allow another attempt.
- The job row is the durable queue entry. No worker or AI operation runs in F2.
- Failure persistence stores a stable safe message and changes neither the original
  upload nor `floor_plans.processing_status`.
- Database creation failures roll back and return a sanitized `503`.

F2 adds no status endpoint, worker, external queue, upload hook, cancellation or
floor-plan listing.

**Acceptance Criteria:**

- [ ] `POST /api/floor-plans/{id}/process` exists.
- [ ] It checks floor-plan authorization.
- [ ] A processing job is created.
- [ ] The response returns the job ID.
- [ ] An accidental second request does not silently create uncontrolled duplicate processing.
- [ ] Job failure is persisted.

---

### TICKET F3 — Create Processing Status Endpoint

**Goal:** Let the frontend track job progress.

**Dependencies:** F2.

**Implementation status:** Complete. A read-only status endpoint that starts no worker
and changes no processing state.

- `GET /api/processing-jobs/{job_id}` returns only `job_id`, `type`, `status`,
  `progress` and nullable `error_message`.
- Designers read jobs in their own projects; Admins read any job. Missing and
  cross-owner jobs share a sanitized `404`.
- Unauthenticated requests get `401`; unsupported roles get `403`.
- Failed jobs return a stable generic message. Raw stored errors, paths, SQL, secrets
  and stack traces are never returned.
- Repository reads select only public job fields, prohibit lazy loading, take no row
  lock and write nothing.

F3 adds no processing UI, worker, queue, cancellation, upload hook, AI/CV or
floor-plan listing.

**Acceptance Criteria:**

- [ ] `GET /api/processing-jobs/{id}` exists.
- [ ] The response includes status and progress.
- [ ] Failed jobs include a safe error message.
- [ ] Internal stack traces and filesystem paths are not returned.
- [ ] Unauthorized job access is rejected.

---

### TICKET F4 — Build Processing Status UI

**Goal:** Show AI processing progress in React.

**Dependencies:** F3.

**Implementation status:** Complete. Frontend controls for starting and monitoring
jobs for upload responses kept in the current page session; no backend or OpenAPI
operation added.

- Designer upload cards start one F2 request at a time. Admins get no processing
  controls.
- A valid F2 active-job conflict is adopted using only its positive integer job ID;
  malformed conflicts need an explicit new attempt.
- Queued and processing jobs show exact F3 progress. Polling uses a sequential,
  abortable two-second timeout and never overlaps status requests.
- Polling stops on terminal states, unmount, session expiry, authorization or lookup
  failures and temporary errors. Temporary failures keep the job ID and offer an
  explicit status retry instead of retrying forever.
- Completed jobs say analysis review is a later feature. Failed and cancelled jobs
  offer a new F2 attempt; failure output uses only F3's sanitized nullable message or a
  generic fallback.

F4 adds no persistent upload discovery, local storage, worker, queue, cancellation
endpoint, AI/CV or result/review behavior. With no floor-plan listing endpoint, the
controls don't repopulate after reload.

**Acceptance Criteria:**

- [ ] The UI can start processing.
- [ ] The UI shows queued/processing/completed/failed states.
- [ ] Completed processing triggers the next workflow state.
- [ ] Failed processing offers a clear retry path.
- [ ] The page doesn't freeze while analysis runs.

---

## Epic G — Image Preprocessing

### TICKET G1 — Implement PDF-to-Image Conversion

**Goal:** Convert supported PDF pages into processable raster images.

**Dependencies:** F2.

**Implementation status:** Complete. An isolated backend service using
`pypdfium2==5.13.0` with bundled PDFium, callable without FastAPI, HTTP or a database
at its low-level boundary.

- Each call converts exactly one page to RGB PNG. Pages are one-based, default to 1,
  and reject zero, negative or out-of-range values.
- Rendering defaults to 150 DPI; validated internal callers may pass another DPI.
  Neither page nor DPI selection is exposed through HTTP.
- Output: `pdf-pages/floor-plan-<id>/job-<id>/page-<NNNN>.png` under `PROCESSED_DIR`;
  the returned reference uses forward slashes.
- Source references stay relative and resolve under `<UPLOAD_DIR>/originals`. The
  source must be a regular PDF with `application/pdf` metadata. Traversal, absolute
  paths, symlink escapes and raster inputs are rejected.
- Rendering enforces a pre-allocation pixel limit, honors effective page rotation,
  encodes in memory, and writes exclusively without silently overwriting a derived
  page. Partial output is removed where safe.
- The higher-level callable commits the job as `processing` before conversion.
  Success leaves it `processing`; it neither marks analysis complete nor changes
  `floor_plans.processing_status`.
- Conversion failure commits `failed` with only `Floor-plan PDF conversion failed.`
  Raw renderer errors, paths, SQL and stack traces are never persisted. Persistence
  failure is reported separately and safely.
- Original PDF bytes and floor-plan metadata stay unchanged. The derived path is
  returned for later orchestration, not stored in a new table.

F2 doesn't invoke G1 because no worker exists. G1 adds no API, schema,
normalization, OpenCV, inference or raster processing; G2 is a separate downstream
callable.

**Acceptance Criteria:**

- [ ] PDF conversion is isolated in a service/module.
- [ ] The output image path is separate from the original PDF.
- [ ] The original PDF is unchanged.
- [ ] Conversion errors mark the processing job as failed.
- [ ] Page selection behavior is documented.
- [ ] A unit/integration test covers at least one valid PDF.

---

### TICKET G2 — Implement Image Normalization

**Goal:** Normalize image orientation and processing dimensions.

**Dependencies:** G1 for PDFs; E3 for image inputs.

**Implementation status:** Complete. A Pillow-only service with a filesystem/scalar
low-level boundary and a database-aware job wrapper. No route or worker invokes it.

- Uploaded JPEG/PNG originals resolve under `<UPLOAD_DIR>/originals`. PDF input needs a
  matching G1 `ConvertedPdfPage` or a strictly validated portable reference under the
  same floor-plan/job directory.
- Content is fully decoded and must match its MIME type and extension. Traversal,
  absolute paths, missing files, directories, symlink escapes, corrupt/truncated
  content and decompression-bomb dimensions fail safely.
- EXIF orientation is applied without portrait/landscape guessing. Transparency is
  composited onto white, supported modes convert to RGB, and EXIF/unrelated metadata
  is stripped from the derived PNG.
- Images are never upscaled. The longest oriented edge is reduced to 4096 pixels only
  when needed, keeping aspect ratio with LANCZOS resampling.
- `NormalizedImage` records encoded, oriented and final dimensions, orientation/resize
  flags, MIME types, IDs, reference and byte size.
- Output is created exclusively at `normalized/floor-plan-<id>/job-<id>/image.png`
  under `PROCESSED_DIR`; existing results are never overwritten and partial writes are
  removed safely.
- Queued and already-processing jobs are accepted. Progress is unchanged; success
  leaves the job `processing`. Failure persists only `Floor-plan image normalization
  failed.`
- Floor-plan metadata, originals and G1 pages stay unchanged. No `processed_images`
  table, column, sidecar, API, worker, OpenCV or F2/G1/G2 orchestration.

G3 is separate and consumes only G2 output.

**Acceptance Criteria:**

- [ ] JPEG and PNG inputs can be loaded.
- [ ] PDF-converted images can be loaded.
- [ ] Image dimensions are recorded.
- [ ] Processing does not replace the original.
- [ ] Normalized output is written to processed storage.
- [ ] Invalid image input fails gracefully.

---

### TICKET G3 — Implement OpenCV Preprocessing Pipeline

**Goal:** Produce processed images for wall and symbol detection.

**Dependencies:** G2.

**Implementation status:** Complete. An isolated `app.ai.preprocessing` package using
`opencv-python-headless==4.14.0.94` and `numpy==2.5.2`. No route; F2 and G2 don't
invoke it because no worker exists.

- The pure array boundary takes three-channel normalized RGB `uint8` data and returns
  typed stage arrays without HTTP, filesystem or database needs.
- Stages: grayscale, median noise reduction, optional Gaussian blur, binary
  thresholding. Dimensions and `uint8` dtype are kept; the final image contains only
  0 and 255.
- Otsu thresholding is the default and records the selected threshold. Fixed mode
  uses an explicit 0–255 value. Inversion is off unless configured.
- Frozen `PreprocessingParameters` default to median kernel 3, Gaussian on with
  kernel 3 and sigma 0.0, Otsu, fixed value 127, no inversion and no debug writes.
  Kernels are odd integers 3–31; Boolean numerics, non-finite sigma, unknown modes and
  unknown fields fail safely.
- The filesystem boundary accepts only a matching G2 `NormalizedImage` or the exact
  `normalized/floor-plan-<id>/job-<id>/image.png` reference under `PROCESSED_DIR`. IDs,
  absolute/portable path agreement, symlink confinement, PNG format, three-channel
  content and dimensions are validated. G2 bytes are never modified.
- Optional debug artifacts are exclusive single-channel PNGs under
  `preprocessed/floor-plan-<id>/job-<id>/`: `grayscale.png`, `denoised.png`, optional
  `blurred.png` and `thresholded.png`. Existing files are never overwritten; partial
  writes get compensating cleanup.
- The optional database wrapper needs a matching already-`processing`
  `floor_plan_analysis` job. Success keeps status and progress; failure persists only
  `Floor-plan preprocessing failed.`
- No schema, manifest, processed-image row, worker, API, morphology, Canny, Hough,
  contour, wall detection, YOLO or geometry. H1 is next.

**Acceptance Criteria:**

- [ ] Grayscale conversion is implemented.
- [ ] Noise reduction is implemented.
- [ ] Gaussian blur is implemented where configured.
- [ ] Thresholding is implemented.
- [ ] Processing parameters are centralized/configurable.
- [ ] Output can be saved for debugging/evaluation.
- [ ] Unit tests verify output type and dimensions.

---

## Epic H — Structural Geometry Detection

### TICKET H1 — Implement Wall-Line Detection Prototype

**Goal:** Detect candidate wall lines from a processed floor plan.

**Dependencies:** G3.

**Implementation status:** Complete. An isolated in-memory candidate detector: Canny
edges, then OpenCV's probabilistic Hough transform. It consumes only G3's thresholded
array and never reopens or writes an image file.

- `WallDetectionParameters` centralizes strictly validated prototype defaults: Canny
  50/200, aperture 3; Hough rho 1.0, theta 1.0 degree, vote threshold 50, minimum
  length 50, maximum gap 10, maximum 2000 candidates.
- Input is a G3 `PreprocessedImage` or an isolated two-dimensional binary `uint8` array.
  Dimensions must be positive, no edge over 4096 pixels, and G3 width/height must match
  the thresholded array. Input bytes are never mutated.
- Coordinates are plain Python integers in raw pixel space: top-left origin, x right, y
  down. The topmost endpoint comes first; the leftmost breaks horizontal ties.
- Angles are normalized to `[0, 180)`; public angle and pixel-length values round to six
  decimals.
- Exact canonical duplicates are removed; nearby or collinear segments are not merged.
  Candidates sort by start y, start x, end y, end x before one-based IDs are assigned,
  giving stable JSON-serializable output.
- Unique results above the maximum are deterministically capped with
  `truncated=true`. Empty, all-white, all-black and line-free inputs return an empty
  tuple with `truncated=false`, without error.
- Candidates are raw, unverified wall suggestions. No persistence, walls table,
  previews, scale conversion, thickness/pairing, rooms, APIs, workers, job-state
  changes, frontend overlays, YOLO or symbol detection.

H2 is next.

**Acceptance Criteria:**

- [ ] The Hough Line Transform (or selected OpenCV method) is isolated in a wall-detection module.
- [ ] Detection returns coordinates instead of drawing into the UI.
- [ ] Output uses the documented coordinate structure.
- [ ] Empty/noisy results are handled without crashing.
- [ ] A sample test image produces a deterministic output format.

---

### TICKET H2 — Normalize Wall Coordinates

**Goal:** Convert image-space wall coordinates into the canonical geometry representation.

**Dependencies:** H1.

**Implementation status:** Complete. A pure, immutable `app.geometry` contract that
validates H1 output and converts raw image-space candidates into the shared metric
plane. No OpenCV, API, filesystem, database, worker, model, job-state or frontend
dependency.

- Every conversion needs an explicit positive finite `pixels_per_meter`; there is no
  default. Booleans, zero, negatives, strings, NaN, infinity and missing values fail
  through the sanitized error contract.
- Physical scale is never inferred from PDF rendering DPI; the
  `100 pixels_per_meter` example is illustrative, not calibrated data.
- Canonical coordinates use meters, the normalized image's top-left origin, x right
  and y down, keeping image overlay alignment.
- H1 IDs and order, raw integer endpoints, raw lengths, raw angles and source
  truncation are kept exactly. Empty H1 results stay valid empty geometry.
- Canonical endpoints are `pixel_coordinate / pixels_per_meter`; metric length is
  derived from canonical endpoints, not the raw length.
- Internal values keep full precision. Serialized metric coordinates and lengths round
  to nine decimals, normalize negative zero, stay numeric, and contain only plain
  Python/JSON values.
- Complete H1 metadata, dimensions, IDs, order, endpoint bounds, length and angle
  contracts are validated before conversion. No NumPy scalar leaks into the result.
- H2 does not merge, snap, extend, filter or re-deduplicate candidates, and implements
  no wall thickness, rooms, persistence or scale detection.
- Future Konva and Three.js adapters consume the same canonical coordinates:
  canonical x → Three.js x, canonical y → Three.js z, floor elevation → Three.js y. H2
  implements no adapter or renderer.

H2 output stays unverified machine-candidate geometry. H3 persists it; K1 owns the
complete cross-domain geometry schema.

**Acceptance Criteria:**

- [ ] Raw pixel coordinates are kept where needed.
- [ ] Canonical coordinates use one documented unit/scale model.
- [ ] Conversion lives in the geometry layer, not UI code.
- [ ] Konva and Three.js don't define separate wall geometries.
- [ ] Coordinate conversion has unit tests.

---

### TICKET H3 — Persist Wall Geometry

**Goal:** Save detected/verified walls.

**Dependencies:** H2.

**Implementation status:** Complete. H3 adds the seventh prototype table, `walls`,
with repository and service boundaries for transactional detected-wall replacement
and read-only retrieval. It does not connect H1/H2 to a worker or route.

- Every wall keeps indexed floor-plan and processing-job foreign keys. The
  project-floor association goes through `Wall -> FloorPlan -> ProjectFloor`; no
  redundant project-floor key is stored.
- Raw pixel endpoints/length, canonical meter endpoints/length, explicit
  pixels-per-meter scale, candidate ID, angle, status and timestamps are stored, in
  fixed-scale `Decimal` columns.
- Status is `detected` or `verified`. H3 machine persistence writes only `detected` and
  adds no verification transition or editor.
- Persistence needs exact, complete, non-truncated H2 geometry and a matching
  `floor_plan_analysis` job still `processing`.
- Replacement locks the floor-plan row, protects verified walls, deletes the current
  detected set, inserts the complete replacement and commits once. Identical reruns
  don't accumulate duplicates, newer jobs replace older detected rows, fewer
  candidates remove stale rows, and empty geometry clears the detected set.
- Any read, delete, insert, flush or commit failure rolls back and surfaces only a
  stable sanitized error. Job progress/status, floor-plan processing status and stored
  images are unchanged.
- Retrieval returns an immutable candidate-ordered tuple with exact internal `Decimal`
  values and an optional JSON-compatible serializer. It loads no relationships and runs
  neither OpenCV nor H2.
- No wall API, review UI, manual editing, room/door/window/symbol persistence, worker,
  layout versioning, I1 behavior or complete K1 geometry.

**Acceptance Criteria:**

- [ ] Walls are linked to the correct floor plan/floor.
- [ ] Start and end coordinates are stored.
- [ ] Geometry can be retrieved later without rerunning OpenCV.
- [ ] Reprocessing behavior is defined so duplicate wall sets don't silently accumulate.
- [ ] Persistence tests pass.

---

## Epic I — Implemented Legacy YOLO Symbol Detection

I1–I4 are completed history and remain the migration comparison and rollback path.
They are not the target production architecture after U14.

### TICKET I1 — Implement YOLO Model Loader

**Goal:** Load the configured trained electrical-symbol model.

**Dependencies:** A2.

**Implementation status:** Complete. An isolated lazy loader for a configured local
`.pt` model. `YOLO_MODEL_PATH` is the only model-location setting; relative values
resolve from the repository root, and the maintained example is
`models/yolo/electrical-symbols.pt`. No trained model is committed.

- Path, extension, file type, existence and readability are validated before the
  official `YOLO(model_path)` constructor runs, so model shorthand can't trigger an
  automatic download.
- Absolute local paths work; URLs, directories, malformed paths, unsupported extensions
  and missing files fail with stable sanitized errors.
- Class names are normalized from list- or dictionary-shaped `model.names` metadata. No
  electrical class names are assumed in code.
- Successful loads use a bounded, thread-safe process-local cache keyed by canonical
  path. Concurrent first callers load once, failures stay retryable, and tests can reset
  the cache or inject a fake model factory.
- Importing FastAPI loads no model, so missing or invalid weights cause a controlled
  error only when the loader is called, never an application-wide startup crash.
- I1 runs no prediction or preprocessing, persists nothing, changes no jobs, and adds no
  API or worker integration. I2 was the next inference ticket.
- `ultralytics-opencv-headless==8.4.131` is AGPL-3.0 or a separately obtained
  Enterprise license; commercial or production use needs a licensing review.

**Acceptance Criteria:**

- [ ] The model path comes from configuration.
- [ ] A missing model gives a clear startup or processing error.
- [ ] Model loading isn't repeated for every detected object.
- [ ] The loader is isolated from API route files.
- [ ] The application assumes no classes absent from the trained model.

---

### TICKET I2 — Implement Symbol Inference Service

**Goal:** Run YOLO on a processed floor plan.

**Dependencies:** I1, G3.

**Implementation status:** Complete. An isolated in-memory inference boundary plus a
job failure wrapper. No route, worker, orchestration, output image, table or
detected-symbol persistence.

- The primary boundary accepts only a valid G3 `PreprocessedImage` and consumes
  `thresholded`: a nonempty two-dimensional `uint8` array matching declared dimensions,
  containing only 0/255, within the 4096-pixel limit.
- YOLO receives a separate contiguous three-channel binary copy, so prediction can't
  mutate or share writable memory with G3 output. It gets no path, URL, camera
  identifier or save destination.
- Prediction arguments are exactly `conf=0.0`, `max_det=300`, `verbose=False`,
  `save=False` and `stream=False`. The zero floor leaves threshold ownership to I3 and
  keeps detections below 0.50.
- Exactly one single-image result is required. Tensor-like and NumPy output becomes
  immutable, ordered `SymbolPrediction` records with dynamically resolved class ID/name,
  original finite confidence, validated `x_min/y_min/x_max/y_max` and derived center,
  in processed pixels (top-left origin, X right, Y down).
- Empty boxes succeed. Exactly 300 detections set `detection_limit_reached=True`;
  malformed or excess output fails instead of being clipped or accepted.
- The job wrapper needs a matching positive floor-plan/job association, type
  `floor_plan_analysis` and status `processing`. Success leaves status, progress and
  error unchanged. Model loading, prediction or conversion failure marks the job failed
  with only `Floor-plan symbol inference failed.`; persistence failure rolls back with a
  sanitized error.
- No I3 classification/filtering and no I4 persistence.

**Acceptance Criteria:**

- [ ] Inference accepts a processed image.
- [ ] Output includes class, confidence, bounding box and center coordinates.
- [ ] Raw inference output becomes a stable internal schema.
- [ ] Empty detection results are valid.
- [ ] Inference errors mark the job appropriately.

---

### TICKET I3 — Implement Confidence Filtering

**Goal:** Apply the source-defined confidence threshold.

**Dependencies:** I2.

**Implementation status:** Complete. I3 classifies every validated I2 prediction with
the application threshold, as an immutable in-memory transformation that neither runs
YOLO nor changes the job.

- The configuration-aware boundary reads `Settings.yolo_confidence_threshold` (default
  exactly `0.50`) and accepts injected settings for tests. The pure boundary takes an
  explicit finite threshold from `0.0` to `1.0`; Boolean, textual, non-finite and
  out-of-range values fail with a sanitized error.
- Confidence at or above the threshold gets `detected`; below gets `needs_review` and is
  never dropped or treated as confirmed.
- Each immutable classified record holds the original `SymbolPrediction` unchanged.
  Model order, exact confidence, dynamic class metadata, box, center, image dimensions,
  maximum-detection value and detection-limit flag are kept.
- Empty I2 results are valid. Malformed containers, predictions, confidence, geometry
  and inconsistent detection-limit metadata fail safely.
- No table, persistence, API, worker, orchestration, job transition, Designer
  confirmation/correction or frontend behavior. I4 was next.

**Acceptance Criteria:**

- [ ] The default threshold is `0.50`.
- [ ] The threshold is configurable.
- [ ] Predictions at/above and below the threshold are distinguishable.
- [ ] Low-confidence predictions are never silently treated as confirmed.
- [ ] The original confidence value is kept.

---

### TICKET I4 — Persist Detected Symbols

**Goal:** Save detection results independently of later manual edits.

**Dependencies:** I3.

**Implementation status:** Complete. I4 adds the eighth prototype table,
`detected_symbols`, with backend-only transactional persistence and immutable
retrieval. No route, worker, job completion, review action, legend integration or
canonical geometry.

- Each row stores floor-plan and job foreign keys, a one-based prediction index, I3
  status/threshold, original I1/I2 class and confidence, processed-image dimensions,
  original box and center, detection maximum/cap provenance and timestamps. Original
  fields are explicit snapshots for later auditable correction.
- Only `detected` and `needs_review` are accepted, and status must agree with the stored
  confidence and threshold. Full validation rejects malformed, non-finite,
  out-of-bounds, inconsistent, oversized or mutable I3 results before any mutation.
- Jobs are machine-result versions. Same-job persistence locks the floor plan and
  atomically replaces only that job's rows; a newer job keeps older versions; empty
  results clear only the selected job. A named unique constraint prevents duplicate
  job/prediction indexes.
- After J3, same-job replacement is rejected before deletion when any detection has
  review history. Unreviewed same-job and different-job versions behave as before.
- Persistence needs a matching `floor_plan_analysis` job in `processing` and commits
  once. Any read, delete, insert, flush or commit failure rolls back the whole
  replacement with only a sanitized error.
- Retrieval needs floor-plan and job identity, orders by prediction index then row ID,
  returns immutable JSON-compatible records, and runs no model loading, inference,
  classification, OpenCV or file operation.
- Success leaves job status/progress/error and floor-plan processing status unchanged.
  J1 was next.

**Acceptance Criteria:**

- [ ] Each detection references the correct floor plan.
- [ ] Symbol class is stored.
- [ ] Confidence is stored.
- [ ] Bounding box and center are stored.
- [ ] Detection status is stored.
- [ ] Reprocessing is versioned or clearly replaces the previous machine result.
- [ ] User corrections never erase the original AI result without trace.

---

## Epic J — Detection Review

### TICKET J1 — Create Detection Results API

**Goal:** Return structural and symbol results for review.

**Dependencies:** H3, I4.

**Implementation status:** Complete. An ownership-aware, read-only API for persisted
H3/I4 results, with no AI/CV rerun and no state change.

- `GET /api/floor-plans/{floor_plan_id}/detections` needs a positive
  `processing_job_id` query identifying the exact `floor_plan_analysis` symbol-result
  version.
- Owning Designers read their own results; Admins read any matching context. Missing,
  mismatched, wrong-type and cross-owner contexts share one sanitized `404`.
- Symbols come only from the requested job, ordered by prediction index then row ID.
  Empty versions return an empty array and never fall back to an older job.
- Walls are H3's current set, ordered by candidate then row ID; each carries its own
  job provenance because wall and symbol versions may differ.
- Explicit nested Pydantic schemas expose raw-pixel and canonical-meter walls, original
  symbol class/confidence, I3 threshold/status, pixel geometry, image dimensions,
  detection-cap metadata and timestamps.
- Each symbol has a nullable latest-review decision, sequence and timestamp, loaded in
  one deterministic bulk query; its I3 machine status is unchanged.
- Valid contexts with no records return HTTP 200 with empty arrays. Database failures
  return a sanitized `503`; FastAPI validation keeps its standard shape.
- Repository reads use scoped joins, `load_only`, `raiseload("*")`, deterministic
  ordering, no row locks and no writes. No commit, inference, filtering, persistence,
  file access or state transition.
- J1 adds no schema, dependency, configuration, worker, frontend, review mutation or
  canonical geometry. J1A and J2 provide the review image/canvas; J3 extends the
  response with the latest decision.

**Acceptance Criteria:**

- [ ] `GET /api/floor-plans/{id}/detections` exists.
- [ ] The response returns walls and symbols in the documented schema.
- [ ] Symbol confidence values are included.
- [ ] Low-confidence status is included.
- [ ] Unauthorized access is rejected.

---

### TICKET J1A — Create Detection Review Image API

**Goal:** Securely serve the existing normalized blueprint reference needed for
pixel-aligned review.

**Dependencies:** G2, J1.

**Implementation status:** Complete. `GET /api/floor-plans/{floor_plan_id}/review-image`
with a required positive `processing_job_id`. Owning Designers and Admins retrieve
only the existing G2 RGB PNG for the exact `floor_plan_analysis` floor-plan/job
context. The endpoint validates deterministic containment under `PROCESSED_DIR`,
symlink safety, PNG content, RGB mode, bounded bytes and G2 dimensions, and returns
private, non-cacheable `image/png` bytes. It never runs G1/G2/G3, creates an artifact,
exposes a path, changes the original or writes database state.

**Acceptance Criteria:**

- [x] Authorized users can retrieve the exact existing normalized RGB PNG.
- [x] Missing, inaccessible, mismatched and unsafe resources fail safely.
- [x] Private cache and content-sniffing headers are present.
- [x] No file generation, original mutation or database write occurs.

---

### TICKET J2 — Build Detection Review Canvas

**Goal:** Display AI results over the original plan.

**Dependencies:** J1, J1A.

**Implementation status:** Complete. Strict detection-JSON and review-image clients, a
protected positive-safe-integer hash route, a completed-job review link and a
dedicated read-only React-Konva feature. The canvas has four layers (normalized
blueprint, current walls, selected-job symbols, selection highlighting) sharing one
responsive source-pixel scale; backend coordinates are never mutated.

The page handles loading, empty, capped, missing, authorization, temporary,
session-expired, malformed-data, retry, abort and object-URL cleanup states. An
accessible DOM table and details panel expose original class/confidence, threshold,
status, geometry, detection ID, order and job provenance. No editing or persistence.
Current-session upload cards expose completed jobs; direct review URLs work when the
identifiers are known.

**Acceptance Criteria:**

- [x] The normalized blueprint displays as a non-destructive background/reference.
- [x] Detected walls are overlaid.
- [x] Detected electrical symbols are overlaid.
- [x] Confidence/status can be inspected.
- [x] The canvas uses J1/J1A backend data, not hard-coded samples.

---

### TICKET J3 — Confirm or Reject Detection

**Goal:** Let the Designer review individual AI detections.

**Dependencies:** J2.

**Implementation status:** Complete. J3 adds the ninth prototype table,
`detection_reviews`, and an owning-Designer review mutation, keeping the complete I4
machine result unchanged.

- `PUT /api/floor-plans/{floor_plan_id}/detections/{detected_symbol_id}/review` needs an
  exact positive `processing_job_id` and a strict body of only `confirmed` or `deleted`.
- Reviewer identity and ownership come from the authenticated local user. Admins and
  unsupported roles get `403`; missing, mismatched and cross-owner resources share a
  non-disclosing `404`.
- Review events are append-only: the first decision is sequence one, an identical
  repeat creates no event, and a reversal appends the next sequence. The detection is
  row-locked during sequence allocation.
- J1 returns only the latest review, as a nullable nested object from one bulk query,
  without locking or mutating anything.
- `detected_symbols.status`, original class/confidence/threshold, pixel geometry,
  prediction/job provenance and timestamps never change during review.
- I4 rejects same-job replacement once any detection in that version has review
  history; unreviewed and different-job replacement behave as before.
- J2's canvas labels machine status separately from pending/confirmed/deleted Designer
  decisions. Confirm/reject are disabled in flight, announce success/errors accessibly,
  keep the selection, and keep rejected detections visible in muted style.
- No J4 correction, J5 placement, dragging, resizing, canonical geometry, worker,
  dependency or model class.

**Acceptance Criteria:**

- [x] The user can confirm a detection.
- [x] The user can mark a detection incorrect/deleted.
- [x] Changes persist after reload.
- [x] The original AI result stays auditable.
- [x] A user cannot modify another user's project without authorization.

---

### TICKET J3A — Approved Symbol Legend Foundation

**Goal:** Provide the stable approved symbol-class source J4 needs, without inventing
or seeding production VED classes.

**Dependencies:** J3.

**Implementation status:** Complete. `symbol_legends` is the tenth prototype table,
with authenticated, read-only active legend retrieval.

- `GET /api/symbol-legends` permits authenticated Designers and Admins.
- Active records are ordered by model class ID then database ID; inactive rows are
  excluded; an empty catalog returns HTTP 200 with `[]`.
- Class IDs and normalized names are unique; names use deliberate case-sensitive
  `utf8mb4_bin` collation.
- Retrieval does no model loading, inference, file access, mutation, flush, commit or
  row lock.
- No approved production VED values were supplied, so none are seeded. PRE7 implements
  P3's Admin API; P4 owns the management UI.

**Acceptance Criteria:**

- [x] `symbol_legends` is registered and creatable through SQLAlchemy metadata.
- [x] Active approved classes have a typed read-only API.
- [x] Designer and Admin retrieval authorization is enforced.
- [x] Empty-catalog behavior is explicit and safe.
- [x] No guessed production symbol class is committed or seeded.

---

### TICKET J4 — Correct Symbol Classification

**Goal:** Change an incorrectly classified detected symbol.

**Dependencies:** J3, J3A.

**Implementation status:** Complete. J4 adds the eleventh prototype table,
`detection_class_corrections`, a Designer-only classification mutation, latest
authoritative-class retrieval, and approved-catalog controls in the J2/J3 review UI.

- The strict PUT route needs exact positive floor-plan, job, detection and
  `symbol_legend_id` values. Ownership and reviewer identity come from the
  authenticated local user.
- Only an active legend may be chosen. Missing/inactive choices return a sanitized
  `409`; Admins and unsupported roles get `403`; missing, mismatched and cross-owner
  detections share `404`.
- Each real correction appends an immutable positive sequence with old/new class
  ID/name snapshots and nullable legend references. Identical selection is idempotent.
  Returning to the original AI class restores its authority without deleting history.
- J1 returns immutable `original_class`, the latest `authoritative_class` and a nullable
  latest correction summary from one separate bulk query.
- J3 decisions stay independent: corrections don't change review decisions, and
  reviews don't change classification history.
- I4 rejects same-job replacement when review or correction history exists, including
  an attempted empty replacement. Other job versions stay isolated.
- The frontend loads the active catalog, shows loading/error/empty states, disables
  no-op and duplicate saves, keeps selection and geometry, keeps rejected results
  visible, and announces outcomes accessibly.
- No production legend seed, Admin catalog mutation, J5 manual symbol, dragging,
  canonical geometry, worker orchestration, model run or new dependency. PRE7 later
  adds Admin legend management without changing J4.

**Acceptance Criteria:**

- [x] The user can choose a valid class from the approved legend library.
- [x] The corrected class persists.
- [x] The correction records old and new values.
- [x] The corrected value becomes the authoritative review value for later layout work.
- [x] The original AI class stays available for accuracy evaluation.

---

### TICKET J5 — Add Missing Symbol Manually

**Goal:** Add components the model missed.

**Dependencies:** J2.

**Implementation status:** Complete. J5 adds the twelfth prototype table,
`manual_symbols`, and an owner-scoped Designer POST endpoint. Placement uses an active
approved legend and stores its immutable class snapshot, authenticated creator
provenance, `manually_added` status and a source-pixel center validated against the
exact existing J1A normalized RGB PNG. A client-generated UUID makes retries
idempotent; conflicting reuse is rejected. J1 returns manual records separately from
AI detections, and I4 protects a job version with manual symbols from replacement. A
tested renderer-independent handoff combines confirmed detections (with their J4
authoritative classes) and manual symbols for K1. The approved catalog stays empty
until VED supplies production class data, and the UI disables placement in that state.
J5 implements no K1 geometry, 3D, routing, quantities, estimates or reports.

**Acceptance Criteria:**

- [x] The user can choose a valid symbol class.
- [x] The user can place a symbol on the 2D plan.
- [x] The manual symbol is marked as manually added.
- [x] The symbol persists after reload.
- [x] Manual symbols enter the authoritative K1 handoff for later 3D, routing and
  quantity work. The downstream modules were not implemented or run by J5.

---

## Epic K — Canonical Geometry and 2D Layout

### TICKET K1 — Define Canonical Geometry Schema

**Goal:** Establish the shared domain model used by 2D, 3D, routing and estimation.

**Dependencies:** H2, J5.

**Implementation status:** Complete. K1 defines immutable schema version 1 for one
project floor and its source-plan coordinate plane. Pure backend and frontend
validators agree through one shared JSON fixture. H2 canonical walls and ordered J5
authoritative symbols map into the document; rooms and minimal elevated route points
are representable. Floor elevation is supplied explicitly, never inferred or stored in
`project_floors`. See `docs/geometry.md`. K1 adds no API operation, table, layout
snapshot, editor, renderer, routing algorithm, quantity, estimate or report; K2
supplies snapshot persistence.

**Acceptance Criteria:**

- [x] The schema defines a coordinate system and unit.
- [x] Walls are represented.
- [x] Rooms can be represented.
- [x] Symbols are represented.
- [x] Routes can be represented.
- [x] Floor/elevation association is represented.
- [x] The schema is documented in `docs/geometry.md`.
- [x] Frontend and backend agree on field names/types.

---

### TICKET K2 — Create Layout Snapshot/Version Model

**Goal:** Preserve verified layout state.

**Dependencies:** K1.

**Implementation status:** Complete. K2 adds the thirteenth prototype table,
`layout_versions`, and a backend-only repository/service boundary. Each row stores one
complete validated K1 schema-v1 document with project, floor and source-plan
references, a positive per-floor sequential version, a server timestamp and a nullable
`TRUE`/`NULL` current marker. Saving locks the project-floor row and atomically keeps
history while making the new version current. An older version may later become
current without changing its stored geometry or timestamp. Constraints enforce unique
floor/version and one current row per floor. Reconstruction rejects corrupt or
mismatched JSON. K2 adds no HTTP operation, original-file mutation, editor, renderer,
routing, estimate or report; K3 exposes the service without changing these
guarantees.

**Acceptance Criteria:**

- [x] A layout version references its project/floor.
- [x] A version number or timestamp is stored.
- [x] Verified walls and symbols can be reconstructed from a version.
- [x] Saving a new layout doesn't silently destroy the previous version when versioning is enabled.
- [x] One version can be marked current/authoritative.

---

### TICKET K3 — Create 2D Layout API

**Goal:** Load and save the authoritative 2D layout.

**Dependencies:** K2.

**Implementation status:** Complete. Exactly `GET` and `POST`
`/api/projects/{project_id}/floors/{project_floor_id}/layouts`. `GET` returns the
current complete K2 snapshot to the owning Designer or an Admin. `POST` accepts an
exact complete strict K1 document from the owning Designer, validates its path and
persisted-floor identity, and creates the next append-only K2 version. Missing,
inaccessible and cross-context resources share a non-disclosing `LAYOUT_NOT_FOUND`;
semantic geometry failures use `INVALID_LAYOUT_GEOMETRY`; persistence failures are
sanitized. No history/current-selection API, editor, renderer, schema change or
floor-plan file mutation. K4 uses this `GET` without changing the contract.

**Acceptance Criteria:**

- [x] `GET /api/projects/{id}/layouts` or a documented equivalent returns current layout data.
- [x] The save/update endpoint validates geometry.
- [x] The backend stays the source of truth.
- [x] Invalid coordinates produce a validation error.
- [x] Saving the 2D layout doesn't modify the original blueprint file.

---

### TICKET K4 — Build Konva Layer Architecture

**Goal:** Implement stable 2D rendering layers.

**Dependencies:** K3.

**Implementation status:** Complete. A protected current-layout hash route and
project-floor navigation, a strict credentialed K3 `GET` client, and a responsive
read-only React-Konva source plane derived only from the deeply frozen K1 document.
Blueprint, walls, rooms, symbols, wiring/conduit previews and an empty
selection/editing UI are six separate always-mounted layers, in that order.
Accessible checkboxes change only each layer's `visible` property and never modify
canonical arrays or call K3 `POST`.

The J1A image is requested only when all non-null canonical wall and symbol
provenance resolves to exactly one positive safe job ID, and the decoded image must
exactly match canonical pixel dimensions. Missing or mixed provenance, fetch/decode
failure or a dimension mismatch keeps a neutral blueprint layer with an accessible
warning. Guaranteed aligned display for source-less/mixed snapshots needs a later
explicit blueprint-source contract; K4 changes neither K1–K3 nor the database to
solve it.

**Acceptance Criteria:**

- [x] The blueprint is on its own layer.
- [x] Walls are on their own layer.
- [x] Symbols are on their own layer.
- [x] A wiring/conduit layer exists even before routing.
- [x] Selection/editing UI is separate from project geometry.
- [x] Toggling one layer doesn't delete its data.

---

### TICKET K5 — Implement Symbol Move/Edit in 2D

**Goal:** Let verified symbols be repositioned.

**Dependencies:** K4.

**Implementation status:** Complete. Confirmed detected and manually added canonical
symbols are selectable on the six-layer canvas and in an accessible inspector. Owning
Designers drag or enter bounded X/Y meter coordinates; Admins stay inspection-only.
Edits update an immutable complete K1 draft; an explicit save posts the document
through K3, creating a new append-only K2 version whose response becomes the local
state. Cancel restores the last server snapshot without a POST. Walls, rooms, routes,
scale, floor identity/elevation, symbol class/status/provenance, deletion,
resize/rotation, undo/redo, 3D and routing are outside K5.

PRE8 adds the expected-version and UUIDv4 envelope to K3 saves. The server locks and
compares the authoritative current floor version, rejects stale saves with a sanitized
`409`, and uses `layout_save_requests` to return the original result for an identical
retry without another K2 version. Conflicting UUID reuse is `409`; K5 keeps the same
UUID across uncertain reconciliation and retry.

**Acceptance Criteria:**

- [x] The user can select a symbol.
- [x] The user can move a symbol.
- [x] The updated canonical coordinate is saved.
- [x] Reload shows the saved position.
- [x] Position is not stored only in Konva-specific state.
- [x] Later 3D rendering can consume the same coordinate.

---

## Epic L — 3D Reconstruction

### TICKET L1 — Initialize Three.js / React Three Fiber Viewer

**Goal:** Create an empty interactive 3D scene.

**Dependencies:** A3.

**Implementation status:** Complete. The protected hash route
`#/app/projects/{project_id}/floors/{project_floor_id}/viewer-3d`, linked from Designer
and Admin floor controls even without an upload or layout snapshot. The lazily loaded
JavaScript viewer uses `three@0.185.1` and `@react-three/fiber@9.7.0`, a perspective
camera, neutral grid/axes helpers, demand rendering and direct Three.js OrbitControls
with local cleanup and saveState/reset. It makes no floor-plan, detection, job or
layout request; the helpers are not project geometry. Top/perspective switching and
all canonical floor, wall, opening, symbol and route rendering came later.

L1 verification: 40 focused route/navigation/viewer regressions. PRE11 verification:
280 frontend tests across 30 files, 627 `unittest`-discovery tests, 667 combined
pytest tests plus 504 subtests, and a separate 40-test canonical-geometry pytest
suite.

**Acceptance Criteria:**

- [x] The 3D scene loads without floor-plan data.
- [x] Orbit works.
- [x] Pan works.
- [x] Zoom works.
- [x] Reset view works.
- [x] A viewer failure doesn't crash unrelated dashboard pages.

---

### TICKET L2 — Render Floor from Canonical Geometry

**Goal:** Generate the floor plane from project geometry.

**Dependencies:** K1, L1.

**Acceptance Criteria:**

- [x] Floor dimensions come from canonical geometry.
- [x] The scene uses no hard-coded demo dimensions.
- [x] Scale matches the documented coordinate system.
- [x] Floor alignment can be compared against the 2D plan.

L2 checkpoint (2026-09-19): metric source-plane dimensions and room surfaces reuse the
demo canonical renderer. Shape projection is isolated and tested; the viewer links to
the saved 2D layout and distinguishes image extent from room boundaries. K1 reads
accept U11's additive extension metadata without rendering unvalidated extension
entities. No API/schema/database changes.

---

### TICKET L3 — Extrude Walls from 2D Geometry

**Goal:** Generate 3D wall meshes from canonical wall data.

**Dependencies:** H3, L2.

**Acceptance Criteria:**

- [x] Every rendered wall comes from stored wall geometry.
- [x] Wall start/end positions align with 2D coordinates.
- [x] Wall height is configurable or stored.
- [x] Wall thickness is configurable or stored.
- [x] Walls are not recreated separately in Three.js.

L3 checkpoint (2026-09-19): only verified, nonzero walls are extruded, using stored
metric height/thickness. Missing dimensions on a rendered wall block metric rendering;
unverified/zero-length walls are omitted with a visible count. Horizontal, vertical
and reversed diagonal mesh endpoints are tested against canonical coordinates at a
negative floor elevation. No schema or data changes.

---

### TICKET L4 — Render Electrical Symbols in 3D

**Goal:** Place verified electrical components in the 3D scene.

**Dependencies:** J5, L3.

**Acceptance Criteria:**

- [x] Verified symbols appear in 3D.
- [x] Deleted/rejected symbols don't appear.
- [x] Manually added symbols appear.
- [x] Symbol position derives from canonical geometry.
- [x] Moving a symbol in 2D changes its 3D position after synchronization/reload.

L4 checkpoint (2026-09-19): confirmed/manual symbols keep class, identity and review
status in the scene and its readable inventory. Strict K1 validation rejects
unreviewed/deleted/rejected symbols; removed records render no marker. Positions stay
floor-plan markers at floor elevation, with no invented mounting heights or device
specifications. Coordinate/status tests cover changed saved positions, manual symbols
and invalid review states.

---

### TICKET L5 — Add 2D/3D View Synchronization

**Goal:** Keep both visualizations on one project model.

**Dependencies:** K5, L4.

**Acceptance Criteria:**

- [x] 2D and 3D consume the same authoritative geometry.
- [x] Editing an object creates no second, unrelated 3D-only record.
- [x] Reloading both views shows the same saved state.
- [x] Coordinate transform logic is isolated and tested.

L5 checkpoint (2026-09-19): both views load the same versioned K1 endpoint. Explicit
3D reload replaces the scene, fences old floor requests and clears stale geometry on
failure. The 2D link requires saved/discarded edits.

- Focused viewer/editor/API tests: 69 PASS. No new persistence/API/table.
- Full frontend regression: 347 tests across 39 files PASS; lint/build/diff PASS. The
  build keeps the existing >500 kB chunk warning.
- Backend regression was not rerun for the frontend-only change; frontend and backend
  health HTTP checks PASS.
- U11 extended snapshots display as base geometry and stay read-only in the K1 editor
  to avoid losing extension data; edit them through interpretation review.
  Openings/panels/observed-route rendering is outside L2–L5.
- Browser visual acceptance stays manual; automated scene/UI tests use fixtures.

---

## Epic M — Spatial Routing

### TICKET M1 — Define Routing Data Model

Implementation checkpoint: `app/routing/contracts.py` defines explicit panel
placement, canonical target identity, floor/version references, aligned metric
offsets, service elevation, bounded obstacles and explicit risers. Generated routes
hold ordered points and typed segments with separate horizontal and vertical meters.
No automatic mounting heights, allowances or engineering approval. Contract tests: 2
PASS (2026-09-19).

**Goal:** Define panels, route points, route segments and route types.

**Dependencies:** K1.

**Acceptance Criteria:**

- [x] An electrical panel can be represented.
- [x] A route holds ordered points/segments.
- [x] Horizontal and vertical distance are represented separately.
- [x] Floor/elevation is supported.
- [x] Route type distinguishes ceiling/service-level and wall-embedded movement.
- [x] The model is documented.

---

### TICKET M2 — Build Navigable Routing Graph

Implementation checkpoint: a bounded orthogonal graph in `app/routing/graph.py` with
exact endpoint anchors, deterministic adjacency, conservative wall bounds and
closed-segment obstacle checks. Missing wall review and resource limits fail closed.
Cumulative routing tests: 5 PASS (2026-09-19).

**Goal:** Convert building geometry into an A*-compatible graph.

**Dependencies:** M1, H3.

**Acceptance Criteria:**

- [x] Graph generation is independent of Three.js.
- [x] Walls/obstacles restrict invalid paths.
- [x] The panel and target devices map to graph nodes.
- [x] Graph generation has deterministic tests on a small sample layout.

---

### TICKET M3 — Implement Basic A* Routing

Implementation checkpoint: deterministic A*, known shortest-path and obstacle-detour
tests, and a controlled `NO_ROUTE` without fallback shortcuts. Cumulative routing
tests: 7 PASS (2026-09-19).

**Goal:** Compute a valid path from the panel to a target device.

**Dependencies:** M2.

**Acceptance Criteria:**

- [x] A* returns an ordered route.
- [x] The route avoids configured structural obstacles.
- [x] No-path cases return a controlled error/result.
- [x] The algorithm has unit tests with known graphs.
- [x] The route result is independent of visual rendering.

---

### TICKET M4 — Add Ceiling-Level Horizontal Routing Rule

Engine checkpoint: configured absolute service elevation, typed horizontal segments,
exact saved-target matching and backend distances. Cumulative routing tests: 8 PASS.
Display/manual acceptance pending M7 integration.

**Goal:** Apply the project-specific rule for cross-room/horizontal movement.

**Dependencies:** M3.

**Acceptance Criteria:**

- [x] Horizontal routing uses the configured ceiling/service elevation where required.
- [x] Route metadata identifies ceiling-level segments.
- [x] Cross-room routes don't use arbitrary diagonals through open space when rule-based routing applies.
- [x] Behavior is configurable/documented.
- [ ] A sample routing case can be manually verified in 3D.

---

### TICKET M5 — Add Wall Vertical Drop/Rise Rule

Engine checkpoint: explicit wall attachment, height/position checks, typed rise/drop
segments and vertical distance totals. User obstacles apply along vertical segments.
Cumulative tests: 10 PASS; display awaited M7.

**Goal:** Route from ceiling/service level to wall-mounted devices.

**Dependencies:** M4.

**Acceptance Criteria:**

- [x] Vertical drop/rise segments are explicit.
- [x] A vertical segment follows its wall path where applicable.
- [x] Vertical distance adds to total wire/conduit length.
- [x] The route displays correctly in 3D.
- [x] Route output has segment type/elevation metadata.

---

### TICKET M6 — Add Multi-Floor Vertical Routing

Engine checkpoint: explicitly aligned per-floor graphs join only through named risers.
Floor transitions and connector identity persist in generated segment data; obstacle
checks cover the vertical span. Missing/blocked risers give NO_ROUTE. Cumulative
routing tests: 12 PASS (2026-09-19).

**Goal:** Support risers or vertical connectors between floors.

**Dependencies:** M5, B5.

**Acceptance Criteria:**

- [x] A route can reference multiple floors.
- [x] The vertical connector/riser is explicit.
- [x] Elevation difference adds to total length.
- [x] Floor transitions are visible in route data.
- [x] A missing vertical connector gives a controlled no-route result, never an impossible shortcut.

---

### TICKET M7 — Persist and Display Routes

Implementation checkpoint (2026-09-19): generated route versions are stored in
`generated_route_versions`, pinned to existing canonical layout IDs. Designer POST and
authorized GET `/api/projects/{project_id}/routes` use service/repository boundaries.
Floor locks recheck source versions before persistence. Recalculation appends a
version; stale results are flagged and not drawn as current. Konva and Three.js
project the same stored segments; UI totals come from Python. The 3D workspace offers
single-floor generation; multi-floor and extra obstacle configuration go through the
typed API.

- M1–M7 implementation criteria PASS by contract, engine, persistence, access and
  projection tests; manual 3D visual acceptance NOT TESTED.
- Focused backend final: 114 PASS + 61 subtests. Full backend run: 938 PASS, 4 FAIL,
  4 skipped; all four failures were outdated API/table inventories, corrected and
  passing in the final focused run. No claim of a clean full-backend rerun.
- Full frontend: 348 PASS; two routing tests PASS after the final test/projection
  additions; lint/build PASS.
- Existing dependency deprecations and the large frontend chunk warning remain.
- API operations: 39; tables: 28. The local route table was initialized additively;
  original uploads and existing rows kept. No N-series work started.

**Goal:** Save routing results and show them in 2D/3D.

**Dependencies:** M6, L5.

**Acceptance Criteria:**

- [x] Routes are stored in the database.
- [x] Route segments reload without recomputation.
- [x] 2D shows the route overlay.
- [x] 3D shows horizontal and vertical route segments.
- [x] Route length in the UI matches the backend calculation.
- [x] Recalculation creates a clear updated state/version.

---

## Epic N — Material Quantification

### TICKET N1 — Create Material Catalog Schema

**Goal:** Store company materials independently of estimates.

**Dependencies:** B2.

**Acceptance Criteria:**

- [x] `materials` table exists.
- [x] Material code/name is supported.
- [x] Unit is supported.
- [x] Category is supported.
- [x] Active/inactive state is supported.
- [x] Prices are not hard-coded in frontend or routing code.

N1: an independent catalog model with a unique code, bounded required
name/unit/category, active state and timestamps. Isolated MySQL tests verify
idempotent table creation, persistence, deactivation and duplicate rejection. No
prices, official catalog seed values, API or UI. Development database initialization
was pending; rollback can keep the unused table.

---

### TICKET N2 — Create Material Pricing and History Schema

**Goal:** Track current and historical material prices.

**Dependencies:** N1.

**Acceptance Criteria:**

- [x] Material price can be updated.
- [x] The previous price stays available in price history.
- [x] Effective date/time is stored.
- [ ] Updating a price doesn't rewrite existing estimate item prices.
- [x] Admin identity can be linked to the change.

N2: append-only `material_prices` revisions keep exact decimal prices, currency, unit,
effective UTC time and the authenticated Admin identity. Updates lock the material and
append a monotonic revision; exact retries are no-ops. Backdated changes before the
latest revision and future-effective prices are explicitly rejected. Current price
and history are repository reads. Historical-estimate verification was pending O1 (no
estimate tables yet). P2 owns the public price-update API. No official prices seeded.

---

### TICKET N3 — Implement Component Quantity Calculation

**Goal:** Count verified electrical symbols by type.

**Dependencies:** J5, K2.

**Acceptance Criteria:**

- [x] Confirmed symbols are counted.
- [x] Corrected symbols use the corrected classification.
- [x] Manually added symbols are counted.
- [x] Deleted/rejected symbols are excluded.
- [x] Quantity results are reproducible from the authoritative layout.

N3: backend quantities consume saved canonical symbols, not detector output. Canonical
classification already includes approved corrections. Invalid review states and
duplicate symbol identities are rejected, not counted. Results keep the layout
version, class identity and contributing symbol IDs.

---

### TICKET N4 — Implement Wire and Conduit Length Calculation

**Goal:** Convert route geometry into material lengths.

**Dependencies:** M7.

**Acceptance Criteria:**

- [x] Horizontal route distance is included.
- [x] Vertical route distance is included.
- [x] Multi-floor/riser distance is included.
- [x] Units are consistent.
- [x] Calculation runs in backend domain/service code.
- [x] A test with known route coordinates returns the expected length.

N4: backend measurements recompute the latest saved generated route from its ordered
metric segments, reject stale routes and inconsistent geometry/totals, and keep
route/layout identities. Base conduit length is the geometric run; wire length needs
an explicit conductor count. No waste, termination slack, wire sizing, fittings or
company conversion factors are inferred. This covers one saved route, not a complete
building takeoff or an estimate API.

---

## Epic O — Cost Estimation

### TICKET O1 — Create Estimate and Estimate Items Schema

**Goal:** Persist estimate snapshots.

**Dependencies:** N1, N2.

**Acceptance Criteria:**

- [x] `estimates` table exists.
- [x] `estimate_items` table exists.
- [x] An estimate references its project.
- [x] Each item stores quantity, unit, captured unit price and line total.
- [x] Historical estimates are not silently changed by later price updates.
- [x] Estimate models and constraints can be created in the MySQL development schema.

O1: additive estimate header and item snapshot tables keep project version, actor,
currency, date, material labels, quantity, unit, captured price and totals. Exact
decimal storage introduces no rounding or generation policy. Isolated tests verify
persistence, constraints and preservation after price and catalog edits. Development
schema creation passed without inserting test data. O2 owns generation, calculation
policy and source-version capture; O1 adds no API or UI. Rollback may keep the unused
additive tables.

---

### TICKET O2 — Implement Estimate Generation Service

**Goal:** Generate the Bill of Materials from authoritative project data.

**Dependencies:** N3, N4, O1.

**Acceptance Criteria:**

- [ ] The service uses verified component quantities.
- [ ] The service uses calculated route lengths.
- [ ] The service reads prices from the database.
- [ ] Line total equals quantity × captured unit price.
- [ ] Grand total equals the sum of item totals plus only explicitly configured additions.
- [ ] A missing required price produces a clear validation/result state.

---

### TICKET O3 — Create Estimate API

**Goal:** Expose estimate generation and retrieval.

**Dependencies:** O2.

**Acceptance Criteria:**

- [ ] A generate-estimate endpoint exists.
- [ ] A get-estimate endpoint exists.
- [ ] Unauthorized access is rejected.
- [ ] The response has itemized quantities, unit prices, line totals and total.
- [ ] Reopening an old estimate returns its stored price snapshot.

---

### TICKET O4 — Build Estimate UI

**Goal:** Present the Bill of Materials and cost summary.

**Dependencies:** O3.

**Acceptance Criteria:**

- [ ] Material rows show quantity, unit, unit price and line total.
- [ ] The total matches the backend response.
- [ ] The UI doesn't recalculate hidden alternative prices.
- [ ] Missing-price warnings are visible.
- [ ] The user can tell estimate versions/dates apart.

---

## Epic P — Admin Management

### TICKET P1 — Material Catalog Admin API

**Goal:** Let Admin manage materials.

**Dependencies:** C4, N1.

**Acceptance Criteria:**

- [ ] Admin can list materials.
- [ ] Admin can add a material.
- [ ] Admin can edit allowed fields.
- [ ] A Designer cannot change the catalog.
- [ ] Validation prevents invalid units/prices where applicable.

---

### TICKET P2 — Material Price Update API

**Goal:** Let Admin update official company prices.

**Dependencies:** P1, N2.

**Acceptance Criteria:**

- [ ] Only Admin can update prices.
- [ ] Price history is created.
- [ ] The current material price updates correctly.
- [ ] Existing estimates stay unchanged.
- [ ] The price update action is audit-ready.

---

### TICKET P3 — Symbol Legend Admin API

**Goal:** Manage approved symbol classes/reference information.

**Dependencies:** C4, I4.

**Implementation status:** Complete through PRE7. Admins have safe all-status
retrieval, creation and full class/name/active-state revision. Normalized class IDs
and names stay unique and case-sensitive. Every real change appends actor/time and an
old/new snapshot to `symbol_legend_history`; no-op retries append nothing.
Deactivation deletes nothing and doesn't rewrite dependent history. No production
class or private glyph/reference file is seeded or returned. P4 owns the management
UI.

**Acceptance Criteria:**

- [x] Admin can list symbol legends.
- [x] Admin can activate/deactivate supported legend records.
- [x] A Designer cannot modify the legend library.
- [x] Existing detections stay referentially valid when a legend is deactivated.
- [x] Model class mapping behavior is documented.

---

### TICKET P4 — Build Admin Management UI

**Goal:** Provide interfaces for material and symbol maintenance.

**Dependencies:** P1, P2, P3.

**Acceptance Criteria:**

- [ ] Admin sees material management.
- [ ] Admin can update a material price.
- [x] Admin sees symbol legend management.
- [x] Designers get no Admin controls.
- [x] The backend still rejects unauthorized direct API attempts.

---

## Epic Q — PDF Reporting

### TICKET Q1 — Define Report Data Contract

**Goal:** Freeze the data a generated report uses.

**Dependencies:** O3, K2.

**Acceptance Criteria:**

- [ ] The contract includes project metadata.
- [ ] It includes a layout/detection summary.
- [ ] It includes route lengths.
- [ ] It includes the Bill of Materials.
- [ ] It includes estimate totals.
- [ ] It references a specific estimate version.
- [ ] Report generation doesn't depend on prices changing afterward.

---

### TICKET Q2 — Implement PDF Report Generator

**Goal:** Generate a project estimation PDF from stored data.

**Dependencies:** Q1.

**Acceptance Criteria:**

- [ ] A PDF is generated from a completed estimate.
- [ ] Project information is displayed.
- [ ] Material quantities are displayed.
- [ ] Unit prices and totals are displayed.
- [ ] The report shows generation date and prepared-by user.
- [ ] Output uses planning/estimation language, never presenting the report as an automatically approved engineering document.
- [ ] The PDF is stored outside the original upload directory.

---

### TICKET Q3 — Create Report API

**Goal:** Generate and retrieve reports.

**Dependencies:** Q2.

**Acceptance Criteria:**

- [ ] A generate-report endpoint exists.
- [ ] Report metadata is persisted.
- [ ] A download/retrieval endpoint exists.
- [ ] Authorization is enforced.
- [ ] Re-downloading a report doesn't recalculate the estimate with newer prices.

---

### TICKET Q4 — Build Report UI

**Goal:** Let users generate and access reports.

**Dependencies:** Q3.

**Acceptance Criteria:**

- [ ] The user can generate a report from an eligible project/estimate.
- [ ] Report generation status is visible.
- [ ] The user can download/open the generated PDF.
- [ ] Earlier reports can be identified by date/version.
- [ ] Report errors are shown clearly.

---

## Epic R — Audit Logging

### TICKET R1 — Create Audit Log Schema and Service

**Goal:** Record important user/system actions.

**Dependencies:** B3.

**Acceptance Criteria:**

- [ ] `audit_logs` table exists.
- [ ] A log records user, action, entity type, entity ID, timestamp and safe details.
- [ ] The audit service is reusable across modules.
- [ ] Credentials/secrets are never written into audit details.

---

### TICKET R2 — Log Core Workflow Actions

**Goal:** Add audit events to important features.

**Dependencies:** R1 and relevant completed feature tickets.

**Acceptance Criteria:**

- [ ] Login can be logged.
- [ ] Project creation is logged.
- [ ] Floor plan upload is logged.
- [ ] AI analysis start/completion/failure can be logged.
- [ ] Symbol corrections/additions/removals are logged.
- [ ] Route recalculation is logged.
- [ ] Material price updates are logged.
- [ ] Estimate generation is logged.
- [ ] Report generation is logged.

---

### TICKET R3 — Admin Audit Log Viewer

**Goal:** Let Admin inspect audit history.

**Dependencies:** R2, C4.

**Acceptance Criteria:**

- [ ] Admin can retrieve audit records.
- [ ] A Designer cannot access unrestricted audit history.
- [ ] Basic filtering by action/user/date is supported or clearly deferred.
- [ ] Audit details expose no secrets or raw stack traces.

---

## Epic S — Testing and Validation

### TICKET S1 — Backend Unit Test Foundation

**Goal:** Configure isolated backend testing.

**Dependencies:** A4.

**Acceptance Criteria:**

- [ ] The `pytest` suite runs.
- [ ] Test configuration is separate from production configuration.
- [ ] At least one service-level unit test exists.
- [ ] Test failures return a non-zero process status.
- [ ] The testing command is documented.

---

### TICKET S2 — API Integration Test Foundation

**Goal:** Verify FastAPI endpoint behavior.

**Dependencies:** S1, C2.

**Acceptance Criteria:**

- [ ] A test client can call FastAPI routes.
- [ ] The authentication success case is tested.
- [ ] The authentication failure case is tested.
- [ ] Protected route behavior is tested.
- [ ] Tests need no manual UI clicking.

---

### TICKET S3 — AI Detection Evaluation Dataset Runner

**Goal:** Compare local multimodal interpretations and the legacy YOLO baseline against
independently verified ground truth.

**Dependencies:** U5, U8, U11; I3/I4 for legacy comparison while retained.

**Acceptance Criteria:**

- [ ] Evaluation accepts a defined test dataset.
- [ ] Symbol count, class, box/center, wall/room geometry, scale and observed wiring can be compared against approved truth.
- [ ] Per-class and per-drawing-set results can be produced.
- [ ] Model, adapter, prompt, reference pack, decoding settings and any legacy confidence threshold are recorded.
- [ ] Hallucination, malformed-schema, latency, RAM and VRAM results are reported.
- [ ] Results can be exported or documented for thesis analysis.

---

### TICKET S4 — 2D-to-3D Alignment Tests

**Goal:** Verify geometry transformations.

**Dependencies:** L5.

**Acceptance Criteria:**

- [ ] A known 2D wall coordinate maps to the expected 3D position.
- [ ] A known symbol coordinate maps to the expected 3D position.
- [ ] Scale conversion is tested.
- [ ] Coordinate transform tests need no manual 3D interaction.

---

### TICKET S5 — Routing Length Tests

**Goal:** Verify horizontal and vertical route measurements.

**Dependencies:** M6.

**Acceptance Criteria:**

- [ ] A horizontal length test exists.
- [ ] A vertical drop/rise test exists.
- [ ] A multi-floor vertical test exists.
- [ ] Total route length matches expected values within a documented tolerance.
- [ ] No-path behavior is tested.

---

### TICKET S6 — Cost Calculation Tests

**Goal:** Verify estimate accuracy.

**Dependencies:** O2.

**Acceptance Criteria:**

- [ ] Quantity × unit price is tested.
- [ ] Multiple line items are tested.
- [ ] Grand total is tested.
- [ ] Historical estimate price snapshot behavior is tested.
- [ ] Missing-price behavior is tested.

---

## Epic T — Deployment and Documentation

### TICKET T1 — Development Setup Documentation

**Goal:** Make the repository reproducible for another developer.

**Dependencies:** Core foundation complete.

**Acceptance Criteria:**

- [ ] The required Node.js version is documented.
- [ ] The required Python version is documented.
- [ ] XAMPP-based MySQL setup is documented, including starting MySQL and creating/inspecting `ved_electrical` (`phpMyAdmin` optional).
- [ ] Frontend install/run commands are documented.
- [ ] Backend install/run commands are documented.
- [ ] The SQLAlchemy development schema initialization/reset procedure is documented.
- [ ] Environment setup is documented.
- [ ] No undocumented manual secret is needed to start local development.

---

### TICKET T2 — Docker Development Setup

**Goal:** Provide optional reproducible containerized local services.

**Dependencies:** B1, A3, A4.

**Acceptance Criteria:**

- [ ] `docker-compose.yml` is valid.
- [ ] The required database service starts.
- [ ] The backend connects to the containerized database.
- [ ] A persistent database volume is configured.
- [ ] Environment variables carry no hard-coded production secrets.

---

### TICKET T3 — Production Deployment Checklist

**Goal:** Document deployment requirements without assuming a hosting provider.

**Dependencies:** MVP features complete.

**Acceptance Criteria:**

- [ ] Frontend deployment requirements are documented.
- [ ] FastAPI deployment requirements are documented.
- [ ] MySQL database requirements are documented.
- [ ] Persistent file/object storage requirements are documented.
- [ ] Environment/secrets management is documented.
- [ ] HTTPS and CORS requirements are documented.
- [ ] Backup requirements for the database and generated project files are documented.

---

## Epic PRE — Pre-VLM Application Foundations

the old pre-VLM foundation plan (in Git history) is the normative evidence, scope, acceptance,
verification, publication and reporting plan for PRE0–PRE12; the implementation
authorization is in the old PRE0–PRE12 Codex prompt (in Git history). These tickets install
or run no local model and don't retire YOLO.

| Ticket | Goal | Required result before next ticket |
|---|---|---|
| PRE0 (complete) | Publish documentation/privacy baseline | Maintained docs and ignore rules are consistent, no private/model artifact is tracked, feature and main are published |
| PRE1 (complete) | Floor-plan discovery API | Authorized persisted plans are reload-discoverable without storage-path disclosure |
| PRE2 (complete) | Processing-job history API | Safe bounded job summaries recover job IDs/status after reload |
| PRE3 (complete) | Reload-safe project workspace | Persisted plans/jobs render and active monitoring resumes without session-only state |
| PRE4 (complete) | Immutable source/page identity | Original SHA-256 and one-based raster/PDF page records are persisted atomically |
| PRE5 (complete) | Processing-artifact manifest | Every trusted derived image has exact job/page/type/path/hash/dimension provenance |
| PRE6 (complete) | Approved elevation and scale | Explicit reviewed metric inputs are persisted without inferred defaults |
| PRE7 (complete) | Symbol-legend administration | Admin can safely manage the existing catalog without guessed seed data or history loss |
| PRE8 (complete) | Conditional/idempotent layout save | Stale saves and duplicate retry versions are rejected or reconciled deterministically |
| PRE9 (complete) | Processing execution controls | Claim/lease/heartbeat/cancel/recovery primitives exist without running the AI pipeline |
| PRE10 (complete) | Dataset-approver authority | Active human VED approver assignment is auditable and privacy-bounded |
| PRE11 (complete) | Canonical compatibility decision | K1 v1 history is preserved and future page/opening/panel/route provenance ownership is frozen |
| PRE12 (complete) | Readiness gate | Full functional, schema, storage, privacy, documentation and Git evidence permits U1 |

Every PRE ticket inherits the detailed acceptance criteria in the pre-foundation
plan, and each uses its own feature branch and progress report. PRE12 must stop
before U1.

PRE0–PRE12 are complete:

- PRE1 adds read-only floor-plan discovery; PRE2 adds bounded read-only job history;
  PRE3 reconciles both in the workspace with no new table or backend operation.
- PRE4 adds two private source/page tables and a verification-first backfill.
- PRE5 adds one private derived-artifact manifest table and exact J1A provenance
  resolution.
- PRE6 adds append-only reviewed metric settings and three safe operations.
- PRE7 adds the Admin legend API and append-only change history.
- PRE8 adds the conditional, idempotent layout-save contract and one request-record
  table.
- PRE9 adds two execution-control tables and one owning-Designer cancellation
  operation, without a worker or AI pipeline.
- PRE10 adds history-preserving, Admin-managed human authority assignment and a
  privacy-reduced current-assignment read; it rejects Admin self-assignment and
  creates no review decision.
- PRE11 accepts `docs/decisions/0001-canonical-geometry-compatibility.md`: K1 version 1
  stays strict and readable, evidence stays in candidate/review records, and version 2
  is reserved as a separately implemented additive extension attached to a new
  version-1 snapshot.
- PRE12 publishes the passing gate in the old PRE12 readiness report (in Git history). U1 and the U2
  candidate contract are complete; no model/runtime work has started.

---

## Epic U — Local Multimodal Floor-Plan AI Migration

the old local VLM migration plan (in Git history) holds the normative rationale, data levels,
candidate contract, metrics, privacy boundary, ticket details and Git publication
protocol. the old U1–U14 Codex prompt (in Git history) consolidates the U1–U14 execution
instructions. One explicit authorization may cover all fourteen tickets, each
separately implemented, tested, committed, merged, pushed and reported. This
documentation implements no U ticket.

The migration plan's execution clarifications are binding scope details:

- U5 provides an offline bootstrap review/import path.
- U6 selects on development validation, never sealed final test data.
- U9 persists the minimum candidate/review history before U11 extends it.
- U11 implements the PRE11 additive extension and PRE8-safe saving without modifying
  K1 v1 or dropping extension data during edits.
- U13 reuses PRE9 execution fencing.
- Missing approved data, authority or hardware is a real gate, not permission to
  substitute mock evidence.
- U14 ends this sequence; L2+, generated routing, quantities, estimates and reports are
  out of scope for the U-only sequence. The September 9 demo amendment separately
  authorizes minimum L2–L5 visualization before full migration; generated routing,
  quantities, estimates and reports stay excluded.

### TICKET U1 — Freeze Hardware, Privacy, and Runtime Requirements

**Goal:** Measure the target machine and approve the local-only boundary before
choosing or downloading a model.

**Dependencies:** PRE12 passing readiness gate; the L1 implementation baseline.

**Acceptance Criteria:**

- [x] CPU, RAM, GPU, VRAM, OS, driver/CUDA, disk and supported deployment environment are measured.
- [x] Page, tile, context, latency, timeout, concurrency and storage budgets are approved.
- [x] Local-only prohibits source upload, hosted inference, telemetry and silent network fallback.
- [x] Model-license and permitted training/deployment policies are recorded.
- [x] No model is selected or downloaded in U1.

---

### TICKET U2 — Define Floor-Plan Interpretation Candidate Schema v1

**Goal:** Freeze the advisory model-output boundary before model selection.

**Dependencies:** U1, K1.

**Acceptance Criteria:**

- [x] Strict candidate data covers source/model provenance, page metadata, scale evidence, OCR, walls, rooms, openings, symbols, panels, observed routes, ambiguity and warnings; the model cannot supply host identity or approval.
- [x] Candidate geometry uses reversible source-pixel coordinates, not K1 metric geometry.
- [x] Unknown, empty, partial and ambiguous results are valid without invented values.
- [x] Valid, malformed, out-of-bounds, adversarial and empty fixtures are tested.
- [x] The schema contains no Konva or Three.js state.

---

### TICKET U3 — Build Private Unannotated-Corpus Intake

**Goal:** Accept VED-approved scans without user annotations, while protecting
originals and preventing evaluation leakage.

**Dependencies:** U1.

**Acceptance Criteria:**

- [ ] Original hashes, consent/approval, drawing-set identity, pages, sheet types and quality are manifested.
- [ ] Train, validation and frozen-test groups are assigned by project/drawing set before pseudo-labeling.
- [ ] Exact and near-duplicate checks prevent cross-split leakage.
- [ ] Inputs, derivatives, prompts, labels, references and model artifacts stay private and Git-ignored.
- [ ] Original source bytes are never modified.

---

### TICKET U4 — Build Approved Local Legend and Reference Pack

**Goal:** Ground local interpretation in approved VED classes and traceable
drawing/PEC evidence.

**Dependencies:** U3, J3A.

**Implementation status:** The local immutable pack builder, strict provenance,
rights and drawing-mapping contract, historical parent hash chain, unknown-glyph
separation, sanitized CLI and authenticated Admin catalog panel are implemented. They
add no API operation, table, model dependency or catalog mutation. A real approved
pack is pending until every active VED class has reviewed aliases, description, glyph
evidence and permitted-use metadata.

**Acceptance Criteria:**

- [ ] Each active class has a stable ID, approved name, aliases, description, glyph provenance and active state.
- [ ] Drawing-specific legends are versioned and take precedence for their drawing.
- [ ] Unknown glyphs stay unknown instead of being forced into a class.
- [ ] PEC/source edition, part, page, copyright and permitted-use metadata are recorded.
- [ ] Retrieval cannot create or activate production classes.

---

### TICKET U5 — Create Frozen Gold Set and Metric Contract

**Goal:** Establish independently reviewed truth and promotion thresholds before
prompt selection or fine-tuning.

**Dependencies:** U2–U4.

**Acceptance Criteria:**

- [ ] A named VED AI Dataset Approver signs representative page records.
- [ ] The set covers empty/hard-negative, dense, multi-scale and degraded supported scans, and sheets with and without visible wiring.
- [ ] Metrics cover schema validity, page type, per-class symbol precision/recall/F1/count/IoU/center error, wall/room geometry, scale, wiring presence/topology/length, hallucination, latency, RAM and VRAM.
- [ ] Numeric promotion thresholds and allowed regressions are approved before tuning.
- [ ] Frozen test examples are inaccessible to training, model selection and prompt selection; U5 includes independent offline gold review before U9 exists.

---

### TICKET U6 — Run Local Model and Runtime Bake-Off

**Goal:** Select a reproducible base VLM/runtime from measured local evidence.

**Dependencies:** U1, U2, U5.

**Acceptance Criteria:**

- [ ] Pinned Qwen3-VL 4B/8B and feasible fallbacks/helpers are evaluated, or skipped for a measured reason.
- [ ] Revision, hashes, license, runtime, memory, latency, schema validity and quality are recorded.
- [ ] Network-egress checks confirm local-only inference.
- [ ] The selected candidate passes the approved gates, or the ticket reports that none qualifies.
- [ ] Available legacy YOLO results stay visible for comparison; missing weights are reported as unavailable, never as fabricated scores.

---

### TICKET U7 — Implement Multi-Resolution Page and Context Preparation

**Goal:** Preserve small symbols and page-level relationships for the selected model.

**Dependencies:** U2, U6, G1–G3.

**Acceptance Criteria:**

- [ ] Overview, legend, plan-region and overlapping-tile transforms are deterministic and reversible to page pixels.
- [ ] Normalized RGB is primary; threshold, line and OCR evidence is auxiliary.
- [ ] Tile overlap/de-duplication has boundary fixtures.
- [ ] Derived files stay isolated and originals unchanged.
- [ ] Page/tile limits fail safely before resource exhaustion.

---

### TICKET U8 — Implement Isolated Local VLM Gateway

**Goal:** Produce schema-valid candidates without cloud inference or route-level AI
business logic.

**Dependencies:** U2, U6, U7.

**Acceptance Criteria:**

- [ ] Pinned model loading is lazy, cached, health-checked and local-only.
- [ ] Each request records prompt, reference-pack version, model/adapter version, images and decoding settings.
- [ ] Timeout, cancellation, bounded concurrency, memory and retry limits are explicit.
- [ ] Grammar-constrained text still passes strict Pydantic validation before use.
- [ ] User errors are sanitized while protected diagnostics keep traceability.

---

### TICKET U9 — Generate Pseudo-Labels and Capture VED Corrections

**Goal:** Turn unannotated scans into reviewable candidates and approved training
targets.

**Dependencies:** U4, U8, J2–J5.

**Acceptance Criteria:**

- [ ] Pseudo-labels keep source, model, prompt, tile and evidence provenance.
- [ ] Review covers U2 symbols, structure, panels, scale and observed-wiring fields.
- [ ] Accept, correct, add, reject and ambiguous decisions are append-only and durable in the minimal U9 store that U11 reuses.
- [ ] Partially reviewed pages cannot enter supervised or gold releases.
- [ ] Codex and models cannot approve their own proposals.

---

### TICKET U10 — Fine-Tune and Register VED Adapter

**Goal:** Train a reproducible LoRA/QLoRA adapter from approved targets instead of
training a foundation model from scratch.

**Dependencies:** U5, U6, U9.

**Acceptance Criteria:**

- [ ] Only approved training examples and permitted synthetic data are used.
- [ ] Base revision, adapter config, seed, hyperparameters, framework versions, data hashes and checkpoints are recorded.
- [ ] Validation selects checkpoints without access to the frozen test set.
- [ ] Interrupted runs resume safely without overwriting released artifacts.
- [ ] The adapter stays inactive until U14 promotion.

---

### TICKET U11 — Persist Candidates and Build the K1 Adapter

**Goal:** Preserve immutable machine provenance and convert only reviewed, approved
evidence into canonical geometry.

**Dependencies:** U2, U8, U9, K1–K3.

**Acceptance Criteria:**

- [ ] Every machine run is immutable and linked to its processing job and model release.
- [ ] Raw candidate, validation warnings, evidence and latest human decisions are retrievable.
- [ ] Metric conversion requires explicit approved scale evidence.
- [ ] Only approved structure, symbols, panels and observed routes reach K1/K2, through ADR 0001's atomic new v1 base plus additive extension, matching Python/JavaScript validation and PRE8-safe saves.
- [ ] Historical YOLO detections and layout snapshots stay readable.

---

### TICKET U12 — Extract Observed Wiring Without Designing Routes

**Goal:** Recover wiring/conduit visibly drawn on the sheet, kept separate from later
generated routing.

**Dependencies:** U2, U7–U9.

**Acceptance Criteria:**

- [ ] Sheets without visible wiring return an empty observed-route set.
- [ ] Visible routes keep source polylines, endpoints, evidence and ambiguity.
- [ ] Tile fragments merge deterministically without impossible jumps.
- [ ] Corrections persist and enter K1 only after approval.
- [ ] U12 adds no A*, wire/conduit sizing or claimed PEC-compliance rule.

---

### TICKET U13 — Orchestrate Local Interpretation Jobs

**Goal:** Connect the durable processing job to the local pipeline without holding a
request open.

**Dependencies:** U8, U11, U12, F1–F4.

**Acceptance Criteria:**

- [ ] The worker claims jobs safely and reports only measurable stages.
- [ ] Cancellation, timeout, crash, restart and bounded retry behavior are tested.
- [ ] Idempotency prevents duplicate candidate versions.
- [ ] Original/derived-file privacy and containment protections stay enforced.
- [ ] `completed` means reviewable candidates exist, not professionally approved geometry.

---

### TICKET U14 — Shadow, Promote, Roll Back, and Retire YOLO Safely

**Goal:** Activate the local VLM only after it proves safe and useful on the approved
release contract.

**Dependencies:** U5–U13.

**Acceptance Criteria:**

- [ ] The new path runs in non-authoritative shadow mode; available legacy results are compared on approved inputs and missing legacy weights are disclosed. A real tested rollback is mandatory.
- [ ] Numeric quality, privacy, schema, latency and resource gates pass with a signed VED decision.
- [ ] Activation uses a versioned switch and a tested rollback target.
- [ ] Existing YOLO records stay readable and auditable.
- [ ] YOLO code/dependencies are removed only through a later separately reviewed cleanup.
- [ ] The active model release, evaluation report, hashes, approvals and rollback target are auditable.

---

# 58. Recommended Ticket Execution Order

```text
A1 → A2 → A3 → A4

B1 → B2 → B3 → B4 → B5

C1 → C2 → C3 → C4 → C5
C6 after C2/C3 (logout)

D1 → D2 → D3 → D4

E1 → E2 → E3 → E3A → E4

F1 → F2 → F3 → F4

G1 → G2 → G3

H1 → H2 → H3

I1 → I2 → I3 → I4

J1 → J2 → J3 → J3A → J4 → J5

K1 → K2 → K3 → K4 → K5

L1

Current pre-migration foundation priority:
PRE0 → PRE1 → PRE2 → PRE3 → PRE4 → PRE5 → PRE6 → PRE7 → PRE8 → PRE9 → PRE10 → PRE11 → PRE12

Begin only after PRE12 passes:
U1 → U2 → U3 → U4 → U5 → U6 → U7 → U8 → U9 → U10 → U11 → U12 → U13 → U14

Resume only when explicitly selected:
L2 → L3 → L4 → L5

M1 → M2 → M3 → M4 → M5 → M6 → M7

N1 → N2 → N3 → N4

O1 → O2 → O3 → O4

P1 → P2 → P3 → P4

Q1 → Q2 → Q3 → Q4

R1 → R2 → R3

S1 → S2
S3 after U11, retaining I4 comparison until U14
S4 after L5
S5 after M6
S6 after O2

T1 throughout development
T2 after the application foundation is stable
T3 after the MVP pipeline is complete
```

Parallel work is allowed only when two tickets neither modify the same contract nor
depend on unfinished behavior.

Each PRE and U ticket uses its own feature branch, focused verification, feature
commit, published upstream, explicit non-fast-forward merge, post-merge verification
and synchronized `main`, then reports progress. the old PRE0–PRE12 Codex prompt (in Git history)
explicitly authorizes PRE0–PRE12 publication when the user pastes it as the active
task; this planning document alone authorizes no U work, model download or
dependency installation. Assigning the old U1–U14 Codex prompt (in Git history) as the active
task authorizes its U1–U14 sequence and routine publication without per-ticket
permission, subject to its data, human-approval, privacy, resource and verification
gates.

---

# 59. Acceptance Criteria Rules for Codex

Acceptance criteria must be **observable and testable**. Avoid vague ones:

```text
- Works correctly.
- Looks good.
- Is optimized.
- Handles errors.
- Is user-friendly.
```

Use verifiable statements:

```text
- GET /health returns HTTP 200.
- Invalid JPEG upload returns HTTP 400 or 422 with the documented error code.
- A Designer cannot call the Admin material-price update endpoint.
- Moving an outlet to x=3.0m, y=2.0m persists after page reload.
- The same outlet appears at the corresponding transformed position in the 3D view.
- A route with 5m horizontal travel and 2m vertical drop reports 7m total before configured allowance.
- Updating a material price does not change an estimate created before the update.
```

For every ticket, report each criterion as `PASS`, `FAIL`, `NOT TESTED` or
`BLOCKED`. Never mark a criterion passed unless it was actually checked.

---

# 60. Codex Ticket Prompt Template

```text
TICKET ID:
TICKET TITLE:

OBJECTIVE:
Implement only the scope described in this ticket.

DEPENDENCIES:
List completed tickets required before starting.

FILES TO INSPECT FIRST:
List known relevant files/directories. Codex must inspect them before editing.

SCOPE:
List the exact functionality to implement.

OUT OF SCOPE:
List related features that must not be implemented in this ticket.

ACCEPTANCE CRITERIA:
- [ ] Criterion 1
- [ ] Criterion 2
- [ ] Criterion 3

REQUIRED TESTS:
List automated/manual tests that must be performed.

CONSTRAINTS:
- Preserve existing working features.
- Do not refactor unrelated modules.
- Do not change shared API/data contracts unless this ticket explicitly requires it.
- Do not invent missing electrical engineering rules.
- Keep original floor-plan uploads unchanged.
- Keep canonical geometry as the shared source for 2D, 3D, routing, and estimation.

EXPECTED COMPLETION REPORT:
Ticket:
Status:
Files changed:
Database/schema changes:
API changes:
Tests added/updated:
Acceptance criteria results:
Known limitations:
Next dependency:
```

---

# 61. Definition of a Good Codex Ticket

A ticket is the right size when:

- its responsibility fits in one sentence;
- it has one primary output;
- its acceptance criteria can be verified independently;
- a failure doesn't mean debugging several unrelated modules at once;
- it doesn't combine database schema, AI training, 2D rendering, 3D rendering,
  routing, costing and reports in one request;
- it can be reviewed in one focused code-review pass.

If a ticket has several independent outputs, split it again before implementation.
