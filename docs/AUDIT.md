# Audit and cleanup checklist

Status on 12 December 2026, after a keep-it-simple cleanup pass; test status updated 22 December 2026. This is the one
list of known bugs, open issues and simplification work. Tick items as they are
done; delete a section once it is empty.

## 1. What the cleanup removed

| Area | Before | After | Removed |
|---|---|---|---|
| Markdown files | 89 (1.9 MB) | 40 | Codex prompts, the 632 KB VLM progress log, dated checkpoint notes, finished VLM-foundation plans and reports, the ADR implementation log |
| `docs/` files | 790 | about 260 | Superseded DFD, ERD, Gantt, sprint-board and presentation versions with their generators |
| Scripts | 107 | 37 | One-off detector, VLM and PEC experiments and their tests |
| Frontend | 249 files | 240 | 9 files nothing imported, plus one test |
| Backend | — | — | `review_annotation_capture.py`, `reviewed_set_training.py` and its test (orphaned) |

Still-valid facts from the removed notes are in `docs/FEATURES.md`. Everything removed
is in Git history (`git log --all -- <path>`).

## 2. Test status (22 December 2026, after T4.1)

| Suite | Result |
|---|---|
| Frontend (`npm.cmd test`) | **981 passed, 0 failed**; all 141 test files load |
| Frontend lint and build | PASS |
| Backend (isolated DB) | **1993 passed**, 4 skipped. In the full run one test of the flaky pricing pair (§4) failed; it passes alone |
| `compileall` (app, tests, scripts) | PASS |
| Markdown links | All resolve |

## 3. Bugs

- [x] **B1. Project-only reset refused to run.** Six project tables added since October
  (`project_assignments`, `project_price_versions`, `item_price_assignments`,
  `project_publications`, `plan_measurement_settings`, `floor_plan_lifecycle_events`)
  were missing from the reviewed list in `scripts/reset_local_accounts.py`; added.
  `test_account_reset.py` also expected Google to refill a managed account's profile
  and to auto-create unknown users; updated to the 25 October rules. Both tests pass.
- [x] **B2. Detector-envelope tests read the machine's `.env`.** The tests now use
  empty settings, so `DEVELOPMENT_SYMBOL_DEVICE=cuda:0` no longer leaks in. 7/7 pass.
- [x] **B3. Item-price preview ignored the assumed conductor count.** One shared
  single-conductor rule (`is_single_conductor` in
  `backend/app/services/wiring_bom_components.py`); the BOM records each wire route's
  `default_conductor_count`, and the preview applies it when the proposed product is
  single-conductor. `test_integrated_bom_pricing.py` now checks preview total = live
  BOM total. 111 pricing tests pass; `test_manual_item_prices.py` was fixed too.
- [x] **B4. Broken thesis figure link.** The original Figure 1 image was never kept;
  `docs/THESIS_SOURCE.md` now says so and links the current framework figure.
- [x] **B5. Demo bugs.** Walkthrough done; one item left for the panel plan:
  - [x] Public pages checked in the running app. Fixed: the browser tab title (now
    "VED Electrical Services"); landing copy that promised hand-drawn plans (out of
    scope), "detects every wall" and a Roboflow-trained YOLOv8 claim; the hero "Upload a
    floor plan" button now opens the app when sign-in is enabled.
  - [x] Admin walkthrough (13 December 2026). Every page loaded without error alerts:
    the dashboard, Clients & projects, every Admin hub section, the four settings sections,
    project `bdo` and its estimate page. Found and fixed:
    - **The project's bill of materials failed with a 422.** Two saved wire junctions each
      touched only one wire, so the takeoff refused the whole plan ("A junction requires at
      least two active wiring paths"). The takeoff now treats such a junction as a plain
      wire end; saving still checks junctions strictly. Test added in
      `test_wire_network.py`.
    - **The BOM error said "Check project access" for every failure.** It now says that only
      for 401/403/404, and otherwise points to the saved plan.
    - Verified: the change-password email code arrives in Gmail.
    - Not a bug: in development each page request appears twice, one of them aborted.
      That is React StrictMode.
  - [x] Designer walkthrough (13 December 2026). Checked the project list, client
    projects, project `bdo`, AI detection review, the plan editor (blueprint, walls, devices,
    17 wiring paths and the live BOM preview all render), the 2D layout, 3D viewer, estimates
    and settings. No error alerts or failed requests besides:
    - The estimate page BOM 422 (the dangling-junction bug above). With the fix, the
      Designer's BOM computes 8 priced items. It shows in the app after an API restart.
    - The 2D layout and 3D pages say "No saved layout" (404). That is correct: the floor's
      reviewed plan has not been saved yet.
  - [x] Client walkthrough (13 December 2026). Checked the portal, the settings page (new
    email and password rows), and the "New project" request form (opened, not submitted).
    - **Authorization holds.** Designer and Admin URLs fall back to the Client portal. Every
      project, BOM, estimate, plan and admin endpoint returns 403 to the Client, and another
      client's project files return 404.
    - **The portal shows 0 projects, which is correct.** The Client account that owned `bdo`
      (#11006) was deleted at 00:39 and a new "client test" account (#11007) was created
      at 00:40. Deleting keeps projects with the removed user. Reassign `bdo` to the new
      account to test the Client's published view.
    - **Still open: the request form accepts past start dates** (`min` is 1000-01-01). Panel
      plan ticket T0.4 covers it.
  - Note: the landing page logs one expected `401` from the signed-out session check.

- [x] **B6. Forgot password and settings codes never arrived; sign-in was too complex.**
  Codes only went to a separately *verified* recovery email. Admin and Client had none,
  so forgot password showed a "code sent" step without sending anything (on purpose, to
  hide which accounts exist). Gmail delivery itself worked. Changed (13 December 2026):
  - Sign-in is Google-style: email or username, then password, or Google. The extra
    new-device code step is gone.
  - Every code goes to the account email. Forgot password, change password and change
    email all use a code. Changing the password no longer asks for the old one, so an
    Admin who forgot it can change it. Connecting or disconnecting Google needs no password.
  - The minimum password length is 8, down from 15. The 15-character rule (NIST SP
    800-63B, for passwords used alone) no longer fits now that email codes back up
    recovery. Existing passwords keep working.
  - Removed the backup-email, trusted-device and contact-email screens and routes.
    `tests/test_simple_sign_in.py` covers the new flows.
- [x] **B7. Final bid reached the wrong readers (T3.3/T3.4).** Found by code review and fixed
  on 22 December 2026, each with a test in `test_bid_finalization_http.py`:
  - The final bid's quotation text held the labor rate, floor area and percentages, which the
    Client and Designer could read. Every bid version now shows one fixed text, including
    versions saved earlier (their stored text is left as it was).
  - Publishing that version skipped the site-visit gate. Hand-written quotations stay ungated.
  - A bid was still shown after its approved BOM was replaced or withdrawn. It is now marked
    outdated, and its unpublished version is refused (409).
  - The Client saw no final bid while a newer one was unpublished. They now keep the
    published one.

## 4. Backend test backlog (cleared 16 December 2026)

The 84 older failures were outdated tests, not app bugs. They were fixed by cause:

- [x] **Designer-creates-project fixtures.** Projects are created as Admin with an
  assigned Client and Designer (`admin_project_payload` and `fixture_client` in
  `tests/managed_accounts.py`). The isolated schema seeds only ADMIN and DESIGNER, so
  `client_role()` adds CLIENT inside each test's rolled-back transaction.
- [x] **Hard-coded inventories.** Exact table and operation counts were removed. Tests now
  check that their own tables and routes exist, that the live schema matches the models,
  and that no API operation is duplicated.
- [x] **Response-shape drift.** Project, floor and plan responses are checked against
  the declared schema (`layout_type`, `display_name`, etc.).
- [x] **Stale fakes and version pins.** Fake settings and sessions provide what the code
  now reads. Recovery and wall-band versions are read from the code, not hard-coded.
- [x] **Outdated rules.** Unknown Google identities are rejected. Sign-in lands on `#/app`.
  Uploads snapshot measurement defaults, and fail safely if that store is down. Pending
  generated wiring is not costed until accepted. Memory exhaustion reports
  `PROCESSING_RESOURCE_LIMIT`.
- [ ] **Flaky pricing pair.** `test_item_pricing.py::test_all_wiring_preview_skips_other_products_and_is_floor_scoped`
  (failed 16 December) and `test_manual_item_prices.py::test_manual_price_captured_by_new_estimate_without_rewriting_old`
  (failed 13 December). Each passes alone and in smaller runs; in a full run one of them
  sometimes reads an empty wire price. The database is empty before every run, so the
  suspect is shared in-process state such as cached pricing defaults.

## 5. Simplification checklist (KISS)

Code was only removed where nothing used it. Decisions were made with the owner on
16 December 2026.

Done on 16 December 2026:

- [x] **Settings save reset omitted fields.** `application_defaults_service.save()` now
  starts from the stored document and applies only the fields a form sends
  (`tests/test_application_defaults_save.py`).
- [x] **Client publication storage.** Approved-draft BOMs moved from JSON files to the
  `draft_bom_publications` table. `scripts/import_draft_bom_files.py` imported the 2 existing
  files; the formal `ProjectPublication` path is unchanged. The files stay on disk, unused.
- [x] **VLM training and pseudo-labelling retired** (`training.py`, `pseudo_labeling.py`,
  the review-to-canonical adapter and their tests). `AGENTS.md` no longer describes a VLM
  migration.
- [x] **Codex files.** `.agents/` and the Codex-only deck build scripts are deleted.
- [x] **Old "Simple UI" deck.** Deleted.
- [x] **Old-PC paths.** Repository paths are relative; private inputs point to the
  git-ignored `private-sources/` folder.
- [x] **Overlapping docs.** `FUNCTIONAL_SPEC.md` and the per-ticket backend notes moved to
  `docs/history/`; `docs/ARCHITECTURE.md` is the one backend description.
- [x] **Hand-edited inventory.** `REPOSITORY_REFERENCE.md` §9 now points to live sources.
- [x] **Symbol label approval.** Designers draw labels, and an Admin approves them without
  a licence-backed assignment. Nobody approves their own labels.

Still to do (each as its own change):

- [x] **Local model gateway and U14 release control** (16 December 2026). Removed with
  `evaluation_harness.py`, `gold_evaluation.py`, `interpretation_release_service.py`,
  `scripts/build_vlm_gold_manifest.py` and the `LOCAL_VLM_*` settings. Processing uses the
  deterministic pipeline plus the YOLO detectors only. The `interpretation_releases` table
  and model stay, unused, because there are no migrations.
- [ ] **Very large files and "Demo" names.** Split by responsibility and rename
  `DemoInterpretation*` / `demo_interpretation_service`:
  `backend/app/ai/wall_detection/detector.py` (1,789 lines),
  `frontend/src/features/detection-review/DemoInterpretationPage.jsx` (1,078),
  `DemoInterpretationCanvas.jsx` (1,045),
  `backend/app/services/interpretation_processing_service.py` (895),
  `backend/app/services/demo_interpretation_service.py` (844),
  `backend/app/services/draft_bom_service.py` (767).
- [ ] **Package barrel imports.** `backend/app/ai/floor_plan_interpretation/__init__.py`
  imports every module. Import modules directly where used, then let the barrel go.
- [x] **Unused project status column.** T1.1 (16 December 2026) added
  `project_workflow_events`; the Admin, Designer and Client screens now show the workflow
  stage. `projects.status` stays only for archiving.
- [x] **Knowledge graph.** Rebuilt on 22 December 2026 from main after T3.4 (13,136
  nodes, 535 communities). Rebuild again after the file split.

## 6. Planned work (tracked elsewhere)

- Panel revisions: `docs/PANEL_REVISIONS_PLAN.md`. Phases 0 to 3 are done (through T3.4,
  22 December 2026), and T4.1; T4.2 and T2.2 are next. All open questions were answered on 16 December 2026.
- Symbol detection on complex scans: `docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`
  (SD0 measured; accuracy waits on VED full-page labels).
