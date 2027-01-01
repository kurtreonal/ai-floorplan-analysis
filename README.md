<div align="center">

# VED Electrical Services

**Upload a floor plan, review what the AI finds, and get a synchronized 2D/3D electrical
layout, wiring routes, a bill of materials and a cost estimate.**

[![Security checks](https://github.com/kurtreonal/ai-floorplan-analysis/actions/workflows/security.yml/badge.svg)](https://github.com/kurtreonal/ai-floorplan-analysis/actions/workflows/security.yml)
[![Frontend demo](https://img.shields.io/badge/demo-vercel-000000?logo=vercel&logoColor=white)](https://ai-floorplan-analysis.vercel.app)
![Status](https://img.shields.io/badge/status-thesis%20prototype-f97316)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-3D-000000?logo=threedotjs&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL%20%2F%20MariaDB-4479A1?logo=mysql&logoColor=white)
![YOLO](https://img.shields.io/badge/Ultralytics-YOLO-111F68)

</div>

> [!IMPORTANT]
> This is a **planning and estimation tool**. Generated layouts, routes and costs are
> not permit-ready or professionally approved electrical designs. A licensed engineer
> must review them before installation or permit use.

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Project status](#project-status)
- [Documentation](#documentation)
- [Contributing and license](#contributing-and-license)

## Features

| Role | What they do |
|---|---|
| **Client** | Request a project, upload floor plans or say they come later, optionally ask for a Designer, then follow the project's stage and site visits, and approve or reject the quotations, the approved plan with its costs, and the final bid |
| **Admin** | Validate or return requests, assign Designers, schedule site visits, write quotations, approve Designer proposals, finalize the bid with labor and markup, and manage users, legends, materials and prices |
| **Designer** | Review AI-detected walls, rooms and electrical symbols, edit the layout in 2D and 3D, route wiring and conduit, and price the bill of materials |

- **AI is advisory.** A trained YOLO model proposes symbols; every proposal stays reviewable until a Designer confirms, corrects or removes it.
- **One shared geometry.** The reviewed layout drives the 2D editor, the 3D viewer, routing and the material quantities, so every view agrees.
- **Costs come from the server.** Prices live in the database, and each estimate keeps the prices of its moment.
- **Exports:** PDF cost estimates and supplier-style CSV/XLSX bills of materials.

## How it works

```mermaid
flowchart LR
    C1["Client<br/>sends a request"] --> A1["Admin<br/>validates, visits site,<br/>quotes, assigns"]
    A1 --> D1["Designer<br/>reviews AI results,<br/>edits 2D/3D, routes, prices"]
    D1 --> A2["Admin<br/>approves and<br/>finalizes the bid"]
    A2 --> C2["Client<br/>sees the layout,<br/>BOM and final bid"]
```

<details>
<summary><b>The analysis pipeline</b></summary>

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

- Uploads (JPG, PNG, PDF) are validated by type, size and pages; the original is never changed.
- FastAPI enforces every role and does all quantity and cost calculations. The frontend only displays them.
- Routes run at ceiling level with wall drops and multi-floor risers, using A* pathfinding.

![Theoretical framework: Admin, Client and Designer around the four system modules and the MySQL database](docs/framework/ved-theoretical-framework.png)

</details>

<details>
<summary><b>Tech stack</b></summary>

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite 8, JavaScript/JSX (no TypeScript), Tailwind CSS 4, shadcn/ui parts on Radix UI |
| 2D / 3D | Konva / React-Konva, Three.js / React Three Fiber, `@react-pdf/renderer` for PDF export |
| Backend | Python 3.13, FastAPI, Uvicorn, Pydantic, SQLAlchemy 2, Authlib (OAuth 2.0 / OIDC) |
| Database | MySQL / MariaDB through PyMySQL (XAMPP for local development) |
| AI / CV | OpenCV, NumPy, Pillow, pypdfium2, Ultralytics YOLO |
| Testing | pytest, Vitest with Testing Library, ESLint |
| Hosting | Frontend on Vercel; the API runs locally |

</details>

## Quick start

Needs Windows 11, Python **3.13**, Node.js **22** and MySQL or MariaDB on `127.0.0.1:3306`
(XAMPP works). Once installed, one command starts MySQL, the API (port 8000) and the
frontend (port 5173) in the background, then opens the app:

```powershell
.\start-dev.cmd
```

A VED icon appears beside the clock. Right-click it to open, restart, stop or quit VED, to
read the logs, or to add a desktop shortcut.

Run the checks (backend tests use only the isolated `ved_electrical_verify` database):

```powershell
backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py
cd frontend; npm.cmd run lint; npm.cmd test; npm.cmd run build
```

> [!NOTE]
> Symbol detection needs trained weights, and uploaded drawings live in private
> folders set by `.env`. Neither is in Git. See
> [`docs/MIGRATION_HANDOFF.md`](docs/MIGRATION_HANDOFF.md) to copy them from an
> existing installation.

<details>
<summary><b>Full setup</b></summary>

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

   Run the last command again after pulling a change that adds a table.
4. **Frontend.**

   ```powershell
   cd frontend
   npm.cmd ci
   ```

5. **Git hooks** (once per clone): `powershell -File scripts/install_git_hooks.ps1`.

**Start the servers by hand** instead of `start-dev.cmd` (options: `-NoBrowser`,
`-SkipMySql`, `-XamppDir <path>`, `-Restart`, `-Stop`, `-Quit`): start MySQL, then use two terminals.

```powershell
# Terminal 1, in backend/
$env:APP_ENV='development'; $env:AUTO_START_INTERPRETATION_WORKER='true'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
# Terminal 2, in frontend/
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open <http://localhost:5173>. API docs are at <http://localhost:8000/docs>. Check the
environment templates with `backend\.venv\Scripts\python.exe scripts\validate_env.py`.
In PowerShell use `npm.cmd`, because the execution policy may block `npm.ps1`.

</details>

<details>
<summary><b>Project structure</b></summary>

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

</details>

## Project status

The full Client → Admin → Designer → Admin → Client workflow runs locally, through the
final bid with labor and markup, and the API records the Client's decisions. Next: the
Client's approve/reject screens, project messaging with availability, and AI placement
proposals. Progress is tracked in
[`docs/PANEL_REVISIONS_PLAN.md`](docs/PANEL_REVISIONS_PLAN.md), and the latest summary
is in [`docs/MIGRATION_HANDOFF.md` §6](docs/MIGRATION_HANDOFF.md#6-where-development-stands-as-of-27-december-2026).

> [!NOTE]
> Vercel serves the frontend only; there is no hosted backend yet.

## Documentation

| Document | What it covers |
|---|---|
| [`docs/FEATURES.md`](docs/FEATURES.md) | What the app does, by role and area |
| [`docs/MIGRATION_HANDOFF.md`](docs/MIGRATION_HANDOFF.md) | New-machine setup, private data restore, current status |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How the app is built: layers, pipeline, roles, schema and API |
| [`docs/REPOSITORY_REFERENCE.md`](docs/REPOSITORY_REFERENCE.md) | Map of the code, run and verify commands |
| [`docs/geometry.md`](docs/geometry.md) | The canonical geometry shared by 2D, 3D, routing and costing |
| [`docs/PANEL_REVISIONS_PLAN.md`](docs/PANEL_REVISIONS_PLAN.md) | Ticket plan and status for the thesis panel's revisions |
| [`docs/UI_REDESIGN_PLAN.md`](docs/UI_REDESIGN_PLAN.md) | Ticket plan and status for the redesign of every screen |
| [`docs/DOORS_AND_WINDOWS_PLAN.md`](docs/DOORS_AND_WINDOWS_PLAN.md) | Doors and windows: how they are stored, ticket status |
| [`docs/AUDIT.md`](docs/AUDIT.md) | Open issues and test status |
| [`docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`](docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md) | Plan for better symbol detection on complex scans |
| [`docs/FURNITURE_DETECTION.md`](docs/FURNITURE_DETECTION.md) | Furniture detector: method, results and limits. Not part of the app |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Production deployment and repository protection |
| [`backend/README.md`](backend/README.md) | Backend setup, maintenance and symbol labelling |
| [`docs/history/`](docs/history/) | Original functional spec and per-ticket backend notes |

## Contributing and license

Work is planned as small tickets with explicit acceptance criteria. Read
[`CONTRIBUTING.md`](CONTRIBUTING.md) and the binding rules in [`AGENTS.md`](AGENTS.md)
before opening a pull request. Never commit `.env` files, private drawings, database
dumps or model weights.

<details>
<summary><b>Acknowledgements and license</b></summary>

- Code, packages, icons, fonts, 3D assets and references by others are listed in
  [`THIRD_PARTY_NOTICES`](THIRD_PARTY_NOTICES).
- The symbol detector uses Ultralytics YOLO, which is AGPL-3.0. This project uses the same
  license.

This project is licensed under the GNU Affero General Public License v3.0. See
[`LICENSE`](LICENSE). Anyone who runs a changed version for other people must offer them its
source code. The VED Electrical Services name and logo are not licensed for reuse.

</details>
