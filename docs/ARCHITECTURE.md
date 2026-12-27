# Implementation Architecture

How the app is built today. `AGENTS.md` owns the rules; this file describes what the
code does. Features by role are in [`FEATURES.md`](FEATURES.md), the module map and run
commands in [`REPOSITORY_REFERENCE.md`](REPOSITORY_REFERENCE.md), and per-ticket build
notes in [`history/backend-ticket-notes.md`](history/backend-ticket-notes.md). The older
checkpoint-by-checkpoint version of this file is in Git history.

## 1. Layers

```text
React + JavaScript/JSX (Vite)
        ↓ credentialed HTTP/JSON or multipart
FastAPI router        validation, auth dependency, status codes, response schema
        ↓
Service layer         business rules, transactions, pipeline orchestration
        ↓
Repository layer      SQLAlchemy queries
        ↓
SQLAlchemy 2.x → PyMySQL → MySQL / MariaDB
```

Upload validation, file storage, AI/CV, routing and pricing each live in their own
modules, never in a route function.

## 2. Frontend

- React 19 with JavaScript/JSX and Vite. Tests use Vitest, Testing Library and jsdom.
- Navigation is a small hash router (`src/routes/`). API calls are Fetch-based modules in
  `src/api/`; components never call `fetch` themselves.
- 2D uses Konva / React-Konva. 3D uses Three.js / React Three Fiber.
- The everyday pages come with the app. The plan editor, every 3D view and the pages of one role are
  downloaded when opened: `lib/lazyPart.js` with `components/PagePart.jsx` around it, which shows the
  loading wire and says when a download failed.
- Shared UI parts are in `components/ui`: shadcn/ui adapted to JSX, on Radix, CVA and
  clsx/tailwind-merge. Theme colors for light and dark are in `src/index.css`. Icons come
  from `components/ui/icon.jsx` (Material Symbols). `components/workspace.css` styles only the
  older pages: found devices, saved 2D layout, saved 3D view and saved estimates.

| Part | How it works |
|---|---|
| Review workspace (`features/detection-review`) | The Designer edits one draft in 2D and 3D. Removing a device stores a rejected tombstone, so undo, revision history and the original AI evidence survive. |
| Device names | `devicePresentation` resolves names from the approved legend or the immutable candidate. It never approves a class. Unknown symbols are not drawn as invented equipment. |
| Draft 3D | `draftRoomScene` maps draft X/Y to Three.js X/Z. `devicePlacement` gives ceiling/wall mounting and visual sizes. Neither changes the plan coordinates or sets an approved scale. |
| Saved 2D/3D | `LayoutEditorPage` and `Viewer3DPage` read the same current-layout endpoint. `canonicalScene.js` builds floors, rooms, verified walls and symbol markers from it. |
| Symbol labelling | `AdminSymbolLabelling.jsx` (the sets), `LabellingSetPage.jsx`, `LabellingSheet.jsx`, `LabellingCanvas.jsx` (source-image pixels) and `labellingGeometry.js` (pure box, history and shortcut rules). Saved labels are backend revisions, not Konva state. |

Konva pan/zoom and Three.js view state are presentation only. The frontend holds no
official prices, approvals or competing geometry.

## 3. Floor-plan pipeline

```text
Upload → immutable original + SHA-256 and page records
   ↓
Queued processing job → interpretation worker claims it (lease, heartbeat, cancel, retry)
   ↓
PDF page → PNG when needed → normalized RGB image (registered artifacts)
   ↓
Deterministic OpenCV geometry + trained YOLO symbol detector + PDF vector evidence + local OCR
   ↓
FloorPlanInterpretationCandidate, strictly validated, stored as one interpretation run
   ↓
Designer review (append-only draft: devices, walls, wiring, planning BOM)
   ├── submit → Admin approval → plan and captured BOM published to the Client
   └── save as layout → canonical snapshot → 2D / 3D viewers and A* routing
```

### Upload and originals

JPEG/JPG, PNG and PDF. The upload is read up to the configured maximum plus one byte,
then checked for extension, MIME type, signature, integrity, dimensions and pages.
Encrypted or empty PDFs, disguised content, corrupt files and decompression bombs are
rejected. Bytes are written unchanged under a generated name in
`<UPLOAD_DIR>/originals`; the database stores only the relative path. If saving the record
fails, the new file is removed. Originals are never overwritten or modified. Uploads are
held in memory, not streamed.

### Worker

`app/workers/interpretation_worker.py` runs in a background thread of the API when
`APP_ENV=development` and `AUTO_START_INTERPRETATION_WORKER=true`, or as its own process
(`python -m app.workers.interpretation_worker`). One worker claims a job under a row lock
and holds a five-minute lease that heartbeats renew. Expired leases are recovered, a stale
attempt cannot publish a result, and multi-page PDFs keep one outcome per selected page.
Job states are `queued`, `processing`, `completed`, `failed` and `cancelled`; users see a
safe error message, never internals.

### Analysis stages

`app/services/interpretation_processing_service.py` orchestrates them, and
`interpretation_page_reading.py` runs steps 2 to 4:

1. **Render and normalize.** PDF pages render at 150 DPI by default. Pillow applies
   orientation, RGB conversion and bounded resizing without upscaling. Each output is
   registered in `processing_artifacts` with its hash, size and dimensions, and is
   re-verified before it is served.
2. **Walls and rooms.** `baseline_cv` and `chromatic_walls` find walls and rooms in pixels;
   `pdf_wall_evidence` and `pdf_wall_recognition` add vector evidence when the PDF has it.
3. **Symbols.** `multiclass_symbol_detector` runs the trained YOLO model chosen by
   `DEVELOPMENT_SYMBOL_PROFILE` (`power80`; rollbacks `lamps80` and `original56`). Its
   checkpoint and dataset hashes are pinned, and the score threshold is 0.50.
4. **Wiring.** `automatic_wiring` and `pdf_observed_wiring` propose wiring that is visible in
   the drawing. With no visible wiring the result is empty.
5. **OCR.** Windows OCR or an installed Tesseract adds words and dimension evidence.
   Printed numbers never set the scale by themselves.
6. **Persist.** The candidate goes to `floor_plan_interpretation_runs` with its source page,
   provider, model and configuration provenance.

The OpenCV provider is named `demo_cv_baseline`. Ultralytics is AGPL-3.0 with a separate
Enterprise license, so commercial deployment needs a licensing review.

### Candidate, review and canonical geometry

- **Candidate.** A versioned, source-pixel contract
  ([`FLOOR_PLAN_INTERPRETATION_CANDIDATE_V1.md`](FLOOR_PLAN_INTERPRETATION_CANDIDATE_V1.md))
  with walls, rooms, symbols, panels, observed wiring, scale evidence, OCR, ambiguities
  and warnings. It is advisory and never canonical geometry by itself.
- **Review.** Append-only `floor_plan_interpretation_reviews`. The original class and
  confidence stay unchanged. Until the Designer saves, `review_working_copies` holds one private
  auto saved copy per Designer and analysis. It is editor state only, and saving the plan removes it.
- **Canonical geometry.** One strict document per floor in meters, described in
  [`geometry.md`](geometry.md). Conversion needs an explicitly reviewed scale; nothing is
  inferred from PDF DPI. Snapshots are append-only in `layout_versions`, one is current, and
  a save needs the expected version plus a UUIDv4, so stale saves get `409` and retries
  return the first result.
- **Extension.** Openings, panels, device mounting and route provenance are an additive
  extension (versions 2 to 7) beside the version-1 snapshot, stored as one JSON file per
  layout version in `canonical_extensions/` next to `PROCESSED_DIR`
  ([decision 0001](decisions/0001-canonical-geometry-compatibility.md)).
- **Observed and generated wiring** stay separate. `observed` was visible in the upload;
  `generated` came from the routing engine.

### Older detection path (kept, not run by the worker)

`ai/preprocessing`, `ai/symbol_detection` (configured with `YOLO_MODEL_PATH` and
`YOLO_CONFIDENCE_THRESHOLD`), `detected_symbols`, `walls`, and the detection-review and
manual-symbol endpoints belong to the first pipeline. They still read stored results from
older jobs. `python -m app.workers.baseline_worker` is the matching rollback command.

## 4. Routing, quantities and cost

- `app/routing` builds a bounded orthogonal graph, runs A* and measures typed segments
  (ceiling/service, wall rise, wall drop, riser). Blocked paths return an error, never a
  diagonal fallback. The routing service pins saved layout versions and rechecks them under
  floor locks. Results are append-only `generated_route_versions`. Panel position, heights
  and obstacles are Designer input. The screens route one floor at a time; multi-floor
  routing with risers is available through the API only.
- The BOM combines reviewed devices, measured wire and conduit, and catalog, project or
  client prices, all from the database. The backend calculation is authoritative and
  captured prices never change later.
- The Client's cost is the BOM captured when an Admin approves the Designer's proposal. The
  final bid adds extra charges, labor and markup, and the Client sees amounts only after its
  quotation version is published.

## 5. Authentication and sessions

- Two methods share one signed session: Admin-managed username/password (memory-hard
  hashes) and Google through OAuth 2.0/OIDC with validated state and nonce.
- An OIDC identity is matched by provider and subject only, never by email. An unknown
  Google identity gets no session; it becomes a pending sign-up request that only an Admin
  can activate as a `CLIENT` account or reject.
- A registration form is kept in `account_registrations` (password hash only) until its email
  is confirmed and an Admin reviews it in the same list. Activation always creates a `CLIENT`.
- The session cookie (`ved_session`) is signed, HttpOnly, `SameSite=Lax`, and secure
  outside development. It holds the local user id, sign-in time and account revision, plus
  short-lived OAuth or email-code state. Provider tokens are never stored.
- Every request reloads the user and role from MySQL. Removing access bumps the account
  revision, which ends all of that user's sessions.
- Credentialed CORS accepts only configured origins, never a wildcard.

## 6. Authorization

| Action | DESIGNER | ADMIN | CLIENT |
|---|---|---|---|
| See projects | Assigned projects | All projects | Own projects, published parts |
| Create, assign or delete a project | No | Yes | No; can send and correct a project request |
| Create floors, upload plans, start or cancel analysis | Assigned projects | No (read only) | Uploads files with their own request |
| Review and edit layouts, route wiring | Assigned projects | No (read only) | No |
| Approve proposals, publish plans and quotations, final bid | No | Yes | No |
| Approve or reject a published plan or quotation | Read only | Read only | Yes, once per version |
| Users, legends, materials, prices, defaults, placement rules | No | Yes | No |
| Draw symbol labels | Yes | Yes | No |
| Approve symbol labels (never your own) | Only the assigned Dataset Approver | Yes | No |

Missing authentication returns `401`, a wrong role `403`, and another user's project `404`
so its existence stays hidden. `projects.owner_id` is the responsible Designer (the Admin
until a client request is assigned). Roles and ownership always come from the database.

## 7. Database

The models in `backend/app/models/` are the full list: 68 tables on 27 December 2026.
`python -m app.core.schema` creates missing tables and prints the list. It never alters or
drops anything, and there are no migrations.

| Area | Tables |
|---|---|
| Accounts | `roles`, `users`, `account_access`, `local_credentials`, `linked_identities`, `account_emails`, `email_challenges`, `account_signup_requests`, `account_registrations`, `trusted_devices` (unused) |
| Projects and workflow | `projects`, `project_floors`, `project_assignments`, `project_workflow_events`, `site_visits`, `client_availability_slots`, `client_decisions`, `process_terms`, `project_messages`, `project_message_reads`, `application_defaults`, `admin_activity`, `contact_messages` |
| Plans and files | `floor_plans`, `floor_plan_sources`, `floor_plan_pages`, `floor_plan_lifecycle_events`, `processing_artifacts`, `floor_elevation_settings`, `page_scale_settings`, `plan_measurement_settings` |
| Processing and review | `processing_jobs`, `processing_job_attempts`, `processing_job_cancellations`, `processing_drawing_selections`, `interpretation_page_outcomes`, `floor_plan_interpretation_runs`, `floor_plan_interpretation_reviews`, `review_working_copies`, `interpretation_releases` (unused) |
| Older detection path | `walls`, `detected_symbols`, `detection_reviews`, `detection_class_corrections`, `manual_symbols` |
| Legends and labelling | `symbol_legends`, `symbol_legend_history`, `legend_artwork`, `dataset_approver_assignments`, `labelling_sets`, `labelling_pages`, `labelling_revisions`, `placement_rule_sets` |
| Layouts and routes | `layout_versions`, `layout_save_requests`, `generated_route_versions` |
| Prices and costs | `materials`, `material_prices`, `material_assemblies`, `project_price_versions`, `item_price_assignments`, `estimates`, `estimate_items`, `estimate_sources`, `draft_bom_publications`, `project_publications`, `project_quotations`, `project_bid_finalizations` |

History is append-only: reviews, corrections, layouts, routes, legend changes, workflow
events, quotations, bids, process and terms versions, project messages and Client decisions are added, never rewritten. `app.core.seed`
seeds `ADMIN` and `DESIGNER`; `scripts/provision_client_workflow.py` adds `CLIENT`.

## 8. API

192 operations on 27 December 2026. The live list is at `/docs` while the API runs.

| Prefix | Covers |
|---|---|
| `/api/auth` | Password and Google sign-in, registration, session, email codes, sign-in methods |
| `/api/projects` | Projects, floors, uploads, scale and height settings, layouts, routes, BOM, estimates, client pricing, workflow, site visits, Client availability, quotations, bids, Client decisions, project messages |
| `/api/floor-plans`, `/api/processing-jobs` | Processing jobs, interpretation runs and reviews, stored detections, review images |
| `/api/client` | Client portal, process and terms, project requests and files, published plans, BOMs and quotations |
| `/api/admin` | Accounts, sign-up requests, draft approvals, legends, labelling, materials, pairings, defaults, process and terms, placement rules, activity, workspace reset |
| `/api/contact`, `/api/notifications` | Messages with VED's office, notifications and unread project messages |
| `/api/conversations` | Project conversations and contact messages in one list |

Responses use Pydantic schemas and never expose storage paths, provider subjects or stack
traces. Most application errors have this shape:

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

Some handlers return a plain `detail` string, and request-validation errors use FastAPI's
standard array, so there is no single error envelope yet.

## 9. Ticket codes in code comments

| Code | Meaning |
|---|---|
| E, F, G, H | Upload and storage; processing jobs; PDF, normalization and preprocessing; wall detection and wall storage |
| I1–I4, J1–J5 | First YOLO pipeline; detection results, review image, review, legend, corrections, manual symbols |
| K1–K5 | Canonical geometry, snapshots, layout API, 2D viewer, 2D symbol editing |
| L1–L5, M1–M7 | 3D viewer; routing |
| PRE4–PRE11 | Source identity, artifacts, scale and height settings, legend admin, safe saves, job execution control, dataset approver, geometry compatibility |
| U2–U13 | Interpretation candidate, evidence, review and worker tickets |
| SD0–SD8 | Symbol-detection plan ([`SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`](SYMBOL_DETECTION_IMPROVEMENT_PLAN.md)) |
| T0.1–T6.3 | Panel revisions ([`PANEL_REVISIONS_PLAN.md`](PANEL_REVISIONS_PLAN.md)) |

## 10. Known limits

- Detection accuracy on complex scans is limited until VED's full-page labels are approved
  (SD0 and SD3).
- Layouts with extension data are read-only in the base 2D editor; edit them in the review
  workspace. The saved 3D viewer uses their device mounting, wiring connections, doors
  and windows, but does not draw panels.
- There is no command that creates the first Admin on an empty database.
- Vercel hosts the frontend only; there is no hosted FastAPI backend.
- Other open issues are in [`AUDIT.md`](AUDIT.md).
