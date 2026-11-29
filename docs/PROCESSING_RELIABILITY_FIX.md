# New-upload processing reliability

Updated November 5, 2026.

## Confirmed cause

The reported `test1.jpg` upload had six failed attempts across two analysis jobs.
Its registered normalized raster is 3264 by 3180 pixels. A read-only reproduction
completed baseline geometry and trained symbol detection, then raised
`WallDetectionError(THINNING_BUDGET_EXCEEDED)` in optional chromatic wall
refinement. Dense filled areas in the colour mask exceeded the existing bounded
128-round thinning operation. The generic exception handler discarded the run,
and identical retries repeated the same failure.

This is a reproducible processing failure, not a measurement of model
overfitting or accuracy on unseen plans.

## Changes

- Chromatic wall refinement catches that specific resource-budget exception.
  It retains the existing proposals, marks the document partial and adds the
  `chromatic_wall_budget_exceeded` review warning. Other exceptions still
  propagate. The thinning limit remains bounded; no unfinished skeleton or
  replacement geometry is published as a successful refinement.
- The refinement is versioned `chromatic-structural-bands-v4`. Raster provider
  fingerprints now include its full configuration, and CV candidates record its
  version. Existing saved runs and failed-attempt history remain intact.
- Processing status/history responses use the last attempt's safe failure code
  and stage to provide useful guidance and an analysis number. Raw exception
  messages, paths and database details are not exposed.
- Unexpected worker failures log the job, attempt, exception class and source
  code basename/line. Resource and output-validation failures receive specific
  codes without logging their private exception payloads.

The handling applies by stage and exception type to all uploads. Production
code contains no special case for this file, its name or its project identifiers.
No model training, class changes or detection-threshold changes were performed.

## Recovered upload

The original failed upload was retried through the normal configuration-pinned,
lease-fenced service as analysis **24404**, floor plan **9434**.

- Execution: **completed**; candidate document: **partial**, requiring review.
- Proposals: **16 walls**, **12 symbols**, **0 observed wiring routes**.
- Original-file hash: unchanged.
- Checkpoint and dataset: identical to the earlier successful analysis used for
  comparison; detector artifact verification passed.
- Detection score threshold: unchanged.
- The colour-refinement limitation remains visible in candidate warnings.

Wiring remains unresolved on this scan. Processing completion does not establish
that every device or connection was detected correctly. No annotated held-out
accuracy evaluation was performed and no new upload was used as training truth.

## Verification

- PASS: Python compilation for the changed modules.
- PASS: read-only reproduction before the fix identified the thinning exception;
  the same source subsequently completed the CV stages without pixel mutation.
- PASS: full processing, candidate validation and persisted retry of the real
  upload, preserving its original and previous attempts.
- PASS: 27 existing source-scope and source-evidence-refinement checks. The
  existing provenance version assertion was updated from v3 to v4; no new test
  files were added.
- PASS: read-only current-schema API checks for completed status, newest-first
  job history and sanitized failure guidance, using the authorized project-owner
  dependency. These requests performed no mutations.
- FAIL / harness limitation: the older status/history API suites produced
  12 failures and 8 setup errors. The isolated verification database is missing
  11 existing application tables, including account-access/authentication tables;
  old OpenAPI expectations also assume an earlier route inventory. Authentication
  and setup fail before the changed response projection. Those unrelated schema
  and fixture changes were not folded into this fix.
- PASS: verification storage/database isolation; its data tables were empty
  again after cleanup. Application originals and model artifacts were retained.
- NOT TESTED: quantitative generalization/overfitting and complete wiring accuracy.

## Files

- `backend/app/ai/floor_plan_interpretation/chromatic_walls.py`
- `backend/app/ai/floor_plan_interpretation/scoped_analysis.py`
- `backend/app/services/interpretation_processing_service.py`
- `backend/app/services/processing_job_service.py`
- `backend/app/api/routes/processing.py`
- `backend/tests/test_source_evidence_refinement.py` (existing version reference)

Private reproduction artifacts and the retry result are stored under
`storage/previews/processing-reliability-2026-11-05/`, outside the public dataset.
