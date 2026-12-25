# Doors and windows

Doors and windows are parts of the building, not electrical symbols. They have no symbol class, no
price and no line in the material list. They are saved with the walls in the shared canonical
geometry, so 2D and 3D show the same ones.

| Ticket | What it adds | Status |
|---|---|---|
| O1 | Add and change them by hand on the 2D plan | Done (26 December 2026) |
| O2 | Show them in the 3D view, with the wall cut open | Done (26 December 2026) |
| O3 | Suggest them on a scanned drawing | Done (26 December 2026), passed its gate |

## O1. By hand on the 2D plan

- The tool **Add a door or window** puts one on the wall under the pointer, as wide as usual. Its
  place and width show before the click. The plan needs a scale first.
- One can be moved along its wall or to another wall, made wider from either end, turned, changed from
  door to window, given its own heights, or removed. Undo and redo work.
- It is drawn with the usual plan symbols over the walls, never on the original drawing. "Doors and
  windows" in the layers menu hides them.
- A wall that has one cannot be deleted, split through it, or made too short for it. The message says so.
- Doors and windows on the same wall never overlap.
- After a new analysis of the same drawing, the ones a Designer added or answered stay, with their wall.
  Unanswered suggestions come from the new scan.

### Data

| Where | What is stored |
|---|---|
| Review (`openings`) | `id`, `disposition`, `kind`, `points` in pixels; optional `sill_height_meters`, `top_height_meters`, `swing` |
| Review (`opening_defaults`) | The usual sizes at the time of saving, only when the plan has doors or windows |
| Canonical layout (`openings`) | The same in meters, with `associated_wall_id` and the heights used |

- `swing` is the end with the hinges and the side the door opens to, seen from the first point to
  the second: `start_left`, `start_right`, `end_left` or `end_right`.
- The optional keys are written only when they are set. Layouts saved earlier stay as they were, and
  no table was added.
- The usual sizes are in Settings → Shared defaults → Doors and windows. They start as a door of
  0.9 × 2.1 m and a window 1.2 m wide, from 0.9 m to 2.1 m above the floor. These are **estimates**,
  and the card says so until someone enters a measured height. Changing them later changes no saved
  or published plan.

## O2. In the 3D view

- The wall is cut: solid below a window, above the top, and beside the opening.
- The door and window models made with Blender stand in the cut, stretched to its size. The app draws
  the door frame, because the wall decides how wide and deep it is. A door stands open, as on the drawing.
- Joined walls, low walls and see-through walls work too. Low walls cut the models at the same height.
- A click on one in the editor opens its card, and "Doors and windows" in the layers menu closes the walls
  again. Clients and the Admin's review see them too.
- Only the look changes: no measurement, route or price uses the cut. A route still never goes through a wall.
- Files: `wallCuts.js` (where a wall is solid), `wallGeometry.js`, `OpeningModel3D.jsx`,
  `draftRoomScene.js` and `canonicalScene.js`.

## O3. On a scanned drawing

- Rules, no AI training (`openings.py`). A **door** is a quarter circle with its open leaf, solid or
  dashed, that hangs on a wall with a way through and turns through empty space. A **window** is a hollow
  piece of a filled wall with both faces drawn on as thin lines. A plain gap suggests nothing.
- When a hollow piece of wall has only part of a door swing, the app asks "Door or window?".
- It runs last, after walls, devices and wires, and only adds suggestions. If it fails, the scan goes on
  without them. Nothing inside a detected device is suggested.
- The editor shows suggestions in orange. The card asks what it is: Door, Window or Neither. The list has
  "Accept all", which leaves out the unsure ones. A suggestion is not saved, does not cut the wall in 3D,
  does not protect its wall and does not hold up finishing a review.
- A scanned wall often stops at a door. Accepting the door carries the wall over the gap, so that the
  door stands in a wall. It counts as the Designer's change, and undo takes both back.
- A plan scanned before this needs a new analysis to get suggestions.

### Measured

The drawings are private and stay out of Git. The gate was: at least 8 in 10 suggestions right.

| Run | Right |
|---|---|
| First rules, on older drawings they were not made with | 0 of 20: **failed**, so the rules were made stricter |
| Stricter rules, frozen, on 9 drawings never looked at before | 19 of 23 (83%). One plan is in there twice; counted once it is 16 of 20 (80%): **passed** |
| Final rules, on all 22 drawings, by now all seen | 43 of 43 on a real door or window; one of them asks "Door or window?" |

The second row is the fair number to expect on a new drawing. The last one only shows that the later
corrections work.

### What it does not find

- Doors on worn or photographed paper, and doors drawn without a swing. Many electrical plans draw no doors.
- Windows in walls drawn as two thin lines, because nothing sets them apart from the wall.
- Anything on a drawing with more than 90 wall lines. Those are mostly desks or ceiling grids read as
  walls, but a very large building gets no suggestions either.
- It adds about 2 to 60 seconds to a scan, depending on the size of the drawing and the number of walls.

A trained detector could find more. That is a separate decision for the owner.
