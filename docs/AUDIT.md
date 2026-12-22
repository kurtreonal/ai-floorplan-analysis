# Audit: open issues and test status

Updated 22 December 2026. This is the one list of known bugs, open issues and
simplification work. Finished items are removed; their full notes are in Git history
(`git log -p -- docs/AUDIT.md`).

## 1. Open now

| Item | Where |
|---|---|
| Flaky pricing pair in full backend runs | §4 |
| Very large files and "Demo" names | §5 |
| Package barrel imports | §5 |

## 2. Test status (22 December 2026, after T4.1)

| Suite | Result |
|---|---|
| Frontend (`npm.cmd test`) | **981 passed, 0 failed**; all 141 test files load |
| Frontend lint and build | PASS |
| Backend (isolated DB) | **1993 passed**, 4 skipped. In the full run one test of the flaky pricing pair (§4) failed; it passes alone |
| `compileall` (app, tests, scripts) | PASS |

## 3. Bugs

None open. B1–B7 are fixed, each with a regression test where code changed:

| Bug | Fixed |
|---|---|
| B1 Project-only reset refused to run | 12 December 2026 |
| B2 Detector-envelope tests read the machine's `.env` | 12 December 2026 |
| B3 Item-price preview ignored the assumed conductor count | 12 December 2026 |
| B4 Broken thesis figure link | 12 December 2026 |
| B5 Demo walkthrough bugs (landing copy, BOM junction error, error messages) | 13 December 2026; later browser-walk items are A-11 to A-15 in `PANEL_REVISIONS_PLAN.md` |
| B6 Password codes never arrived; sign-in too complex | 13 December 2026 |
| B7 Final bid reached the wrong readers | 22 December 2026 (`PANEL_REVISIONS_PLAN.md`, T3.4) |

## 4. Backend test backlog

The 84 older failures were cleared on 16 December 2026. One issue is left:

- [ ] **Flaky pricing pair.** `test_item_pricing.py::test_all_wiring_preview_skips_other_products_and_is_floor_scoped`
  and `test_manual_item_prices.py::test_manual_price_captured_by_new_estimate_without_rewriting_old`.
  Each passes alone and in smaller runs; in a full run one of them sometimes reads an empty
  wire price. The database is empty before every run, so the suspect is shared in-process
  state such as cached pricing defaults.

## 5. Simplification checklist (KISS)

Each as its own change:

- [ ] **Very large files and "Demo" names.** Split by responsibility and rename
  `DemoInterpretation*` / `demo_interpretation_service`:
  `backend/app/ai/wall_detection/detector.py` (1,789 lines),
  `frontend/src/features/detection-review/DemoInterpretationPage.jsx` (1,078),
  `DemoInterpretationCanvas.jsx` (1,045),
  `backend/app/services/demo_interpretation_service.py` (847),
  `backend/app/services/draft_bom_service.py` (773),
  `backend/app/services/interpretation_processing_service.py` (756).
  Rebuild the knowledge graph afterwards (`REPOSITORY_REFERENCE.md` §8).
- [ ] **Package barrel imports.** `backend/app/ai/floor_plan_interpretation/__init__.py`
  re-exports most of the package. Import modules directly where used, then let the barrel go.

Kept on purpose: the unused `interpretation_releases` and `trusted_devices` tables stay
because there are no migrations. `projects.status` is used only for archiving; the workflow
stage is in `project_workflow_events`.

## 6. Planned work (tracked elsewhere)

- Panel revisions: `docs/PANEL_REVISIONS_PLAN.md`.
- Symbol detection on complex scans: `docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`.
