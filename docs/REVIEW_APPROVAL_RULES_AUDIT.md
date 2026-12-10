# Review and layout-approval rules: audit of the two implementations

Date: 9 December 2026. Branch: `codex/vlm-localization-experiment` at `0adcf41`.
Scope: read-only audit. No application code was changed.

## Why this audit exists

The graphify knowledge graph linked the "Structural wall detector and direct wall
editing checkpoint" (`docs/U_VLM_PROGRESS.md`, line 4664) to both the demo review
page and `pseudo_labeling.py`. Tracing the save path showed the two are not one code
path. The same approval rule is implemented twice, and commit `b02234f` relaxed both
copies by hand ("an accepted wall, room and symbol" became "an accepted wall or
symbol"). This document compares the two copies rule by rule before revisions begin.

## The two paths

| | Demo review path (live) | Pseudo-label path (U9) |
|---|---|---|
| Entry | `POST /api/floor-plans/{id}/interpretation/reviews` | No HTTP route, no script caller. Only `tests/test_pseudo_label_review.py` calls it. |
| Function | `append_interpretation_review`, `backend/app/services/demo_interpretation_service.py:216` | `submit_append_only_review`, `backend/app/ai/floor_plan_interpretation/pseudo_labeling.py:338` |
| Request model | `DemoReviewRequest`, `backend/app/schemas/demo_interpretation.py:260` | Keyword arguments plus the `ReviewDocument` model, `pseudo_labeling.py:219` |
| Stored in | `floor_plan_interpretation_reviews` (`review_json`, `review_sha256`) | The same table and columns |
| Layout save | `save_approved_interpretation_layout`, `demo_interpretation_service.py:544` | None. It only marks `approved_for_layout`. |
| Readers of the stored JSON | `_review_document` (plain `json.loads`, `demo_interpretation_service.py:105`) | `deserialize_review_document` (strict `ReviewDocument`, `pseudo_labeling.py:262`), used by `bind_dataset_approval` and `export_approved_training_candidates` |

`canonical_extension.py:36` imports `ReviewDocument` only under `TYPE_CHECKING`. That
is a type hint, not a runtime dependency. The graph shows it as a normal import.

## Rule-by-rule comparison

| Rule | Demo review path | Pseudo-label path | Same? |
|---|---|---|---|
| Write role | DESIGNER only (`demo_interpretation_service.py:125-126`) | DESIGNER only (`pseudo_labeling.py:315-317`) | Yes |
| Project ownership | `Project.owner_id == current_user.id` (`:140-141`) | Same (`:326-327`) | Yes |
| Plan must be active (not archived/removed) | Yes, `lock_active_plan` with a row lock (`:128-131`) | **No check** | No |
| Which run is "current" | Highest `processing_job_id`, then `id` (`:145-146`) | Highest `id` only (`:330`) | **No**: can pick different runs after reanalysis |
| Stale candidate run | `STALE_INTERPRETATION_RUN` (`:231-232`) | Same code (`:363-364`) | Yes |
| Stale revision | `STALE_REVIEW_REVISION`, plus `IntegrityError` mapped to the same code (`:233-236`, `:461-463`) | Same code, no `IntegrityError` handling (`:366-369`) | Partly |
| Duplicate item ids | `_unique_ids` per kind, plus wiring id overlap (`:238-244`) | **No check** | No |
| Item ids must exist in the candidate | `UNKNOWN_CANDIDATE_IDENTITY`, `manual-` ids exempt (`:245-258`) | **No check** | No |
| Complete review must cover every candidate item | `REVIEW_INCOMPLETE` when `supplied != expected` (`:259-260`) | **No check** | No |
| Coordinates inside the source image | `_validate_bounds` for walls, rooms, symbols, wiring (`:262-274`) | **No check** | No |
| Wall endpoints differ | Schema (`schemas/demo_interpretation.py:48-52`) | Schema (`pseudo_labeling.py:143-149`) | Yes |
| Checklist required for completion | Optional: `checklist` may be `None`, checked only when present (`:361-362`) | Required argument, always checked (`:372-374`) | **No** |
| No `unresolved` items when complete | `REVIEW_HAS_UNRESOLVED_TARGETS` (`:363-373`) | Same (`:376-378`) | Yes |
| Approval needs a complete review | Schema validator (`schemas/demo_interpretation.py:284-285`) | `REVIEW_INCOMPLETE` (`:380-382`) | Yes (different layer and code) |
| Approval needs at least one accepted wall or symbol | `APPROVED_GEOMETRY_EMPTY` (`:379-384`) | Same rule and code (`:383-386`) | Yes, since `b02234f` |
| Approval needs wall thickness and height | Schema validator, HTTP 422 (`schemas/demo_interpretation.py:286-288`) | `WALL_DIMENSIONS_REQUIRED` (`:387-388`) | Same rule, different error |
| Symbol legend mapping on completion | `SYMBOL_MAPPING_REQUIRED`, plus no wiring legends saved as symbols (`:345-377`) | **No check** | No |
| Provisional gang counts confirmed | `PROVISIONAL_SWITCH_COUNT_REQUIRES_CORRECTION` (`:356-360`) | **No check** | No |
| Approved observed wiring complete and has elevation | `OBSERVED_WIRING_INCOMPLETE`, `OBSERVED_WIRING_ELEVATION_REQUIRED` (`:275-279`) | **No check** (the model allows `partial` and `None`) | No |
| Device and junction attachments valid | `INVALID_DEVICE_ATTACHMENT`, checked against source evidence (`:286-322`) | Not modelled | No |
| `evidence_notes` length | 1 to 1000 (`schemas/demo_interpretation.py:267`) | 1 to 2000 (`pseudo_labeling.py:226`) | **No** |
| Room boundary size | 3 to 256 points | 3 to 1000 points | **No** |
| `dataset_approval` on a new revision | **Accepted from the client and stored as sent** (`schemas/demo_interpretation.py:277`, stored by `payload.model_dump` at `:386`) | Always reset to `None` (`:409`) | **No** |
| Stored document shape | No `schema_version`, `revision_number`, `reviewed_by_user_id` or `created_at`. Adds `generated_wiring`, mounting fields and `auto_connect_disabled_endpoints`. | Strict `ReviewDocument`: those fields required, extra keys forbidden | **No**: incompatible |

At layout save the demo path adds more gates that the pseudo path never reaches:
`LAYOUT_REVIEW_NOT_APPROVED` and latest-revision checks (`:570-574`),
`SOURCE_VIEW_ASSIGNMENT_REQUIRED` (`:595-598`), and approved scale and elevation
(`METRIC_INPUTS_UNRESOLVED`, `:599-601`).

## Which path is live

This decides how much each finding matters, so it was checked before planning.

- **The demo review path is live.** The review page, `POST .../interpretation/reviews`
  and `POST .../interpretation/layout` all use `demo_interpretation_service.py`. All
  86 reviews in the dev database were written by it.
- **The U9 pseudo-label path is dormant by design.** `docs/U_VLM_PROGRESS.md` line
  4094 lists U9 as "Implementation PASS; real human review decisions pending ... Not
  activated". `docs/MIGRATION_HANDOFF.md` section 6 says not to start U-tickets
  without explicit authorization. `submit_append_only_review`,
  `bind_dataset_approval` and `export_approved_training_candidates` have no route and
  no script caller. Only `tests/test_pseudo_label_review.py` calls them.
- **One live reader of a review's `dataset_approval` exists.**
  `scripts/capture_reviewed_draft.py` calls
  `review_annotation_capture.capture_review_annotations`, which writes
  `dataset_approval_recorded: bool(document.get('dataset_approval'))` into a capture
  manifest under `storage/training/reviewed-drafts` (`review_annotation_capture.py:100`).
  The same manifest hard-codes `training_ready: False`, and no training script reads
  either flag, so nothing trains from it today.

## Findings

### Live path (affects the running app or its data)

1. **A designer can store their own dataset approval.**
   `DemoReviewRequest.dataset_approval` (`schemas/demo_interpretation.py:277`) is
   accepted and saved unchanged by `payload.model_dump` (`demo_interpretation_service.py:386`).
   No approver-assignment, self-approval or revision-hash check runs, so a crafted
   request can store `"decision": "approved"`. The capture manifest would then report
   `dataset_approval_recorded: true`. This contradicts AGENTS.md section 12 and PRE10,
   which allow dataset approval only by an assigned VED AI Dataset Approver. The
   frontend never sends the field, and 0 stored documents have it.
2. **The planning BOM quantity type depended on pricing state** (corrected while
   doing ticket 1; resolved). `BOMResponse.planning` is an untyped `dict`
   (`api/routes/estimates.py:32`), so `Decimal` quantities serialize as JSON strings.
   Since `60fb8a4` (30 Oct), `split_devices` turns ordinary device rows into
   `Decimal`, and `expand_items` does the same when client pricing exists. Device
   rows that `split_devices` passes through unchanged (no `symbol_ids`, or a count
   that differs from the ids) kept a plain `int` when `apply_prices` returned early.
   The failing test predates both changes. It summed decimal strings, so even its
   own rows were strings, not mixed types. My first draft blamed material bindings;
   that was wrong.
3. **The rule changed in `b02234f` has no negative test.** Nothing tests
   `APPROVED_GEOMETRY_EMPTY`, or approval without wall dimensions, on the live
   endpoint. Only the positive walls-only case is tested
   (`test_walls_only_layout_save_without_room_polygons`).

### Dormant U9 path (matters only when U9 is activated)

4. **The training export would stop on the first completed demo review.**
   `export_approved_training_candidates` (`pseudo_labeling.py:555-562`) passes every
   `review_complete` row to the strict `ReviewDocument`. Demo-written documents fail
   it, `REVIEW_INTEGRITY_FAILED` is raised, and the loop does not catch it. All 86
   stored reviews have the demo shape.
5. **`bind_dataset_approval` rewrites an "append-only" revision in place**
   (`pseudo_labeling.py:522-525`). The approval's `reviewed_sha256` keeps the
   pre-rewrite hash, which no longer matches the row after the write.
6. **`bind_dataset_approval` skips the unresolved-item check its comment promises**
   (`:487-489`). The export re-checks later (`:572-583`).
7. **Walls-only pages would export as "geometry pending"**, because the gold marker
   still needs `checklist.walls` and `checklist.rooms` both complete (`:671-676`).
8. **The two paths can pick different current runs**, and the U9 path skips the
   active-plan lock (compare `:308-335` with `demo_interpretation_service.py:117-149`).
9. **The duplicated rules have drifted**: ten checks exist only in the demo path, the
   checklist is optional in one path and mandatory in the other, and field limits
   differ. See the comparison table above.

## Test coverage of these rules

| Rule or behaviour | Pseudo-label tests | Demo tests |
|---|---|---|
| `APPROVED_GEOMETRY_EMPTY` | none | `test_layout_approval_without_accepted_wall_or_symbol_is_rejected` (ticket 3) |
| Walls-only approval and layout save | none | `test_walls_only_layout_save_without_room_polygons` |
| Wall dimensions required for approval | none | `test_layout_approval_requires_both_wall_dimensions` (ticket 3) |
| `CHECKLIST_PENDING`, unresolved items | `test_incomplete_review_and_checklist_enforcement` | none |
| Stale revision | `test_stale_review_revision_conflict` | `test_review_is_immutable_stale_safe_and_preserves_candidate` |
| Symbol mapping | none | 2 tests |
| Observed wiring completeness and elevation | none | `test_observed_wiring_revision_save_reload_and_elevation_gate` |
| Dataset approver authority, self-approval | `test_pre10_dataset_approver_authority_and_self_approval_denial` | none |
| Client-supplied `dataset_approval` rejected | none | `test_review_save_rejects_client_supplied_dataset_approval` (ticket 2) |
| Export with a demo-shaped review present | none | none |

Baseline run (isolated `ved_electrical_verify` database, 9 Dec 2026):
`scripts/run_isolated_backend_tests.py -q tests/test_pseudo_label_review.py tests/test_demo_interpretation_api.py`
gave **26 passed, 1 failed**. The failure is finding 2.

## Revised plan

The first draft had seven tickets. Four of them reworked the dormant U9 module or
needed a product decision. Doing them now would mean starting U-series work without
the authorization `docs/MIGRATION_HANDOFF.md` section 6 requires, and would fix code
nothing runs. Those four are moved to a U9 activation checklist below. The active
plan keeps only work on the live path.

### Active tickets, in order

Each ticket is one responsibility under AGENTS.md section 32. Tickets 2 and 3 edit
the same test file, so they run one after the other.

**Ticket 1 — Consistent BOM quantity type** (finding 2) — **done, 9 Dec 2026, not committed**
- Contract chosen: decimal strings, not JSON numbers. Measured quantities were already
  decimal strings, and API tests compare them as `Decimal('3.8')`, which a float would
  break. The frontend reads quantities through `Number(...)` or `Intl.NumberFormat`,
  which accept both.
- Change: `decimal_quantities()` in `draft_bom_service.py` normalizes every planning
  item quantity to `Decimal` at `planning_bom`'s single return point.
- Tests:
  - `test_draft_bom.py::test_decimal_quantities_normalizes_pass_through_device_rows`
    covers the pass-through device rows.
  - `test_bom_api.py::test_planning_item_quantities_are_always_decimal_strings` pins
    the JSON contract.
  - The outdated demo test now parses quantities with `Decimal`. It asserts the same
    device total of 1.
- Result: the demo test now passes its quantity check, then stops at the next
  assertion, follow-up A below.

### Follow-ups found during ticket 1 (not started)

- **A. Draft BOM exports no longer say they are drafts.** Before `60fb8a4` (30 Oct),
  the CSV opened with `DRAFT BOM` and a calculation time (`bom_service.py:97` at
  `2cbb1fe`). The supplier-style rewrite (`bom_export.supplier_csv`) heads every export
  `BILL OF MATERIALS`, including exports built from unapproved saved drafts. AGENTS.md
  sections 1 and 37 require outputs to read as planning or estimation results. The
  commit says "No new tests written", so this looks unintended. The wording of the
  draft marker needs a decision. It blocks
  `test_bom_includes_unapproved_saved_draft_without_creating_layout_or_approval`
  (also collected through `test_connected_wiring.py`).
- **B. 14 BOM pricing tests fail on pricing behaviour**, unrelated to quantity types.
  They span `test_bom_api.py` (2), `test_draft_bom.py` (1), `test_draft_scale_api.py`
  (1), `test_integrated_bom_pricing.py` (1), `test_project_pricing.py` (3),
  `test_item_pricing.py` (2) and `test_automatic_client_pricing.py` (4). Examples: a
  total of 1560 where 980 is expected, `partial_measurement_priced` where
  `measurement_incomplete` is expected, and a 200 where an invalid conduit choice
  should give 422. They predate ticket 1 and need their own triage ticket. Each one
  must be judged: either the code regressed, or the test predates an intended change.

### Follow-up B — pricing test triage (done, 10 Dec 2026)

Each failure was traced to its commit and checked against the docs. Most came from
the 30 Oct workflow commit `60fb8a4`, which ran no tests.

| # | Test | Verdict | Change |
|---|---|---|---|
| 1 | `test_bom_api` draft calculator choices | Code bug: `60fb8a4` stopped calling `apply_conduit_choice`, so any material was accepted as the draft conduit | `planning_bom` rejects a `conduit_material_id` that is not an active priced conduit (422) |
| 2 | `test_bom_api` purchase units, historical price | Export context lost (see A) | Fixed by A |
| 3 | `test_draft_bom` conduit purchase length | Stale test: roll-sold conduit is valid since `60fb8a4` (`SUPPLIER_PRICING_AND_ESTIMATED_CONNECTIONS_20261026.md`) | Invalid-unit case uses `piece` |
| 4 | `test_draft_scale_api` A1 draft scale | Stale test: independent rasters need a known distance (ADR 0001) | Test sets the A1 placement as an explicit estimated measurement |
| 5 | `test_integrated_bom_pricing` delivered workbook | Code bug: `60fb8a4` protected committed item prices under the non-existent source `item_override`; item pricing sets `item_project`, so automatically paired conduit was repriced from the catalog | Source name fixed in `draft_bom_service.py` and `wiring_material_pairing.py`; test adds the assumed conductor cost (decision 2) |
| 6 | `test_project_pricing` latest client import | Export context lost (see A) | Fixed by A |
| 7 | `test_project_pricing` unmapped material | Decision 1 | Test expects the catalog fallback |
| 8 | `test_project_pricing` missing measurement gates | Stale test: user-confirmed 21 Oct policy prices known lengths and keeps partial flags (ADR 0001) | Test expects `partial_measurement_priced` |
| 9 | `test_item_pricing` selected prices | Stale test: relied on row order; path rows now list first | Test selects the first device |
| 10 | `test_item_pricing` import without price | Decision 1 | Test expects the catalog price and matching preview total |
| 11–13 | `test_automatic_client_pricing` totals | Decision 2 | Code fills client-priced single-conductor wire; tests add the assumed conductor cost |
| 14 | `test_automatic_client_pricing` new routes | Decision 3 | Test expects the inherited client conduit rate |

Pricing decisions by the user, 10 Dec 2026 (they settle conflicting ADR entries):

1. A material that a client import leaves out falls back to the VED catalog price. A
   changed product identity is still never guessed.
2. The "Conductors per route" default (`planning_conductor_count`, 3) fills missing
   counts on client-priced single-conductor wire as well as catalog wire, flagged as
   assumed and estimated. Multicore cable is not multiplied.
3. A route added after a client upload inherits the client's equal-rate conduit price.

Known gap: the item-price commit preview still totals per-route figures without the
assumed conductor count, so it can show less than the live BOM.

Full backend suite (isolated database): 1837 passed / 105 failed before, 1855 passed /
87 failed after. 18 fixed, none newly failing.

### Follow-up A — export context (done, 10 Dec 2026)

`60fb8a4` turned the normal BOM download into a supplier table and left the old export
as an unused `diagnostic_csv`, so draft exports lost their draft label and assumptions,
and estimate exports lost their version and captured-price label.

- `supplier_csv` and `supplier_xlsx` take an optional status row (under the title; XLSX
  row 3) and notes (after the totals). The supplier table is unchanged.
- Planning exports: status `DRAFT BOM`, calculation time and "Planning estimate from
  the current layout; not an approved design or a captured estimate."; notes list the
  page scale basis, draft conduit and wire choices, paper and custom wire price
  assumptions, `BASIS` and `MISSING INPUT` lines. `planning_context()` builds them for
  both the export and `diagnostic_csv`.
- Estimate exports: status `ESTIMATE`, ID, version and "Captured unit prices at
  estimate time; later price changes do not alter this estimate." (AGENTS.md
  section 37).

**Ticket 2 — Reject client-supplied dataset approval** (finding 1) — **done, 9 Dec 2026, not committed**
- Plan change: the field could not simply be removed. All 86 stored documents carry
  `"dataset_approval": null`, `approved_bom_publication.preview` builds a request with
  `dataset_approval=None`, and `scripts/repair_saved_wiring.py` re-submits stored
  documents. Removing the field would make all of them fail `extra="forbid"`.
- Change:
  - `DemoReviewRequest` keeps the field but accepts only `null`. A model validator
    rejects any value with "Dataset approval cannot be submitted with a review."
    (HTTP 422). The same model guards `POST .../bom/preview`.
  - `DemoReviewResponse` is unchanged.
  - The capture manifest no longer has `dataset_approval_recorded`. No code or test
    read it.
- Tests: `test_review_save_rejects_client_supplied_dataset_approval`. A value gives 422
  and leaves every table count unchanged. An explicit `null` still saves (201) and
  reads back as `null`.
- Checks: all 86 stored reviews still pass `approved_bom_publication.preview`
  (read-only, rolled back).

**Ticket 3 — Pin the live approval rules with tests** (finding 3) — **done, 9 Dec 2026, not committed**
- Files: `tests/test_demo_interpretation_api.py` only. No code change.
- Tests added:
  - `test_layout_approval_without_accepted_wall_or_symbol_is_rejected`: 422
    `APPROVED_GEOMETRY_EMPTY`, no table counts change.
  - `test_layout_approval_requires_both_wall_dimensions`: 422 when either thickness or
    height is missing, no writes.
  - `test_symbols_only_layout_approval_saves_without_walls`: the review saves, and the
    layout save returns canonical geometry with no walls and at least one symbol.
- Mutation check: with the pre-`b02234f` rule put back temporarily, the symbols-only
  test fails, so the tests catch a return to the stricter rule. The file was restored
  from git.
- Result: the five affected files report 93 passed, 3 failed. The 3 are follow-up A.

### U9 activation checklist (not tickets now)

Do not start these until U9 activation is authorized. Then do them before any review
data reaches training.

- **One review-document contract** for both writers and all readers. The export skips
  and reports documents it cannot use instead of stopping (finding 4).
- **Append-only dataset approval**, a new row or table instead of rewriting the
  reviewed revision, plus the missing unresolved-item check (findings 5, 6).
- **One set of approval rules**: either route U9 reviews through the demo validator
  or retire `submit_append_only_review`, rather than keep two copies in sync
  (finding 9).
- **One current-run rule** with the active-plan lock (finding 8).
- **A product decision on walls-only pages**: whether they count as geometry-complete
  for gold data. AGENTS.md section 43 says not to guess (finding 7).

### Removed from the first draft

| Draft ticket | Outcome | Reason |
|---|---|---|
| 1. One review-document contract | Moved to U9 checklist | It fixes code with no caller. Doing it now starts U9 work without authorization. |
| 2. Reject client dataset approval | Kept, now ticket 2 | Live path, small, and blocks a real integrity gap. |
| 3. Append-only dataset approval | Moved to U9 checklist | `bind_dataset_approval` has no caller. |
| 4. Shared approval rules | Moved to U9 checklist, reworded | Merging two copies matters only once the second copy runs. Retiring it may be simpler. |
| 5. Walls-only gold markers | Moved to U9 checklist | Needs a product decision, and only affects the dormant export. |
| 6. Same current-run rule | Moved to U9 checklist | Affects only the dormant path. |
| 7. BOM quantity type | Kept, now ticket 1, reframed | It is a real API type inconsistency, not just a stale test. |
| (new) Tests for the live rules | Added as ticket 3 | The rule changed in `b02234f` had no negative test. |

## Docs checked for this plan

| Doc | Used for |
|---|---|
| `AGENTS.md` sections 12, 32, 43 | Dataset approval authority, ticket size, no guessing of domain rules |
| `docs/MIGRATION_HANDOFF.md` section 6 | U-tickets need explicit authorization |
| `docs/U_VLM_PROGRESS.md` lines 4094 and 4423-4455 | U9 status: implemented, not activated |
| `docs/LOCAL_VLM_MIGRATION_PLAN.md` U9 and DEMO-2 | U9 acceptance criteria. The demo path is the "minimum U9-style" integration. |
| `docs/PRE_VLM_FOUNDATION_PLAN.md` (PRE10) | Dataset approver authority |

The other files in `docs/` cover thesis material, UX checkpoints, the device catalog
and the processing history. None of them define or change these rules, so they were
not needed for this plan and nothing was removed from them.

## Method

- Code read on 9 December 2026: `pseudo_labeling.py`, `demo_interpretation_service.py`,
  `schemas/demo_interpretation.py`, `routes/demo_interpretation.py`,
  `review_annotation_capture.py`, `draft_bom_service.py`, `api/routes/estimates.py`,
  the frontend `api/demoInterpretation.js` and `DemoInterpretationPage.jsx`, and
  commit `b02234f`.
- Data check: one read-only transaction on the dev database, rolled back. It printed
  counts only.
- Tests: the isolated runner only, never against `ved_electrical`.
