# Audit: open issues and test status

Updated 29 December 2026. This is the one list of known bugs, open issues and
simplification work. Finished items are removed; their full notes are in Git history
(`git log -p -- docs/AUDIT.md`).

## 1. Open now

No known bug or simplification item is open. An electrician must still check how many wires may
go in one conduit; the app marks these counts as estimates until then (`HOMERUN_ROUTING_PLAN.md`).

## 2. Test status (29 December 2026)

| Suite | Result |
|---|---|
| Frontend (`npm.cmd test`) | **1581 passed, 0 failed**; all 183 test files load. Fewer than before, because the tests of the removed pages went too |
| Frontend lint and build | PASS |
| Backend (isolated DB) | **2247 passed**, 4 skipped, 0 failed |
| Scripts (`backend\.venv\Scripts\python.exe -m pytest scripts`) | **62 passed**, 0 failed |
| `compileall` (app, tests, scripts) | PASS |

## 3. Bugs

None open. Fixed: B1–B13, each with a regression test where code changed:

| Bug | Fixed |
|---|---|
| B1 Project-only reset refused to run | 12 December 2026 |
| B2 Detector-envelope tests read the machine's `.env` | 12 December 2026 |
| B3 Item-price preview ignored the assumed conductor count | 12 December 2026 |
| B4 Broken thesis figure link | 12 December 2026 |
| B5 Demo walkthrough bugs (landing copy, BOM junction error, error messages) | 13 December 2026; later browser-walk items are A-11 to A-15 in `PANEL_REVISIONS_PLAN.md` |
| B6 Password codes never arrived; sign-in too complex | 13 December 2026 |
| B7 Final bid reached the wrong readers | 22 December 2026 (`PANEL_REVISIONS_PLAN.md`, T3.4) |
| B8 Devices added after a client's price list got VED's price | 26 December 2026. They get the price they would have had at the upload, in the bill and in estimates |
| B9 A blocked person left the People list and could not be let in again | 26 December 2026 |
| B10 Uploading a client's price list again dropped conduit prices | 26 December 2026. The saved price is matched by what the item was before pricing. A list that was uploaded twice before this fix needs one more upload |
| B11 Two accounts could share one email address, and a username could be someone else's address | 26 December 2026. Either one stopped the owner of the address from signing in with it. One address now belongs to one account |
| B12 An old email address kept working after an Admin changed it | 26 December 2026 |
| B13 Registrations and approved label sheets showed the day before in the early morning | 26 December 2026. They were saved in UTC and shown as local time. Rows saved earlier keep their time |

## 4. Backend test backlog

None left. The 84 older failures were cleared on 16 December 2026, and the two pricing tests
that sometimes failed in full runs were fixed on 23 December 2026. The cause was in the app,
not the tests: `planning_bom` went through the floor plans in an unordered set, so for about one
plan id in eight the bill listed the same rows in a different order. Prices were never wrong.
`plan_order` in `draft_bom_service.py` now fixes the order (saved route first, then plans in row
order), and `test_bill_order_never_depends_on_plan_ids` covers it.

## 5. Simplification checklist (KISS)

Each as its own change:

- [x] **Very large files** (27 December 2026). The five largest are split by responsibility and
  nothing they do changed. `REPOSITORY_REFERENCE.md` §3 names the new files.
- [x] **"Demo" names** (27 December 2026). Files, components and classes say what they are:
  `PlanEditorPage`, `PlanCanvas`, `plan_interpretation`, `baseline_cv`, `baseline_worker`. Kept as
  they were: API paths, error codes, the stored provider `demo_cv_baseline`, saved identities
  and the `AUTO_START_DEMO_WORKER` setting. `PlanDemo.jsx` is the demo on the landing page.
- [x] **Large downloads** (27 December 2026). Pages are downloaded when someone opens them
  (`lazyPart` and `PagePart`). Everyone used to get one script of 1,654 kB (507 kB compressed)
  and a logo of 624 kB. Compressed, scripts and styles are now 134 kB for the public page, 216 kB
  for a Designer's start page, 432 kB for the plan editor, and 14 kB for the logo. The build still
  warns about two libraries that cannot be split usefully: Three.js (956 kB, only with a 3D view)
  and React-PDF (1,202 kB, only when someone downloads a PDF).
- [x] **Older pages without data** (29 December 2026). Found devices, saved 2D layout, saved 3D
  view, their routing panels, saved estimates and `workspace.css` are removed. Nothing in today's
  app could fill them (panel audit A-02). Server routes and tables stay.
- [x] **Package barrel imports** (27 December 2026).
  `backend/app/ai/floor_plan_interpretation/__init__.py` no longer re-exports the package.
  Each file imports the module that it uses.

Kept on purpose: the unused `interpretation_releases` and `trusted_devices` tables stay
because there are no migrations. `projects.status` is used only for archiving; the workflow
stage is in `project_workflow_events`.

## 6. Planned work (tracked elsewhere)

- Panel revisions: `docs/PANEL_REVISIONS_PLAN.md`.
- Symbol detection on complex scans: `docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`.
