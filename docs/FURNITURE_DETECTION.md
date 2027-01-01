# Finding furniture on an uploaded floor plan

Work of 31 December 2026 and 1 January 2027. This is a **separate model**. The app does not use it
yet, and the electrical symbol detector (profile `power80`), its legend and its training sets were
not changed. What it finds are suggestions for a Designer. Furniture is for looks only and never
counts in materials, prices, routes or reports.

## 1. Result in short

**By the totals, which is how the bar was written down, both groups of real pages reach it. That is
not proven yet, and it holds for a few kinds of furniture only.** The pages were measured once, on
1 January 2027, and the detector had to find the scale itself.

| Real pages kept apart | Finds that are right (bar: 80%) | Furniture found (bar: 60%) | By the bar |
|---|---|---|---|
| VED's own pages (10 pages, 364 pieces) | 85% | 78% | reached |
| Public pages (10 pages, 349 pieces) | 82% | 61% | reached, only just |

- **Why it is not proven:** one page carries each group. Without its best page, neither group reaches
  the bar. By the mean of the pages neither does either: 57% right and 56% found on VED's pages, 72%
  and 53% on the public ones.
- **Good enough to suggest, for a Designer to check:** chairs. Tables, toilets and bathtubs reach the
  bar too, but for them it is not proven: most tables stand on one page, and there were few of the
  others.
- **Not good enough yet:** all other kinds. No fridge, shower, washing machine or corner sofa was
  found at all, and most `storage` finds are wrong.
- The list of furniture on the real pages is one reader's own. Nobody approved it.
- **Made-up test pages** prove nothing about real sheets. There 94% of the finds are right and 84% of the
  furniture is found in drawing styles that the model knew, and 89% and 69% in styles that it never saw.

## 2. What it looks for

The model knows 18 classes. They were chosen for what can really be told apart on a plan, not
for what a shop sells. A table and its chairs are found one by one, and put together afterwards.

| Class | Becomes in the furniture tool |
|---|---|
| `bed_single`, `bed_double` | the same |
| `sofa`, `sofa_corner`, `armchair`, `chair`, `plant` | the same |
| `toilet`, `wash_basin`, `shower`, `bathtub`, `washing_machine` | the same |
| `kitchen_sink`, `stove`, `fridge` | the same |
| `table` with chairs | 1 chair: `desk_with_chair`; 2 to 4: `dining_set_4`; 5 or 6: `dining_set_6`; 7 or more: `meeting_table` |
| `table` without chairs | near a sofa: `coffee_table`; shorter than 75 cm: `side_table`; 1.8 m or longer: `meeting_table`; else `desk_with_chair` |
| `table_round` | with chairs: `dining_set_round`; without: `coffee_table` near a sofa, else `side_table` |
| `storage` | within 4 m of a bed: `wardrobe`; else `filing_cabinet` |

These rules are `suggest()` in `scripts/furniture_detector.py`. They are plain distances and
counts, so a Designer can see why a piece got its name.

**Never suggested,** because on a plan they are a plain box or look like another piece:
`bed_double_deck` (looks like a single bed), `night_table`, `chest_of_drawers`,
`dressing_table`, `tv_bench`, `bookshelf`, `kitchen_counter`, `laundry_sink` and `rug`. The
made-up plans still show such boxes, without a label, so the model learns to leave them alone.

**Direction.** A box does not say which way a bed or a toilet faces. The model therefore also
marks two points on every piece: the middle of its back and the middle of its front. Tables,
plants, showers and stools have no direction. The angle is given clockwise from "back at the
top". It snaps to a quarter turn when it is within 12 degrees of one.

## 3. Training material

**Only made-up plans.** `scripts/furniture_plans.py` draws whole pages from a number (the seed):
homes, offices, classrooms, canteens, washrooms, bank halls and more, with walls, doors, windows,
columns, stairs, dimensions, room names, notes, hatching and electrical symbols.
`scripts/furniture_shapes.py` holds our own drawings of every piece in many styles. We looked at
how plans usually show each piece and drew our own versions; no picture was copied. The page is
then aged: gray paper, folds, shadows, blur, noise, small turns, perspective, the look of a
phone's scan app, and JPEG.

- Every label comes from the generator, so none is missing and none is guessed.
- 8% of the training pages have no furniture at all.
- Some tiles are cut at a wrong scale and carry no labels, so the model stays quiet when a page
  is tried at a wrong size. This helps it to find the scale of a page.
- Boxes with a code or a number, as offices use them on furniture sheets, are drawn too.
- The same seed always draws the same page. Training, tuning and test seeds never overlap.
- Some drawing styles are kept out of training and appear only in the frozen test.

**No real page was used for training,** neither a page of VED nor a downloaded one, not even as an
example without furniture. That would be a label that nobody approved.

### Real sets that were checked

Sizes and licenses were read on 31 December 2026. The owner approved the first three sets, and they
were downloaded that day to `storage/training/furniture-sources/`, which Git ignores. They are used
**for measuring only**. The credits are in `THIRD_PARTY_NOTICES`. The owner also approved the
weights `yolo11s.pt` (Ultralytics, AGPL-3.0). They were downloaded but not used, because the smaller
model puts less load on this PC.

| Set | Size | License | Verdict |
|---|---|---|---|
| [US National Archives drawings on Wikimedia Commons](https://commons.wikimedia.org/w/index.php?title=Special:Search&limit=40&ns6=1&fulltext=1&search=intitle%3A%22Furniture%22+intitle%3A%22Plan%22+DPLA) | 38 sheets: 18 furniture plans and 20 plans of one apartment renovation | public domain | **Downloaded.** Real scanned sheets, no labels. 5 of them are in the test |
| [Design For Place](https://www.yourhome.gov.au/house-designs) (Australian Government) | 5 houses, 18 MB | CC BY 4.0 | **Downloaded.** Fully furnished homes, clean drawings, no labels. All 5 are in the test |
| [ROBIN](https://github.com/gesstalt/ROBIN) | 510 pictures, 16 MB | GPL-3.0 | **Downloaded.** Simple study drawings with always the same few symbols, no labels. 10 are measured on their own and do not count for the bar |
| [Swiss Dwellings 3.0.0](https://zenodo.org/records/7788422) | 932 MB | CC BY 4.0 | Not downloaded. Outlines of fixtures, no drawings |
| [ResPlan](https://github.com/m-agour/ResPlan) | 17,000 plans | CC BY 4.0 | No furniture |
| [CubiCasa5K](https://github.com/CubiCasa/CubiCasa5k) | 5,000 plans | CC BY-NC-SA 4.0 | **Do not use:** not for commercial work |
| [FloorPlanCAD](https://floorplancad.github.io/) | 15,663 drawings | CC BY-NC 4.0 for the labels; the makers do not own the drawings | **Do not use:** not for commercial work |
| [AntPlan](https://huggingface.co/datasets/OldDelorean/AntPlan) | not checked | CC BY-NC 4.0 | **Do not use:** not for commercial work |
| [CVC-FP](https://dag.cvc.uab.es/dataset/cvc-fp-database-for-structural-floor-plan-analysis/) | 122 plans | non-commercial | **Do not use:** not for commercial work |
| [SESYD](http://mathieu.delalandre.free.fr/projects/sesyd/symbols/floorplans.html) | 1,000 made-up pictures | none stated | **Do not use** without permission |
| SFPI | not checked, made-up pictures | none stated for the data | **Do not use** without permission |
| [WAFFLE](https://tau-vailab.github.io/WAFFLE) | not checked | none stated | **Do not use** without permission |
| [MLSTRUCT-FP](https://github.com/MLSTRUCT/MLStructFP) | not checked | not checked | Walls only |
| Roboflow: [`furniture_floorplan`](https://universe.roboflow.com/myworkspace-aha6b/furniture_floorplan), [`oko`](https://universe.roboflow.com/oko-project/oko-floor-plan-detection), [`floor-plan-1`](https://universe.roboflow.com/square-dotcom/floor-plan-1), [`floor_plane_detection`](https://universe.roboflow.com/floorplans-2eoka/floor_plane_detection) | 149 to a few hundred pictures each | stated by the uploader | **Do not use:** the pictures look like they belong to others (ROBIN, property sellers, plan catalogues) |

### A point for the owner

US patent [US11768974B2](https://patents.google.com/patent/US11768974B2/en) (Autodesk, granted
2023, active) describes reading a plan, using made-up plans with known labels to detect a symbol,
and placing the matching building model object. US patent 12518066 has the title "Synthetic data
generation for machine learning tasks on floor plan drawings"; it was seen but not read. This
document does not judge whether either one matters for VED.

## 4. Model, scale and tiles

- **Model:** `yolo11n-pose` from Ultralytics (AGPL-3.0, already on this PC). In the first model
  (v1), backbone, neck and box layers start from our own `power80` weights, which already know
  paper and line work, and the class and point layers start new. The second model (v2) goes on
  from v1.
- **Scale:** the model works at about **80 pixels per metre**. A chair is then about 40 px, a
  toilet 56 px and a double bed 160 px: large enough for its inner lines, small enough that a
  whole bed fits in one tile. Training covers 55 to 117 pixels per metre, so a scale that is a
  third off still works.
- **Tiles:** 640 px, 8 m. A whole room is in view, which helps: a box beside a bed is no toilet.
  Tiles overlap by 256 px, 3.2 m, so nearly every piece is whole in at least one of them. This is
  different from `power80`, which looks at small device symbols with small steps.
- **Scale of a page:** the plan's own scale is used when it is known. Otherwise the page is tried
  at five sizes, and the usual sizes of the finds (a chair 52 cm, a toilet 70 cm, a bed 2 m) tell
  the scale. Large pieces count more than small ones, because a page that is enlarged too much
  shows many small signs that look like chairs, but hardly a bed or a table.
- **Joining:** a whole view wins over a view cut by a tile's edge, two halves of a long table are
  put together, and one thing never keeps two names.
- **Two looks:** every page is read twice, straight and turned a quarter, and the scores are
  averaged. A find that only one look sees loses half of its score.

## 5. How it was measured

**The bar, written down before any model was trained:** on real pages at least 80% of the finds
are right and at least 60% of the furniture is found. It counts for VED's own pages and for the
public pages, each on its own.

Four groups of pages are kept apart. Intervals are 95% Wilson intervals.

1. **Made-up tuning pages:** for looking at mistakes and for choosing the threshold.
2. **Frozen made-up test pages:** `new_plans` (new pages, known drawing styles), `new_styles`
   (every piece in a style that training never saw) and `no_furniture`. They were built from the
   final drawing code before the second model was trained. Results here do not prove that the
   detector works on real sheets.
3. **Real pages for development:** 11 of VED's own pages. They were looked at while improving.
4. **Real pages kept apart:** 10 of VED's own pages, 10 public pages (5 homes and 5 archive
   sheets) and 10 ROBIN pictures. Nothing was chosen with them, and the scorer refuses to try
   several thresholds on them.

**For the bar the rows with the scale "found" count,** because the app does not know the scale of a
fresh upload. The rows with the scale "known" show what a given scale would add.

On made-up pages a find is right when it has the right name and overlaps the piece by at least
half (intersection over union 0.5).

**Real pages have no approved furniture labels.** So the session that built this detector read
every page with a grid and wrote down each piece **before** a model saw the page. The list of the
pages in group 4 was finished before the second model was trained (SHA-256 `05fcede8aeb10f65`...).
`score_furniture_detector.py real` compares the finds with that list:

- A find is right when it has the right name and overlaps the piece by at least half, or when its
  middle lies on the middle of the piece and it has about the same size, because boxes read by eye
  are some pixels off. The report also gives the numbers for half overlap only.
- A second find on the same piece is wrong.
- Pieces that the reader was not sure about count neither for nor against. These are mostly plain
  boxes that may be a cabinet or a table, places in a joined row of desks, closets, counters and
  shelves.
- Two names are allowed where both are fair, for example chair or armchair.
- The direction of a piece is compared with the side where the reader saw its back.
- On three large archive sheets only fixed areas are judged, and on three of VED's pages some parts
  could not be read and are left out.

This is **one reader's own check, not an approved measure**. An approved one needs labels that one
person draws and another approves.

## 6. Results

### Real pages that were kept apart

Measured once, on 1 January 2027, with the weights `08b14520ff565ee0`..., threshold 0.5 and two
looks. Nothing was changed afterwards. The ranges are 95% Wilson intervals.

| Pages | Scale | Pieces | Finds that are right | Furniture found | Mean of the pages: right / found | Bar |
|---|---|---|---|---|---|---|
| VED's own pages (10) | found | 364 | 285 of 335 = **85%** (81% to 88%) | 285 of 364 = **78%** (74% to 82%) | 57% / 56% | reached |
| Public pages (10) | found | 349 | 213 of 259 = **82%** (77% to 86%) | 213 of 349 = **61%** (56% to 66%) | 72% / 53% | reached |
| VED's own pages (10) | known | 364 | 284 of 343 = **83%** (78% to 86%) | 284 of 364 = **78%** (73% to 82%) | 67% / 77% | reached |
| Public pages (10) | known | 349 | 209 of 259 = **81%** (75% to 85%) | 209 of 349 = **60%** (55% to 65%) | 69% / 52% | **not reached** |
| ROBIN (not for the bar) (10) | found | 199 | 81 of 105 = **77%** (68% to 84%) | 81 of 199 = **41%** (34% to 48%) | 79% / 41% | - |
| ROBIN (not for the bar) (10) | known | 199 | 85 of 97 = **88%** (80% to 93%) | 85 of 199 = **43%** (36% to 50%) | 89% / 42% | - |

The bar counts the totals with the scale "found". Both groups reach it, the public pages only just.
With the known scale the public pages miss it by one piece: 209 of 349 is 59.9%.

**How far these totals can be trusted**

- **One page carries each group.** One of VED's pages, with three rows of desks, has 137 of the 285
  right finds. One courtroom sheet has 74 of the 213 on the public pages. Without its best page VED's
  group gets 77% right and 66% found, and the public group 75% and 52%. Then neither reaches the bar.
- **The mean of the pages is lower,** and by that view neither group reaches the bar. Only 3 of the 8
  VED pages with furniture and 3 of the 10 public pages reach both numbers on their own.
- **The ranges in the table are too narrow,** because they treat every piece as independent. When whole
  pages are drawn at random instead, VED's group lies between 60% and 94% right and between 57% and
  92% found, and the public group between 67% and 92% right and between 45% and 75% found.
- **Chairs and tables carry the totals.** They are 257 of the 285 right finds on VED's pages (90%) and
  167 of the 213 on the public pages (78%).

**By kind,** with the scale found by the detector. "Yes" means that both groups together reach 80% right
and 60% found, that the ranges of both numbers stay above these limits, and that this also holds
without the best page of each group. "Not proven" means that both numbers are reached, with at least 10
pieces, but not the rest. This split was made after the test.

| Kind | VED's pages: right | VED's pages: found | Public pages: right | Public pages: found | Both together: right / found | Good enough? |
|---|---|---|---|---|---|---|
| `chair` | 181 of 188 | 181 of 237 | 146 of 166 | 145 of 177 | 92% / 79% | **yes** |
| `table` | 76 of 81 | 76 of 84 | 21 of 27 | 21 of 32 | 90% / 84% | not proven |
| `toilet` | 4 of 7 | 4 of 7 | 16 of 16 | 16 of 22 | 87% / 69% | not proven |
| `bathtub` | 0 of 1 | - | 9 of 9 | 9 of 13 | 90% / 69% | not proven |
| `wash_basin` | 4 of 5 | 4 of 4 | 5 of 6 | 5 of 22 | 82% / 35% | no |
| `storage` | 18 of 46 | 18 of 25 | - | - | 39% / 72% | no |
| `armchair` | - | - | 2 of 3 | 3 of 16 | 67% / 19% | no |
| `kitchen_sink` | - | 0 of 2 | 3 of 6 | 3 of 12 | 50% / 21% | no |
| `fridge` | 0 of 3 | 0 of 2 | 0 of 3 | 0 of 11 | 0% / 0% | no |
| `bed_double` | - | - | 4 of 4 | 6 of 11 | 100% / 55% | no |
| `stove` | - | - | 3 of 3 | 3 of 9 | 100% / 33% | no |
| `table_round` | 2 of 2 | 2 of 3 | 2 of 7 | 2 of 6 | 44% / 44% | no |
| `shower` | - | - | - | 0 of 7 | - / 0% | no |
| `sofa_corner` | - | - | - | 0 of 6 | - / 0% | no |
| `washing_machine` | - | - | - | 0 of 5 | - / 0% | no |
| `bed_single` | - | - | 2 of 5 | - | 40% / - | no |
| `plant` | 0 of 1 | - | - | - | 0% / - | no |
| `sofa` | 0 of 1 | - | 0 of 4 | - | 0% / - | no |

Chairs hold: without the two best pages 89% of the finds are right and 70% of the chairs are found. Tables
depend on one page: 69 of the 97 that were found stand in its rows of desks, and without the two best
pages only 69% of the finds are right and 61% of the tables are found.

Six of the 16 armchairs were called `chair`, and three of the six corner sofas were called `sofa`.

**Which pages pull the mean down,** as far as the pictures show it:

- *VED, three small pages* with one, six and no sure pieces. The detector took a scale that is two to
  three times off. Letters, panel boards, a lift shaft and stairs then looked like furniture, and
  nothing was right. With the known scale 5 of the 7 pieces are found, and the mean of the group rises
  to 67% right and 77% found.
- *VED, a lighting plan.* All 17 cabinets are found, but 19 of its 36 finds are wrong, mostly lamps in
  the ceiling grid that were taken for cabinets.
- *VED, two pages where chairs stand on a hatched or tiled floor.* The lines run through the chairs, and
  47 chairs are missed. In the whole group 79 pieces are missed.
- *Public, two hand-drawn apartment sheets.* The kitchens and bathrooms are small there, and some
  stand at an angle. None of 18 pieces is found on one sheet, and 14 of 30 on the other.
- *Public, one home* with 46% right and 42% found. Armchairs are called chairs, round shrubs in the
  garden are called round tables, and letters of the title are taken for chairs.

One archive sheet goes the other way: 18 of its 32 pieces are found with the detector's own scale, and
none with the known one. That is why the known scale does not help the public pages.

**Direction.** Where the reader saw the back of a piece, the detector has it on the same side for 115 of
116 pieces on VED's pages and for 157 of 176 on the public pages.

**Scale.** The scale that the detector found is usable (at most 40% off) on 6 of the 9 VED pages whose
scale is known, on all 10 public pages and on 7 of the 10 ROBIN pictures.

**ROBIN** does not count for the bar. These are simple study drawings with their own symbols. All 44
chairs are found, but only 3 of 21 beds and none of the 15 kitchen sinks and 13 bathtubs.

### Made-up test pages

The frozen pages, measured once with the same weights and settings. They show how well the model learned
our drawings, and **they prove nothing about real sheets**. In the "new styles" every piece is drawn in
a way that training never saw. With the scale "found", only the first 40 pages of each kind were
measured, to spare the PC.

| Pages | Scale | Pieces | Finds that are right | Furniture found | Mean of the kinds: right / found | Direction right |
|---|---|---|---|---|---|---|
| New plans, known styles (150) | known | 8,454 | **94%** (93% to 94%) | **84%** (84% to 85%) | 91% / 80% | 98% |
| New plans, new styles (150) | known | 7,643 | **89%** (88% to 89%) | **69%** (68% to 70%) | 77% / 61% | 98% |
| New plans, known styles (40) | found | 2,499 | **95%** (94% to 96%) | **88%** (87% to 89%) | 91% / 83% | 99% |
| New plans, new styles (40) | found | 2,242 | **88%** (87% to 90%) | **70%** (68% to 71%) | 77% / 59% | 99% |

**Pages without furniture:** 2.7 false finds per page with the known scale (50 pages, 21 of them without
any), and 4.7 when the detector has to find the scale (40 pages, 9 without any). With the known scale
103 of the 137 false finds are `storage`. With the found scale 82 of 187 are `storage` and 46 `chair`.

By kind, with the known scale:

| Kind | Known styles: right / found | New styles: right / found |
|---|---|---|
| `bed_single` | 98% / 96% | 96% / 92% |
| `bed_double` | 95% / 83% | 98% / 86% |
| `sofa` | 94% / 93% | 88% / 76% |
| `sofa_corner` | 90% / 75% | 78% / 100% |
| `armchair` | 94% / 75% | 67% / 31% |
| `chair` | 98% / 88% | 96% / 85% |
| `table` | 92% / 86% | 94% / 72% |
| `table_round` | 81% / 80% | 70% / 79% |
| `storage` | 87% / 79% | 70% / 40% |
| `toilet` | 99% / 91% | 98% / 91% |
| `wash_basin` | 91% / 78% | 75% / 51% |
| `kitchen_sink` | 93% / 71% | 80% / 41% |
| `stove` | 97% / 88% | 78% / 62% |
| `fridge` | 80% / 58% | 56% / 48% |
| `shower` | 82% / 66% | 65% / 42% |
| `bathtub` | 94% / 82% | 71% / 57% |
| `washing_machine` | 81% / 65% | 5% / 1% |
| `plant` | 96% / 83% | 96% / 45% |

The step from known to new styles shows the main weakness: the model knows the drawings that it has
seen. In a new style it finds almost no washing machine and only a third to a half of the armchairs,
cabinets, kitchen sinks and wash basins. These kinds are weak on the real pages too.

### How the settings were chosen

On the tuning pages and the development pages only, before any page of group 4 was measured. Each cell
says how many of the finds are right and how much of the furniture is found. The scale is known here.

| Looks | Threshold | Development pages | Mean of these pages | Tuning pages | False finds per page without furniture |
|---|---|---|---|---|---|
| 1 | 0.5 | 89% / 90% | 80% / 81% | 89% / 86% | 2.1 |
| 1 | 0.6 | 92% / 88% | 83% / 78% | 92% / 84% | 1.2 |
| 2 | 0.4 | 91% / 92% | 86% / 86% | 90% / 88% | 2.1 |
| **2** | **0.5** | **94% / 89%** | **90% / 83%** | **94% / 85%** | **1.1** |
| 2 | 0.6 | 96% / 86% | 91% / 77% | 96% / 83% | 0.7 |
| 4 | 0.5 | 95% / 88% | 92% / 79% | 95% / 86% | 0.5 |

Two looks at 0.5 have the best balance on both sets. Four looks give fewer wrong finds but find less
on the development pages, and take twice as long. When the detector finds the scale itself, the chosen
settings give 94% / 89% on the development pages (mean of the pages 89% / 82%) and 94% / 84% on the
tuning pages. The scale is then usable (at most 40% off) on 39 of the 40 tuning pages.

The development pages shaped the drawing styles of the second model, so their numbers flatter it. The
first model found 52% of the furniture on them.

### Time for one page

All times were measured on 1 January 2027 with the **turbo boost of the processor turned off**. Times with
the boost on can't be compared with them. Loading the model and the first page of each run, which warms
the model up, are not counted.

| | Scale known | The detector finds the scale itself |
|---|---|---|
| Graphics card (RTX 2060), 18 real pages of group 4 | median 2.1 s, slowest 12.8 s | median 5.1 s, slowest 14.1 s |
| Processor (Ryzen 5 2600, 8 threads), 3 development pages | 9 to 12 s | 31 to 37 s |

The slowest page is a large archive sheet, which needs up to 690 tiles for the two looks. Large sheets
were not timed on the processor.

### Training

| | First model (v1) | Second model (v2) |
|---|---|---|
| Training tiles, tiles for checking | 2,277 and 255 | 8,952 and 365 |
| Starts from | `power80` | v1, round 10 |
| Rounds | 11 of 30, then the PC went off | 10 of 10 |
| Time | 16 minutes at full load | 88 minutes of work at a lower load, in blocks with rests |
| Batch, learning rate, seed | 16, 0.001, 0 | 8, 0.001, 0 |
| Peak memory of the graphics card | about 4 GB | 2.1 GB |
| Weights used, SHA-256 | `eb2b018306582bc1`... | `08b14520ff565ee0`... |

Mixed precision stays off, because its self-check wants to download a model. `run-manifest.json` in
each run folder holds the data, the settings, the full SHA-256 sums and every block.

## 7. Limits

- **One reader.** The session that built the detector also read the real pages. Nobody approved that
  list.
- **Few pages.** Ten pages of VED and ten public pages are few, and one page in each group carries the
  result (see section 6).
- **Mostly chairs.** 237 of the 364 pieces on VED's pages and 177 of the 349 on the public pages are
  chairs. VED's ten pages have no bed, sofa, stove, shower or bathtub among the sure pieces, and two of
  them have no sure piece at all. Only the public homes say something about a home.
- **Plain boxes.** A cabinet, a fridge, a washing machine and a small table are often the same empty
  box. A person reads the word beside it or knows the room. The detector does not read text.
- **Pages without furniture.** The detector still suggests something on some of them, more often when
  it has to find the scale itself, because small signs then look like chairs.
- **Names for the furniture tool.** The rules in `suggest()` have tests, but they were not measured on
  real pages.
- **Signs on electrical plans.** 28 of the 50 wrong finds on VED's pages are `storage`: lamps in a
  ceiling grid, panel boards, stairs and other boxes with a diagonal line. Numbers in a circle were
  taken for chairs.
- **The pages kept apart are used up.** Their pictures were looked at after the test. A second fair test
  needs new pages.

### What did not go as planned

- While studying drawing styles, before the pages were split into groups, four pages of a frozen test
  set of the **symbol** detector were looked at closely. They are left out of everything here: they are
  in no group, and nothing was measured with them. No training tile was made from them.
- All own and downloaded pages were also seen as small thumbnails before the split.
- The drawing styles of the second model were improved with what the development pages showed. The
  pages of group 4 were read only after that code was committed.
- Some early unit tests ran beside the data build and the first training, not through the PC's queue
  for heavy jobs.
- The PC went off by itself at about 10:29 on 31 December 2026, during the first training at full load.
- On 31 December from 16:32 to 16:47 the PC held its processor at 16% of its speed. Sample pages were
  being drawn, tests ran, and other programs were open. The graphics card was cool (46 °C, 14 W) at
  that time. It happened again on 1 January 2027 at 9:38 and 9:52, and two training blocks stopped
  early because of it. So the weak spot looks like the processor, its cooling or the power supply, not
  the card.
- The first block of the second training lasted 12 minutes instead of at most 10. The pace was changed
  after it, and all later blocks stayed below 10 minutes. The PC stayed on.

## 8. Advice

**Good enough to show a Designer for review:** chairs. Tables, toilets and bathtubs can be shown with
them, if the Designer knows that they are less certain. Taken together, these four kinds reach the bar
in both groups, also without the best page of each group:

| Chairs, tables, toilets and bathtubs | Finds that are right | Pieces found |
|---|---|---|
| VED's own pages | 261 of 277 = 94% | 261 of 328 = 80% |
| VED's own pages without the best one | 124 of 135 = 92% | 124 of 188 = 66% |
| Public pages | 192 of 218 = 88% | 191 of 244 = 78% |
| Public pages without the best one | 118 of 144 = 82% | 117 of 163 = 72% |

These four kinds were picked after the test, with the same pages. So this is a hint and not a second
test.

**Do not show yet:** `storage`, `table_round`, `sofa`, `sofa_corner`, `armchair`, `bed_single`,
`bed_double`, `wash_basin`, `kitchen_sink`, `stove`, `fridge`, `shower`, `washing_machine` and `plant`.
Double beds, stoves and wash basins were mostly right when they were found, but too many are missed.

**Ask for the scale first.** When the Designer has set the scale of the plan, use it. On small pages with
little furniture the detector's own scale can be far off, and then nothing is right.

**The biggest causes of what goes wrong:**

1. Real drawings show many pieces differently from our made-up plans: kitchens and bathrooms,
   armchairs and corner sofas, and chairs on a hatched or tiled floor.
2. Signs on electrical plans look like furniture: lamps in a ceiling grid, panel boards, lifts, stairs
   and numbers in circles.
3. On small pages with little furniture the scale is found wrong.

**The one next step:** real pages with approved labels, drawn by one person and approved by another
(`AGENTS.md`, section 12). Half of them should be VED's own plans, with lighting and power plans among
them, and half furnished homes. A fair second test needs new pages in any case, and the same labels
would show what the made-up plans must still learn. Training with real pages needs the owner's yes.

Joining the detector to the app is a later ticket and the owner's decision.

## 9. How to repeat it

All commands run from the repository root. Data and weights go to `storage/training/`, which Git
ignores. Without `--write` or `--train` the scripts only show what they would do.

```powershell
# 1. Training tiles, tuning pages and the frozen test pages
backend\.venv\Scripts\python.exe scripts\prepare_furniture_dataset.py tiles --pages 1500 --val-pages 60 --tiles-per-page 7 --output storage/training/furniture-tiles-v2 --write
backend\.venv\Scripts\python.exe scripts\prepare_furniture_dataset.py tune --pages 40 --empty-test-pages 15 --output storage/training/furniture-tune-v2 --write
backend\.venv\Scripts\python.exe scripts\prepare_furniture_dataset.py test --pages 150 --empty-test-pages 50 --output storage/training/furniture-test-v2 --write

# 2. Training, in blocks. Let the PC rest for 5 minutes, then repeat the second line until it says it is finished
backend\.venv\Scripts\python.exe scripts\train_furniture_detector.py --dataset storage/training/furniture-tiles-v2 --output storage/training/furniture-run-v2 --weights storage/training/furniture-run-v1/kept/epoch10-best.pt --train --epochs 10
backend\.venv\Scripts\python.exe scripts\train_furniture_detector.py --dataset storage/training/furniture-tiles-v2 --output storage/training/furniture-run-v2 --train --resume --duty 0.7

# 3. Measuring on made-up pages and on real pages
backend\.venv\Scripts\python.exe scripts\score_furniture_detector.py pages --weights storage/training/furniture-run-v2/train/weights/best.pt --pages storage/training/furniture-test-v2 --output storage/training/furniture-score-v2
backend\.venv\Scripts\python.exe scripts\score_furniture_detector.py real --weights storage/training/furniture-run-v2/train/weights/best.pt --reading storage/training/reading.json --scale found --pictures --output storage/training/furniture-real-v2

# 4. One page
backend\.venv\Scripts\python.exe scripts\furniture_detector.py page.png --weights storage/training/furniture-run-v2/train/weights/best.pt --picture out.jpg

# 5. Tests
backend\.venv\Scripts\python.exe -m pytest scripts -k "furniture"
```

The format of the reading is described in `load_reading()` in `scripts/score_furniture_detector.py`.
Readings, real pages and pictures of them are private and stay in `storage/training/`.

**Gentle on the PC.** The development PC has gone off by itself under load, also during the first
training run. So a training block should last at most 10 minutes, with 5 minutes of rest before the
next one. `--duty 0.7` gives the graphics card short pauses inside a block, longer ones when it is
warm. A block ends above 75 °C or when the PC holds its processor back. `sensors.csv` in the run
folder gets temperature, power and load every 5 seconds. The other scripts have `--rest`, and
`score_furniture_detector.py` has `--groups`, so that a long test can run in parts. Start each of
these commands through the PC's queue for heavy jobs, so that only one runs at a time.

| File | What it does |
|---|---|
| `scripts/furniture_shapes.py` | Our own drawings of every piece |
| `scripts/furniture_plans.py` | Draws and ages whole pages |
| `scripts/prepare_furniture_dataset.py` | Writes tiles, tuning pages and frozen test pages |
| `scripts/train_furniture_detector.py` | Checks and trains |
| `scripts/furniture_detector.py` | Reads one page |
| `scripts/score_furniture_detector.py` | Measures on made-up pages and on real pages |
| `scripts/pc_load.py` | Notices when the PC holds its processor back, and waits |
| `scripts/test_furniture_plans.py`, `test_prepare_furniture_dataset.py`, `test_furniture_detector.py` | Tests |
