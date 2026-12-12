# Audit and cleanup checklist

Status on 12 December 2026, after a keep-it-simple cleanup pass. This is the one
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

## 2. Test status (12 December 2026)

| Suite | Result | Compared with baseline |
|---|---|---|
| Frontend (`npm.cmd test`) | **907 passed, 0 failed** | 0 failed before; the count fell from 942 because one test file went with deleted code |
| Frontend lint and build | PASS | — |
| Backend (isolated DB) | **90 failed, 1850 passed**, 4 skipped | 87 failures existed on 10 December; the 3 new ones are B2 below, not the cleanup |
| `compileall` (app, tests, scripts) | PASS | — |

## 3. Bugs

- [ ] **B1. Project-only reset refuses to run.** `scripts/reset_local_accounts.py
  --projects-only` (and `test_account_reset.py`) stop with "Unreviewed or disconnected
  project dependency; reset refused": the reviewed table list predates newer tables
  such as the labelling tables. Add the new tables to the reviewed list, or derive it
  from the foreign keys.
- [ ] **B2. Detector-envelope tests read the machine's `.env`.** With
  `DEVELOPMENT_SYMBOL_DEVICE=cuda:0` set locally, three tests in
  `backend/tests/test_detector_envelope.py` see an extra `device` change. Pin the
  device in the test settings.
- [ ] **B3. Item-price commit preview ignores the assumed conductor count**, so the
  preview can show less than the live BOM (open since 10 December; panel ticket T0.2).
- [ ] **B4. Thesis figure link is broken.** `docs/THESIS_SOURCE.md` links
  `images/figure-1-theoretical-framework.png`, which was never committed.
- [ ] **B5. Demo bugs from the panel defense** are not yet listed; panel ticket T0.1
  (end-to-end audit) records them.

## 4. Backend test backlog (87 older failures)

All predate the cleanup. Groups, largest first:

- [ ] **Designer-creates-project fixtures (≈22).** `test_projects.py`,
  `test_project_intake.py`, `test_floor_plan_upload_api.py`, `test_authorization.py`
  and others expect Designers to create projects; since 25 October only Admin does
  (`AUTHORIZATION_DENIED`). Update the fixtures to create projects as Admin.
- [ ] **Hard-coded inventories (≈10).** Tests compare exact OpenAPI operation or table
  lists. Replace exact lists with "contains the operations this ticket added".
- [ ] **Response-shape drift.** Project and floor responses gained `client_id`,
  `designer_name` and `layout_type`; update the expected payloads.
- [ ] **Stale settings fakes.** `SimpleNamespace` settings objects lack
  `database_url`; build them from the real `Settings` class instead.
- [ ] **Remaining singles** across detection, layout, processing and worker tests:
  triage one file at a time after the groups above.

## 5. Simplification checklist (KISS)

Code was only removed where nothing used it. These need a decision or real refactoring.

- [ ] **Package barrel imports.** `backend/app/ai/floor_plan_interpretation/__init__.py`
  imports every module, which keeps dormant code loaded by the running app. Import
  modules directly where used, then let the barrel go.
- [ ] **Dormant VLM scaffolding (about 4,000 lines).** `training.py`,
  `pseudo_labeling.py`, `gold_evaluation.py`, `corpus_intake.py`,
  `evaluation_harness.py` and `backend/app/ai/local_model_gateway/` have no API routes
  and no frontend callers. Only the gateway (from
  `interpretation_processing_service.py`) and `pseudo_labeling` (from
  `canonical_extension.py`) are reached directly. Decide whether the VLM migration
  continues; if not, retire them.
- [ ] **Very large files.** Split by responsibility:
  `backend/app/ai/wall_detection/detector.py` (1,789 lines),
  `frontend/src/features/detection-review/DemoInterpretationPage.jsx` (1,078),
  `DemoInterpretationCanvas.jsx` (1,045),
  `backend/app/services/interpretation_processing_service.py` (895),
  `backend/app/services/demo_interpretation_service.py` (844),
  `backend/app/services/draft_bom_service.py` (767).
- [ ] **"Demo" names on production paths.** The main review workspace and service are
  still called `DemoInterpretation*` / `demo_interpretation_service`. Rename when the
  files are split.
- [ ] **Two Client publication paths.** `ProjectPublication` (database, linked to an
  estimate) and `approved_bom_publication` (JSON files under
  `storage/reports/client-bom`). Pick one.
- [ ] **Unused project status column.** `projects.status` is checked by the database
  but only ever set to `archived`; the real workflow state lives in
  `project_assignments.intake_details`. Panel ticket T1.1 adds a workflow-events table;
  stop showing `projects.status` once it lands.
- [ ] **Settings save resets omitted fields.** `application_defaults_service.save()`
  drops any field a form doesn't send unless it is specially preserved. Merge with the
  stored document instead.
- [ ] **Overlapping reference docs.** `docs/FUNCTIONAL_SPEC.md` (ticket history),
  `docs/ARCHITECTURE.md` and `backend/README.md` describe the same backend three times.
  Keep one current description; move ticket history out.
- [ ] **`docs/REPOSITORY_REFERENCE.md` is hand-edited.** Its "generated" inventory has
  no generator; add a small script or drop the inventory sections.
- [ ] **Diagram generators with old-PC paths.** `docs/dfd/build_paper_dfd.py` and the
  ERD builders record `C:/Users/kupal/...` source paths. Remove them, or keep only the
  `.drawio` files and edit those directly.
- [ ] **Codex skill files.** `.agents/skills/*` are prompts for the Codex agent. Delete
  them if Codex is no longer used.
- [ ] **Presentation decks.** `docs/presentations/ved-thesis-20261104/output/` still has
  the 5 November "Simple UI" deck, which no README mentions; keep or delete it.
- [ ] **Knowledge graph.** The graphify graph in `D:\VED-graphify` predates this
  cleanup; rebuild it after the next code changes.

## 6. Planned work (tracked elsewhere)

- Panel revisions: `docs/PANEL_REVISIONS_PLAN.md` (50 items, open questions for VED).
- Symbol detection on complex scans: `docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`
  (SD0 measured; accuracy waits on VED full-page labels).
