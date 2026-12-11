<div align="center">

# VED Electrical Services

**AI-driven floor plan analysis and 3D visualization for automated electrical layout and cost estimation**

Upload a floor plan, review what the AI finds, and get a synchronized 2D/3D electrical
layout, wiring routes, a bill of materials and a PDF cost estimate.

[![Security checks](https://github.com/kurtreonal/ai-floorplan-analysis/actions/workflows/security.yml/badge.svg)](https://github.com/kurtreonal/ai-floorplan-analysis/actions/workflows/security.yml)
[![Frontend demo](https://img.shields.io/badge/demo-vercel-000000?logo=vercel&logoColor=white)](https://ai-floorplan-analysis.vercel.app)
![Status](https://img.shields.io/badge/status-thesis%20prototype-f97316)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Konva](https://img.shields.io/badge/Konva-2D%20editor-0D83CD)
![Three.js](https://img.shields.io/badge/Three.js-3D%20viewer-000000?logo=threedotjs&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.141-009688?logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL%20%2F%20MariaDB-4479A1?logo=mysql&logoColor=white)
![OpenCV](https://img.shields.io/badge/OpenCV-4.14-5C3EE8?logo=opencv&logoColor=white)
![YOLO](https://img.shields.io/badge/Ultralytics-YOLO-111F68)

</div>

> [!IMPORTANT]
> This is a **planning and estimation tool**. Generated layouts, routes and costs are
> not permit-ready or professionally approved electrical designs; a licensed
> engineer must review them before installation or permit use.

## Contents

- [About](#about)
- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [Project status](#project-status)
- [Contributing](#contributing)
- [Acknowledgements and license](#acknowledgements-and-license)

## About

Electrical designers at VED Electrical Services plan wiring from scanned floor plans
by hand: counting outlets, switches and fixtures, tracing routes, and pricing
materials in spreadsheets. This system automates the repetitive parts while keeping
the designer in control.

An uploaded plan (JPG, PNG or PDF) is analysed for walls, rooms and electrical
symbols. The designer confirms or corrects every proposal, and the reviewed result
becomes one **canonical geometry** that drives the 2D editor, the 3D viewer, wiring
routes, material quantities and the cost estimate, so all views always agree.

![Theoretical framework: Admin, Client and Designer around the four system modules and the MySQL database](docs/framework/ved-theoretical-framework.png)

## Features

**For Designers**

- Upload floor plans; originals are stored unchanged and validated by type, size and pages.
- AI proposals for walls, rooms, electrical symbols and visible wiring, each one
  reviewable: confirm, reject, reclassify, move or add.
- Canvas-first 2D workspace (Konva) with a synchronized 3D view and 3D Studio
  (Three.js / React Three Fiber).
- Scale and floor-elevation review, so measurements are based on approved values.
- Wiring and conduit routing with A* pathfinding at ceiling level, with wall drops
  and multi-floor risers.
- Bill of materials with brand/model selection and catalog or client-supplied prices.
- PDF and spreadsheet exports, clearly labelled as draft planning or captured estimate.

**For Administrators**

- Invitation-only user accounts (password sign-in, optional linked Google account).
- Projects, client association and designer assignment.
- Approved symbol legends, materials, price history and application defaults.
- Approve and publish specific layout and estimate versions to clients.
- Symbol labelling: upload floor plans and legend sheets, box every symbol with its
  approved legend entry, and export the labels after the assigned Dataset Approver
  approves them. These answer keys measure and train the detector. See
  [Symbol labelling](backend/README.md#symbol-labelling).

**For Clients**

- Read-only access to the layouts and estimates the Admin has published.

## How it works

```mermaid
flowchart LR
    A[Upload plan] --> B[Validate and<br/>keep original]
    B --> C[Normalize pages<br/>and tiles]
    C --> D[AI proposals:<br/>walls, rooms, symbols]
    D --> E[Designer review<br/>and correction]
    E --> F[(Canonical<br/>geometry)]
    F --> G[2D editor]
    F --> H[3D viewer]
    F --> I[A* routing]
    I --> J[Material<br/>quantities]
    J --> K[Cost estimate<br/>with captured prices]
    K --> L[PDF report]
```

- **Backend authority:** FastAPI enforces every role and does all quantity and cost
  calculations. The frontend only displays results.
- **Prices from the database:** an estimate captures the unit prices of its moment,
  so later price changes never alter it.
- **AI is advisory:** model output is validated against a strict schema and stays a
  proposal until a designer approves it. The current detector is a trained
  YOLO-family model; a local vision-language model is being evaluated as its
  successor (see [`docs/LOCAL_VLM_MIGRATION_PLAN.md`](docs/LOCAL_VLM_MIGRATION_PLAN.md)).

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite 8, JavaScript/JSX (no TypeScript), Tailwind CSS 4, Radix UI, Lucide icons |
| 2D / 3D | Konva / React-Konva, Three.js / React Three Fiber, `@react-pdf/renderer` for PDF export |
| Backend | Python 3.13, FastAPI, Uvicorn, Pydantic, SQLAlchemy 2, Authlib (OAuth 2.0 / OIDC) |
| Database | MySQL / MariaDB through PyMySQL (XAMPP for local development) |
| AI / CV | OpenCV, NumPy, Pillow, pypdfium2, Ultralytics YOLO; local VLM research with Transformers and PEFT |
| Testing | pytest / unittest, Vitest with Testing Library, ESLint |
| Hosting | Frontend on Vercel; the API runs locally |

## Getting started

### Prerequisites

- Windows 11 (the documented environment), Git
- Python **3.13.7** and Node.js **22.19.0** (npm 10.9)
- MySQL or MariaDB on `127.0.0.1:3306` (XAMPP works)

### Install

```powershell
git clone https://github.com/kurtreonal/ai-floorplan-analysis.git
cd ai-floorplan-analysis
```

1. **Configure.** Copy `.env.example` to `.env` and fill in `DATABASE_URL`, the OAuth
   keys, `SESSION_SECRET`, SMTP and storage paths. Copy `frontend/.env.example` to
   `frontend/.env.local` and set `VITE_AUTH_ENABLED=true`. Never commit either file.
2. **Database.** Create a `ved_electrical` database (utf8mb4) and an app user. To
   restore an existing installation, follow
   [`docs/MIGRATION_HANDOFF.md` §3.3](docs/MIGRATION_HANDOFF.md#33-restore-the-database).
3. **Backend.**

   ```powershell
   cd backend
   py -3.13 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\python.exe -m app.core.schema   # creates missing tables only
   ```

4. **Frontend.**

   ```powershell
   cd frontend
   npm.cmd ci
   ```

5. **Git hooks** (once per clone): `powershell -File scripts/install_git_hooks.ps1`.

> [!NOTE]
> Symbol detection needs trained weights in `storage/training/`, and uploaded
> drawings live in private folders set by `.env`. Neither is in Git; copy them from
> an existing installation as described in
> [`docs/MIGRATION_HANDOFF.md`](docs/MIGRATION_HANDOFF.md).

### Run

One command from the repository root starts everything:

```powershell
.\start-dev.cmd
```

It starts XAMPP MySQL if it isn't running and opens the API (port 8000) and the
frontend (port 5173) in their own windows. It waits until both answer, then opens
the app. A server already running on its port is left alone. Close a window to stop
that server; MySQL keeps running. Options: `-NoBrowser`, `-SkipMySql`,
`-XamppDir <path>`.

To start them by hand instead, start MySQL first, then use two terminals:

```powershell
# Terminal 1, in backend/
$env:APP_ENV='development'; $env:AUTO_START_INTERPRETATION_WORKER='true'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
# Terminal 2, in frontend/
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open <http://localhost:5173>. API docs are at <http://localhost:8000/docs>.

### Test

```powershell
backend\.venv\Scripts\python.exe scripts\validate_env.py
backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py
```

```powershell
cd frontend; npm.cmd run lint; npm.cmd test; npm.cmd run build
```

Backend tests run only against the isolated `ved_electrical_verify` database, never
the live one. In PowerShell use `npm.cmd`, because the execution policy may block
`npm.ps1`.

## Project structure

```text
ai-floorplan-analysis/
├── frontend/          React + Vite app (features/, api/, geometry/, components/)
├── backend/           FastAPI app (api/, services/, repositories/, models/, ai/, routing/) and tests
├── scripts/           Environment checks, isolated test runner, provisioning, training tools
├── docs/              Specifications, architecture, feature docs, thesis diagrams
├── fixtures/          Small synthetic test fixtures
├── models/            Local model artifacts (Git-ignored)
├── storage/           Runtime data and trained weights (Git-ignored)
├── AGENTS.md          Repository rules for contributors and AI agents
└── CLAUDE.md          Claude Code quick start
```

## Documentation

| Document | What it covers |
|---|---|
| [`docs/MIGRATION_HANDOFF.md`](docs/MIGRATION_HANDOFF.md) | New-machine setup, private data restore, current status |
| [`docs/REPOSITORY_REFERENCE.md`](docs/REPOSITORY_REFERENCE.md) | Map of the code: every API route, table, module and script |
| [`docs/FUNCTIONAL_SPEC.md`](docs/FUNCTIONAL_SPEC.md) | Requirements, modules and all tickets with acceptance criteria |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Layers, authentication, schema, API surface and AI design |
| [`docs/geometry.md`](docs/geometry.md) | The canonical geometry schema shared by 2D, 3D, routing and costing |
| [`docs/LOCAL_VLM_MIGRATION_PLAN.md`](docs/LOCAL_VLM_MIGRATION_PLAN.md) | Plan for moving to a local vision-language model |
| [`docs/PANEL_REVISIONS_PLAN.md`](docs/PANEL_REVISIONS_PLAN.md) | Ticket plan for the thesis panel's revision list |
| [`docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`](docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md) | Researched plan for better symbol detection on complex scans |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Production deployment and repository protection checklist |
| [`docs/DEVELOPMENT_HISTORY.md`](docs/DEVELOPMENT_HISTORY.md) | Earlier checkpoints, ticket by ticket |
| [`backend/README.md`](backend/README.md) | Backend setup, API details and verification |

## Project status

The local Client–Admin–Designer workflow works end to end: sign-in, projects,
upload, AI proposals, review, synchronized 2D/3D, routing, BOM pricing, client
publication, a contact inbox and PDF exports. The latest summary is in
[`docs/MIGRATION_HANDOFF.md` §6](docs/MIGRATION_HANDOFF.md#6-where-development-stands-as-of-5-november-2026).

Open work: the local vision-language model migration, a hosted backend (Vercel
serves only the frontend), frontend bundle size, and a backlog of older tests.

## Contributing

Work is planned as small tickets with explicit acceptance criteria. Read
[`CONTRIBUTING.md`](CONTRIBUTING.md) and the binding rules in [`AGENTS.md`](AGENTS.md)
before opening a pull request. Never commit `.env` files, private drawings, database
dumps or model weights.

## Acknowledgements and license

- Wall-editor interactions adapt [blueprint3d-modern](https://github.com/charmlinn/blueprint3d-modern)
  (MIT); see [`THIRD_PARTY_NOTICES`](THIRD_PARTY_NOTICES).
- 3D device models and icons are credited in
  [`frontend/public/studio-devices/premade-v1/CREDITS.md`](frontend/public/studio-devices/premade-v1/CREDITS.md)
  and [`frontend/src/assets/icons8/README.md`](frontend/src/assets/icons8/README.md).
- Ultralytics YOLO is licensed under AGPL-3.0; review licensing before commercial use.

This repository has no license file, so no reuse rights are granted by default.
Contact the maintainers before reusing the code.
