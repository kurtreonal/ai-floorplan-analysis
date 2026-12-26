// Doors and windows. Each lies on a wall: its two points are on the middle line of the wall, in pixels of the drawing.

/** The usual sizes until the server says otherwise. The Admin's shared defaults replace them. */
export const USUAL_SIZES = { door_width_meters: .9, door_height_meters: 2.1, window_width_meters: 1.2, window_sill_height_meters: .9, window_top_height_meters: 2.1 }

const live = item => item.disposition !== 'rejected'
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

export const openingWidth = ({ points }) => distance(points[0], points[1])
export const openingCenter = ({ points }) => between(points[0], points[1], .5)
export const usualWidth = (kind, sizes = USUAL_SIZES) => sizes[kind === 'door' ? 'door_width_meters' : 'window_width_meters']

/** From the floor to the bottom and to the top, in meters. What nobody measured comes from the usual sizes. */
export function openingHeights(opening, sizes = USUAL_SIZES) {
  const door = opening.kind === 'door'
  return { sill: opening.sill_height_meters ?? (door ? 0 : sizes.window_sill_height_meters), top: opening.top_height_meters ?? (door ? sizes.door_height_meters : sizes.window_top_height_meters) }
}

/** Where a point is along a wall, and how far beside it. */
function onLine(point, { start, end }) {
  const length = distance(start, end) || 1, x = (end.x - start.x) / length, y = (end.y - start.y) / length
  const along = (point.x - start.x) * x + (point.y - start.y) * y
  return { along, beside: Math.abs((point.x - start.x) * y - (point.y - start.y) * x), length }
}

/** The wall an opening lies on, or nothing when that wall moved away or was removed. */
export function openingWall(opening, walls, slack = .01) {
  let best = null
  for (const wall of walls.filter(live)) {
    const ends = opening.points.slice(0, 2).map(point => onLine(point, wall))
    if (ends.some(({ along, beside, length }) => beside > slack || along < -slack || along > length + slack)) continue
    const off = Math.max(...ends.map(({ beside }) => beside))
    if (!best || off < best.off) best = { wall, off }
  }
  return best?.wall
}

/** The parts of a wall that other doors and windows take, in order. */
function takenOn(wall, openings, exceptId) {
  return openings.filter(item => live(item) && item.id !== exceptId && openingWall(item, [wall]))
    .map(item => item.points.slice(0, 2).map(point => onLine(point, wall).along).sort((a, b) => a - b)).sort((a, b) => a[0] - b[0])
}

/** The free parts of a wall, from its start to its end. */
function freeOn(wall, openings, exceptId) {
  const length = distance(wall.start, wall.end), free = []
  let from = 0
  for (const [start, end] of takenOn(wall, openings, exceptId)) { if (start > from) free.push([from, start]); from = Math.max(from, end) }
  if (length > from) free.push([from, length])
  return free
}

/** The place on a wall nearest to a point where an opening of this width fits. `reach` is how far the wall may be.
 *  `problem` says why it does not fit there; nothing at all comes back when no wall is near. */
export function placeOpening(point, width, { walls, openings = [], reach = Infinity, exceptId = null, wallId = null }) {
  let near = null
  for (const wall of walls) {
    if (!live(wall) || wallId && wall.id !== wallId) continue
    const { along, length } = onLine(point, wall), at = Math.max(0, Math.min(length, along)), away = distance(point, between(wall.start, wall.end, at / (length || 1)))
    if (length > 1e-6 && away <= reach && (!near || away < near.away)) near = { wall, along: at, length, away }
  }
  if (!near || !(width > 0)) return null
  const { wall, along, length } = near, half = width / 2
  const centers = freeOn(wall, openings, exceptId).filter(([from, to]) => to - from >= width - 1e-6).map(([from, to]) => Math.max(from + half, Math.min(to - half, along)))
  if (!centers.length) return { wallId: wall.id, problem: width > length ? 'This wall is too short for it.' : 'There is no room left on this wall.' }
  const center = centers.sort((a, b) => Math.abs(a - along) - Math.abs(b - along))[0]
  return { wallId: wall.id, points: [center - half, center + half].map(at => between(wall.start, wall.end, Math.max(0, Math.min(1, at / length)))) }
}

/** The same opening with one of its ends (0 or 1) pulled to a point. The other end stays. */
export function pullOpening(opening, end, point, { walls, openings = [], least = 1 }) {
  const wall = openingWall(opening, walls)
  if (!wall) return opening
  const ends = opening.points.map(item => onLine(item, wall).along), fixed = ends[1 - end], length = distance(wall.start, wall.end)
  const [from, to] = freeOn(wall, openings, opening.id).find(([start, stop]) => fixed >= start - 1e-6 && fixed <= stop + 1e-6) || [0, length], up = ends[end] > fixed
  const at = up ? Math.min(to, Math.max(fixed + least, onLine(point, wall).along)) : Math.max(from, Math.min(fixed - least, onLine(point, wall).along))
  return { ...opening, points: opening.points.map((item, index) => index === end ? between(wall.start, wall.end, at / length) : item) }
}

/** How far the nearer end is from the start of its wall, in pixels. */
export function openingStart(opening, wall) { return Math.min(...opening.points.slice(0, 2).map(point => onLine(point, wall).along)) }

const swingOf = opening => (opening.swing || 'start_left').split('_')
/** The same door with its hinges at the other end, or opening to the other side. */
export function turnDoor(opening, what) {
  const [end, side] = swingOf(opening)
  return { ...opening, swing: what === 'hinges' ? `${end === 'start' ? 'end' : 'start'}_${side}` : `${end}_${side === 'left' ? 'right' : 'left'}` }
}

/** An open door on the plan: its hinges, the edge of the open leaf, and the quarter circle it turns through. */
export function doorSwing(opening) {
  const [end, side] = swingOf(opening), [a, b] = opening.points, hinge = end === 'start' ? a : b, shut = end === 'start' ? b : a
  const turn = (side === 'left' ? -1 : 1) * (end === 'start' ? 1 : -1), x = shut.x - hinge.x, y = shut.y - hinge.y
  const at = angle => ({ x: hinge.x + x * Math.cos(angle) - y * Math.sin(angle), y: hinge.y + x * Math.sin(angle) + y * Math.cos(angle) })
  return { hinge, leaf: at(turn * Math.PI / 2), arc: Array.from({ length: 13 }, (_, step) => at(turn * Math.PI / 2 * step / 12)) }
}

const inside = (point, outline) => outline.reduce((is, a, index) => { const b = outline[(index + 1) % outline.length]; return (a.y > point.y) !== (b.y > point.y) && point.x < a.x + (b.x - a.x) * (point.y - a.y) / (b.y - a.y) ? !is : is }, false)
/** A new door opens into a room when only one of its sides has one. */
export function doorIntoRoom(opening, rooms) {
  if (opening.kind !== 'door') return opening
  const other = turnDoor(opening, 'side'), room = door => rooms.some(item => live(item) && inside(between(openingCenter(door), doorSwing(door).arc[6], .5), item.boundary))
  return !room(opening) && room(other) ? other : opening
}
