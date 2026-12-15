# VED Electrical Services API

### Client–Admin–Designer workflow (2026-10-25)

- Admin creates Designer/Client accounts and project intake information, associates
  clients, assigns designers, and publishes explicit saved layout/estimate versions.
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

## Floor-plan validation and original storage

The upload API accepts JPEG/JPG, PNG and PDF multipart uploads with a positive
`project_floor_id`. Before storage it verifies:

- extension and declared MIME type;
- MIME/extension agreement and content signature;
- configurable maximum size;
- image integrity and dimensions, including decompression-bomb protection;
- PDF integrity, encryption status, and at least one accessible page.

The endpoint reads at most the configured size plus one byte into memory, so uploads
are validated and stored in memory rather than streamed to the final file.

Original bytes go under `<UPLOAD_DIR>/originals` with collision-safe generated names.
User path components are removed, existing originals are never overwritten, and
`floor_plans.storage_path` holds a relative POSIX reference such as
`originals/<generated-name>.png`, never an absolute path.

The E2 storage service owns the commit/rollback boundary. If record persistence
fails, it rolls back and removes the newly written file. Later processing writes
separate derived files and never modifies the stored original.

## Processing-job records

F1 adds `processing_jobs`, a persisted child of `floor_plans`, with columns `id`,
`floor_plan_id`, `type`, `status`, `progress`, `error_message`, `created_at` and
`updated_at`. The Python model exposes `type` as `job_type`.

Statuses are `queued`, `processing`, `completed`, `failed` and `cancelled`, enforced
by `ck_processing_jobs_status`; `ck_processing_jobs_progress` limits progress to
0–100. Defaults: status `queued`, progress `0`. `floor_plan_id` is an indexed required
foreign key to `floor_plans.id`.

F2 exposes:

```http
POST /api/floor-plans/{floor_plan_id}/process
```

- An owning Designer gets `202 Accepted` with `job_id` and status `queued`. The server
  sets the `floor_plan_analysis` job type.
- Admin and unsupported roles get `403`; inaccessible and nonexistent floor plans
  share a sanitized `404`.
- A `queued` or `processing` job gives `409`; `completed`, `failed` or `cancelled`
  jobs allow a new attempt.
- The service locks the authorized `floor_plans` row with `SELECT ... FOR UPDATE`
  before checking for an active job. The job row is the durable queue. Failure
  persistence stores only `Floor-plan processing could not be started.`

F3 exposes:

```http
GET /api/processing-jobs/{job_id}
```

Owning Designers read jobs under their projects; Admins read any job. Missing and
cross-owner jobs share a sanitized `404`; unauthenticated requests get `401` and
unsupported roles `403`. The response is limited to `job_id`, `type`, `status`,
`progress` and nullable `error_message`; failed jobs show a stable generic message,
never stored database errors. Polling uses relationship-free reads without row locks
and changes no job, floor-plan or original-file state.

F3 had no worker, external queue, automatic upload hook, cancellation endpoint or
AI/CV behavior. PRE9 adds engine-neutral `processing_job_attempts` and
`processing_job_cancellations` records:

- Internal services atomically claim queued jobs by worker identity, enforce bounded
  leases and three attempts, renew heartbeats only at named measurable stages,
  recover expired leases, and finish success/failure/cancellation deterministically.
- Legacy `processing` rows without an attempt need explicit recovery.
- The owning Designer can request queued-immediate or active-cooperative cancellation
  through `POST /api/processing-jobs/{job_id}/cancel`; the frontend exposes it and
  keeps polling cooperative cancellation.
- PRE9 itself provides no worker, scheduler, external queue, upload hook or AI/CV
  execution. The later bounded demo worker uses those leases and cancellation
  checkpoints from a separately started local process.

F4's frontend starts and polls jobs for uploads returned in the current page session;
it adds no backend operation and cannot advance job state. Job lifecycle changes
never modify the original upload or `floor_plans.processing_status`.

## PDF-to-image conversion

G1 adds `app.services.pdf_conversion`, a callable service independent of FastAPI and
HTTP. Each call renders exactly one PDF page to an RGB PNG. Pages are one-based,
default to `1`, and an internal call may select another. Default resolution is
150 DPI; validated internal callers and tests may request another.

Derived pages are written without overwriting beneath:

```text
<PROCESSED_DIR>/pdf-pages/floor-plan-<floor_plan_id>/job-<processing_job_id>/page-<page_number padded to four digits>.png
```

The service returns a portable forward-slash reference plus page metadata; PRE5
registers that reference and its content provenance in `processing_artifacts`. The
processed directory must stay outside `<UPLOAD_DIR>/originals`, and source resolution
accepts only a persisted relative PDF reference under that originals directory.
Original PDF bytes and floor-plan metadata stay unchanged.

Before conversion the higher-level callable commits the job as `processing`. Success
leaves the job `processing`, because G1 is one stage, not complete analysis. Failure
commits only `Floor-plan PDF conversion failed.` and marks the job `failed`; renderer
details, paths, stack traces and SQL are never persisted or exposed.

No worker invokes G1 automatically; F2 only creates jobs. G2 consumes G1 output or
uploaded raster input through a separate callable. OpenCV and legacy YOLO inference
are implemented separately but not orchestrated automatically.

## Image normalization

G2 adds `app.services.image_normalization`. Its low-level boundary uses only paths and
scalar values; its higher-level boundary validates an existing floor plan and
processing job. It accepts uploaded JPEG/PNG originals or a strictly validated G1
`ConvertedPdfPage`/portable reference. G2 loads G1 output but never invokes G1.

Normalization fully decodes JPEG/PNG data, treats decompression-bomb conditions as
safe failures, applies only declared EXIF orientation, composites transparent pixels
onto white, converts supported modes to RGB, and strips EXIF and unrelated metadata.
It never upscales; an oriented image whose longest edge exceeds 4096 pixels is
resized proportionally with Pillow LANCZOS.

Output is written exclusively, never overwriting, to:

```text
<PROCESSED_DIR>/normalized/floor-plan-<floor_plan_id>/job-<processing_job_id>/image.png
```

The returned `NormalizedImage` records encoded, orientation-corrected and final
dimensions, orientation/resizing flags and output size. PRE5 persists trusted
derived-image provenance in `processing_artifacts`, not a `processed_images` table.
Original uploads and G1 pages stay unchanged.

A queued job becomes `processing`; a processing job stays so. G2 keeps progress and
leaves the job `processing` after success. Failure stores only `Floor-plan image
normalization failed.` and never Pillow errors, paths, SQL or stack traces. No API or
worker invokes G2.

## OpenCV preprocessing

G3 adds `app.ai.preprocessing`, separate from FastAPI routes and G2. It uses
`opencv-python-headless==4.14.0.94` and `numpy==2.5.2`; no GUI, CUDA, Java or system
OpenCV is needed, and only the headless wheel is installed.

```text
Normalized RGB PNG
    -> grayscale
    -> median noise reduction
    -> optional Gaussian blur
    -> binary threshold
```

`PreprocessingParameters` is a frozen, validated contract. Defaults: median kernel 3;
Gaussian on with kernel 3 and sigma 0.0; Otsu thresholding; fixed-threshold fallback
127; no inversion; no debug output. Kernels are odd integers 3–31. Threshold mode is
`otsu` or `fixed` (0–255). Otsu records the threshold it selected; fixed mode records
the configured value. Inversion is opt-in.

The filesystem boundary accepts only a matching G2 `NormalizedImage` or the exact
portable reference:

```text
normalized/floor-plan-<id>/job-<id>/image.png
```

It validates IDs, PNG content, three-channel `uint8` data, dimensions, absolute-path
agreement and confinement beneath `PROCESSED_DIR`, and reads the G2 image without
modifying it. Debug output is off by default; when on, each single-channel stage is
created exclusively beneath:

```text
<PROCESSED_DIR>/preprocessed/floor-plan-<id>/job-<id>/
```

That directory holds `grayscale.png`, `denoised.png`, optional `blurred.png` and
`thresholded.png`. Existing artifacts are never overwritten, and a failed multi-file
write removes the new G3 files.

The optional job wrapper needs an already-`processing` `floor_plan_analysis` job.
Success keeps status and progress, since detection has not run. Failure stores only
`Floor-plan preprocessing failed.` and marks the job failed. No API, worker or
automatic F2/G2 invocation exists. G3 excludes morphology, edges, contours, Hough
transforms, wall detection, YOLO and geometry; H1 is separate.

## Wall-line detection prototype

H1 adds `app.ai.wall_detection`, an in-memory detector that consumes only G3's
`PreprocessedImage.thresholded` array:

```text
G3 binary image
    -> Canny edge detection
    -> probabilistic Hough transform
    -> endpoint canonicalization
    -> exact-duplicate removal
    -> deterministic sorting and IDs
```

`WallDetectionParameters` is frozen and strictly validated. Prototype defaults: Canny
thresholds 50 and 200, aperture 3; Hough rho 1.0 pixel, theta 1.0 degree, vote
threshold 50, minimum line length 50 pixels, maximum gap 10 pixels; at most 2000
candidates. These are evaluation defaults, not electrical or architectural
conclusions.

Candidates use raw image coordinates: unit `pixel`, origin `top_left`, x right, y
down. Each segment starts at its topmost endpoint, leftmost breaking a tie. Angles are
normalized to `[0, 180)`; public lengths and angles are rounded to six decimals;
coordinates are plain Python integers within image bounds.

Exact canonical duplicates are removed; nearby or collinear segments are not merged.
Candidates sort by start y, start x, end y, end x, then get one-based IDs. When unique
results exceed `maximum_candidates`, only the first sorted candidates are returned and
`truncated` is true. Empty, all-white, all-black and line-free input return an empty
tuple with `truncated` false.

H1 candidates are unverified image-space suggestions, not confirmed walls. The
detector reads and writes no files, draws no previews, changes no processing state,
and needs no FastAPI, SQLAlchemy, MySQL, API, schema, worker or UI. It does not infer
wall thickness, pair or merge lines, convert scale, create rooms or persist geometry.

## Wall-coordinate normalization

H2 adds the pure `app.geometry` layer. It validates a complete H1 result and converts
each raw pixel endpoint with an explicit caller-supplied scale:

```text
meters_per_pixel = 1 / pixels_per_meter
metric_coordinate = pixel_coordinate / pixels_per_meter
```

There is no default scale. `pixels_per_meter` must be an ordinary positive, finite
integer or float on every conversion. The `100` in examples is illustrative, not
measured data. PDF rendering DPI is not an architectural scale and is never used to
infer one. PRE6 provides reviewed page-scale and elevation inputs with exact
reference dimensions.

The planar coordinate model uses meters, the normalized image's top-left origin, x
increasing right and y increasing down, which keeps exact image-overlay alignment.

- Raw H1 endpoints, lengths, angles, candidate IDs, order and the source truncation
  flag stay attached unchanged.
- Metric endpoints are converted from pixels; metric length derives from them.
- Internal immutable objects keep full floating-point values; serialized metric
  coordinates and lengths round to nine decimals and normalize negative zero. Output
  is deterministic and JSON-serializable.

Illustrative serialized candidate at 100 pixels per meter:

```json
{
  "coordinate_system": {
    "unit": "meter",
    "origin": "image_top_left",
    "x_direction": "right",
    "y_direction": "down",
    "pixels_per_meter": 100.0,
    "image_width_pixels": 640,
    "image_height_pixels": 480,
    "width_meters": 6.4,
    "height_meters": 4.8
  },
  "source_truncated": false,
  "walls": [{
    "candidate_id": 1,
    "raw_pixels": {
      "start": {"x": 20, "y": 35},
      "end": {"x": 220, "y": 35},
      "length_pixels": 200.0,
      "angle_degrees": 0.0
    },
    "canonical": {
      "start": {"x": 0.2, "y": 0.35},
      "end": {"x": 2.2, "y": 0.35},
      "length_meters": 2.0,
      "angle_degrees": 0.0
    }
  }]
}
```

Konva and Three.js adapters must consume this same coordinate source. Conceptually,
canonical x maps to Three.js x, canonical y to Three.js z, and floor elevation to
Three.js y; H2 implements no renderer or adapter. H2 candidates stay unverified
machine suggestions. H2 adds no OpenCV execution, API, file I/O, table, persistence,
scale inference, wall merging/snapping/thickness, room geometry, worker or job-state
behavior. K1 supplies the complete canonical document schema (`../docs/geometry.md`);
K2 persists complete validated documents; K3 exposes the current document and new
snapshot creation through the protected layout API.

## Layout snapshot persistence

K2 adds `layout_versions`, the thirteenth prototype table. Each append-only row
references a project, project floor and source floor plan, and stores a complete
schema-v1 canonical JSON document, a positive per-floor sequential version, a
nullable current marker and a server timestamp.

- Saving locks the project-floor row, validates document identity, clears the prior
  `TRUE` marker to `NULL` and inserts the new current snapshot, in one transaction.
- Constraints enforce unique floor/version pairs and at most one current row per
  floor. Selecting an older version changes only current markers; snapshot JSON and
  timestamps stay unchanged.
- The repository/service boundary supports save, exact-version and current-version
  reconstruction, ordered metadata history and current-version selection. Stored
  documents are reconstructed through the K1 validator; database or document
  failures expose only sanitized service errors.
- K2 adds no HTTP operation and writes no floor-plan or derived file.

K3 adds `GET` and `POST` `/api/projects/{project_id}/floors/{project_floor_id}/layouts`.

- The owning Designer reads and creates snapshots; Admins read but cannot save.
- `POST` needs one complete strict K1 document in PRE8's
  expected-version/idempotency envelope, verifies its path and persisted-floor
  identity, and delegates append-only creation to K2.
- Missing, inaccessible or cross-context resources share `LAYOUT_NOT_FOUND`; invalid
  semantic geometry is `INVALID_LAYOUT_GEOMETRY`; storage failures use sanitized
  retrieval/save `503` errors.
- No history or current-version selection is exposed, and no original or derived
  floor-plan file is written.

K4 is a frontend-only, read-only Konva consumer of the current-layout `GET`. It never
calls layout `POST`, adds no route, changes no table and never modifies stored
geometry. The aligned blueprint shows only for one unambiguous wall/symbol
processing-job provenance value whose decoded image dimensions exactly match the
canonical coordinate system; otherwise the frontend keeps a neutral blueprint layer
and reports the limitation safely.

K5 keeps symbol movement in the complete K1 `geometry.symbols[*].position` meter
field, posts the whole document through K3 and adopts the returned K2 current
snapshot, so every successful save creates a new append-only version.

PRE8 requires the version the edit was based on plus a client-generated UUIDv4:

- The server locks the project floor, compares the authoritative current version, and
  returns a sanitized `409` for a stale save.
- `layout_save_requests` binds the floor, request UUID, expected version, canonical
  geometry hash, actor and created snapshot. Identical retries return the original
  snapshot without another K2 version; conflicting UUID reuse is `409`.
- First-layout creation explicitly uses a null expected version.
- The K5 client keeps the same UUID through uncertain reconciliation and retry.

## Wall-geometry persistence

H3 adds the `walls` table and a backend-only wall persistence service. Each row stores
exact `Decimal` values for the explicit pixels-per-meter scale, raw pixel endpoints
and length, canonical meter endpoints and length, and the normalized angle. Required
indexed foreign keys keep floor-plan and processing-job provenance. The floor
association is `Wall -> FloorPlan -> ProjectFloor`; `walls` does not duplicate a
project-floor identifier.

- Machine output is inserted only as `detected`; the model also accepts `verified`
  for later review.
- Replacement locks the floor plan, checks that its `floor_plan_analysis` job is
  still `processing`, rejects truncated or malformed H2 geometry, and protects any
  verified wall set.
- With no verified rows, it deletes the prior detected set and inserts the complete
  new set in one transaction. Repeating a result replaces it, a newer job replaces
  older detected rows, and valid empty geometry clears the detected set. Any database
  failure rolls back the whole replacement.
- Read-only retrieval returns immutable records ordered by candidate ID and row ID,
  keeping `Decimal` values, without running OpenCV or H2.
- Success leaves the job and floor-plan processing status unchanged, since later
  stages are incomplete. H3 adds no route, wall API, review UI,
  confirmation/editing service, worker connection, room/symbol persistence or
  complete K1 geometry.

## Planned local multimodal interpretation boundary

U1–U14 will replace the active YOLO-only path incrementally. A text-only LLM is not
enough: the selected open-weight local model must accept page images and return
grounded structured candidates. Intended boundary:

```text
Authorized processing job
  → normalized full page, legend crop, and overlapping source-pixel tiles
  → local OCR and deterministic geometry evidence
  → isolated local VLM gateway
  → strict FloorPlanInterpretationCandidate validation
  → immutable advisory result and Designer review
  → deterministic approved-candidate adapter
  → K1 validation and K2 snapshot
```

- Candidate output stays separate from canonical geometry and carries model, adapter,
  prompt, reference-pack, page, tile and source provenance.
- The model cannot write database entities or renderer state, and cannot convert
  pixels to meters without approved scale evidence.
- Visible drawing wiring is stored as `observed`; later A* output is `generated`. No
  visible wiring means an empty observed-route result.
- Users can upload scans without annotating them. Raw scans and pseudo-labels are not
  approved training truth; only fully reviewed, non-test examples may enter offline
  LoRA/QLoRA training, and production inference never updates weights.
- Private drawings, derivatives, references, prompts, labels and model artifacts stay
  local and Git-ignored.

The model/runtime cannot be fixed in advance because the target hardware was not
measured. PRE12 verifies application foundations; U1 records resources and privacy
requirements; U5 separates reviewed development validation from sealed final test
data; U6 runs the local bake-off on development validation only; later tickets add
serving, review, tuning, persistence, orchestration, shadow rollout and rollback.
Planned environment variables join the live configuration only in their owning
ticket.

The authorized-sequence handoff is the old U1–U14 Codex prompt (in Git history). U9 owns
the minimum durable candidate and review store needed for review; U11 extends it into
production retrieval and an atomic K1-v1 snapshot/additive-extension adapter. U13
reuses PRE9 execution controls. This documentation implies no U implementation.

## Current legacy YOLO model loading

I1 adds an isolated, lazy model loader under `app/ai/symbol_detection`. It reads only
`YOLO_MODEL_PATH`, resolves relative values from the repository root, requires a
readable local `.pt` file, and loads it through the official `YOLO(model_path)` API.
The example points to `models/yolo/electrical-symbols.pt`; no trained model is
committed.

Successful loads sit in a bounded, thread-safe process-local cache keyed by canonical
path. Class names come from `model.names`; no fixed electrical class set is assumed.
Missing, invalid or unloadable models give stable sanitized loader errors and never
crash FastAPI import. I1 runs no inference, filters no confidence, persists nothing,
updates no jobs, and connects to no worker or route. I2 uses the model only through
the isolated inference boundary below.

## Current legacy symbol inference

I2 accepts only a valid G3 `PreprocessedImage` and consumes its two-dimensional
binary `thresholded` array. YOLO gets a separate contiguous three-channel copy, never
a file path or shared writable G3 memory. Prediction uses `conf=0.0`, `max_det=300`,
`verbose=False`, `save=False` and `stream=False`. The zero confidence floor keeps all
finite confidences for I3 instead of applying `YOLO_CONFIDENCE_THRESHOLD` early.

Immutable output stays in processed-image pixels with a top-left origin: image
dimensions, dynamic class ID/name, original confidence, `x_min/y_min/x_max/y_max`
and a derived center. Empty detections succeed. Exactly 300 results set
`detection_limit_reached` so the cap is never silent. A successful job wrapper leaves
status, progress and error unchanged; model or inference failure stores only
`Floor-plan symbol inference failed.`

I2 creates no detection rows or artifacts and adds no API, worker, drawing,
confidence classification or automatic F2 orchestration. I3 owns classification.

## Current legacy symbol confidence classification

I3 applies the `YOLO_CONFIDENCE_THRESHOLD` setting (default exactly `0.50`) to a
validated I2 result without rerunning inference. Predictions at or above the
threshold become `detected`; lower ones become `needs_review` and are kept, not
discarded.

The immutable result keeps every original `SymbolPrediction` in model order, with
exact confidence, dynamic class metadata, bounding box and center. Image dimensions,
the maximum-detection value and the detection-cap flag are copied unchanged. The pure
boundary takes an explicit threshold; a configuration-aware boundary accepts
injected settings for tests.

I3 writes nothing to the database and makes no job transition, API call, worker
action or Designer confirmation. I4 owns persistence.

## Detected-symbol persistence

I4 adds the eighth prototype table, `detected_symbols`, with backend-only
repository/service boundaries. Each row snapshots the original dynamic model class,
unrounded Python confidence, I3 threshold/status, processed-pixel box and center,
image dimensions, tuple order, detection maximum/cap flag, floor plan and
processing-job provenance. There is no symbol-legend foreign key yet.

- Processing jobs are machine-result versions. Repeating an unreviewed job validates
  the complete result, locks its floor plan, deletes only that job's rows, inserts the
  complete replacement and commits once.
- A newer job keeps older job rows; a valid empty result clears only its own version.
- Retrieval needs both floor plan and job, returns immutable records ordered by
  one-based prediction index, and reruns no loading, inference or classification.
- Once a job version has a J3 review event, J4 class correction or J5 manual symbol,
  I4 rejects same-job replacement with a sanitized persistence error, so append-only
  review history can't be erased. Other job versions stay independently persistable.
- Success leaves floor-plan and job state unchanged. Failures roll back the whole
  replacement with stable sanitized errors. No API, worker or job completion.

J1 exposes the persisted results read-only; J1A provides the aligned blueprint the J2
frontend uses; J3 adds review decisions (all below).

## Approved symbol legend foundation

J3A adds `symbol_legends`, the tenth prototype table. Each row has a unique
nonnegative model/dataset `class_id`, a unique normalized name using the
case-sensitive `utf8mb4_bin` collation, an active flag and timestamps. The
active/class/ID index supports deterministic read-only retrieval. PRE7 adds the
Admin-only create/update/activate/deactivate API with append-only history; U4 adds the
dashboard management panel without weakening backend authorization. None of these
controls seeds production data, loads a model, runs inference or corrects
classification. An empty catalog is valid.

U4 also adds an offline reference-pack builder in the backend package; its
command-line wrapper was removed on 12 December 2026 (see Git history).

## Private gold-evaluation bootstrap

U5 provides an offline, private-root builder for immutable gold manifests. It
hash-checks source/page identity and five-layer annotations, rejects project split
leakage and membership removal, and verifies review decisions against PRE10
assignment history. Its development loader requires the manifest hash and omits
sealed-test records. Unsupported metric outputs are `not_applicable` with a reason;
missing evidence is `pending`, never zero. Real independently approved gold and
numeric thresholds remain pending.

```powershell
cd C:\Users\kupal\Documents\ai-floorplan-analysis
$privateRoot = 'D:\approved-private-location'
.\backend\.venv\Scripts\python.exe .\scripts\build_vlm_gold_manifest.py `
  --private-root $privateRoot `
  --definition (Join-Path $privateRoot 'gold-v1.json') `
  --manifest (Join-Path $privateRoot 'gold\ved\v0001\manifest.json')
```

## Detection classification corrections API

```http
PUT /api/floor-plans/{floor_plan_id}/detections/{detected_symbol_id}/classification?processing_job_id={job_id}
Content-Type: application/json

{"symbol_legend_id": 12}
```

J4 adds `detection_class_corrections`, the eleventh prototype table.

- Only the owning Designer may choose an active class from the approved legend
  catalog.
- Each real change appends a positive sequence with immutable old/new class ID and
  name snapshots plus their nullable legend references. Repeating the authoritative
  class is idempotent. Choosing the original AI class makes it authoritative again
  without deleting earlier correction events.
- The original class, confidence, geometry, machine status and timestamps in
  `detected_symbols` never change. J3 confirm/reject state is separate and survives
  corrections.
- J1 bulk-loads the latest correction independently of the latest review and returns
  `original_class`, `authoritative_class` and a nullable correction summary.
- Missing, mismatched and cross-owner detections get a non-disclosing `404`;
  unavailable/inactive legend choices get `409`; storage failures a sanitized `503`.

## Manual symbol placement API

J5 adds `manual_symbols`, the twelfth prototype table, and
`POST /api/floor-plans/{floor_plan_id}/manual-symbols?processing_job_id={job_id}`.

- Only the owning Designer may place an active approved legend. The strict body holds
  a client UUID, legend ID and source-pixel center; class, status, creator and image
  dimensions are server-authoritative.
- The exact existing J1A RGB PNG supplies trusted dimensions and is never generated
  or modified during placement.
- Identical UUID retries return the existing record with HTTP 200; new rows return
  201; conflicting reuse returns 409.
- J1 returns manual records in a separate `manual_symbols` array. Persisted class
  snapshots survive later legend changes.

A renderer-independent service hands confirmed detections (with J4's authoritative
class) plus all manual symbols to K1 in source pixels, excluding pending and deleted
detections. K1 converts those centers with the H2 scale while keeping authoritative
class and source provenance. K2/K3 persistence and the current-layout API are
implemented; actual 3D, routing and quantity work were not part of J5.

## Detection results API

```http
GET /api/floor-plans/{floor_plan_id}/detections?processing_job_id={job_id}
```

- The positive `processing_job_id` query is required. Symbols come only from that
  exact `floor_plan_analysis` job version; an empty version returns `"symbols": []`
  and `"manual_symbols": []` and never falls back to older rows.
- Walls are H3's current floor-plan wall set, not a query-selected version; each wall
  carries its own `processing_job_id` so differing provenance stays visible.
- Owning Designers read their projects; Admins read any project. Missing, mismatched,
  wrong-type and cross-owner floor-plan/job contexts share a sanitized `404`. Valid
  contexts with no results return HTTP 200 with empty arrays. Database failures return
  a sanitized `503`.
- The response has nested raw-pixel and canonical-meter wall geometry; original and
  authoritative symbol classes, confidence, I3 threshold/status, processed-pixel box
  and center, image dimensions, detection-cap metadata, timestamps; a nullable latest
  `review` (decision, sequence, review timestamp); and a nullable latest `correction`
  (old/new snapshots, correction time).
- The route exposes no storage/model paths, reruns no OpenCV or YOLO, classifies no
  confidence, writes no files and changes no floor-plan, job, wall or symbol state.

## Detection review decisions API

```http
PUT /api/floor-plans/{floor_plan_id}/detections/{detected_symbol_id}/review?processing_job_id={job_id}
Content-Type: application/json

{"decision":"confirmed"}
```

- Only the owning Designer may submit `confirmed` or `deleted`; Admins and other roles
  get `403`; missing, mismatched and cross-owner resources share a non-disclosing
  `404`.
- Repeating the current decision returns it without a new event; reversing it appends
  the next positive sequence.
- The detection is locked while sequence numbers are allocated, and the transaction
  commits atomically. Failures roll back and return a sanitized `503`.

`detection_reviews` is the ninth prototype table. Its events are immutable and
reference both the original detected symbol and the authenticated reviewer. Review
actions never overwrite `detected_symbols.status` or any original class, confidence,
threshold, geometry, timestamp, job, floor-plan or file state.

## Detection review image API

```http
GET /api/floor-plans/{floor_plan_id}/review-image?processing_job_id={job_id}
```

J1A serves only the existing G2 normalized RGB PNG under `PROCESSED_DIR`, for an
authorized exact floor-plan/job context. It validates containment, symlink safety,
PNG content, RGB mode, byte size and G2 dimensions. Responses use `image/png`,
`Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. It never
runs G1/G2/G3, generates a missing artifact, exposes a path, changes the original or
mutates database state.

`ultralytics-opencv-headless==8.4.131` is offered under AGPL-3.0, with a separate
Enterprise license. Complete a licensing review before commercial or production use.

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
