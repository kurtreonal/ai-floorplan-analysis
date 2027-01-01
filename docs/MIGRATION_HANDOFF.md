# Device Migration Handoff

How to move development to another Windows PC, for people and AI agents. Written on
29 November 2026 for the last move, which is complete; the current status is in §6.

1. what is in Git and what is not (§1–§2);
2. how to set up the new machine and check that it works (§3–§4);
3. where development stands and where to continue (§6).

---

## 1. Repository snapshot

| Item | Value |
|---|---|
| Remote | `https://github.com/kurtreonal/ai-floorplan-analysis.git` |
| Active branch | `codex/vlm-localization-experiment`. Check out this branch, **not** `main`. |
| `main` | Pull requests merge here; the active branch is then brought level with it. |

```powershell
git clone https://github.com/kurtreonal/ai-floorplan-analysis.git
cd ai-floorplan-analysis
git checkout codex/vlm-localization-experiment
```

---

## 2. What Git does NOT carry (copy these by hand)

Paths, sizes and hashes below are from the 29 November 2026 move. For another move, make a
new database dump and archive first; do not reuse the old ones.

`<private-root>` below stands for the folder that holds the private data. The five
`*_DIR` keys in `.env` show where it is. Put your own folder in its place in the
commands.

A Git push does not move the database, secrets, uploaded drawings or trained
weights. They are Git-ignored on purpose: they are private or too large. The
table lists everything the running app needs.

| Old-PC path | Needed for | Required? |
|---|---|---|
| `<private-root>/` (whole folder) | Uploaded originals and derived artifacts (`app-storage/`), private AI workspace (`ai-workspace/`), installers (`installers/`), the earlier migration report | **Yes.** `.env` points `UPLOAD_DIR`, `PROCESSED_DIR`, `DETECTION_DIR`, `PREVIEW_DIR` and `REPORT_DIR` to `<private-root>/app-storage/*`. |
| `<private-root>/migration-20261129/ved_electrical-20261129.sql` | Full MySQL/MariaDB dump of `ved_electrical` (51 tables) | **Yes.** It holds all accounts, projects, layouts, catalogs and prices. |
| `<repo>/.env` | Backend secrets: DB URL, Google OAuth client, session secret, SMTP, test DB URL | **Yes.** Copy it privately; never commit it. |
| `<repo>/frontend/.env.local` | `VITE_AUTH_ENABLED=true`, `VITE_API_BASE_URL=http://localhost:8000` | **Yes**, for sign-in. Recreate it from `frontend/.env.example` if it is lost. |
| `<repo>/storage/training/` | Trained symbol-detector weights for the active `power80` profile (`power-quality-20261007-tail-contrast-v12/weights/last.pt`), the `lamps80`/`original56` rollback weights, legend glyph crops, PEC artwork and reviewed-draft captures | **Yes.** Without it, symbol detection and legend artwork fail. |
| `<repo>/models/vlm/` | SmolVLM-256M base model, experimental adapters, pull-station template, training env | Only for the pull-station probe and old experiments. |
| `<repo>/storage/admin-reset/` | Backups made before the workspace reset | Keep them for recovery. The app doesn't need them. |
| `<repo>/storage/previews/`, `storage/reports/`, `storage/logs/`, `outputs/` | Older derived previews, verification screenshots and exports | Optional. |
| `<repo>/docs/blueprints/`, `docs/electrical-symbols/` (if present) | Private licensed references and source plans | Only for training and reference work. |
| Thesis build caches (`docs/presentations/**/.build/`, `docs/**/*.zip`, `docs/manuscript/**/rendered-chapter-*`) | Intermediate deck and manuscript renders | Optional. They can be rebuilt; the final deliverables are committed. |

Run this on the old PC to check that the dump is intact. The hash at the time of
the dump was
`89a6735b71383d5a349493963463e97cb2346757596b80c1d81d4603c94bdd0f`
(20,986,438 bytes).

```powershell
Get-FileHash <private-root>\migration-20261129\ved_electrical-20261129.sql -Algorithm SHA256
```

### Encrypted transfer archive (created 29 November 2026)

`scripts/create_private_transfer.py` packs all the private items above into one
streaming **AES-256-GCM** archive:

- `<private-root>/`, which includes the DB dump
- `.env` and `frontend/.env.local`
- the whole repo `storage/` folder, except `test-temp`
- `models/vlm/` and `outputs/`

The archive stores a SHA-256 checksum for every file. It uses a random 256-bit
**key file instead of a password**.

| Item | File on the old PC |
|---|---|
| Archive | `<archive-folder>/VED-private-transfer-20261129.tar.vedx` |
| Summary (sizes, archive SHA-256) | `<archive-folder>/TRANSFER_VERIFICATION.json` |
| Key (secret) | `<key-folder>/VED-private-transfer-20261129.key` |

Measured result: 220,599 files and 19,975,506,296 plaintext bytes. That is
1.86 GB from `VED-private`, 16.18 GB from `storage`, 1.89 GB from
`models/vlm` and 48 MB from `outputs`. The archive is 20,296,273,167 bytes.
Archive SHA-256:
`eb3c6b008b6e4d2a20f2d5d0bb3d052816481d97b21832b1da808e4ae11ac1be`. Writing
it took 18 minutes. `docs/blueprints` and `docs/electrical-symbols` didn't
exist on the old PC. The transfer folder also contains copies of the restore
scripts and this guide, so it works before the repo is cloned.

**Move the archive and the key by different routes.** For example, put the
archive on an external drive and the key on a separate USB stick, or type it
over by hand. Anyone with both files can read every private file. Don't put
either one in a folder that syncs to the cloud.

On the new PC, after cloning and creating `backend/.venv` (§3.4):

```powershell
backend\.venv\Scripts\python.exe scripts\restore_private_transfer.py <archive> <keyfile> --verify-only
```

```powershell
backend\.venv\Scripts\python.exe scripts\restore_private_transfer.py <archive> <keyfile> --private-root <private-root> --repo-root .
```

The first command decrypts in memory and checks every hash without writing
anything. The second restores the files. It never overwrites an existing
file; it stops at the first conflict. Any tampering, truncation or wrong key
makes it fail. After restoring, continue with §3.3 (database import). Delete
nothing on the old PC until the new PC passes §4.

---

## 3. New-PC setup (Windows 11)

### 3.1 Toolchain (versions that are known to work)

| Tool | Version | Source |
|---|---|---|
| Git | any recent | git-scm.com |
| Python | **3.13.7** (64-bit, per-user) | `<private-root>/installers/python-3.13.7-amd64.exe` |
| Node.js / npm | **22.19.0** / 10.9.3 | `<private-root>/installers/node-v22.19.0-win-x64.zip`, extracted to `%LOCALAPPDATA%\Programs\node-v22.19.0-win-x64` and added to PATH |
| MySQL | XAMPP's MariaDB 10.4.32 or 10.11.16, on `127.0.0.1:3306` | apachefriends.org. You only need the MySQL module; Apache/PHP are optional. |

In PowerShell, call `npm.cmd`, not `npm`, because the `npm.ps1` shim can be
blocked by the execution policy.

### 3.2 Restore private files

Run `scripts/restore_private_transfer.py` as shown in §2. It puts the
private data in `<private-root>`; with the same folder as on the old PC the
`.env` paths stay valid. It also puts `.env`, `frontend/.env.local`, `storage/`, `models/vlm/` and
`outputs/` back into the clone. If you choose a different private root,
update the five `*_DIR` keys in `.env`.

The script needs `backend/.venv`, which includes `cryptography`, so create
the venv (§3.4) first.

### 3.3 Restore the database

Start MySQL in the XAMPP Control Panel, then run the following. Replace
`<app-password>` with the password in `.env` `DATABASE_URL`. A fresh XAMPP has
an empty root password; set one if the machine is shared.

```powershell
& C:\xampp\mysql\bin\mysql.exe -u root -e "CREATE DATABASE ved_electrical CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

```powershell
& C:\xampp\mysql\bin\mysql.exe -u root -e "CREATE USER 'ved_app'@'127.0.0.1' IDENTIFIED BY '<app-password>'; GRANT ALL PRIVILEGES ON ved_electrical.* TO 'ved_app'@'127.0.0.1'; FLUSH PRIVILEGES;"
```

```powershell
cmd /c "C:\xampp\mysql\bin\mysql.exe -u root --default-character-set=utf8mb4 ved_electrical < <private-root>\migration-20261129\ved_electrical-20261129.sql"
```

The dump has no `CREATE DATABASE`/`USE` statement, so it only goes into the
empty database you just created.

**Optional isolated test database.** `scripts/run_isolated_backend_tests.py`
refuses to run unless `TEST_DATABASE_URL` in `.env` points to
`ved_test@127.0.0.1/ved_electrical_verify`. That database must be empty except
for the `ADMIN` and `DESIGNER` roles, and the user may only have privileges on
that schema:

```powershell
& C:\xampp\mysql\bin\mysql.exe -u root -e "CREATE DATABASE ved_electrical_verify CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER 'ved_test'@'127.0.0.1' IDENTIFIED BY '<test-password>'; GRANT ALL PRIVILEGES ON ved_electrical_verify.* TO 'ved_test'@'127.0.0.1'; FLUSH PRIVILEGES;"
```

Then create its tables and roles. Point `DATABASE_URL` at the test database for
this one command only:

```powershell
cd backend
$env:APP_ENV='development'; $env:DATABASE_URL='mysql+pymysql://ved_test:<test-password>@127.0.0.1:3306/ved_electrical_verify'
.\.venv\Scripts\python.exe -m app.core.schema; .\.venv\Scripts\python.exe -m app.core.seed
Remove-Item Env:DATABASE_URL
```

### 3.4 Backend

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install pytest python-dotenv
.\.venv\Scripts\python.exe -m pip check
```

**Optional GPU inference.** `requirements.txt` installs the CPU build of PyTorch
(through Ultralytics). On an NVIDIA PC whose driver supports CUDA 13.2 or newer,
swap in the matching CUDA build of the same versions, about 3 GB:

```powershell
.\.venv\Scripts\python.exe -m pip install --index-url https://download.pytorch.org/whl/cu132 "torch==2.15.0+cu132" "torchvision==0.29.2+cu132"
```

Then set `DEVELOPMENT_SYMBOL_DEVICE=cuda:0` in `.env` to run symbol detection
on the GPU.
- **Checked on 11 December 2026 (RTX 2060):** the GPU gave identical proposals to
  the CPU and was about 4× faster.
- **Roll back:** reinstall the CPU build from
  `https://download.pytorch.org/whl/cpu`, or leave the setting at `cpu`.

The schema top-up only adds missing tables and never changes existing ones. The
provisioning scripts are additive and idempotent:

```powershell
.\.venv\Scripts\python.exe -m app.core.schema
cd ..
backend\.venv\Scripts\python.exe scripts\provision_client_workflow.py
backend\.venv\Scripts\python.exe scripts\provision_contact_inbox.py
backend\.venv\Scripts\python.exe scripts\extend_contact_inbox.py
```

`requirements-vlm-training.txt` belongs in a **separate** Python 3.11
environment, used only for offline VLM experiments. Never install it into the
API venv.

### 3.5 Frontend

```powershell
cd frontend
npm.cmd ci
```

### 3.6 Git hooks (once per clone)

```powershell
powershell -File scripts/install_git_hooks.ps1
```

The pre-commit hook blocks `.env*` files and runs `scripts/validate_env.py`.

### 3.7 Run

From the repository root, one command starts MySQL (if it isn't running), the API
and the frontend in the background, waits for both, and opens the app:

```powershell
.\start-dev.cmd
```

Options: `-NoBrowser`, `-SkipMySql`, `-XamppDir <path>`; `-Restart`, `-Stop` and `-Quit` act on
a running stack.
- There are no windows. A VED icon beside the clock (maybe behind the `^` arrow) shows the state
  with a colored dot: none is running, yellow is busy, gray is stopped, red is a problem.
- Its menu opens, restarts, stops and quits VED, shows the logs and adds a desktop shortcut. The
  logs are `logs/dev/api.log` and `website.log`; `*.previous.log` is the run before.
- Restart leaves MySQL running. Stop and Quit also close MySQL, but only if this icon started it.
- A server of this folder that already runs is taken over. If another program uses the port, the
  icon says so and leaves that program alone.
- The code is `scripts/dev-tray.ps1`; `start-dev.ps1` only checks the setup and starts it hidden.
- If XAMPP is not in `C:\xampp`, pass `-XamppDir`.
- If Node.js isn't on `PATH`, the script uses the newest portable
  `%LOCALAPPDATA%\Programs\node-v*-win-x64`.

To run them by hand instead, use two terminals. MySQL must be running first.

```powershell
cd backend
$env:APP_ENV='development'; $env:AUTO_START_INTERPRETATION_WORKER='true'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
cd frontend
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://localhost:5173/`. The API docs are at `http://localhost:8000/docs`
and the health check is at `http://localhost:8000/health`.

The Google OAuth client is registered for
`http://localhost:8000/api/auth/callback`. The same URL works on the new PC with
no provider change, as long as the ports stay the same.

---

## 4. Verification checklist on the new PC

| Check | Command or action | Expected result |
|---|---|---|
| Env template | `backend\.venv\Scripts\python.exe scripts\validate_env.py` | `Environment template validation passed.` |
| Python deps | `.\.venv\Scripts\python.exe -m pip check` | No broken requirements. |
| Compile | `backend\.venv\Scripts\python.exe -m compileall -q backend/app backend/tests scripts` | Exit 0. |
| Backend tests (isolated DB) | `backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py` | Pass; the baseline is in `CLAUDE.md`. |
| Frontend lint / tests / build | `npm.cmd run lint`, `npm.cmd test`, `npm.cmd run build` in `frontend/` | Exit 0. The build prints large-chunk warnings; those are known. |
| DB restore | Compare row counts on old and new PC for `users`, `projects`, `floor_plans`, `layout_versions`, `materials`, `estimates` | Identical. |
| Originals | Open an existing project, then its floor plan review image | The image loads (this proves `app-storage` was mapped). |
| Detection | Upload a small test plan and click Analyze | The job completes. A failure here usually means `storage/training/` is missing. |
| Sign-in | Username/password, then Google | Both reach the home page of the right role. |
| Device encryption | Elevated: `manage-bde -status C:` | Protection On. The September migration flagged this as FAIL; check it again. |

---

## 5. Last migration

The move from the old PC finished in December 2026: the archive and database were restored
and the app has run on the new PC since then. The old PC's test results from 29 November
are in Git history. Compare a new machine with the current baseline in `CLAUDE.md`. The
current PC keeps the private data root on another drive than §2 lists; the `*_DIR` keys in
`.env` always say where it is.

---

## 6. Where development stands (as of 1 January 2027)

The Client–Admin–Designer planning app works end to end on the local machine:
login, projects, upload, AI proposals, Designer review, synchronized 2D/3D
workspace, routing/wiring, BOM pricing and PDF export. These are **planning and
estimation outputs**, not professionally approved electrical designs.

Since the November handoff, the panel-revision tickets added the Admin workflow
around that core: workflow stages, Google sign-up requests, a Designer request,
floor-plan upload rules with an extra-charges notice, request validation and return,
site visits with an optional publication gate, versioned quotations, a final bid
with labor and markup (T3.4), Client decisions (T4.1–T4.2), the Client's agreement to the
process and terms (T2.2), project messages (T5.1) and the Client's free times for site
visits (T5.2, 23 December 2026) and the Admin's placement rules (T6.1, 27 December 2026). The schema has 68 tables; run `python -m app.core.schema` after pulling a change that adds one. Test baselines
are in `CLAUDE.md` (backend 2291, frontend 1756, both 0 failed).

The redesign of every screen started on 24 December 2026. Its tickets and status are in
`docs/UI_REDESIGN_PLAN.md`. All of them are done (25 December 2026).

PR #64 (merged 27 December 2026) added homerun routes to the panel, new 3D controls with a day
and night look, doors and windows on the plan, in 3D and as scan suggestions
(`docs/DOORS_AND_WINDOWS_PLAN.md`), and auto save in the plan editor (new table
`review_working_copies`). Drawings scanned before it need a new analysis to get door and window
suggestions.

PR #80 (1 January 2027) added furniture to the plan editor: 33 pieces, each with a 3D model and a
plan symbol of the same size (`docs/FEATURES.md`). It needs no new table. Editor tabs that were open
during the update must be reloaded, because an old tab drops the furniture when it saves.

A furniture detector was trained on made-up plans and measured on real ones (1 January 2027). It is not
part of the app. `docs/FURNITURE_DETECTION.md` has the method, the results, the limits and the next step.

What the app does is described by area in `docs/FEATURES.md`. Open bugs, issues
and the cleanup checklist are in `docs/AUDIT.md`. Thesis deliverables (DFD, ERD,
Gantt, sprint boards, manuscript, presentation) are under `docs/dfd/`, `docs/erd/`,
`docs/gantt/`, `docs/planning/`, `docs/manuscript/` and `docs/presentations/`.
Older checkpoint notes and logs were removed on 12 December 2026 and remain in
Git history.

### Open items and known gaps

- **Symbol detection on complex scans (10–11 December 2026):** the plan, the SD0
  baseline and the approved project-separated test split are in
  `docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`.
  - Settings → **Symbol labelling** (see `backend/README.md`, "Symbol labelling") is where
    VED labels the 8 SD0 test pages. They are registered as set "SD0 test v2".
  - The 25 training pages are registered as set "SD3 training v1" (15 December 2026)
    with detector suggestions to accept or dismiss (`scripts/suggest_labelling_labels.py`).
    SD3 retraining needs them fully labelled and approved first; then
    `scripts/prepare_sd3_dataset.py` builds the dataset and
    `scripts/train_sd3_detector.py --train` (only with the user's approval) trains.
  - Since 16 December 2026, Designers and Admins draw labels, and an Admin or the
    assigned Dataset Approver approves them; nobody approves labels they drew.
  - `start-dev.cmd` (§3.7) starts the whole stack with one command.

- **Panel revisions:** the thesis panel's 27 system items are planned as tickets in
  `docs/PANEL_REVISIONS_PLAN.md`. All 11 open questions were answered on 16 December
  2026. Phases 0 to 5 (T0.1–T0.4, T1.1–T1.4, T2.1–T2.4, T3.1–T3.4, T4.1–T4.2, T5.1–T5.2) and
  T6.1–T6.3 are done. T6.4 (room templates) is planned. 37 placement rules are saved as
  "Reference" since 31 December 2026, and VED still has to confirm them.

- **Local VLM migration:** retired on 16 December 2026, with its gateway, training and
  evaluation code (in Git history). The branch name is historical. The production
  detector is the trained YOLO-family multiclass detector
  (`DEVELOPMENT_SYMBOL_PROFILE=power80`). Don't download models or train without
  explicit authorization.
- **Fresh-database bootstrap:** there is no command that creates the first
  Admin on an empty database. `app.core.seed` seeds roles only. Restoring the
  dump (§3.3) is the supported path.
- **Production hosting:** Vercel serves the frontend only. There is no hosted
  FastAPI backend.
- **Large frontend chunks:** pages are downloaded when someone opens them (27 December 2026,
  `docs/AUDIT.md` §5). The Vite build still warns about Three.js and React-PDF, which cannot
  be split usefully.
- **Brand reference prices:** prices in `docs/catalog/device-brand-quotes-*.json`
  are dated public reference quotes, not negotiated VED prices. Admin must
  confirm them.
