# Symbol detection on complex raster floor plans: improvement plan

Status: written 10 December 2026, updated 15 December 2026. SD0 (baseline
and frozen split), SD1 (inference envelope, GPU) and SD2 (scan cleanup) are
measured; their accuracy acceptance waits on approved labels. SD6
pre-labelling for the training set and the SD3 dataset and training
pipeline were built on 15 December 2026. No model was trained or
downloaded. With your approval, the shared dataset was
downloaded on 11 December 2026 to the private data root, outside Git (§2). Numbers
about the current system come from repository code and the progress ledger.
Outside claims carry a source number from [§12](#12-sources). Sources marked
*(abstract only)* or *(not re-verified)* were not read in full; check them
before quoting them in the thesis.

Scope: the development YOLO path (`power80`) that proposes electrical symbols
for Designer review. This plan does not change the AGENTS.md rules. Every
proposal stays a suggestion, production uploads never train a model, and
classes come only from the approved legend.

---

## 1. Summary

The detector fails on very complex scans for five reasons, roughly in order
of impact:

1. **Symbols reach the model at too few pixels.** Every file in the shared
   dataset is a phone capture of at most 3264 px, and device glyphs measure
   only about 12–25 px (§2). For large CAD exports the pipeline also shrinks
   any page above 4096 px, so symbols lose still more. The tiny-object
   literature puts the failure zone below about 12–20 px [5][6][1].
2. **Training does not match the real pages.** The detector learned from
   legend glyphs pasted onto clean backgrounds, with almost no augmentation.
   On real pages it misses symbols, with scores of 0.03–0.4 on glyphs it scores
   0.99 on in isolation. This is the failure SynthPID reports for randomly
   scattered templates [24].
3. **Partially labelled pages teach the model to ignore real symbols.**
   Ultralytics treats any unlabelled symbol as background [27].
4. **Hard caps cut off dense pages.** Only the first 200 detections per page
   are kept, and a page that needs more than 500 tiles fails outright.
5. **One closed-set head carries all 80 classes.** Adding classes caused
   forgetting, and look-alike classes get confused.

The main recommendations, each a ticket in §7:

- **SD0: measure first.** Build a frozen test set split by project and take a
  per-class baseline of `power80` before changing anything. Nothing is
  measured on independent projects today.
- **SD1: fix the inference envelope without retraining.** Tile at native
  resolution or at a fixed symbol scale. Apply the page cap after fusion and
  raise it to 1000 or more, with a visible warning. Run on the GPU. Replace
  the tile-count failure with a time budget; this needs your decision.
- **SD3: retrain the way it will be used.** Train on the same tiles used at
  inference [1][2], on fully labelled tiles only. Add 90° rotation, flip and
  scale augmentation and an optional stride-4 (P2) head [8].
- **SD4: split finding from naming.** A one-class "symbol" proposer, followed
  by a classifier that compares each crop with that drawing's legend
  glyphs [18][19]. A new legend then needs no retraining, and the legend
  defines the classes (AGENTS.md §11).
- **SD5 and SD7 come after SD4.** SD5 adds context-aware synthetic data
  [24]. SD7 is an optional local VLM verifier, which must beat the cheaper
  classifier on look-alike pairs [31][32][33][35].

`power80` stays the default until a candidate passes the release gate in §7.
Rollback is one configuration value (§10).

---

## 2. Shared dataset inventory

The shared Google Drive folder ("FLOOR PLAN DATA SETS") was first inspected
read-only in the built-in browser. With your approval, all 74 files were then
downloaded unchanged on 11 December 2026 to
`D:/VED-private/shared-datasets/floor-plan-data-sets-20261211/`, under the
same private root that `.env` uses. That
folder is outside the repository. It has the originals plus a private
`manifest.json` with each file's Drive ID, SHA-256, size, format, EXIF and
perceptual hash. File names are left out of this document because some could
identify clients.

| Item | Observation |
|---|---|
| Structure | One flat folder, no subfolders |
| Files | **74**, all JPEG, RGB (no PNG, no PDF); all 74 downloads decoded without error |
| Capture | **All 74 are phone captures:** the EXIF device field names a phone scanner app. None are CAD exports or flatbed scans. Embedded DPI tags are 72 or 96, so they carry no paper-scale information |
| Grouping | Numbered sets 1–27, plus 6 untitled scan pages |
| Legend sheets | 28 (one per set; one set has two) |
| Layout sheets | 40: 6 lighting, 6 power, 6 system or grounding-system, 2 datacom, 1 data/telephone, 1 CCTV, 2 security/CCTV, 1 general electrical, 9 generic layouts, 1 wall-finishes, 5 unlabelled |
| Resolution: layouts | Longest edge 2,512–3,264 px (median 3,254); shortest edge 1,160–2,868 px (median 2,138); 3.8–9.3 MP (median 6.3); 31 of 40 portrait |
| Resolution: untitled scans | Longest edge 2,840–3,264 px; 4.8–7.7 MP |
| Resolution: legends | Longest edge 1,380–3,264 px (median 2,512); 1.5–6.0 MP |
| Above 4096 px | **None.** The 4096 px normalization cap never applies to this dataset |
| Duplicates | No exact duplicates (SHA-256); no near-duplicate pairs (perceptual-hash distance ≤ 6) |
| File sizes | Legends 231 KB–1.4 MB; layouts 480 KB–2 MB; scans 0.9–1.7 MB; 71 MB in total |
| Symbol size (spot check) | On two layouts at native resolution: device glyphs about **12–25 px** across, text about 14–15 px tall. One sheet works out to about 93 px per metre of building |
| Capture defects seen | Fold creases, shadows, uneven lighting, speckle noise, blue/purple ink, perspective, hatching, furniture, grid lines, dense text |

The symbol sizes come from a visual spot check of two sheets. SD0 replaces
them with per-page measurements from the reviewed labels.

What this means for the plan:

- **Capture resolution is the limit for these files.** Nothing in the
  pipeline shrinks them. A 12–25 px glyph becomes 15–31 px at model input
  after the 256 → 320 tile enlargement. That sits at the tiny/small boundary
  in [6]. Enlarging tiles further (for example 256 → 512) and adding a P2
  head (SD3) are the remaining levers. Both need training at the same scale.
- **Better captures would help most.** Ask VED for 2–4 overlapping photos per
  sheet, or flatbed or 300-dpi scans, for new data. That roughly doubles
  glyph pixels. This is a data-collection request, not a code change.

- **Grouping.** Each numbered set is a natural project group. The untitled
  scans must be assigned to a group, or excluded, before any split. Near-
  duplicate captures must share a group.
  `backend/app/ai/floor_plan_interpretation/corpus_intake.py` already
  computes a perceptual hash that can find them.
- **Out-of-catalog symbols.** CCTV, security, data and grounding layouts carry
  low-voltage symbols that may not be in the approved VED catalog. They are
  not new classes. Until the legend administrator approves entries, their
  symbols are out-of-catalog.
- **Negatives.** The wall-finishes sheet is a candidate source of
  non-electrical negative tiles, but only after a reviewer confirms that.
- **Overlap with existing data (checked 11 December 2026, by SHA-256).**
  - **23 of the 74 files are already `power80` training images,** all of
    them layouts. They appear under `images` and `reviewed_targets` in its
    lineage manifests (`symbol-quality-20260929-v2`, `switch-real-20261004-v2`,
    `power-quality-20261007-column-v5`).
  - This matches the "original 23 pages" replay in the progress ledger. The
    shared folder is largely the source of the existing training data.
  - Only 9 sets (15 layout pages) contain no `power80` training page.
  - 6 of the files are also in the app's upload store under
    `D:/VED-private/app-storage/uploads`.
  - Consequence: only those 9 clean sets can measure `power80` on unseen
    projects (§7, SD0).
- **File type.** The reported failures were on PNG uploads, but this folder
  is JPEG phone captures. Both pass through the same normalization (§3), so
  the plan covers both. The 4096 px cap matters only for large PNG or CAD
  exports. JPEG adds compression artifacts around thin lines.

---

## 3. Current detector (as implemented)

| Stage | Behavior | Where |
|---|---|---|
| Normalization | Shrinks to at most **4096 px** on the longest edge (Lanczos) | `backend/app/services/image_normalization.py` (`DEFAULT_MAXIMUM_DIMENSION`) |
| Call site | Detector runs on the normalized image, cropped to the drawing region when one is selected | `backend/app/services/interpretation_processing_service.py` (`_interpret_cv_scope`) |
| Tiling | **256 px** tiles, stride **192** (64 px overlap), each enlarged to model input **320**. A second grid offset by 128 px is added only if both grids fit within **500** tiles. Over 500 tiles → `EXPERIMENTAL_TILE_LIMIT` (job fails). Pages over 10,000 px or 60 MP are refused | `backend/app/ai/floor_plan_interpretation/experimental_symbol_detector.py` |
| Inference | Ultralytics YOLO on **CPU**, batch 8, `max_det=100` per tile | same file |
| Rotation | `power80` runs the page at four quarter turns, then picks one view by cross-view agreement (4× the tile inferences) | `backend/app/ai/floor_plan_interpretation/orientation_consensus.py` |
| Lighting detail pass | Dense lighting pages may re-run with 320 px tiles, stride 160, if within the tile cap | `backend/app/ai/floor_plan_interpretation/multiclass_symbol_detector.py` (`_locate_context`) |
| Fusion | Same-class IoU-NMS 0.5, a nested-box rule, a seam-fragment rule, and fusion of identical legend descriptions | `backend/app/ai/floor_plan_interpretation/experimental_symbol_detector.py` (`fuse`); `backend/app/ai/floor_plan_interpretation/legend_equivalence.py` |
| Cap | Keeps the first **200** fused candidates and flags the page `partial` | `backend/app/ai/floor_plan_interpretation/experimental_symbol_detector.py` (`MAX_CANDIDATES`) |
| Threshold | Score **0.50**, uncalibrated | `backend/app/ai/floor_plan_interpretation/multiclass_symbol_detector.py` (`THRESHOLD`) |
| Review safeguards | Pages dominated by marker detections get flagged and those detections excluded | `backend/app/ai/floor_plan_interpretation/symbol_quality.py` |
| Training | CPU, input 320, at most 20 epochs. **Mosaic, mix-up, copy-paste, flips, rotation, translate and scale all 0.** Partial-label mode masks unreviewed pixels | `scripts/train_symbol_detector_dev.py`; `backend/app/ai/symbol_detection/partial_label_training.py` |
| Profiles | `power80` (default), `lamps80`, `original56` | `backend/app/core/config.py` (`development_symbol_profile`); `.env.example` |
| Evaluation contract | Precision, recall, F1, count error, center error; `project_split_leakage_zero`; a `sealed_test` split | `scripts/score_labelling_set.py` over approved labelling sets (the VLM-era `gold_evaluation.py` was retired on 16 December 2026) |

A note on the 500-tile cap: you chose the 500-window allowance yourself
(the old U1 hardware and privacy baseline (in Git history), "September 28 development-only
detector allowance"). Changing it needs your approval. This plan does not
assume it.

---

## 4. Failure analysis

Evidence: progress-ledger entries in the old VLM progress log (in Git history),
the old detection corrections note and the old "Development symbol-quality
experiments" section of `backend/README.md` (both in Git history), and the code
in §3.

### F1. Symbols are too small when they reach the model

- **Phone scans.** Every file in the shared dataset is a phone capture of at
  most 3,264 px. A spot check measured device glyphs at about **12–25 px**
  (§2). These pages are not shrunk further; the limit is the capture itself.
- **Large CAD exports.** A 300-dpi A1 raster is about 7,000 × 9,900 px. The
  4096 cap scales it by about 0.41, so a 30 px symbol becomes about 12 px
  before tiling.
- **Literature.** TinyPerson treats under 20 px as "tiny", with the hardest
  band at 2–8 px [6]. SNIP and Scale Match show that detectors degrade when
  training and test object scales differ [5][6]. Downsampling aliasing hurts
  tiny objects most [7]. On xView, full-image inference at reduced resolution
  gave 0.1–0.5 small-object AP50, against 11.9–14.9 with native-resolution
  slicing [1].
- **Ledger.** "Small switches missed" on complete reference pages: 16/40 and
  10/22 class+location.

### F2. Training composites do not look like real pages

- **Ledger.** On the same symbol, native in-context scores were far below
  composite scores: special-purpose outlet 0.026 vs 0.9998; antenna 0.44 vs
  0.93; automatic-door switch 0.19 vs 0.79. Isolating glyphs from their
  surroundings also changed the scores of older classes.
- **Literature.** SynthPID found that scattering templates at random reached
  about 33% accuracy, while structure-aware synthesis reached 63.8% and came
  within 8 points of real data. They name placement, not appearance, as the
  cause [24]. DETR trained on synthetic P&IDs still left a "considerable" gap
  to real drawings [26].
- **Augmentation.** None is enabled in `scripts/train_symbol_detector_dev.py`, so the
  model never sees scale, rotation or context variation in training.

### F3. Partial labels teach the model to suppress real symbols

- Ultralytics expects every instance in a training image to be labelled, and
  says partial labelling will not work [27].
- The project already masks unreviewed pixels in partial-label mode. That is
  the right idea, but it makes most of each page unusable. The pages that do
  count are the dense, cluttered ones the model most needs.
- Rejected detections on partly reviewed tiles are not safe negatives
  (`scripts/prepare_detector_review_queue.py` already refuses to treat them
  as negatives).

### F4. Caps and limits break dense or large pages

- **200-candidate cap.** It is applied after fusion, but before the Designer
  sees the page. The Ultralytics default is 1000, with advice to raise it for
  dense scenes [2]. On busy sheets the lowest-scoring true symbols are lost,
  and the page shows a `partial` warning.
- **Per-tile cap.** `max_det=100` per tile is not binding at 256 px.
- **Tile limit.** The 500-tile limit fails the job outright instead of
  degrading. A 4096 × 4096 page needs 441 standard tiles, so the second grid
  is skipped. The four rotations multiply cost: about 1,764 tile inferences
  per page, all on CPU.
- **Measured on the shared phone-capture set (SD0, 11 December 2026):** no
  page hit either limit. All 46 pages were 0/46 truncated and 0/46 tile-limit
  failures, with at most 126 proposals per page. F4 therefore matters for
  large PNG or CAD exports, not for these captures. Cost is still high: median
  39 s and up to 67 s per page on CPU.

### F5. One closed-set head and look-alike classes

- **Ledger.** Adding reference classes caused forgetting: smoke detector 0.987
  → 0.357, a homerun class 1.000 → absent. Outlet clusters were misread as
  homerun markers with scores above 0.99.
- **SkeySpot.** On 45 scanned electrical plans [14], frequent classes reach
  81 mAP50, but rare classes collapse (track light 21 mAP50 from 3 training
  instances) and similar socket/switch classes get confused.
- **Cost of a closed set.** Each new legend means new head rows and
  retraining, which is where forgetting starts.

### F6. False positives from text, tables, furniture, hatching and wall edges

- **Ledger.** Recorded repeatedly; precision has never been scored on a fully
  labelled page.
- **Why small tiles make this worse.** Very small tiles raise recall but
  lower mAP through background false positives. On VisDrone, 320 px tiles
  lowered mAP on 4 of 5 models [2].

### F7. Nothing has been measured on independent projects

- Every ledger result is same-source replay or partly annotated development
  data, with precision and independent accuracy left unscored.
- Without a frozen test set split by project, no change in this plan can be
  shown to help. That is why SD0 comes first.

---

## 5. What the research supports

| Topic | Finding | Use here |
|---|---|---|
| Sliced inference | Sliced inference alone added 5–7 AP. Training on slices as well gave 12.7–14.5 AP in total [1]. Overlap adds small-object hits and some false positives [1]. Ultralytics now has a native `tile` option for train, val and predict, with seam rules and no full-image pass [2]; its SAHI guide is deprecated [3]; the standalone library remains [4]. A floor-plan YOLO study also trained on tiles [17] | Keep tiling, but **train on the same tiles** (SD3). A full-image pass is not needed: symbols are uniformly small, and it slightly hurt small-object AP on xView [1] |
| Tile size | `tile=640` beat plain 640 by 6.2–8.2 mAP. `tile=320` lowered mAP on 4 of 5 models via false positives. On DOTA, `tile=1024` beat `imgsz=4096` by 2.7–3.3 mAP with less memory [2] | Test 256 / 384 / 512 / 640 tiles on the validation projects (SD1, SD3). Keep overlap ≥ the largest symbol |
| Scale | Train and test at the same object scale [5][6]. Avoid aliasing when shrinking [7] | Resample each page to a **target symbol size**, not a fixed 4096 cap; use area interpolation when shrinking (SD1) |
| Tiny-object heads | Ultralytics ships `yolov8-p2.yaml` (stride 4) [8]. Papers report a few mAP points from P2 heads on VisDrone [9][10][11] *(snippets only)* | Optional P2 variant in SD3 |
| Apache-2.0 alternatives | D-FINE N/S (4M / 10M params) [12] and RT-DETRv2 [13]. No source shows them beating P2-YOLO on tiny objects | A licence option, not an accuracy win (§9) |
| Rotation | One electrical-plan study trained with rotation augmentation [14]. No source measures a test-time 4-rotation ensemble on drawings. Oriented boxes (OBB) suit elongated objects at arbitrary angles [15] | Rotation augmentation in training; keep the 4-turn ensemble only if it still adds recall (SD3) |
| Legend as query | Recent work detects "a symbol" first, then names it by matching to legend glyphs [18][19]; one-shot P&ID recognition [20]; few-shot symbol detection with under 10 examples per class [21] *(abstract only)* | SD4 |
| Open-vocabulary detectors | YOLOE visual prompts [22] and DETR-ViP / T-Rex2 [23] report only natural-image results. T-Rex2 may be API-only *(not re-verified)*, which would break the local-only rule | At most a side experiment inside SD4 |
| Synthetic data | Context-aware placement matters most. Gains flatten after about 400 synthetic images [24]. Synthetic data alone leaves a gap [26]; earlier synthetic P&ID sets scattered templates [25]. Copy-paste helps rare classes [28] *(not re-verified)* | SD5, after SD4, as pretraining only |
| Hard negatives | Ultralytics suggests 0–10% background images [27]. Online hard-example mining (OHEM) [29]. No drawing-specific study | Use rejected detections only from **fully reviewed** tiles (SD3) |
| VLMs on drawings | Frontier and 72B models are "not yet suitable for autonomous deployment" on blueprint symbols [31]. Symbol questions score 0.40–0.55 versus 0.95 for text [32]. The best model counts symbols 59.3% correctly [33]. Feeding detector output to a VLM helped counting [34]. Self-reported confidence is overconfident [35][36] | VLM only as an optional verifier of crops (SD7). Never as detector or confidence source |
| Small VLM on 4 GB | Qwen2.5-VL-3B at 4-bit is about 1.8 GB, plus about 1.3 GB for its vision projector [38] *(community figures)*. Visual tokens are bounded by image size [37] | Borderline; must be measured (§9) |
| Scan cleanup | Results on the DIBCO document-binarization benchmarks vary by year [39]. Sauvola-type thresholding [40]. Dewarping gave mixed OCR gains [41]. Preprocessing is under-studied for drawings [42] | Each step is an ablation, never assumed to help (SD2) |
| Public datasets | FloorPlanCAD [43][44], ArchCAD [45] and CubiCasa5K [46] cover architectural symbols, not electrical devices, and are non-commercial. SkeySpot/DELP (45 plans, 34 electrical classes) is available to academics on request only [14] | No public substitute for VED data. Optional pretraining only, with the licence recorded (§8) |
| Evaluation | Split by group [47]; leakage in at least 294 papers [48]; Wilson intervals [49]; cluster bootstrap [50]; IoU is unstable for tiny boxes [51]; COCO `maxDets` and "small" bins [52]; calibration of detector scores (D-ECE) [53] | §8 protocol |

---

## 6. Recommended approach

```text
Original upload (unchanged, AGENTS.md §8)
 └─ Detection view (derived, recorded transform)       SD1, SD2
     • page quad/perspective fix (phone captures only, user-confirmable)
     • resample page to a target symbol size, not a 4096 cap
 └─ Tiled high-recall proposer at native scale          SD1, SD3
     • train = infer tile geometry; rot90/flip/scale augmentation
     • stage 1: the current 80-class head; later a one-class "symbol" proposer (SD4)
     • cap applied after fusion, raised, never silent
 └─ Legend-conditioned classifier                       SD4
     • crop embedding vs this drawing's approved legend glyphs + approved crops
     • reject option → "needs_review", never an invented class
 └─ (optional) local VLM multiple-choice verifier        SD7
 └─ Designer review: unchanged; all proposals unresolved until reviewed
```

Why this order:

- SD1 and SD3 address the measured cause of failure (scale and context)
  inside the stack that already works.
- SD4 removes the closed-set head as the main source of forgetting and of
  confusion between legends.
- Synthetic data and VLMs have the weakest evidence on drawings, so they
  come last and only behind measured gates.

---

## 7. Phased tickets

Every ticket follows AGENTS.md §32–§34: one responsibility, a stopping point,
and every acceptance line reported as PASS / FAIL / NOT TESTED / BLOCKED.
All metrics come from the **frozen test set split by project** (§8),
unless the ticket says it uses the validation projects. Thresholds are
tuned only on validation projects.

### SD0: Frozen evaluation set and baseline (no model change)

- **Done (11 December 2026):** the shared files were downloaded unchanged to
  the private root with a SHA-256 manifest. Native resolutions were measured
  (§2).
- Intake through the existing corpus path (`scripts/intake_vlm_corpus.py`),
  then deduplicate against the existing corpus and the training manifests by
  hash. Any set with a page in a model's training data goes to train, never
  to test.
- Assign a `project_group_id` per drawing set. Select a test split by project
  with labelling sets (`scripts/register_labelling_set.py --split …`). Aim for 6–8 test projects,
  stratified by power, lighting and systems.
- The shared set has no clean CAD or PNG exports. Add at least two clean-
  export test projects from other approved sources, so the large-PNG failure
  is also measured.
- VED reviewers fully label every test page: every symbol, each box with its
  legend entry; out-of-catalog symbols marked as such.
- Measure symbol pixel size per page from the labels: median and 10th
  percentile of the glyph's short side.
- Run `power80` unchanged over the test set with
  `scripts/evaluate_reviewed_plan_detector.py` or its successor. Log tile-limit
  failures, 200-cap truncations, run time and per-class results.

| Acceptance | Metric |
|---|---|
| Split integrity | `project_split_leakage_zero` PASS; test manifest hash frozen |
| Coverage | ≥ 30 test instances for each class claimed (else reported as "insufficient support"); ≥ 6 test projects |
| Baseline | Per-class P / R / F1 at 0.50 with Wilson 95% CI; AP50; per-class count error; truncation and tile-limit counts |
| Privacy | No drawing, name or crop in Git; `git status` clean apart from docs |

#### SD0 progress (11 December 2026)

Done without labels, database or training. Results and the runner script are
in the private folder
`D:/VED-private/shared-datasets/floor-plan-data-sets-20261211/`:
`sd0-baseline-power80-20261211/` and the split files.

- **Operational baseline.** Unchanged `power80` ran exactly as served: app
  normalization, full page, four-turn consensus, CPU, score 0.50, checkpoint
  SHA-256 `2800866…6aaa`. It covered all 46 layout and untitled-scan pages.
  - Processing: 46/46 completed; 0 downscaled by normalization; 0 truncated
    at the 200 cap; 0 tile-limit failures; all 46 pages used the second tile
    grid (175–450 tiles).
  - Proposals: 2,489 in total, from 46 distinct classes; median 52.5 per
    page (range 5–126).
  - Time: median 39 s per page (range 22–67 s), 29.5 min for all 46.
  - Orientation: turn 0 was selected on 39 pages, turn 2 on 5 and turn 1 on 2.
- **Plausibility flags (not accuracy).** None of these proposals have labels
  yet, but several patterns look wrong and must be checked in review:
  - The non-electrical wall-finishes sheet got 39 proposals, 31 of them
    circuit/homerun marks.
  - The grounding-system sheet got 36 smoke-detector and 25 lighting
    proposals.
  - Smoke-detector classes total 461 proposals, 282 of them on generic
    layouts.
  - Circuit/homerun marks are the largest proposal family overall: about 816
    of 2,489.
- **Project split.** Each numbered drawing set is one project group.
  - *First split (withdrawn).* Sets were sampled into three strata with seed
    20261211: lighting and power, systems / low-voltage, and general layouts.
    It had 6 test sets and 11 test pages. You approved it on 11 December
    2026, but **8 of its 11 test pages turned out to be `power80` training
    images**, so it would have measured replay, not unseen projects. The
    record `sd0-split-approved-20261211.json` is kept unchanged, with a
    `.SUPERSEDED.txt` note beside it.
  - *Split v2, approved by the project owner on 11 December 2026.* The record
    is `sd0-split-approved-v2-20261211.json` (SHA-256 `f139847…e301`). At
    approval, 0 test or validation pages were found in `power80`'s training
    manifests. Test and validation sets come only from the 9 clean sets.
    - Test: 6 sets, 8 layout pages: the only clean lighting/power set, both
      clean systems sets, and 3 general sets drawn with seed 20261211.
    - Validation: 3 sets, 7 pages.
    - Training: the 16 sets in `power80` lineage, 25 pages.
    - Lighting/power has a single clean test set, so its per-class results
      will rest on few instances.
    - One test page (the set-23 datacom layout) appears in other, non-`power80`
      development folders (`reviewed-plan-training-20261014`, symbol-crop
      sets). It is clean for `power80`, but any future model must be hash-
      checked against the test and validation pages before it is evaluated.
  - The 6 untitled scans contain no `power80` training page. On 16 December
    2026 the project owner excluded them as unreliable and too damaged to use.
    They are in no labelling set, split or dataset. The files stay unchanged in
    the private data root in case better copies replace them later.
  - Test pages and their legends are never used for training, tuning, class
    design or synthetic backgrounds. A test legend may be used only as
    runtime input (SD4).
  - Still open: VED confirmation that the numbered sets are distinct
    buildings, and registering the split in the database-backed gold
    manifest.
- **Labelling worklist.** `sd0-test-labelling-worklist-v2.md` lists the 8
  test layout pages and 6 legend sheets VED must label. The worklist for the
  withdrawn split was renamed `.SUPERSEDED.md`. The rules:
  - every symbol gets a box with its exact legend entry
  - out-of-catalog symbols are labelled as such, never as new classes
  - unreadable areas are marked as ignore regions
  - labelling starts from scratch, not from model proposals, so the test
    truth is not anchored to the model
  - Tool: **Admin → Symbol labelling** (added 11 December 2026). The
    workflow:
    - **Register.** `scripts/register_labelling_set.py` registers a split's
      pages. It hash-checks each page and copies it verbatim into private
      processed storage, and runs as a dry run unless `--commit` is given.
    - **Label.** Designers and Admins draw boxes, pick the exact catalog legend entry (or
      mark a symbol out-of-catalog), mark skip areas, and save append-only
      revisions. "Mark complete" flags a page as ready for approval.
    - **Approve.** An Admin or the assigned VED AI Dataset Approver can approve,
      only the latest complete revision, and never a revision they authored.
    - **Download.** "Download approved labels" exports approved pages only.
    - **Score.** `scripts/score_labelling_set.py` scores detector proposals
      against that export with the §8 matching rules.
    - Sealed test sets never show model proposals.
- **Data note.** Download names lack a `.jpg` suffix, which the app's
  extension check rejects. The runner therefore stages a hash-verified
  `<drive-id>.jpg` copy per page. The originals are unchanged.

SD0 acceptance as of 11 December 2026:

| Criterion | Status | Evidence |
|---|---|---|
| Shared files downloaded with hashes | PASS | 74/74 decoded; SHA-256 manifest |
| Operational baseline (time, truncation, tile limit) | PASS | 46/46 pages, figures above |
| Test split free of training pages | PASS (v2) | The first approved split failed: 8/11 test pages were in `power80` training data. v2, approved on 11 December 2026, has 0 by hash |
| Split integrity (`project_split_leakage_zero`, frozen gold manifest) | BLOCKED | The database-backed gold manifest needs MySQL, which is not running. The private root is restored at `D:/VED-private`. VED distinct-building confirmation is pending |
| Coverage ≥ 30 test instances per class | BLOCKED | No reviewed labels yet |
| Per-class P / R / F1, AP50, count error | BLOCKED | Needs VED full-page labels of the test pages |
| Privacy | PASS | Only this document changed in Git |

### SD1: Inference envelope (no retraining)

- Make the **page cap** apply after fusion, default 1000 or more, and show a
  warning on the page whenever it is hit.
- Replace the **500-tile failure** with an explicit time and tile budget that
  degrades, for example by dropping the second grid first. This needs your
  decision because you set the cap.
- Replace the fixed 4096 normalization **for the detector view only** with
  resampling to a target symbol size, from the measured median glyph size or
  the legend glyph size. Use area interpolation when shrinking. The stored
  normalized artifact and the original upload are unchanged; the detector
  view records its transform.
- Optionally run inference on the **GPU**, with the CPU kept as fallback.
- Compare 256 / 384 / 512 tiles with the unchanged `power80` weights,
  keeping train-scale consistency in mind.
- Each change sits behind a configuration value included in the job
  configuration hash, so old results stay reproducible.

| Acceptance | Metric |
|---|---|
| No regression | No class recall drops beyond its Wilson CI versus SD0 |
| Recall gain | Pooled recall on phone-scan test pages ≥ SD0 + 5 points, **or** the ticket reports FAIL and keeps the old defaults |
| No silent truncation | 0 pages truncated without a visible warning; 0 jobs failed by the tile cap on the test set |
| Time | Median page time on the RTX 3050 reported; the budget is agreed with you before acceptance |

#### SD1 progress (11 December 2026)

Implemented, with every default reproducing the pinned detector. The
configuration hash for default settings is unchanged, verified against the
SD0 baseline record. Non-default values are added to the hash as
`inference_envelope`. The settings:

| Setting | Default | Effect |
|---|---|---|
| `DEVELOPMENT_SYMBOL_MAX_CANDIDATES` | 200 | Page cap after fusion; the existing `partial` warning still shows when it is hit |
| `DEVELOPMENT_SYMBOL_MAX_TILES` | 500 | Tile cap. Raising it is your decision (the cap was set in the old U1 hardware and privacy baseline (in Git history)); no degrade mode was added |
| `DEVELOPMENT_SYMBOL_TILE_SIZE` | 256 | Tile size 224–512. Non-default sizes use a stride of 0.75 × tile |
| `DEVELOPMENT_SYMBOL_DETECTOR_SCALE` | 1.0 | Resamples the detector view only, with area interpolation when shrinking and cubic when enlarging. Boxes map back to source pixels |
| `DEVELOPMENT_SYMBOL_DEVICE` | `cpu` | `cuda` / `cuda:0` / `cuda:1`. Using the GPU needs a CUDA build of PyTorch. The dev machine has `torch 2.15.0+cu132` since 11 December 2026 |

Code: `backend/app/ai/floor_plan_interpretation/multiclass_symbol_detector.py`
(`envelope`, `locate(rgb, envelope_overrides)`) and the tiler in
`experimental_symbol_detector.py`. Tests: `backend/tests/test_detector_envelope.py`.
`scripts/probe_detector_envelope.py` runs named variants over a split's pages,
reports run time, proposals and agreement with the baseline, and scores them
against an approved labelling export when one is given.

This machine now has an **RTX 2060 (6 GB)**. The U1 baseline describes an RTX
3050 (4 GB) laptop.

**Probe on the 8 SD0 test pages (CPU, no labels yet).** Results are in the
private folder `.../sd1-envelope-20261211/`. "Agreement" counts proposals that
match a baseline proposal of the same class at IoU ≥ 0.5.

| Variant | Symbol scale at model input | Proposals | Agreement with baseline | CPU time, 8 pages |
|---|---|---|---|---|
| baseline (pinned) | ×1.25 | 367 | — | 243 s |
| `tile384_scale150` | ×1.25, more context | 397 | 271 of 367 | 280 s |
| `scale150` | ×1.875 | 668 | 41 of 367 | 529 s |
| `scale200` | ×2.5 | 1,143 | 5 of 367 | 1,145 s |

No page was truncated and no page hit a tile limit in any variant.

What the probe shows:
- **What drives the change is the symbol size the model sees, not the extra
  context.** Same input scale with more context keeps about 74% of the
  baseline. Enlarging the view replaces almost every proposal.
- **The detector is highly scale-sensitive on these phone captures**, as SNIP and
  Scale Match predict [5][6].
- **A spot visual check on one sheet** (assistant inspection, not accuracy):
  - Baseline boxes fell mostly on text and annotation blocks, and missed a regular
    grid of small ceiling-fixture glyphs.
  - At ×1.5 the view boxed that fixture grid and fewer text blocks.
  - On another sheet the larger views multiplied circuit-marker proposals.
- **Whether ×1.5 is a real gain can only be decided by scoring** against approved
  labels:

```powershell
scripts/probe_detector_envelope.py --export <approved export> --variants baseline,tile384_scale150,scale150,scale200
```

SD1 acceptance as of 11 December 2026:

| Criterion | Status | Evidence |
|---|---|---|
| Options behind configuration; default hash unchanged | PASS | Hash `22f5ae0e…` equals the SD0 record; tests pass |
| No silent truncation / no tile-limit failures on the test set | PASS | 0 of 8 pages in every variant |
| No regression; recall gain of at least 5 points | BLOCKED | Needs the approved SD0 labels |
| GPU inference reproduces CPU | PASS | `DEVELOPMENT_SYMBOL_DEVICE=cuda:0`, RTX 2060, CUDA build `torch 2.15.0+cu132`: 367 of 367 baseline proposals matched; ×1.5 and ×2 views give the same counts as on CPU (668, 1,143) |
| Time budget | NOT TESTED | For 8 pages: 230 s on CPU vs 56 s on GPU at native scale; 1,145 s vs 256 s at ×2 (about 4–4.5× faster). The budget still needs your agreement |

### SD2: Phone-capture cleanup (derived view, ablation only)

- Candidate steps:
  - perspective correction from the page quad, with user-confirmable corners
  - background division to even out lighting
  - choosing the colour channel with the best contrast for blue prints
  - Sauvola binarization alongside a grayscale view
  - mild denoising
- Each step is a separate switch. Detections map back to source pixels
  through the recorded transform.

| Acceptance | Metric |
|---|---|
| Keep a step only if | Recall on phone-scan test pages improves and precision does not fall by more than 2 points, measured with the SD1 envelope |
| Integrity | Original bytes unchanged (existing `original_bytes_unchanged` check) |

#### SD2 progress (11 December 2026)

`backend/app/ai/floor_plan_interpretation/scan_cleanup.py` adds two
detector-view steps, both off by default:

- **`flatten`:** divides out uneven lighting. The paper background is estimated
  with a large morphological closing plus a blur.
- **`channel`:** keeps the single colour channel with the widest ink/paper spread,
  repeated to three channels because the model expects RGB.

Select them with `DEVELOPMENT_SYMBOL_CLEANUP` (`flatten`, `channel` or
`flatten+channel`); the choice is recorded in the configuration hash with
`scan-cleanup-v1`. Cleanup runs before any SD1 rescaling, and the stored images are
never changed.

Not built yet:
- Perspective correction needs page corners a user can confirm.
- Sauvola binarization and denoising are not added.

**Probe on the 8 SD0 test pages (CPU, no labels).** Results are in the private
folder `.../sd2-cleanup-20261211/`. The baseline reproduced exactly (367
proposals), so these runs are deterministic.

| Variant | Proposals | Agreement with baseline | CPU time, 8 pages |
|---|---|---|---|
| baseline | 367 | — | 247 s |
| `flatten` | 352 | 334 of 367 | 263 s |
| `channel` | 344 | 56 of 367 | 248 s |
| `flatten+channel` | 344 | 56 of 367 | 266 s |

- **`flatten` changes little.** It mostly removes a few proposals on shadowed pages.
- **`channel` changes most outputs.** The model was trained on colour scans, so a
  single-channel view shifts its behaviour.

Both stay off until scoring shows a recall gain without a precision loss. SD2
acceptance is BLOCKED on the approved SD0 labels. Integrity is PASS: the probe
reads hash-verified copies, and the originals are unchanged.

### SD3: Retrain with training that matches inference

- Training data: **fully labelled tiles only**, from fully reviewed
  training projects, using the same tile geometry as inference [1][2].
- Augmentation: 90° rotations, flips, ±20% scale jitter, mild blur and JPEG
  noise. Copy-paste stays off until SD5.
- Hard negatives: tiles from fully reviewed pages that hold rejected
  detections, about 10% of tiles (tune on validation) [27].
- Variants: the current 80-class head on YOLO n/s and an optional P2 head
  [8]. Train on the GPU if it fits within 4 GB; otherwise report BLOCKED,
  not cloud.
- Replay: always train on the union of all approved data, to avoid
  forgetting.
- Rotation: compare the 4-turn ensemble with single-view inference.

| Acceptance | Metric |
|---|---|
| Gain | Macro-F1 on frequent classes (≥ 30 test instances) ≥ SD1 + 10 points; no class recall drops beyond its CI |
| Retention | Existing 23-page replay stays ≥ 806/830 by location (current figure), reported as replay only, not accuracy |
| Precision | Per-class precision ≥ 0.80 on frequent classes, a proposed target to confirm with VED |
| Cost | Training VRAM peak and time recorded; inference time within the SD1 budget |

#### SD3 progress (15 December 2026)

The data pipeline and the training command are built and tested. **Nothing was
trained:** that needs approved labels and your go-ahead.

- **`scripts/prepare_sd3_dataset.py`** builds the tile dataset from two "Download
  approved labels" exports, one from a training set and one from a validation set.
  Only approved, current pages are in an export, so suggestions and unapproved labels
  cannot enter it.
  - **Geometry is the inference geometry.** It applies the same 4096 px page cap,
    then cuts the same dual-phase 256 px / stride 192 lattice by calling the
    detector's own `tile_positions`. Tiles stay 256 px and are resized to the 320 px
    input at training time.
  - **Fully labelled tiles only (F3).** A tile is dropped if it touches a skip area,
    an out-of-catalog symbol, a class the 80-class head lacks, or a symbol less than
    half inside it. A symbol at least half inside is clipped to the tile.
  - **Hard negatives.** About 10% of the positive tile count (configurable) are kept
    as empty tiles. Tiles where the SD6 detector suggested a symbol the labeller did
    not keep come first, then a seeded random sample.
  - **Offline augmentation:** 90°, 180° and 270° copies of training positives.
  - **Hold-out check:** the build stops if any page is a sealed-test page, if a
    training page is a validation page, if a validation page is outside the approved
    validation split, or if a drawing set appears in both.
  - **Manifest:** every tile and label hash, source page and revision hashes, the
    approver, the class map, per-class instance counts and drop counts by reason.
- **`scripts/train_sd3_detector.py`** is a dry run by default.
  - It re-checks every dataset file hash, the hold-out result, the base checkpoint
    and the class head.
  - It trains only with `--train`, into a new run folder. It warm-starts the 80-class
    `power80` head with 320 px input, flips, ±20% scale and mosaic off, on the GPU.
  - Mixed precision is off because its self-check would download a model.
  - It records VRAM peak, duration and weight hashes, and never replaces `power80`
    (SD8 decides any switch).
- **Tests:** `scripts/test_prepare_sd3_dataset.py` covers the lattice, drops,
  clipping, label rotation against `numpy.rot90`, negative selection, the hold-out
  refusals and an end-to-end build on synthetic pages that the trainer validates.
  Changing one label file makes validation fail.
- **Not done yet:**
  - replaying the earlier `power80` training data in the same run;
  - blur and JPEG-noise augmentation;
  - a P2-head variant (it needs a new base model, so a download, which needs
    approval).

| Criterion | Status | Evidence |
|---|---|---|
| Gain, retention and precision on the frozen test set | BLOCKED | Needs approved training, validation and test labels, then an approved training run |
| Cost: VRAM peak and time recorded | NOT TESTED | Recorded by the trainer once a run is approved |
| Pipeline integrity (hold-out, hashes, inference geometry) | PASS | Script tests; dry run on synthetic data |

### SD4: Legend-conditioned classification

- **Proposer:** one-class "symbol" detector trained like SD3, pooling every
  labelled instance.
- **Classifier:** a frozen local embedding model, for example DINOv2-S, with
  prototypes per legend entry. Prototypes come from the drawing's approved
  legend glyphs, augmented to look like scans, plus approved real crops.
- **Unmatched symbols:** a reject margin routes them to `needs_review` with
  the closest legend entries shown. Classes come only from the approved
  legend; nothing is invented.
- **Reference:** template matching (multi-scale correlation) as a fast,
  explainable second opinion [19].
- The test project's legend is runtime input, like a user upload. It is
  never training data.

| Acceptance | Metric |
|---|---|
| Classification | On correctly localized proposals: top-1 accuracy ≥ SD3 classifier accuracy; per look-alike pair confusion reported |
| New legend | A test project whose legend entries never appeared in training is classified with no retraining, with recall reported |
| Reject | Out-of-catalog and false proposals routed to review; reject precision reported |
| End to end | Per-class F1 ≥ SD3 on frequent classes, otherwise SD3 remains the candidate |

### SD5: Context-aware synthetic data (pretraining only)

- Paste legend glyphs into **fully reviewed real pages**, in symbol-free
  regions, following placement rules:
  - outlets along walls
  - fixtures inside rooms
  - dense outlet clusters next to homerun and circuit marks the legend defines
- Blend so that crossing lines stay visible. Match line weight and scan noise.
- At most about 400 pages per study [24]. Synthetic pages never enter
  validation or test.

| Acceptance | Metric |
|---|---|
| Use only if | Real test recall on classes with < 30 training instances improves by more than their CI, with no frequent-class regression |

### SD6: Review queue for faster labelling

- Extend `scripts/prepare_detector_review_queue.py` to rank tiles by:
  - classifier margin
  - scores in the 0.2–0.6 band
  - disagreement between the detector and template matching
  - rare legend classes
- Reviewers label whole tiles so they become fully labelled. Approved tiles
  enter the next training set only after VED approval (AGENTS.md §12).
  Pre-labelling plus human validation is the practical route reported for
  P&ID digitization [30].

| Acceptance | Metric |
|---|---|
| Efficiency | Reviewer minutes per approved instance, measured against the current queue on equal pages |
| Policy | 0 unapproved pseudo-labels in any training manifest |

#### SD6 progress (15 December 2026)

Built the pre-labelling half of SD6, so the training pages SD3 needs can be
fully labelled faster. SD3 trains only on fully labelled tiles (F3).

- **Training set registered.** Labelling set 2, "SD3 training v1", holds the 25
  layout pages and 17 legend sheets of the 16 training sets in split v2.
  - `scripts/register_labelling_set.py --split train --manifest …` selects them from
    the download manifest.
  - The 6 untitled scans stay excluded (owner decision, 16 December 2026:
    unreliable and too damaged).
  - A training page that is also a test or validation page is refused.
- **Suggestions.** `scripts/suggest_labelling_labels.py` ran `power80` on the
  GPU over all 25 pages. Each page took 4–15 s (76 s for the first page,
  including model load).
  - Output: 1,491 suggestions, 145 of them (about 10%) scoring below 0.60. None were
    truncated.
  - All 80 detector classes map to active catalog entries by
    `"<name> [<legend entry>]"`.
  - The run's configuration hash is `c8e79ec4…`, not the default `22f5ae0e…`,
    because the private `.env` selects `cuda:0`. Proposals are identical to CPU
    (SD1 GPU results).
  - Files: `PROCESSED_DIR/symbol-labelling/2/suggestions/<page_id>.json`, private.
- **Review queue.** `sd6-training-review-queue-20261215.md` in the private
  dataset folder ranks pages by uncertain (< 0.60) plus twice the rare-class
  (< 5 across the set) suggestions. The highest-priority pages are a set-10 layout
  (17 uncertain, 2 rare) and the two set-13 layouts. Within a page,
  least-certain suggestions come first.
- **Workspace.** Training pages show suggestions as dashed amber boxes:
  - `N` next, `A` accept, `X` dismiss, `Shift+A` accept every shown suggestion
    scoring ≥ 0.90, `S` show or hide.
  - Accepting adds an ordinary, undoable label. A suggestion that a label covers
    (IoU ≥ 0.5) disappears.
  - Nothing is saved until the labeller saves. A page counts as training truth only
    after the Dataset Approver approves it.
- **Test independence.** The API refuses suggestions for sealed-test and
  validation sets (`409 LABELLING_SUGGESTIONS_NOT_ALLOWED`), and the workspace
  never requests them there.
- **Fix found on the way.** One test page (the set-23 systems layout) is a JPEG
  stored sideways with an EXIF orientation tag.
  - The tool had recorded its raw 1636 × 3148 size while the browser shows it
    upright, 3148 × 1636, so the image would have been stretched.
  - Uploads now record the upright size, the frame the app's normalization also
    feeds the detector.
  - The page had no labels, so its stored size was corrected. A backup is at
    `D:/VED-private/backups/labelling_pages-20261215-before-orientation-fix.json`.
- **Not built:** template matching as a disagreement signal (it belongs to SD4).
  Reviewer minutes per approved instance can be measured only once labelling
  starts.

| Criterion | Status | Evidence |
|---|---|---|
| Efficiency (reviewer minutes per approved instance vs the current queue) | NOT TESTED | Needs timed labelling sessions |
| Policy: 0 unapproved pseudo-labels in any training manifest | PASS (by construction) | Suggestions live outside the database; only accepted, saved and approved labels reach the export; tests cover it |
| Test and validation answer keys stay independent of the model | PASS | API 409 for non-training sets; workspace and API tests |

### SD7: Optional local VLM verifier (experiment, gated)

- Only after SD4.
- Input: a proposal crop with context, next to the top-k legend glyphs plus
  "none".
- Output: answer restricted to the option letters. The option-letter
  probability is recalibrated on validation; the model's stated confidence
  is never used [35][36].
- Runs one model at a time on the GPU (AGENTS.md §39).

| Acceptance | Metric |
|---|---|
| Worth keeping only if | Beats the SD4 classifier on look-alike pairs at equal recall, keeps ≥ 98% of true positives, and the per-page time is within budget |
| Licence | Model licence recorded and acceptable for VED use |

### SD8: Release gate and profile switch

- The winning candidate becomes a **new** development profile value. It never
  overwrites `power80`; checkpoint and dataset hashes are pinned as today.
- The comparison report covers SD0 baseline vs candidate on the frozen test
  set, per class, with CIs.

| Acceptance | Metric |
|---|---|
| Gate | All SD0 metrics reported; no frequent-class recall regression; you approve the switch |
| Rollback tested | Switching back to `power80` reproduces the SD0 configuration hash |

---

## 8. Data, labelling and evaluation plan (AGENTS.md §12)

### Data handling

- **Private.** Shared Drive files go only into the private data root, never
  into Git, `storage/**` commits or the docs.
- **Authority.** Drawings enter the private intake corpus. Model output stays
  pseudo-labels until a VED Dataset Approver corrects and approves them. No
  production upload trains a model.
- **Unit of independence.** The project, meaning the numbered drawing set:
  legend, layouts and any phone captures of the same building together.
  Splits use a group-wise method (GroupShuffleSplit for test, GroupKFold for
  model selection) [47]. The test manifest is hashed and frozen. It is never
  used for thresholds, prompts, class design or synthetic backgrounds [48].
- **Labelling unit.** The whole page, or at least the whole tile. Partial
  pages carry a coverage mask (classes × regions). They are scored only
  inside the mask, reported separately, and never used as negatives [27].
- **Classes.** Only approved legend entries. Out-of-catalog symbols are
  labelled out-of-catalog, not given a new class. Original AI class and
  score are kept for corrected detections (AGENTS.md §11).

### Metrics

| Group | Metrics |
|---|---|
| Per class, at 0.50 | Precision, recall, F1 with raw TP / FP / FN counts and Wilson 95% CIs [49] |
| Per class and per project | Count error: signed, absolute, and share of projects exact or within ±1 |
| Aggregate | AP50 and AP50:95 for comparison with SkeySpot [14]. `maxDets` raised above 100 [52]. Project-level cluster bootstrap [50] |
| Matching | One-to-one, by IoU ≥ 0.5 **and** by center distance (≤ half the symbol's short side). IoU is unstable for tiny boxes [51] |
| Calibration | Diagnostic only: reliability by score bin [53] |

Center-distance matching is reasoned from the tiny-object literature, not
from a floor-plan paper.

### Sample size

At about 90% recall, a ±0.10 Wilson half-width needs about **34** test
instances per class, and ±0.05 needs about 141. With fewer than 6–10 test
projects, aggregate intervals stay wide, and per-project results are
reported.

### Public data

Public sets are optional pretraining or sanity checks, never thesis
evidence for VED classes. Most are non-commercial (FloorPlanCAD, ArchCAD,
CubiCasa5K) or academic-on-request (SkeySpot/DELP). Record the licence in
the training manifest, and get advice before shipping weights trained on
non-commercial data [43][45][46][14].

---

## 9. Hardware fit (RTX 3050 Laptop, 4 GB VRAM, 16 GB RAM)

Source: the old U1 hardware and privacy baseline (in Git history). Items marked *estimate* were
not measured. Each ticket must measure and report BLOCKED rather than use
cloud.

| Workload | Fit | Basis |
|---|---|---|
| YOLO n/s inference on GPU, tiled | Fits | Tiled YOLO26x at batch 16 peaked at about 1.6 GB [2] |
| YOLO n/s training at 320–640, batch 4–8 | Likely; *estimate* | No published 4 GB training figure found |
| P2 head training | Tighter; *estimate* | Adds a stride-4 feature map [8] |
| D-FINE-N/S training | Possible; *estimate* | 4M / 10M parameters [12] |
| DINOv2-S embeddings for the classifier | Fits; *estimate* | Small model, crop-sized inputs |
| Qwen2.5-VL-3B at 4-bit | Borderline; *estimate* | About 1.8 GB weights plus 1.3 GB vision projector [38]; latency unknown |
| Sub-1B VLMs | Fit; *estimate* | Sizes listed on model cards |
| Detector and VLM together | Not concurrent | One resident model at a time (AGENTS.md §39) |

### Licensing decision

Decided on 24 December 2026: this project is AGPL-3.0 (`LICENSE`), the same as Ultralytics.
To use the app with closed source later, VED needs the Enterprise License or another detector.

Ultralytics code and trained models are AGPL-3.0 unless an Enterprise
License is bought, and that applies to internal use too [16]. This already
covers the current `power80` path. Apache-2.0 detectors (D-FINE,
RT-DETR [12][13]) are the alternative if the licence matters for VED. This
is a licensing note, not legal advice.

---

## 10. Rollback

- `power80` weights, dataset manifest and configuration are untouched by
  every ticket. New work ships only as a **new** value of
  `DEVELOPMENT_SYMBOL_PROFILE` (`backend/app/core/config.py`, `.env.example`)
  with its own pinned hashes.
- Rollback: set `DEVELOPMENT_SYMBOL_PROFILE=power80` in private configuration
  and restart the backend. `lamps80` and `original56` remain further fallbacks.
- SD1 and SD2 changes sit behind configuration values included in the job
  configuration hash. Defaults stay unchanged until SD8, so existing jobs
  and reviews are never rewritten (results are immutable today).
- The detection view is derived, so the original upload and the stored
  normalized image never change (AGENTS.md §8).

---

## 11. Risks and open decisions

| Item | Decision owner |
|---|---|
| Download the shared Drive files to the private root for SD0 | You |
| Replace the 500-tile cap with a time budget (SD1) | You (you set the cap) |
| Agree a per-page time budget on the RTX 3050 | You and VED |
| Who labels the test set; reviewer time available | VED |
| Whether CCTV, security, data and grounding symbols become approved catalog entries | VED legend administrator |
| Licence: AGPL-3.0 since 24 December 2026; Enterprise or an Apache-2.0 detector only if VED closes the source | You and VED |
| Too few independent projects for tight intervals | Report wide CIs; do not overclaim |

---

## 12. Sources

Accessed December 2026. *(abstract only)* means the full text was not
read; *(not re-verified)* means the source was not re-fetched for this plan.

1. Akyon et al., "Slicing Aided Hyper Inference and Fine-tuning for Small Object Detection" (SAHI), arXiv:2202.06934. https://arxiv.org/abs/2202.06934 ; https://arxiv.org/html/2202.06934v5
2. Ultralytics, "High-Resolution Tiling" guide. https://docs.ultralytics.com/guides/high-resolution-tiling/
3. Ultralytics, "SAHI Tiled Inference" guide (deprecated). https://docs.ultralytics.com/guides/sahi-tiled-inference/
4. obss/sahi repository. https://github.com/obss/sahi
5. Singh & Davis, "An Analysis of Scale Invariance in Object Detection – SNIP", arXiv:1711.08189. https://arxiv.org/abs/1711.08189
6. Yu et al., "Scale Match for Tiny Person Detection" (TinyPerson), WACV 2020, arXiv:1912.10664. https://arxiv.org/abs/1912.10664v1
7. "The Importance of Anti-Aliasing in Tiny Object Detection", arXiv:2310.14221 *(abstract only)*. https://arxiv.org/abs/2310.14221
8. Ultralytics YOLOv8 model configs (incl. `yolov8-p2.yaml`). https://github.com/ultralytics/ultralytics/tree/main/ultralytics/cfg/models/v8
9. LAM-YOLO, arXiv:2411.00485 *(search snippet)*. https://arxiv.org/pdf/2411.00485
10. FDM-YOLO, arXiv:2503.04452 *(search snippet)*. https://export.arxiv.org/pdf/2503.04452
11. Zhu et al., "TPH-YOLOv5", arXiv:2108.11539. https://arxiv.org/abs/2108.11539
12. D-FINE repository (Apache-2.0). https://github.com/Peterande/D-FINE
13. RT-DETR / RT-DETRv2 repository (Apache-2.0). https://github.com/lyuwenyu/RT-DETR
14. SkeySpot / DELP, arXiv:2508.10449 (its table gives 81.12 mAP50; abstract says 82.5). https://arxiv.org/html/2508.10449v1 ; https://github.com/HAIx-Lab/Skeyspot
15. Ultralytics OBB documentation. https://docs.ultralytics.com/tasks/obb/
16. Ultralytics licensing. https://www.ultralytics.com/license
17. Rezvanifar et al., "Symbol Spotting on Digital Architectural Floor Plans Using a Deep Learning-based Framework", arXiv:2006.00684 *(abstract only)*. https://arxiv.org/abs/2006.00684
18. "Legend-Informed Symbol Recognition in Engineering Diagrams with Self-supervised Learning", Springer 2025, DOI 10.1007/978-3-662-72243-5_23 *(abstract only)*. https://api.crossref.org/works/10.1007%2F978-3-662-72243-5_23
19. "Beyond the Legend", Chalmers master's thesis, 2026 *(abstract only)*. https://odr.chalmers.se/bitstreams/dc5af79f-7597-44db-b022-0c75d48f9210/download
20. OSSR-PID, arXiv:2109.03849. https://ar5iv.labs.arxiv.org/html/2109.03849
21. Jamieson, Elyan & Moreno-García, "Few-Shot Symbol Detection in Engineering Drawings", Applied AI 2024 *(abstract only)*. https://doaj.org/article/ae043d01cb374191a37fb5b2a0a12b46
22. YOLOE, arXiv:2503.07465. https://arxiv.org/abs/2503.07465
23. DETR-ViP, arXiv:2604.14684 (includes T-Rex2 comparison). https://arxiv.org/html/2604.14684v1
24. Prasad & Mahapatra, "SynthPID", arXiv:2604.16513 *(abstract only)*. https://arxiv.org/abs/2604.16513
25. Paliwal et al., "Digitize-PID", arXiv:2109.03794. https://arxiv.org/abs/2109.03794v1
26. da Cunha et al., DETR on synthetic P&IDs, ERAMIA-RS. https://sol.sbc.org.br/index.php/eramiars/article/download/39477/39249 ; PID2Graph, arXiv:2411.13929. https://arxiv.org/pdf/2411.13929
27. Ultralytics, "Tips for Best Training Results". https://docs.ultralytics.com/yolov5/tutorials/tips_for_best_training_results/
28. Ghiasi et al., "Simple Copy-Paste", arXiv:2012.07177 *(not re-verified)*. https://arxiv.org/abs/2012.07177
29. Shrivastava et al., OHEM, arXiv:1604.03540 *(not re-verified)*. https://arxiv.org/abs/1604.03540
30. Microsoft ISE, "Engineering document (P&ID) digitization". https://devblogs.microsoft.com/ise/engineering-document-pid-digitization/
31. Shteriyanov et al., "BlueprintSymVL", Results in Engineering 28 (2025) 108171 *(abstract only)*. https://research.chalmers.se/en/publication/549362
32. Kondratenko et al., "AECV-Bench", arXiv:2601.04819 *(abstract only)*. https://arxiv.org/abs/2601.04819v1
33. "Counting Symbols on Technical Drawings" (CountDrawBench), arXiv:2611.29309 *(abstract only)*. https://arxiv.org/abs/2611.29309
34. GroundCount, arXiv:2603.10978. https://arxiv.org/html/2603.10978
35. "Can LLMs/VLMs express uncertainty?" verbalized-calibration study, arXiv:2405.02917 *(abstract only)*. https://arxiv.org/abs/2405.02917v1
36. Verbalized confidence in VLMs, arXiv:2609.18453 *(abstract only)*. https://arxiv.org/pdf/2609.18453
37. Qwen2.5-VL-3B-Instruct model card. https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct
38. Community GGUF builds of Qwen2.5-VL-3B (sizes unverified). https://huggingface.co/dekthedev/Qwen2.5-VL-3B-Instruct-GGUF ; https://huggingface.co/Dhptl/Qwen2.5-VL-3B-Instruct-GGUF
39. Fair re-evaluation of deep binarization on DIBCO, arXiv:2401.11831. https://arxiv.org/pdf/2401.11831
40. SauvolaNet, arXiv:2105.05521. https://arxiv.org/pdf/2105.05521.pdf
41. UVDoc, arXiv:2302.02887 (see repository for corrected metrics). https://arxiv.org/pdf/2302.02887 ; https://github.com/tanguymagne/UVDoc
42. Review of engineering-drawing digitization, IJDAR 2024. https://link.springer.com/article/10.1007/s10032-024-00492-9
43. FloorPlanCAD (CC BY-NC 4.0). https://floorplancad.github.io/
44. SymPoint, arXiv:2401.10556 (FloorPlanCAD class list and PQ results). https://arxiv.org/html/2401.10556v1
45. ArchCAD-400K dataset card (cc-by-nc-4.0, gated). https://huggingface.co/datasets/jackluoluo/ArchCAD
46. CubiCasa5K (CC BY-NC-SA 4.0). https://zenodo.org/record/2613548
47. scikit-learn, cross-validation (group-wise splits). https://scikit-learn.org/stable/modules/cross_validation.html
48. Kapoor & Narayanan, "Leakage and the reproducibility crisis in ML-based science", Patterns 2023. https://pmc.ncbi.nlm.nih.gov/articles/PMC10499856
49. Brown, Cai & DasGupta, "Interval Estimation for a Binomial Proportion", Statistical Science 16(2), 2001. https://projecteuclid.org/euclid.ss/1009213286
50. Field & Welsh, "Bootstrapping clustered data", JRSS-B 69(3), 2007. https://ideas.repec.org/a/bla/jorssb/v69y2007i3p369-390.html
51. Wang et al., "A Normalized Gaussian Wasserstein Distance for Tiny Object Detection", arXiv:2110.13389. https://arxiv.org/abs/2110.13389
52. pycocotools cocoeval.py. https://raw.githubusercontent.com/cocodataset/cocoapi/master/PythonAPI/pycocotools/cocoeval.py
53. Küppers et al., "Multivariate Confidence Calibration for Object Detection", arXiv:2004.13546. https://ar5iv.labs.arxiv.org/html/2004.13546
