# Device Migration Handoff — 29 November 2026

This is the handoff for moving development to another Windows PC. It is written
for people and AI agents (Claude Code, Codex). It explains:

1. what is in Git and what is not;
2. how to copy the private local data;
3. how to set up the new machine and check that it works;
4. where development stands and where to continue.

The previous migration (7 September 2026) followed the same pattern. Its private
report is `C:/VED-private/DEVICE_MIGRATION_REPORT.md` on the old PC.

---

## 1. Repository snapshot

| Item | Value |
|---|---|
| Remote | `https://github.com/kurtreonal/ai-floorplan-analysis.git` |
| Active branch | `codex/vlm-localization-experiment`. Check out this branch, **not** `main`. |
| `main` | Behind the active branch; merge `8a2fe2c` reconciled them on 30 October. |
| Last commit before this handoff | `8a2fe2c merge: reconcile main with workspace integration` |
| Handoff commit | The commit that adds this file. It also publishes all uncommitted work from 30 October to 5 November (see §6). |

```powershell
git clone https://github.com/kurtreonal/ai-floorplan-analysis.git
cd ai-floorplan-analysis
git checkout codex/vlm-localization-experiment
```

---

## 2. What Git does NOT carry (copy these by hand)

A Git push does not move the database, secrets, uploaded drawings or trained
weights. They are Git-ignored on purpose: they are private or too large. The
table lists everything the running app needs.

| Old-PC path | Needed for | Required? |
|---|---|---|
| `C:/VED-private/` (whole folder) | Uploaded originals and derived artifacts (`app-storage/`), private AI workspace (`ai-workspace/`), installers (`installers/`), the earlier migration report | **Yes.** `.env` points `UPLOAD_DIR`, `PROCESSED_DIR`, `DETECTION_DIR`, `PREVIEW_DIR` and `REPORT_DIR` to `C:/VED-private/app-storage/*`. |
| `C:/VED-private/migration-20261129/ved_electrical-20261129.sql` | Full MySQL/MariaDB dump of `ved_electrical` (51 tables) | **Yes.** It holds all accounts, projects, layouts, catalogs and prices. |
| `<repo>/.env` | Backend secrets: DB URL, Google OAuth client, session secret, SMTP, test DB URL | **Yes.** Copy it privately; never commit it. |
| `<repo>/frontend/.env.local` | `VITE_AUTH_ENABLED=true`, `VITE_API_BASE_URL=http://localhost:8000` | **Yes**, for sign-in. Recreate it from `frontend/.env.example` if it is lost. |
| `<repo>/storage/training/` | Trained symbol-detector weights for the active `power80` profile (`power-quality-20261007-tail-contrast-v12/weights/last.pt`), the `lamps80`/`original56` rollback weights, legend glyph crops, PEC artwork and reviewed-draft captures | **Yes.** Without it, symbol detection and legend artwork fail. |
| `<repo>/models/vlm/` | SmolVLM-256M base model, experimental adapters, pull-station template, training env | Only for VLM experiments and the pull-station probe. |
| `<repo>/storage/admin-reset/` | Backups made before the workspace reset | Keep them for recovery. The app doesn't need them. |
| `<repo>/storage/previews/`, `storage/reports/`, `storage/logs/`, `outputs/` | Older derived previews, verification screenshots and exports | Optional. |
| `<repo>/docs/blueprints/`, `docs/electrical-symbols/` (if present) | Private licensed references and source plans | Only for training and reference work. |
| Thesis build caches (`docs/presentations/**/.build/`, `docs/**/*.zip`, `docs/manuscript/**/rendered-chapter-*`) | Intermediate deck and manuscript renders | Optional. They can be rebuilt; the final deliverables are committed. |

Run this on the old PC to check that the dump is intact. The hash at the time of
the dump was
`89a6735b71383d5a349493963463e97cb2346757596b80c1d81d4603c94bdd0f`
(20,986,438 bytes).

```powershell
Get-FileHash C:\VED-private\migration-20261129\ved_electrical-20261129.sql -Algorithm SHA256
```

### Encrypted transfer archive (created 29 November 2026)

`scripts/create_private_transfer.py` packs all the private items above into one
streaming **AES-256-GCM** archive:

- `C:/VED-private/`, which includes the DB dump
- `.env` and `frontend/.env.local`
- the whole repo `storage/` folder, except `test-temp`
- `models/vlm/` and `outputs/`

The archive stores a SHA-256 checksum for every file. It uses a random 256-bit
**key file instead of a password**.

| Item | Old-PC location |
|---|---|
| Archive | `C:/Users/kupal/Downloads/VED-Device-Transfer-20261129/VED-private-transfer-20261129.tar.vedx` |
| Summary (sizes, archive SHA-256) | `.../VED-Device-Transfer-20261129/TRANSFER_VERIFICATION.json` |
| Key (secret) | `C:/Users/kupal/Downloads/VED-Transfer-Key-20261129/VED-private-transfer-20261129.key` |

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
backend\.venv\Scripts\python.exe scripts\restore_private_transfer.py <archive> <keyfile> --private-root C:/VED-private --repo-root .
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
| Python | **3.13.7** (64-bit, per-user) | `C:/VED-private/installers/python-3.13.7-amd64.exe` |
| Node.js / npm | **22.19.0** / 10.9.3 | `C:/VED-private/installers/node-v22.19.0-win-x64.zip`, extracted to `%LOCALAPPDATA%\Programs\node-v22.19.0-win-x64` and added to PATH |
| MySQL | XAMPP's MariaDB 10.4.32, on `127.0.0.1:3306` | apachefriends.org. You only need the MySQL module; Apache/PHP are optional. |

In PowerShell, call `npm.cmd`, not `npm`, because the `npm.ps1` shim can be
blocked by the execution policy.

### 3.2 Restore private files

Run `scripts/restore_private_transfer.py` as shown in §2. It puts
`VED-private` at **`C:/VED-private/`**, which keeps the `.env` paths valid,
and it puts `.env`, `frontend/.env.local`, `storage/`, `models/vlm/` and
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
cmd /c "C:\xampp\mysql\bin\mysql.exe -u root --default-character-set=utf8mb4 ved_electrical < C:\VED-private\migration-20261129\ved_electrical-20261129.sql"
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
and the frontend, waits for both, and opens the app:

```powershell
.\start-dev.cmd
```

Options: `-NoBrowser`, `-SkipMySql`, `-XamppDir <path>`.
- A server already running on its port is left alone.
- Close a server's window to stop it.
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
| Backend tests (isolated DB) | `backend\.venv\Scripts\python.exe scripts\run_isolated_backend_tests.py` | Pass; see §5 for the last measured result. |
| Frontend lint / tests / build | `npm.cmd run lint`, `npm.cmd test`, `npm.cmd run build` in `frontend/` | Exit 0. The build prints large-chunk warnings; those are known. |
| DB restore | Compare row counts on old and new PC for `users`, `projects`, `floor_plans`, `layout_versions`, `materials`, `estimates` | Identical. |
| Originals | Open an existing project, then its floor plan review image | The image loads (this proves `app-storage` was mapped). |
| Detection | Upload a small test plan and click Analyze | The job completes. A failure here usually means `storage/training/` is missing. |
| Sign-in | Username/password, then Google | Both reach the dashboard with the right role. |
| Device encryption | Elevated: `manage-bde -status C:` | Protection On. The September migration flagged this as FAIL; check it again. |

---

## 5. Verification run on the old PC before the handoff

See §7. The new PC should reproduce the same numbers. Don't count them as new
regressions.

---

## 6. Where development stands (as of 5 November 2026)

The Client–Admin–Designer planning app works end to end on the local machine:
login, projects, upload, AI proposals, Designer review, synchronized 2D/3D
workspace, routing/wiring, BOM pricing and PDF export. These are **planning and
estimation outputs**, not professionally approved electrical designs.

The handoff commit publishes the following work, each with its own doc:

| Date | Area | Doc |
|---|---|---|
| 30 Oct | Contact Admin form/inbox, PDF exports (`@react-pdf/renderer`) | `docs/CONTACT_AND_PDF_EXPORTS.md` |
| 1 Nov | Admin dashboard landing page | `docs/ADMIN_DASHBOARD.md` |
| 1 Nov | Projects without a floor plan ("create from scratch"), manual floor plans | `docs/CREATE_FROM_SCRATCH.md` |
| 2 Nov | Admin config/comment UX, password feedback | `docs/ADMIN_UX_REFINEMENTS.md` |
| 2 Nov | Device brand options (70 assemblies, 65 products) | `docs/DEVICE_BRAND_OPTIONS.md`, `docs/catalog/` |
| 2 Nov | Legend artwork and floor-plan controls | `docs/LEGEND_ARTWORK_AND_FLOOR_UI.md` |
| 2 Nov | Floating workspace device library | `docs/WORKSPACE_DEVICE_LIBRARY.md` |
| 3 Nov | Brand/model selector, exact-SKU pricing, brand 3D visuals (`frontend/public/studio-devices/brands-v2`, `brands-v3`, `draco`) | `docs/DEVICE_BRAND_REFINEMENTS.md` |
| 3 Nov | Shift-click multi-selection and batch editing | `docs/WORKSPACE_SELECTION_AND_BRAND_VISUALS.md` |
| 3 Nov | Shared Inbox/Sent UX, Client project requests | `docs/INBOX_UX_UPDATE.md` |
| 4–5 Nov | Thesis deliverables: DFD/ERD/Gantt/sprint updates, Chapter 1–3 revision, presentation decks | `docs/dfd/`, `docs/erd/`, `docs/gantt/`, `docs/planning/`, `docs/manuscript/`, `docs/presentations/` |
| 5 Nov | Detection fixes for new uploads (false homerun/cabinet predictions) | `docs/DETECTION_GENERALIZATION_CORRECTIONS.md` |
| 5 Nov | Processing reliability fix for large uploads | `docs/PROCESSING_RELIABILITY_FIX.md` |

Earlier history: `docs/PUBLICATION_20261030.md` (30 Oct integration checkpoint)
and `docs/U_VLM_PROGRESS.md` (detailed log from September to October).

### Open items and known gaps

- **Symbol detection on complex scans (10–11 December 2026):** the plan, the SD0
  baseline and the approved project-separated test split are in
  `docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`.
  - Admin → **Symbol labelling** (see `backend/README.md`, "Symbol labelling") is where
    VED labels the 8 SD0 test pages. They are registered as set "SD0 test v2".
  - The active Dataset Approver assignment still points to a removed account. Assign a
    qualified reviewer before labels can be approved and scored.
  - `start-dev.cmd` (§3.7) starts the whole stack with one command.

- **Panel revisions (10 December 2026):** the thesis panel's 50 revision items are planned
  as tickets in `docs/PANEL_REVISIONS_PLAN.md`. Phase 0 (end-to-end audit) comes first;
  several tickets wait on VED answers listed in its section 5.

- **Local VLM migration (U-series):** the branch name reflects ongoing
  localization experiments. The production detector is still the trained
  YOLO-family multiclass detector (`DEVELOPMENT_SYMBOL_PROFILE=power80`). The
  rules and gates are in `docs/LOCAL_VLM_MIGRATION_PLAN.md`. Don't download
  models or start U-tickets without explicit authorization.
- **Fresh-database bootstrap:** there is no command that creates the first
  Admin on an empty database. `app.core.seed` seeds roles only. Restoring the
  dump (§3.3) is the supported path.
- **Production hosting:** Vercel serves the frontend only. There is no hosted
  FastAPI backend.
- **Large frontend chunks:** the Vite build warns about chunk size. Optimization
  hasn't been done yet.
- **Brand reference prices:** prices in `docs/catalog/device-brand-quotes-*.json`
  are dated public reference quotes, not negotiated VED prices. Admin must
  confirm them.

---

## 7. Handoff verification results (old PC, 29 November 2026)

| Check | Status | Result |
|---|---|---|
| Python compile (`backend/app`, `backend/tests`, `scripts`) | PASS | Exit 0. |
| Frontend lint | PASS | Exit 0. This needed one fix: `eslint.config.js` now ignores the vendored minified Draco decoder in `public/studio-devices/draco/`. |
| Frontend production build | PASS | Exit 0, with the known large-chunk warnings. |
| Frontend tests (`npm.cmd test`) | FAIL (known backlog) | 246 failed, 675 passed (921). The last commit before this work (`8a2fe2c`) already failed 218 and passed 703. The 30 Oct–5 Nov UI work changed labels and controls in detection review, routing and analysis settings without updating those tests. |
| Backend tests (`scripts/run_isolated_backend_tests.py`, isolated DB) | FAIL (known backlog) | 400 failed, 1586 passed, 4 skipped, 8 errors, 1357 subtests passed (6 min 16 s). Most failures are `401 AUTHENTICATION_REQUIRED`: older fixtures create sessions that the 25 October managed-account model (local credential, account access and link checks) now rejects. A baseline for `8a2fe2c` wasn't measured. |
| Backend tests, re-measured on the new PC (10 December 2026, isolated DB) | FAIL (known backlog) | 87 failed, 1855 passed, 4 skipped, 1446 subtests passed, after the BOM pricing and export fixes in `docs/REVIEW_APPROVAL_RULES_AUDIT.md`. Use this as the current backend baseline. |
| DB dump | PASS | 51 tables, 20,986,438 bytes, SHA-256 above; `Dump completed` trailer present. |
| New-PC restore | NOT TESTED | Run §4 on the new PC. |

**Suggested first ticket on the new PC:** repair the test fixtures for the
managed-account sign-in model (backend 401s) and update the frontend tests
whose labels drifted. Do it before more feature work, so regressions show up
again.
