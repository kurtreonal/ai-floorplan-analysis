# VED Electrical Services API

FastAPI backend for projects, floor-plan uploads, analysis, review, routing, pricing,
approvals and reports. How it is built is in
[`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md); what the app does is in
[`docs/FEATURES.md`](../docs/FEATURES.md); per-ticket build notes are in
[`docs/history/backend-ticket-notes.md`](../docs/history/backend-ticket-notes.md).

## Requirements

- Python 3.13.7
- A MySQL-compatible development server (XAMPP is the preferred Windows workflow)
- The dependencies pinned in `requirements.txt`

PDF rendering uses `pypdfium2`, which bundles PDFium, so Poppler, Ghostscript and Java are
not needed. Tests also need `pytest`, which is not in `requirements.txt`.

## Setup

From `backend/` in Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

The app reads the ignored repository-root `.env`; process environment variables take
precedence. Copy key names from `.env.example`, replace placeholders locally, and never
commit credentials.

## Database

FastAPI connects directly to the configured server through SQLAlchemy and PyMySQL, not
through phpMyAdmin. Apache and PHP are not needed.

1. Start MySQL.
2. Create the development database if needed.
3. Set `DATABASE_URL` in the root `.env` with the `mysql+pymysql` driver.
4. Check the connection from `backend/`:

   ```powershell
   .\.venv\Scripts\python.exe -c "from app.core.database import verify_database_connection; verify_database_connection(); print('Database connection verified.')"
   ```

The connection is lazy: importing the app and calling `/health` do not test the database.

**Schema.** This creates missing tables and prints the registered ones (62 on 22 December
2026). Run it after pulling a change that adds a table.

```powershell
.\.venv\Scripts\python.exe -m app.core.schema
```

It never alters or drops a table, does not run at startup and is not a migration system.
Never run it as an automatic repair against an unexpected database.

**Roles.** `.\.venv\Scripts\python.exe -m app.core.seed` ensures `ADMIN` and `DESIGNER`
exist; it seeds no users. `scripts/provision_client_workflow.py` adds `CLIENT`, using an
authorized database administrator connection.

**Source records.** For originals uploaded before source records existed:

```powershell
# Dry run: validate every stored original and report the missing count
.\.venv\Scripts\python.exe -m app.core.source_backfill

# Add only the verified missing records
.\.venv\Scripts\python.exe -m app.core.source_backfill --apply
```

It refuses unsafe paths, missing or invalid originals, size mismatches and conflicting
records. It never invents a hash or changes an original.

### If sign-in fails after a Windows restart

For `AUTH_USER_RESOLUTION_FAILED` (or database error 1044), check that MySQL is ready, then
check its permission tables (`CHECK TABLE mysql.db QUICK`) before changing OAuth settings or
accounts. Before any repair, stop MySQL gracefully and take a complete offline backup. Do not
replace the whole `mysql` directory with factory defaults, delete `ibdata1`, grant global
privileges, or run permission repairs from an HTTP request. `ved_app` may have
privileges only on `ved_electrical`, and `ved_test` only on `ved_electrical_verify`
([grants](../docs/MIGRATION_HANDOFF.md#33-restore-the-database)). The October 2026 recovery
notes are in Git history.

### Resetting accounts or projects (maintenance)

`backend\.venv\Scripts\python.exe scripts/reset_local_accounts.py`, run from the repository
root, prints a read-only plan. Add `--apply` only when the owner explicitly asks for that
reset (AGENTS.md §21), and stop the backend and its workers first.

- Every applied reset first saves a full MySQL dump under the Git-ignored `storage/reports/`.
  Keep it private; recovery means restoring that snapshot.
- **Default mode** clears cached profile fields, removes only unreferenced test accounts and
  test roles, and rotates the session key, so everyone signs in again. Roles, ownership,
  Google accounts and project content are kept.
- **`--projects-only`** removes the reviewed project tables in one transaction, in
  foreign-key order. Unknown dependencies stop it before anything is deleted. Accounts, catalogs, legends and training files are kept, and no files are
  deleted.

## Authentication and authorization

The model is described in [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) §5–§6 and the
rules in `AGENTS.md` §23. Notes for working on it:

- OAuth browser errors (`Accept: text/html`) return to the sign-in screen with a short
  reason, never a raw API body or provider query. JSON callers keep the error contract.
- OAuth query values are redacted from Uvicorn access logs; local launches should also use
  `--no-access-log`.
- `GET /api/auth/me` never returns provider tokens, codes, secrets or provider subjects.

## API

The live list is at `/docs` while the server runs. Behavior that the schema does not show:

- **Scale and heights** (`/api/projects/{id}/floors/{floor}/analysis-settings`): the assigned
  Designer writes, Admin reads. Send all three scale numbers together, or all three as null
  to record an unresolved measurement. Revisions are append-only, no default is inferred,
  and existing layouts are not rewritten. Bounds are in
  [`docs/geometry.md`](../docs/geometry.md).
- **Symbol legends:** each real change appends an old/new snapshot with actor and time;
  exact retries do nothing. Deactivating an entry never deletes detections, corrections,
  manual symbols or layouts that used it.
- **Dataset approver:** an application authority, not an OAuth role. Only one assignment is
  active at a time, history is kept, and an Admin cannot assign themselves. The professional
  reference stays Admin-only.
- **Job history:** `limit` is 1–100 (default 50). Reading it never runs, retries or cancels a
  job.
- **Layout saves:** send the expected version and a UUIDv4. A stale save gets `409`; an
  identical retry returns the first result.

## Symbol labelling

Settings → **Symbol labelling** (Designers: in the menu) builds the answer keys used to measure and train the
symbol detector (SD0 in
[`docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`](../docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md)).
Labels become truth only after an Admin or the assigned Dataset Approver approves them, and
nobody approves labels they drew (AGENTS.md §12). They never train a model by themselves.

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
| Create sets, upload pages | `ADMIN` only |
| Save labels | `ADMIN` and `DESIGNER` |
| Approve | `ADMIN` or the active Dataset Approver, never the author of the labels |
| Read sets and pages | `ADMIN` and `DESIGNER` |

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
- Only the latest revision marked complete can be approved.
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

- **Name:** a sticky choice applied to every new box. The last nine names sit
  on keys 1–9.
- **Keep drawing after a box:** on by default; `C` toggles it.
- **Editing:** undo/redo, duplicate, nudge, Tab selection.
- **View:** keyboard zoom and fit; `Space`+drag pans.
- **Saving:** `Ctrl+S` saves; `Ctrl+Enter` asks, then saves and sends the sheet for approval.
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

## Error responses

Most application errors have this shape:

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

Some handlers return a plain `detail` string, and validation failures use FastAPI's standard
array, so there is no single error envelope yet.

## Run

`start-dev.cmd` in the repository root starts MySQL, the API and the frontend behind a VED icon
beside the clock; the API's output is in `logs/dev/api.log`. To start only
the API, from `backend/`:

```powershell
$env:APP_ENV = 'development'
$env:AUTO_START_INTERPRETATION_WORKER = 'true'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The interpretation worker then runs inside the API; it is off outside
`APP_ENV=development`. To run it as its own process instead, set
`AUTO_START_INTERPRETATION_WORKER=false` and start:

```powershell
.\.venv\Scripts\python.exe -m app.workers.interpretation_worker
```

`app.workers.baseline_worker` is kept only as the rollback path. `GET /health` returns
`{"status": "ok", "service": "VED Electrical Services API"}`.

## Verification

From the repository root:

```powershell
backend\.venv\Scripts\python.exe -m compileall -q backend/app backend/tests scripts
backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py
```

Always use the isolated runner. It refuses to start unless `TEST_DATABASE_URL` points to the
restricted, empty `ved_electrical_verify` schema. Never run the tests against
`ved_electrical`. The current baseline is in `CLAUDE.md`. The Starlette TestClient/httpx
deprecation warning does not mean a test failed.

**Detector tools:** `scripts/prepare_symbol_detector_dev.py`,
`scripts/train_symbol_detector_dev.py`, `scripts/probe_symbol_detector_dev.py`,
`scripts/probe_detector_envelope.py`, `scripts/evaluate_reviewed_plan_detector.py`,
`scripts/prepare_detector_review_queue.py`, and the labelling scripts above. Their use is
planned in [`docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`](../docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md).
