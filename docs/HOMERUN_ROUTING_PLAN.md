# Homerun to panelboard: automatic route and cost

Status: **approved by the owner and built** (28 December 2026). R1 to R7 are done. The owner's answers
are in section 5.

## 1. Why no path shows today

An A* route already exists in the code. It was measured on all 48 saved plans (read only, 27 December
2026). 28 of them have power homerun marks, 153 marks in total. Many are the same few drawings
uploaded again, so the numbers show how often each case happens in use, not on different buildings.

| What happens to the mark | Marks |
|---|---|
| No panelboard on that plan, so there is nowhere to go | 65 |
| Several panelboards, and nobody chose one | 17 |
| The plan's wiring was replaced by hand, so nothing is suggested (this plan has no panel either) | 7 |
| A Designer removed the route | 1 |
| Has a route, but only as a suggestion | 63 |
| Has an accepted route that counts in the cost | **0** |

No mark failed because of time, too many walls or a blocked path.

Checked in the app on two plans:

- **Two panels:** no line is drawn. The mark's card shows only the "Goes to" list, and the route appears
  only after Save. This matches the owner's report.
- **One panel:** the routes are there, but as thin dotted lines that are easy to miss. Routes that share
  a line look like one. Two of the three run outside the building, because only length was compared.

The cost has gaps too:

- On one plan with a scale, the material list measures 47.3 m of wiring. With its three homeruns it is
  75.5 m, so more than a third is missing from the total.
- The rise or drop at the panel is left out until someone types the panel's height. The "count it as an
  estimate" option uses 1.8 m, written in the code instead of the settings.
- 22 of the 63 suggestions cannot be accepted yet, because nothing says ceiling or under the floor.
- 15 of the 28 plans have no scale, so they can have a route but no meters or price.

## 2. How it will work

1. The plan opens, or a mark, panel or wall changes. The routes are drawn again in about a second,
   without Save.
2. Every mark has either a clear line to its panel or a short reason with a button that solves it.
3. The material list shows what the homeruns would cost, apart from the total.
4. The Designer accepts one route or all of them. Only then do they join the total, the Admin's review
   and the Client's cost.

### Choosing the route

A* works on lines through the marks, the panel, and the edges of walls and rooms, not on today's fixed
24 by 24 grid. That grid made some routes up to 8% longer than needed. The best route is chosen in this order:

1. Least length outside the building.
2. Shortest total length.
3. Most length shared with another homerun to the same panel.
4. Fewest walls crossed.
5. Fewest bends.

This order needs no invented weights. A run in the ceiling or under the floor may pass over or under a
wall, as in the main router. Today a route goes around walls even when that doubles its length.
Routes are never diagonal.

- A route that a Designer changed, accepted or removed is never redrawn by itself. If its mark or panel
  moves, the card offers "Draw it again".
- The server calculates the route. The editor asks for it with the unsaved plan, and Save uses the same code.
- 2D, 3D, the material list and the Admin's review read the same saved points.

### Choosing the panel

| Plan | What the software does |
|---|---|
| One panel | Uses it |
| Several panels | Suggests the one with the shortest route, marked "Our guess", and asks. One answer can cover all marks |
| No panel | Says "7 homeruns have no panel" with "Place the panel". The routes appear as soon as it is placed |
| Panel on another floor | The Designer picks the floor and the place where the wires go up or down (ticket R7) |

The letters inside a mark (such as LP) are not read by the software. A panel gets a name field, so the
list can say "LP" instead of "Panelboard 1".

### Sharing a conduit

- Homeruns that run along the same path to the same panel share a conduit when all their wires fit.
- What fits comes from a table in the Admin settings: the most wires for each wire product and conduit
  size. VED fills it in. The app does not suggest numbers.
- If the wires do not fit, the app takes the next bigger size that does. If no size fits, or the table has
  no number for it, each homerun keeps its own conduit and the list says why.
- When only some of them fit together, the homeruns with the longest common path are put together first.
- The card says "Shared with 2 homeruns". The Designer can separate them.
- The homeruns stay separate circuits. Only the conduit is shared.
- Many wires in one conduit can also limit the current they may carry. The app does not check this, so
  the list says that an electrician must confirm it.

## 3. Cost

```text
length   = distance on the plan + rise or drop at the panel
wire     = length of each homerun × its number of wires
conduit  = each shared part once, by size, bought in whole pieces for the floor
fittings = counted from the route, in the size of the conduit
cost     = quantity × price from the database
```

| Fitting | How many |
|---|---|
| Elbow | 1 for each 90-degree turn, also where the conduit turns down to the panel |
| Coupling | 1 for each joint between two pieces on a straight part |
| Threaded adaptor (EMT: connector; IMC: locknut and bushing) | 1 where a conduit enters the panel |
| Junction box | 1 at each point where homeruns meet and continue in one conduit |

- The Moldex elbows, couplings and adaptors for every conduit size are already in the price list. For a
  conduit without matching fittings, the list says that its fittings have no product or price yet.
- These rules cover homerun conduits only. Fittings for the other wiring are not part of this plan.
- The route starts where the wire on the drawing ends, so no part is counted twice.
- A mark that no wire reaches is reported, because the piece to the last device is still missing.
- Without a scale there is no price, only a "Set the scale" button.

### Worked example (a test will check it)

These numbers are only for the test. They are not VED prices or electrical rules.

- Ceiling 3.0 m, panel 1.5 m, 3 wires for each homerun, pieces of 3 m. Small conduit fits 3 wires, big fits 6.
- Homerun A runs 6.0 m, turns, and runs 3.0 m to the panel. Homerun B joins it 1.0 m after the turn.
- Alone: A for 6.0 + 1.0 = 7.0 m, small conduit. Shared: 2.0 + 1.5 m drop = 3.5 m, big conduit.

| Item | Quantity | Test price | Amount |
|---|---|---|---|
| Wire A, 3 × 10.5 m | 31.5 m | 10.00 | 315.00 |
| Wire B, 3 × 3.5 m | 10.5 m | 10.00 | 105.00 |
| Small conduit, 7.0 m | 3 pieces | 50.00 | 150.00 |
| Big conduit, 3.5 m | 2 pieces | 80.00 | 160.00 |
| Small elbow, the turn of A | 1 | 5.00 | 5.00 |
| Big elbow, down to the panel | 1 | 8.00 | 8.00 |
| Small coupling, on the 6.0 m part | 1 | 2.00 | 2.00 |
| Big adaptor, at the panel | 1 | 6.00 | 6.00 |
| Junction box, where B joins A | 1 | 20.00 | 20.00 |
| **Total** | | | **771.00** |

Before acceptance, 771.00 shows as "Homeruns not accepted yet" and the total does not change. After
acceptance the total rises by exactly 771.00 when no other conduit is on the floor. Otherwise the pieces
are rounded once for the whole floor.

## 4. Tickets

One at a time, in this order. Each one ends with the full checks and a handover to Git.

**R1. Better routes (server)** (done 28 December 2026)
- Files: `backend/app/routing/homerun_paths.py` (new), `homerun_proposals.py`.
- Done when: the order in section 2 holds on hand-drawn test plans; a route stays inside when an inside
  way exists; changed, accepted and removed routes stay as they are; 20 marks with 130 walls take under
  1 second (measured: 0.11 s; the test allows 5 s on a slow computer); the same plan always gives the same routes.
- Tests: `test_homerun_paths.py` (new), `test_homerun_proposals.py`.

**R2. Routes without Save, and easy to see** (done 28 December 2026)
- Files: `POST /api/floor-plans/{id}/interpretation/homerun-routes` with
  `backend/app/services/homerun_route_service.py`; `homerun_proposals.py`;
  `frontend/src/api/planInterpretation.js`, `homerunRoutes.js`, `deviceConnections.js`,
  `observedWiringDraft.js`, `editor/useHomerunRoutes.js` (new), `editor/usePlanEditor.js`,
  `editor/DeviceCard.jsx`, `canvas/homerunLanes.js` (new), `canvas/WireLayers.jsx`,
  `routing/wiringDesign.js`.
- Done when: choosing a panel or moving a mark, panel or wall redraws the route without Save; late answers
  never replace newer ones; Undo works; nothing is stored until Save; only the project's Designer can ask;
  lines are thicker, show their length and stay apart where they overlap (on screen only); 3D shows the
  same points.
- Tests: the new address with its access rules, `homerunRoutes.test.js`, `DeviceCard.test.jsx`,
  `PlanEditorPage.test.jsx`.

**R3. Panels: guess, name and missing panel** (done 28 December 2026)
- Files: `homerun_proposals.py`, `backend/app/schemas/plan_interpretation.py` (`panel_guess` on a route,
  `panel_name` on a panel), `connection_estimates.py`, `homerunRoutes.js`, `editor/DeviceCard.jsx`,
  `editor/WireCard.jsx`, `editor/planTodo.js`, `editor/ListsCard.jsx`, `editor/MaterialsList.jsx`,
  `PlanEditorPage.jsx`.
- Done when: a guess is marked and never counted until confirmed; one answer can cover all marks; a plan
  without a panel offers "Place the panel"; a panel's name shows in the lists; every mark without a route
  shows its reason.
- Tests: one, several and no panels, two drawings on one sheet, a panel that is removed.

**R4. Heights and place** (done 28 December 2026)
- Files: `application_defaults_service.py` (`panel_center_height_meters`), `device_mounting.py`,
  `connection_estimates.py`, `draft_takeoff.py`, `draft_bom_service.py`, `bom_display.py`,
  `approved_layout_service.py`, `backend/app/schemas/plan_interpretation.py` (`place_assumed` on a wire),
  `frontend/src/features/admin/planDefaults.js`, `homerunRoutes.js`, `deviceMounting.js`, `wireDrawing.js`,
  `wireJunctions.js`, `editor/DeviceCard.jsx`, `editor/WireCard.jsx`, `editor/ListsCard.jsx`,
  `editor/MaterialsList.jsx`, `editor/planTodo.js`.
- The place is assumed when a route is accepted, not before. A homerun can continue a wire on the drawing,
  and joined wires need one place, so both get it in the same step.
- Done when: the panel height is an Admin setting instead of a number in the code; a height the Designer
  typed wins; an assumed height or place is marked "estimated"; saved and approved plans keep their amounts.
- Tests: `backend/tests` for heights and takeoff, `planDefaults` tests.

**R5. Shared conduits** (done 28 December 2026)
- Files: `shared_conduits.py` (new), `path_lengths.py`, `draft_takeoff.py`, `draft_bom_service.py`,
  `wiring_material_pairing.py` (`conduit_fill` on a wire and conduit pair), `interpretation_review_service.py`,
  `approved_bom_publication.py`, `bom_display.py`, `bom_service.py`,
  `backend/app/api/routes/plan_interpretation.py`, `backend/app/schemas/plan_interpretation.py`
  (`conduit_separate` on a wire), `frontend/src/features/admin/` (`AdminWiringPairs.jsx`, `PairPanel.jsx`,
  `wirePairs.js`), `homerunRoutes.js`, `editor/DeviceCard.jsx`, `editor/MaterialsList.jsx`, `CompactBOMTable.jsx`.
- The table is part of each wire and conduit pair, not a new screen.
- Saving a plan writes the panel height on the panel itself. A version from before R4 has no such height.
  R4 used today's Admin height when such a version was approved; now it counts as it did before R4.
- A conduit sold per length whose product states no length counts as 3 m, as for all other conduits. The
  line is then marked "estimated".
- Done when: the Admin can fill in the table; homeruns share only when the table says they fit; a bigger size is
  chosen when needed; an empty table keeps every conduit separate; circuits stay separate; the Designer can
  separate a shared run; saved and approved plans keep their amounts.
- Tests: fits, needs a bigger size, no size fits, empty table, separated by the Designer.

**R6. Cost of the homeruns, with fittings** (done 28 December 2026)
- Files: `homerun_fittings.py` (new), `path_lengths.py`, `shared_conduits.py`, `draft_bom_service.py`,
  `bom_display.py`, `bom_export.py`, `item_pricing_service.py`, `application_defaults_service.py`
  (`emt_fitting_style`), `automatic_plan_setup.py`, `interpretation_review_service.py`,
  `backend/app/api/routes/plan_interpretation.py`, `editor/MaterialsList.jsx`, `CompactBOMTable.jsx`,
  `bomPricingRows.js`, `pdfReportData.js`, `planDefaults.js`, `AdminDefaults.jsx`.
- A fitting is found in the price list by brand, kind of conduit, exact size and name. Exactly one match is
  used. With none, or more than one, the fitting is listed without a price and the total says "not complete".
- IMC pipe is sold with its coupling, so no couplings are added.
- Added on 29 December 2026: a locknut and a bushing that are sold apart count as two products. IMC or RSC of a
  brand without a fitting takes the cheapest one of another brand; RSC takes the locknut and bushing of IMC,
  because the thread is the same. Flexible conduit gets one straight connector at the panel, no elbows and no
  couplings. A conduit bigger than 3/4" gets a square pull box, at least six times as long as the conduit is wide.
- A turn at a junction box needs no elbow. Turns that are not 90 degrees get none either; the list says how many.
- "Homeruns not accepted yet" is what the total would rise by. It is calculated only in the editor.
- A saved plan remembers its kind of EMT fittings. A version from before R6 counts no fittings.
- "Wires on the ceiling" now really follows the ceiling height, as the field always said. A plan with its own
  ceiling height and that field left empty counts its drops from now on, also when it was saved before.
- Done when: the worked example gives 771.00 to the centavo; the amount before acceptance is apart from the
  total, the exports and the Client's cost; screen, CSV and Excel agree after acceptance; nothing is counted
  twice with wiring read from the drawing; a later price change leaves approved amounts alone.
- Tests: the worked example, a missing scale, a missing price, a conduit without matching fittings.

**R7. Panel on another floor** (done 28 December 2026)
- Files: `other_floor_wiring.py` (new), `homerun_proposals.py`, `endpoint_connections.py`, `draft_takeoff.py`,
  `shared_conduits.py`, `homerun_fittings.py`, `draft_bom_service.py`, `interpretation_review_service.py`,
  `backend/app/schemas/plan_interpretation.py`, `backend/app/api/routes/plan_interpretation.py`,
  `homerunRoutes.js`, `deviceConnections.js`, `wiringCheck.js`, `editor/OtherFloor.jsx` (new),
  `editor/PlacePicker.jsx` (new), `editor/DeviceCard.jsx`, `editor/WireCard.jsx`, `editor/planTodo.js`,
  `editor/MaterialsList.jsx`, `editor/ListsCard.jsx`, `canvas/WireLayers.jsx`, `CompactBOMTable.jsx`.
- The mark remembers the panel on the other plan and one place on each plan (`homerun_other_floor`). Its route on
  this plan ends at that place (`target_kind` is `other_floor`). Only a Designer sets this; it is never guessed.
- The way on the other plan uses the same A* router, in the ceiling there. When the wires come through at the
  panel itself, they go straight to it.
- Height between the floors = the difference between the two floor heights. The app asks for it, and whether this
  floor is above or below, and saves it for both floors.
- Without a scale, a ceiling height, the floor height or a way on the other plan, the whole homerun has no length
  and no price. The card says which one is missing.
- The whole way counts in the plan with the homerun, and nowhere else. A saved plan keeps the way on the other
  plan as it was. The scale and the heights of the other plan stay live, like those of the plan itself.
- Homeruns share a conduit over both floors only when they go through at the same place to the same panel.
- The Admin's review and the Client's plan mark where the wires leave the floor (`passages` in
  `approved_draft_presentation.py`). They get the place and the floor's name, not the panel or the other plan.
- Not covered: two floors drawn on one sheet; the plan with the panel does not show the homeruns that come in
  from other floors; the 3D view shows only the part on its own floor.
- Done when: a route to another floor needs a chosen vertical point on both floors (`AGENTS.md` section 18);
  the height between floors is counted once; without floor heights the app asks and gives no price.
- Tests: the lengths, up and down; everything that can be missing; fittings and sharing over two floors; access; saving.

No new package, database migration, model download or training is needed for R1 to R7. The conduit table is
stored with the other Admin settings.

## 5. The owner's answers (27 December 2026)

| | Question | Answer |
|---|---|---|
| 1 | Several panels | The app suggests the one with the shortest route, marked as a guess |
| 2 | A wall in the way | Pass above it in the ceiling or below it under the floor |
| 3 | Cost before acceptance | Its own amount beside the total |
| 4 | Panel height when nobody typed one | 1.8 m, editable by the Admin, marked "estimated" |
| 5 | Ceiling or floor when the drawing does not say | Ceiling, marked "estimated" |
| 6 | Conduit | Shared when the wires fit. The app decides from a table that VED fills in. Since 29 December it holds estimates, with a warning |
| 7 | Fittings | Counted from the route: elbows, couplings, adaptors, and a junction box where homeruns join |
| 8 | Panel on another floor | Last (R7) |
| 9 | EMT fittings (28 December) | An Admin setting, set-screw to begin with, or compression |
| 10 | Junction box (28 December) | Metal: the combination box and one cover. PVC: the Moldex box. Since 29 December, a pull box for conduits bigger than 3/4" |
| 11 | IMC at the panel (28 December) | VED's own "IMC L&B" price, which is a locknut plus a bushing. Where they are sold apart, both |
| 12 | Cost of a homerun to another floor (28 December) | All of it in the plan with the homerun |
| 13 | Height between the floors (28 December) | Asked when it is needed. No price until it is typed |

Still needed from VED, but not before building:

- **The table.** Filled in on 29 December 2026 with estimates for copper building wire from 2 to 250 mm² in conduits
  from 1/2" to 4": 40% of the inside area of the smallest kind of pipe, never more than the code's own fill tables for
  a bigger wire, and at most 9 wires. Data cables have no number, so they keep their own conduit. An electrician must
  check the counts. Until the Admin clears "This is a planning guess" on a wire and conduit pair, the homerun's card,
  the material list, the downloads and the Client's costs say that its counts are estimates.
