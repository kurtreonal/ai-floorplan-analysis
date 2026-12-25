# Doors and windows

Doors and windows are parts of the building, not electrical symbols. They have no symbol class, no
price and no line in the material list. They are saved with the walls in the shared canonical
geometry, so 2D and 3D show the same ones.

| Ticket | What it adds | Status |
|---|---|---|
| O1 | Add and change them by hand on the 2D plan | Done (26 December 2026) |
| O2 | Show them in the 3D view, with the wall cut open | Done (26 December 2026) |
| O3 | Find them on a scanned drawing | Next, and only if it passes its gate |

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

- Rules, no AI training: gaps in a wall, the arc of a door, and the short cross lines of a window in a
  double-line wall.
- It runs after the wall steps, because two of them stop when openings already exist
  (`chromatic_walls.py`, `pdf_wall_recognition.py`).
- An unsure one asks "Door or window?". Everything stays a suggestion until a Designer confirms it.
- **Gate:** at least 8 in 10 suggestions are right on hand-marked local drawings, which stay out of Git.
  Otherwise it stays off. A trained detector would be a separate decision for the owner.
