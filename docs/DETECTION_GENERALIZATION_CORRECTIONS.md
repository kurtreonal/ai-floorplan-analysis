# New-upload detection corrections — 2026-11-05

## Evidence and scope

The saved raw result for the newer power drawing contains 13 datacom-cabinet
homerun predictions, two telephone-cabinet homeruns and several other circuit
notes. Some erroneous predictions have detector scores above .99. The source
image contains repeated outlet clusters and connecting lines at those locations.
This is a model classification problem, not merely an incorrect canvas icon.
Increasing the score threshold cannot establish the correct replacement class.

The active development manifest records one source reference plus synthetic
variants for refined outlet class 58; same-source replay results do not establish
independent accuracy. Limited source diversity is evidence of a generalization
risk, not a measured diagnosis of overfitting. Checkpoint bytes and the .50 score
threshold have not been changed by this task.

## Changes

- `symbol_quality.py`: an annotation-dominated result (at least four circuit
  markers and at least 60% of device proposals) gets an explicit review warning
  on those marker candidates. Original predictions, scores and coordinates
  remain intact. This is a review trigger, not an outlet classifier.
- The review UI pauses automatic catalog linking for these unresolved marks and
  displays their actual source crops. Identifying one uncertain mark does not
  automatically reclassify every mark that shared its doubtful predicted class.
  Authored and accepted device mappings remain intact.
- Source tracing, contact evidence and bounded wiring recovery also inspect the
  uncertain marks. A wrong homerun label no longer categorically excludes an
  outlet-chain location from those stages. A connection still needs existing
  source-ink evidence; this does not assign an outlet class or invent a circuit.
- `chromatic_walls.py` v5 bounds thinning work by an isotropic, mask-derived
  integer scale. Measurements remain in source pixels. Compact blob skeleton
  branches are excluded by band aspect before consolidation. This addresses the
  mechanism by which large filled areas exhaust the previous thinning pass and
  leave the weaker base-wall proposals. No image identities or drawing-specific
  coordinates are used; heights, units and electrical standards are unchanged.
- Homerun legends are available in both placement pickers under circuit markers.
  They remain routing annotations rather than mounted products.

New analysis results use the revised configuration hashes. Existing candidate
records are immutable and have not been rewritten. Reanalysis is required to
obtain new wall proposals and classification warnings; existing saved designer
corrections have not been replaced.

## Saved annotation data

Run `backend/.venv/Scripts/python.exe scripts/capture_reviewed_draft.py
--floor-plan-id ID [--review-id ID]` from the repository root to capture an existing
saved review. The command performs no database writes, inference or training.

Review 291, revision 5, of floor plan 9434 was captured under the ignored private
`storage/training/reviewed-drafts/` directory. Its manifest records nine positive
device point annotations, 12 rejected model observations, 21 retained walls,
seven rejected walls, one room and five observed wiring paths. The exact review,
candidate, normalized source pixels and catalog legend identities are included
with hashes. Rejected observations are not labeled empty background. Generated
routing is excluded from observed wiring truth.

The review is incomplete and has no dataset approval. The capture therefore has
`training_ready: false`, `production_approved: false` and an unassigned split.
Point annotations are not converted into fabricated detector boxes. No serving
code loads this archive to substitute a known layout for an uploaded image.

## Acceptance status

| Criterion | Status | Evidence |
| --- | --- | --- |
| Corrections saved as separate data | PASS | Capture completed; six file hashes/lengths match the manifest, exact candidate/review hashes match |
| Private data excluded from Git | PASS | `git check-ignore` confirms capture manifest is ignored |
| Frontend compiles | PASS | Vite production build completed; existing large-chunk warning remains |
| Python syntax | PASS | AST parsing of the changed/new Python modules |
| Homerun placement and uncertain-source presentation | NOT TESTED | Implemented; manual interaction verification left to user |
| New-upload wall geometry and detection accuracy | NOT TESTED | No inference or accuracy evaluation run |
| Training or production model promotion | NOT PERFORMED | No model weights changed; capture remains review-only |

No tests were written or run for this task, as requested. A passing build and
syntactic checks do not establish detection accuracy on unseen floor plans.

## Follow-up: completion-report validation regression

Analysis 24409 used the same normalized lighting image as the previously
completed analysis 24400. Read-only replay isolated the failure after source
extraction, during wiring recovery finalization. The engine emitted
`targeted-source-recovery-v5`, but `WiringRecoveryReport.version` accepted only
v1–v4. Its final checkpoint contained valid geometry; constructing the v5 report
raised a Pydantic `literal_error` at `version`. Automatic retries repeated that
deterministic failure.

The contract now explicitly accepts v5 in addition to all four historical
versions. Unknown versions are still rejected. The safe server diagnostic also
records bounded validation rule codes and schema field locations, excluding
input values, exception contexts and private paths. No score, checkpoint,
geometry algorithm, electrical standard or existing analysis record was
changed by this follow-up.

The exact failed-job checkpoint now finalizes and round-trips through the strict
payload schema. Six existing candidate records (325–330, all recovery v4) also
validate with their original hashes intact. The running backend's OpenAPI
reports the v1–v5 enum and its health endpoint responds successfully. These are
diagnostic checks on actual records, not new test files or an accuracy claim.

The normal processing workflow was used to retry failed analyses 24409 and
24410 as jobs 24413 and 24414. Historical failures remain in the audit history;
original scans and designer reviews are preserved. Diagnostic artifacts and
integrity tracking are stored under the ignored private directory
`storage/previews/analysis-24409-validation/`.

Follow-up acceptance results:

- **PASS:** jobs 24413 and 24414 completed through the normal fenced worker and
  persisted strictly validated v5 results (interpretation runs 333 and 331).
- **PASS:** the two original-file hashes and five existing saved review hashes
  remain unchanged. Earlier failed-job history is retained.
- **PASS:** the current backend exposes v5 alongside v1–v4; six actual historical
  v4 candidate records still validate with matching stored hashes.
- **PASS:** Python syntax and scoped whitespace checks. No frontend change or
  frontend rebuild was needed for this follow-up.
- **NOT TESTED:** recognition accuracy and manual workspace interactions. No test
  files were written and no test suites were run; verification used actual
  failed-job data and the resulting replacement analyses.

## Follow-up: preserve successful scans and remove placeholders

The user requested that the current `power-layout.png` and `LIGHTING.png`
results remain untouched. Those candidate records (335 and 331) retain their
exact original hashes, with no new review revisions written to either record.
No new analysis was requested for either protected plan by this maintenance.

The v5 wall reduction had also affected a previously successful lighting scan:
`4-lightinglayout.jpg` went from 37 wall candidates to 10. Chromatic wall
extraction v6 now runs the original native thinning first. Isotropic reduction
and compact-blob filtering run only when native thinning exceeds its bounded
budget. A source-only diagnostic on this lighting scan returned 37 walls again.

For the current 4lightinglayout draft, review 294 on run 338 restores the 37
segments from historical run 325 after verifying identical normalized-source
hashes and coordinate frames. The newer raw wall candidates are retained as
rejected draft observations. Historical raw candidates are not rewritten or
removed. This is an explicit draft restoration, not detector lookup by filename,
training truth, final layout approval, or an automatic restoration for new files.

The annotation-dominance policy now excludes its unreliable marker proposals
from the active symbol collection before wiring extraction. It no longer makes
unclassified placeholder devices. Original model identities, scores and bounds
remain in diagnostics marked `training_target: false`. The temporary frontend
placeholder label is removed; unresolved legacy placeholders are rejected in
the draft view while explicit designer corrections are retained.

A proposed persistent cleanup that included a power-plan record was rejected by
automatic approval review. The operation was narrowed to the authorized
4lightinglayout restoration; no persistent power-plan cleanup was executed.

Acceptance for this follow-up:

- **PASS:** 37 restored walls in the saved 4lightinglayout draft; its historical
  37-wall source candidate and the earlier 10-wall candidate retain their hashes.
- **PASS:** protected current power and LIGHTING candidates and review counts
  unchanged.
- **PASS:** read-only exclusion diagnostic retains three device proposals and
  moves 18 unreliable marker predictions to diagnostic-only records.
- **PASS:** Python syntax, provenance-parameter bounds and frontend production
  build; the existing large-chunk build warning remains.
- **NOT TESTED:** manual workspace interactions and unseen-plan accuracy. No
  test files were written and no test suite was run.

Private preservation snapshots and results are under the ignored directory
`storage/previews/detection-preservation/`.
