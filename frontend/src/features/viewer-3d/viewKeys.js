/** How the plan in 3D is turned and shown: the same in the editor and where it is only looked at. */
export const TURN = Math.PI / 4
export const LOW = 1.4 // How high a wall is always solid, in meters. What stands above it makes room for the view.
const STEP = Math.PI / 12
const KEYS = { ArrowLeft: view => view.turn(-STEP), ArrowRight: view => view.turn(STEP), ArrowUp: view => view.turn(0, STEP), ArrowDown: view => view.turn(0, -STEP), '+': view => view.zoom(1.3), '=': view => view.zoom(1.3), '-': view => view.zoom(1 / 1.3) }

/** Turns or zooms the view with a key. Says whether the key was meant for it. */
export function turnWithKeys(event, view) {
  if (!event.target.matches?.('[data-viewer-3d]') || event.ctrlKey || event.metaKey || event.altKey || !KEYS[event.key] || !view) return false
  event.preventDefault(); event.stopPropagation(); KEYS[event.key](view)
  return true
}
