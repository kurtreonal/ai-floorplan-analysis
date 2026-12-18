# VED Electrical Services API

### Client–Admin–Designer workflow (2026-10-25)

- Admin creates Designer/Client accounts and project intake information, associates
  clients, assigns designers, and approves Designer proposals, which publishes their
  captured BOM (the only Client cost since 18 December 2026).
- Clients have read-only access to their published work.
- Designers use Client list → Project list → Floorplans → Workspace.
- Username/password sign-in and optional Google linking share the existing signed
  session. Unknown Google identities are rejected without creating a user.
  Designer/Client Google login needs an Admin-provisioned password account and an
  explicit authenticated link.
- Users are managed under Admin settings → Users; removal revokes access and keeps
  history.

Provision the additive `account_access` table with
`scripts/provision_client_workflow.py`, using the authorized administrator
connection. Endpoints, additive schema, pricing pairs and verification limits are in
the old Client–Admin–Designer workflow note (in Git history).

### Detector and wall-detection history

The September–October checkpoint logs for legend catalogs, training sources and
wall-detection corrections were removed on 12 December 2026 and remain in Git
history. Current detector work: `docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`.

## Backend scope

This directory holds the FastAPI backend implemented through PRE12 and the bounded
September upload-to-layout demo; the frontend has the matching unified review
workflow.

Implemented: application liveness; OAuth/OIDC authentication with signed local
sessions; database-authoritative role authorization; project and project-floor APIs;
original floor-plan upload validation and storage; ownership-aware floor-plan
discovery; processing-job records, the owning-Designer start-processing endpoint and
an ownership-aware status endpoint; backend PDF-to-PNG conversion, image
normalization, OpenCV preprocessing, wall detection/normalization/persistence,
configured YOLO model loading and isolated symbol inference; confidence filtering;
versioned symbol persistence; read-only detection-result retrieval; authenticated
serving of the normalized review image; append-only Designer confirm/reject
decisions; an active-only approved symbol legend API; append-only Designer
classification correction; owner-scoped manual symbol placement.

Operation history:

- **K1** adds a pure canonical geometry v1 contract and adapters.
- **K2** adds the thirteenth prototype table and a backend transactional service for
  append-only canonical layout snapshots, history retrieval and current-version
  selection.
- **K3** exposes current-layout retrieval and owning-Designer snapshot creation (two
  layout operations).
- **K4** uses only the existing `GET`; no backend or schema change.
- **K5** uses the existing K3 GET and POST to reposition canonical symbols.
- **PRE8** makes that POST conditional and idempotent and adds one request-record
  table, no operation.
- **PRE9** adds two execution-control tables and one owning-Designer cancellation
  operation, without a worker or AI/CV execution. The scoped demo adds the first
  explicit local worker on top of those controls.
- **L1** adds a protected frontend 3D viewer; no backend, API, schema, storage or
  environment change.
- **PRE1** and **PRE2** each add one read-only operation; **PRE6** adds three
  analysis-setting operations; **PRE7** adds three Admin legend operations.
- The demo adds three interpretation/review/layout-adaptation operations, so the API
  has 37 operations. Routing, estimation, reporting, VLM acquisition, training and
  release activation are not part of this demo.

The approved AI direction is a locally hosted multimodal VLM
(the old local VLM migration plan (in Git history)). This backend has not installed or
implemented that runtime, candidate schema, training adapter, persistence or worker.
I1–I4 below document the current YOLO legacy baseline, which stays available for
comparison and rollback until U14 is approved.

Pre-VLM foundations (the old pre-VLM foundation plan (in Git history)) are complete and
published: PRE0 migration docs and private-artifact ignore baseline (no backend
change); PRE1 floor-plan discovery; PRE2 bounded processing-job history; PRE3
frontend recovery; PRE4 immutable source/page identity; PRE5 durable
derived-artifact provenance; PRE6 approved scale/elevation inputs; PRE7 legend
administration; PRE8 conditional/idempotent layout saving; PRE9 engine-neutral
execution controls; PRE10 dataset-approver authority; PRE11 the canonical
compatibility decision, with no runtime change; PRE12 the passing readiness gate in
the old PRE12 readiness report (in Git history).

U1 requirements measurement and operating-policy approval are complete
(the old U1 hardware and privacy baseline (in Git history)). U2's strict, immutable advisory candidate
boundary is implemented under `app/ai/floor_plan_interpretation`. The demo uses
deterministic OpenCV as an honest local bootstrap provider; there is still no local
VLM artifact, download, fine-tuning or release claim.

## Requirements

- Python 3.13.7
- A MySQL-compatible development server (XAMPP is the preferred Windows workflow)
- The dependencies pinned in `requirements.txt`

PDF rendering uses `pypdfium2==5.13.0`, installed from its Windows wheel with bundled
PDFium. No Poppler, Ghostscript, Java or separate renderer is needed. Licensing is
Apache-2.0/BSD-3-Clause.

The suite has `unittest`-style and canonical pytest tests. Pytest is not a direct
requirement in `requirements.txt`, but PRE12 ran both unittest and combined pytest
discovery in the resolved development environment. Those totals overlap; never add
them together.

## Setup

From `backend/` in Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

The app optionally reads the ignored repository-root `.env`; process environment
variables take precedence. Copy key names from `.env.example`, replace placeholders
locally, and never commit credentials.

## Database and prototype schema

FastAPI connects directly to the configured MySQL-compatible server through
SQLAlchemy and PyMySQL, not through phpMyAdmin. Apache and PHP are not backend
dependencies.

1. Start the existing XAMPP MySQL service.
2. Create the development database manually if needed.
3. Set `DATABASE_URL` in the ignored root `.env` with the `mysql+pymysql` driver.
4. Verify connectivity from `backend/`:

   ```powershell
   .\.venv\Scripts\python.exe -c "from app.core.database import verify_database_connection; verify_database_connection(); print('Database connection verified.')"
   ```

The connection is lazy: importing FastAPI and calling `/health` do not test database
readiness.

The explicit development-only schema command:

```powershell
.\.venv\Scripts\python.exe -m app.core.schema
```

It imports registered models and calls `Base.metadata.create_all()` to create missing
tables. It does not run at startup and is not a migration system. The prototype schema
has these twenty-five application tables:

```text
roles
users
dataset_approver_assignments
projects
project_floors
floor_plans
floor_plan_sources
floor_plan_pages
floor_elevation_settings
page_scale_settings
processing_jobs
processing_job_attempts
processing_job_cancellations
processing_artifacts
floor_plan_interpretation_runs
floor_plan_interpretation_reviews
walls
detected_symbols
detection_reviews
symbol_legends
symbol_legend_history
detection_class_corrections
manual_symbols
layout_versions
layout_save_requests
```

Alembic and production migrations stay deferred. Never run schema initialization as
an automatic repair against an unexpected database.

**PRE4 source/page import** is separately explicit and verification-first:

```powershell
# Dry run: validate every stored original, report only the missing count, rollback
.\.venv\Scripts\python.exe -m app.core.source_backfill

# Apply only verified missing immutable manifests/pages
.\.venv\Scripts\python.exe -m app.core.source_backfill --apply
```

The command refuses unsafe paths, missing/invalid originals, size mismatches and
conflicting existing identity. It never fabricates a hash or changes an original.

**PRE5** adds `processing_artifacts`, the durable registry for derived PNGs. G1 PDF
renders and G2 normalized images register their exact processing job, source page,
bounded kind, safe relative path, MIME type, byte size, SHA-256, pixel dimensions and
creation time. J1A resolves normalized review images only through this registry and
revalidates containment, symlinks, content, hash and dimensions before serving.
Existing derived files are not inferred or imported; an unregistered file stays
untrusted.

**PRE6** adds Designer-reviewed metric settings:

```text
GET /api/projects/{project_id}/floors/{floor_id}/analysis-settings
PUT /api/projects/{project_id}/floors/{floor_id}/analysis-settings/elevation
PUT /api/projects/{project_id}/floors/{floor_id}/analysis-settings/pages/{page_id}/scale
```

- Owning Designers read and revise settings; Admins only read.
- Elevation requests: `elevation_meters`, `evidence_notes`. Scale requests:
  `pixels_per_meter`, `reference_width_pixels`, `reference_height_pixels`,
  `evidence_notes`. Give all three numeric scale fields together, or all three as
  null to record an unresolved measurement.
- The service derives reviewer identity and creation time. Unknown fields,
  Boolean/string numbers, non-finite values and out-of-bound measurements fail
  validation.
- GET returns the latest revision or an explicit unresolved state per source page;
  it never exposes source paths or hashes.
- The additive tables keep revision history. No defaults are inferred, uploads stay
  available without approved settings, and existing layout snapshots are not
  rewritten. The workspace exposes the settings through "Review scale and elevation."
  Bounds and the exact reference-dimension requirement are in `../docs/geometry.md`.
  PRE6 is complete.

Seed the required local roles deliberately in development:

```powershell
.\.venv\Scripts\python.exe -m app.core.seed
```

The idempotent seed ensures `ADMIN` and `DESIGNER` exist; it seeds no users.

## Authentication, sessions, and authorization

### Browser errors and Windows restart recovery

OAuth browser navigation errors (`Accept: text/html`) return to the trusted frontend
sign-in screen with a bounded recovery reason, never a raw API body, provider query or
internal exception. Retry starts a new sign-in (or rechecks an existing session). JSON
API consumers keep their error/status contract, and authentication/authorization
still fail closed. OAuth query values are redacted from Uvicorn access logs; local
launches should also use `--no-access-log`.

For a restart-related `AUTH_USER_RESOLUTION_FAILED`, check database readiness and the
MariaDB permissions tables before changing OIDC settings or accounts. On October 19,
`CHECK TABLE mysql.db QUICK` reported a crashed/corrupt Aria permissions table, so
both app/test accounts returned 1044. That differs from a missing user, expired
session or provider failure.

Before any repair, stop MySQL gracefully and take a complete offline backup. Do not
replace the whole `mysql` directory with factory defaults, delete `ibdata1`, silently
grant global privileges, or run automatic permission repairs from an HTTP request.

What happened in the October 19 recovery:

- Recovering a copied table produced zero salvageable grant rows.
- After explicit approval, the recovered `mysql.db` also needed a server-side
  `ALTER TABLE mysql.db FORCE` rebuild: the offline repair passed its check, but the
  first GRANT crashed MariaDB.
- The rebuild let the documented schema scopes be restored: `ved_app` has
  SELECT/INSERT/UPDATE/DELETE only on `ved_electrical`; `ved_test` has ALL only on
  `ved_electrical_verify`. No password or application role changed.
- The original offline snapshot is kept privately in
  `storage/reports/mysql-restart-20261019-002917/`. Project tables were not repaired
  or replaced; app/test schemas both still had 34 tables and the app had 53 users.
  `CHECK TABLE mysql.db EXTENDED` passes after two clean service restarts.

Recovery is not fully cleared. `FLUSH PRIVILEGES` reported an Aria checksum failure,
and extended checks still flag `mysql.tables_priv`, `columns_priv`, `procs_priv`,
`proxies_priv` and `roles_mapping` as moved from another system. `global_priv` checks
OK after managed startup. Normalizing those five tables is blocked pending specific
approval; do not claim the instance is corruption-free or delete Aria control/log
files to hide the warnings.

After database recovery, run this **once as Administrator**, with standalone MySQL
stopped gracefully, to register the instance for automatic Windows startup and
service-managed shutdown:

```powershell
.\scripts\install-xampp-mysql-service.ps1 -MySqlRoot C:\xampp\mysql
```

The script never initializes or repairs data, changes credentials or grants, or
replaces another service instance. Re-running it validates the same
binary/configuration before setting automatic startup.

Status: the `mysql` service is installed, Running and Automatic, using
`C:\xampp\mysql\bin\my.ini`. Two clean stop/start cycles passed and the documented
grants survived. `innodb_flush_log_at_trx_commit=1`, loopback binding and
`innodb_force_recovery=0` stay in effect. Browser Retry restored the existing
signed-in session without raw error JSON. A full computer restart and fresh provider
sign-in were not verified. A service lowers unclean-shutdown risk but cannot protect
against forced shutdown, power loss or storage failure; keep recoverable backups and
shut Windows down normally.

### Sign-in and sessions

`GET /api/auth/login` starts a provider-configurable OAuth 2.0/OIDC flow. The callback
validates state and relies on Authlib for OIDC identity-token validation. A verified
provider plus subject resolves an existing, enabled, explicitly linked account.
Unknown identities are rejected without creating users, and provider claims never
grant local roles. Existing explicitly assigned Admin identities keep bootstrap
access; Designer/Client accounts need managed credentials before linking Google.

The signed, HttpOnly session stores the local user ID and recent authentication time,
plus short-lived state during OAuth and account linking. `GET /api/auth/me` reloads
the user and current role from MySQL. Logout clears only the local VED session.
Provider tokens, authorization codes, client secrets and provider subjects are never
returned by `/api/auth/me` or stored in the session.

### Local account reset (development maintenance, October 2)

From the repository root, run
`backend\.venv\Scripts\python.exe scripts/reset_local_accounts.py` for a read-only
plan. Stop the backend and its workers before adding `--apply`.

- The applied reset first saves a complete MySQL dump and a private configuration copy
  under Git-ignored `storage/reports/account-reset-*/`.
- It clears cached email/name/avatar fields, removes only recognized unreferenced test
  accounts and test roles, and rotates the private session key.
- Restart the backend to invalidate all signed sessions, then sign in fresh from the
  frontend. Sign-in keeps the same account ID; since 25 October Google does not
  refill or rename a managed account's profile.
- Provider subjects, roles, project ownership, reviewed geometry and historical
  references are kept. Referenced test accounts stay until their linked history is
  handled separately. Google accounts and project content are untouched.
- Keep the recovery dump/configuration private. Recovery means stopping the backend
  and deliberately restoring that snapshot.

For an explicitly authorized reset of all projects instead, run
`backend\.venv\Scripts\python.exe scripts/reset_local_accounts.py --projects-only` from
the repository root to inspect the plan, then add `--apply` after stopping the
backend/workers.

- This independent mode removes only the reviewed project-owned tables, in live
  foreign-key dependency order, inside one transaction. Unknown or cyclic dependencies
  fail before deletion; foreign-key enforcement stays on.
- Accounts, roles, sessions, shared legend/history and material catalogs, dataset
  authority and model release records are kept. A fresh ignored
  `storage/reports/project-reset-*/` database backup provides recovery.
- No files are deleted: training datasets/model file metadata and stored original
  image hashes are checked before and after. Original and generated files stay as
  private recovery artifacts, but their removed project records are gone from the app.

### Authorization

- `DESIGNER` creates floors for assigned projects, uploads floor plans to owned
  project floors, and starts processing for owned floor plans. Access is
  owner-scoped; cross-owner access returns `404` to hide existence.
- `ADMIN` creates project information and client accounts, assigns designers,
  inspects projects, deletes projects from active access, and approves saved versions
  for client publication. Floor creation, uploads and processing stay Designer
  operations.
- `CLIENT` reads only associated, Admin-published project snapshots and manages their
  own sign-in methods. Designer and Admin mutations reject the client role.
- Missing authentication returns `401`; an authenticated unsupported role returns
  `403`.

Credentialed CORS accepts only explicitly configured origins; wildcard origins are
rejected while credentials are enabled.

## Implemented API

```http
GET  /health

GET  /api/auth/login
GET  /api/auth/callback
GET  /api/auth/me
POST /api/auth/logout

GET  /api/projects
POST /api/projects
GET  /api/projects/{project_id}

GET  /api/projects/{project_id}/floors
POST /api/projects/{project_id}/floors

GET  /api/projects/{project_id}/floors/{floor_id}/analysis-settings
PUT  /api/projects/{project_id}/floors/{floor_id}/analysis-settings/elevation
PUT  /api/projects/{project_id}/floors/{floor_id}/analysis-settings/pages/{page_id}/scale

GET  /api/projects/{project_id}/floor-plans?project_floor_id={optional_floor_id}
POST /api/projects/{project_id}/floor-plans

GET  /api/projects/{project_id}/floors/{project_floor_id}/layouts
POST /api/projects/{project_id}/floors/{project_floor_id}/layouts

POST /api/floor-plans/{floor_plan_id}/process
GET  /api/floor-plans/{floor_plan_id}/processing-jobs
GET  /api/processing-jobs/{job_id}
POST /api/processing-jobs/{job_id}/cancel
GET  /api/floor-plans/{floor_plan_id}/interpretation
POST /api/floor-plans/{floor_plan_id}/interpretation/reviews
POST /api/projects/{project_id}/floors/{project_floor_id}/floor-plans/{floor_plan_id}/interpretation/layout
GET  /api/floor-plans/{floor_plan_id}/detections?processing_job_id={job_id}
GET  /api/floor-plans/{floor_plan_id}/review-image?processing_job_id={job_id}
PUT  /api/floor-plans/{floor_plan_id}/detections/{detected_symbol_id}/review?processing_job_id={job_id}
GET  /api/symbol-legends
PUT  /api/floor-plans/{floor_plan_id}/detections/{detected_symbol_id}/classification?processing_job_id={job_id}
POST /api/floor-plans/{floor_plan_id}/manual-symbols?processing_job_id={job_id}
GET  /api/dataset-approver-assignment
GET  /api/admin/dataset-approver-assignments
POST /api/admin/dataset-approver-assignments
POST /api/admin/dataset-approver-assignments/{assignment_id}/deactivate
```

The API has 37 OpenAPI operations after the three scoped demo operations; K4, K5, L1,
PRE0, PRE3–PRE5 and PRE8 add no backend operation.

**Symbol legends.** `GET /api/symbol-legends` permits authenticated Designers and
Admins, returns active records ordered by model class ID then row ID, and returns `[]`
for an empty catalog. No official VED class values are committed or seeded. PRE7 adds
Admin-only all-status retrieval, creation and full revision/activation:

```text
GET  /api/admin/symbol-legends
POST /api/admin/symbol-legends
PUT  /api/admin/symbol-legends/{legend_id}
```

Every real change appends actor/time and an old/new snapshot to
`symbol_legend_history`; exact retries are no-ops. Deactivation updates only the
catalog record and never deletes detection, correction, manual-symbol or layout
history. P4 owns the future Admin management UI.

**Dataset approver (PRE10).** A separate application authority assignment, not an
OAuth role. `ADMIN` users manage history through `GET`/`POST
/api/admin/dataset-approver-assignments` and `POST
/api/admin/dataset-approver-assignments/{assignment_id}/deactivate`. Authenticated
Designers and Admins read the active assignee ID, authority scope and start time
through `GET /api/dataset-approver-assignment`; qualification category and the
bounded professional reference stay Admin-only. History is kept, only one assignment
may be active, and an Admin cannot assign themselves. PRE10 creates no dataset review
or approval decision.

**Floor-plan discovery (PRE1).** `GET /api/projects/{project_id}/floor-plans` returns
safe persisted metadata to the owning Designer or an Admin, ordered by floor sort
order, floor identity, then floor-plan identity. The optional positive
`project_floor_id` filter cannot escape the project. The response never exposes
`storage_path`, private hashes or filesystem details, and the call does no file
access or database write.

**Job history (PRE2).** `GET /api/floor-plans/{floor_plan_id}/processing-jobs` lets
the owning Designer or an Admin recover safe `floor_plan_analysis` job summaries,
newest first by server creation time and job identity, with sanitized failure details
and server timestamps. `limit` is 1–100 (default 50). It never claims, retries,
cancels, runs or mutates a job, and never touches the uploaded file.

**Workspace recovery (PRE3)** consumes both discovery operations after reload:
reconciles optimistic uploads by ID, resumes active polling, keeps completed review
links, and keeps Admins inspection-only. No backend operation, table or dependency.

## Symbol labelling

Admin → **Symbol labelling** builds the answer keys used to measure and train the
symbol detector (SD0 in
[`docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`](../docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md)).
Labels become truth only after the assigned VED AI Dataset Approver approves them
(AGENTS.md §12). They never train a model by themselves.

```http
GET  /api/admin/symbol-labelling/capabilities
GET  /api/admin/symbol-labelling/sets
POST /api/admin/symbol-labelling/sets
GET  /api/admin/symbol-labelling/sets/{set_id}
POST /api/admin/symbol-labelling/sets/{set_id}/pages        (multipart: file, page_kind, project_group)
GET  /api/admin/symbol-labelling/sets/{set_id}/export
GET  /api/admin/symbol-labelling/pages/{page_id}
GET  /api/admin/symbol-labelling/pages/{page_id}/image
GET  /api/admin/symbol-labelling/pages/{page_id}/suggestions   (training sets only)
POST /api/admin/symbol-labelling/pages/{page_id}/revisions
POST /api/admin/symbol-labelling/pages/{page_id}/approval
```

**Who can do what**

| Action | Allowed |
|---|---|
| Create sets, upload pages, save labels | `ADMIN` only |
| Approve | Only the active Dataset Approver (an Admin or Designer account) |
| Read sets and pages | Either of the above |

**Labels**

- A label item is a box in source-image pixels.
- `kind` is `symbol` or `ignore`. An `ignore` box marks a skip area, which is
  excluded from scoring.
- A symbol names exactly one approved `catalog_legend_id`, or carries
  `out_of_catalog_text`. It never creates a new class.
- Boxes must lie on the page. At most 5,000 items per page.
- Coordinates are in the upright page: a JPEG stored sideways with an EXIF
  orientation is measured as the browser shows it, which is also how the app's
  normalization feeds the detector.

**Revisions and approval**

- Revisions are append-only. A save must name the latest `base_revision_number`,
  otherwise it gets `409`.
- The approver may approve only the latest revision marked complete, and never one
  they authored.
- A later edit leaves the old approval on record but marks it outdated.
- The export contains approved, current pages only. Other pages are listed as
  pending.

**Pages and storage**

- Uploads must decode as JPEG or PNG and are limited by `MAX_UPLOAD_SIZE_MB` and
  100 megapixels.
- Pages are de-duplicated by SHA-256 within a set.
- Each page is stored verbatim under `PROCESSED_DIR/symbol-labelling/<set_id>/`.
- Images are served only after a hash and path check, with `Cache-Control:
  private, no-store`.
- Sealed test and validation sets never show model proposals.

**Detector suggestions (SD6 pre-labelling, training sets only)**

- `scripts/suggest_labelling_labels.py --set-id <id>` runs the pinned `power80`
  detector over a training set's floor plans. It writes one suggestions file per page
  to `PROCESSED_DIR/symbol-labelling/<set_id>/suggestions/<page_id>.json`, never to the
  database or Git. It refuses sealed-test and validation sets.
- Each suggestion names the catalog entry the detector class maps to
  (`"<name> [<legend entry>]"`) and the raw detector score, which is not a calibrated
  confidence. Least-certain suggestions come first; the script also prints a page
  queue ranked by uncertain (< 0.60) and rare-class suggestions.
- The endpoint returns `409 LABELLING_SUGGESTIONS_NOT_ALLOWED` for other sets, and
  `409 LABELLING_SUGGESTIONS_STALE` if the file no longer matches the page hash, size
  or catalog.
- A suggestion is never a label. It enters the page only when a labeller accepts it,
  and the page still needs approval. Accepted or covered suggestions (IoU ≥ 0.5 with a
  label) are hidden; undoing an accept shows the suggestion again.
- Workspace keys: `N` / `Shift+N` next / previous, `A` accept, `X` dismiss, `Shift+A`
  accept every shown suggestion scoring 0.90 or more, `S` show or hide.

**Tables:** `labelling_sets`, `labelling_pages`, `labelling_revisions`. They are added
by `python -m app.core.schema`, which never changes existing tables.

**Audit:** the activity log records `LABELLING_SET_CREATED`, `LABELLING_SET_REGISTERED`,
`LABELLING_PAGE_UPLOADED`, `SYMBOL_LABELS_SAVED` and `SYMBOL_LABELS_APPROVED`.

**Workspace**

- **Active label:** a sticky choice applied to every new box. The last nine labels sit
  on keys 1–9.
- **Continuous drawing:** on by default; `C` toggles it.
- **Editing:** undo/redo, duplicate, nudge, Tab selection.
- **View:** keyboard zoom and fit; `Space`+drag pans.
- **Saving:** `Ctrl+S` saves; `Ctrl+Enter` saves and marks complete.
- `?` lists every shortcut.

**Scripts**

- `scripts/register_labelling_set.py` registers the pages of an approved split
  record from the private data root. It is a dry run unless `--commit` is passed.
  `--split train --manifest <download manifest.json>` registers the training sets;
  untitled scans that match no set stay excluded.
- `scripts/suggest_labelling_labels.py` writes detector suggestions for a training set
  (see above).
- `scripts/prepare_sd3_dataset.py` turns approved training and validation exports into
  an inference-matched tile dataset with a hash manifest and a hold-out check;
  `scripts/train_sd3_detector.py` validates it and is a dry run unless `--train` is
  given (training needs the user's approval).
- `scripts/score_labelling_set.py` scores detector proposals against an export:
  - matching is one-to-one, by IoU ≥ 0.5 or a center within half the label's short
    side
  - output is per-class precision and recall with Wilson 95% intervals, count error,
    and a location-only score

## Component notes

Per-ticket notes on how each component was built (upload validation, processing jobs,
PDF conversion, preprocessing, wall and symbol detection, layout snapshots and the
detection APIs) moved to [`docs/history/backend-ticket-notes.md`](../docs/history/backend-ticket-notes.md).
The current backend description is [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).

## Error responses

Application errors use FastAPI `HTTPException`, giving this shape:

```json
{
  "detail": {
    "error": {
      "code": "PROJECT_NOT_FOUND",
      "message": "The requested project was not found.",
      "details": {}
    }
  }
}
```

Request-validation failures use FastAPI's standard validation detail array, so there
is not yet one globally uniform top-level error envelope.

## Run

After reviewing the configured development database, create missing prototype tables
once:

```powershell
.\.venv\Scripts\python.exe -m app.core.schema
```

The durable interpretation worker starts with the development API by default and is
disabled outside `APP_ENV=development`:

```powershell
$env:APP_ENV = 'development'
$env:AUTO_START_INTERPRETATION_WORKER = 'true'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

`start-dev.cmd` in the repository root starts the API this same way, together with
MySQL and the frontend.

After each Analyze request the worker processes the oldest queued
`floor_plan_analysis` job and its explicitly selected page outcomes. Set
`AUTO_START_INTERPRETATION_WORKER=false` when an external worker process should own
execution. The same worker command stays available for recovery or isolated runs:

```powershell
.\.venv\Scripts\python.exe -m app.workers.interpretation_worker
```

Without a configured local VLM gateway it uses the explicitly identified
`demo_cv_baseline` and never changes the original upload. The legacy
`app.workers.demo_worker` command is kept only as the rollback path.

`GET /health` returns:

```json
{
  "status": "ok",
  "service": "VED Electrical Services API"
}
```

Interactive OpenAPI docs are at `/docs` while the server runs.

## Verification

### Detector experiments

The one-off VLM crop and symbol-quality experiment scripts were removed on
12 December 2026 (see Git history). The detector tools that remain are
`scripts/prepare_symbol_detector_dev.py`, `scripts/train_symbol_detector_dev.py`,
`scripts/probe_symbol_detector_dev.py`, `scripts/probe_detector_envelope.py`,
`scripts/evaluate_reviewed_plan_detector.py`, `scripts/prepare_detector_review_queue.py`,
`scripts/register_labelling_set.py` and `scripts/score_labelling_set.py`. Their use is
planned in `docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`.

### Backend verification

Run from `backend/` with the configured MySQL service and seeded roles available:

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_layout_versions -v
.\.venv\Scripts\python.exe -m unittest tests.test_layouts_api -v
.\.venv\Scripts\python.exe -m unittest tests.test_detection_results_api -v
.\.venv\Scripts\python.exe -m unittest tests.test_detection_reviews_api -v
.\.venv\Scripts\python.exe -m unittest tests.test_detection_classifications_api -v
.\.venv\Scripts\python.exe -m unittest tests.test_symbol_persistence -v
.\.venv\Scripts\python.exe -m unittest tests.test_processing_jobs -v
.\.venv\Scripts\python.exe -m unittest tests.test_processing_jobs_api -v
.\.venv\Scripts\python.exe -m unittest tests.test_processing_job_status_api -v
.\.venv\Scripts\python.exe -m unittest tests.test_pdf_conversion -v
.\.venv\Scripts\python.exe -m unittest tests.test_image_normalization -v
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m compileall -q app tests
.\.venv\Scripts\python.exe -m pip check
```

Expected focused totals at PRE12:

| Ticket | Tests |
|---|---|
| J4 classification correction | 11 |
| J3A symbol legend | 9 |
| J1A | 10 |
| J1 | 15 |
| J3 | 9 |
| I4 | 15 |
| I3 | 13 |
| I2 | 25 |
| I1 | 21 |
| H3 | 21 |
| H2 | 30 |
| H1 | 32 |
| G3 | 37 |
| G2 | 38 |
| G1 | 38 |
| F3 | 11 |
| F2 (regression) | 15 |
| F1 (regression) | 17 |
| K1 | 39 |
| K2 | 17 plus 27 subtests |
| K3/PRE8 API | 17 |
| K2/PRE8 persistence | 18 |

Full `unittest` discovery has 627 tests through PRE12. Combined pytest discovery has
667 tests plus 504 passing subtests; the separate canonical-geometry pytest suite has
40 tests, so 667 is not a single `unittest` discovery count. The required
H2/H3/J1/J4/J5 K1 regression batch has 85 tests plus 63 subtests. The Starlette
TestClient/httpx deprecation warning alone does not mean a test failed.
