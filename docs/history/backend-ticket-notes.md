# Backend ticket notes (history)

> Moved from `backend/README.md` on 16 December 2026. These are per-ticket notes on how
> each backend component was built. The current backend description is
> `docs/ARCHITECTURE.md`. Statements here may be out of date (for example, the local VLM
> boundary was retired on 16 December 2026).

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
cd D:\ai-floorplan-analysis   # your clone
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

