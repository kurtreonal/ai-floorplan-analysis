// What is inside the walls of a plan. The 3D view uses it to lay a floor where no room is drawn, and to know which
// side of a wall is outside. It is only for the look, and never measured.
import { footprint } from './wallGeometry.js'

const MOST = 900 // squares along the long side of the plan

function near(outline, x, y, reach) {
  let within = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[j], [bx, by] = outline[i], dx = bx - ax, dy = by - ay
    const part = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    if (Math.hypot(ax + dx * part - x, ay + dy * part - y) <= reach) return true
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) within = !within
  }
  return within
}

/** How much of an outer wall shows: all of it when we look at its inside, nothing when it would hide the rooms. */
export function wallShown(look, outward) {
  return Math.min(1, Math.max(0, ((look.x * outward[0] + look.z * outward[1]) / Math.max(.2, Math.hypot(look.x, look.z)) - .18) * 4))
}

/** `closed` says whether the walls go round most of the plan. `floor` is what lies inside them, as [x, y, width, depth].
 *  `outward(wall)` is the way an outer wall faces, as [x, y], or null for a wall between two rooms. */
export function planInside(walls, unit = 1) {
  const feet = walls.flatMap(footprint), xs = feet.flatMap(outline => outline.map(([x]) => x)), ys = feet.flatMap(outline => outline.map(([, y]) => y))
  if (!feet.length) return { closed: false, floor: [], outward: () => null }
  const least = list => list.reduce((a, b) => Math.min(a, b)), most = list => list.reduce((a, b) => Math.max(a, b))
  const x0 = least(xs), y0 = least(ys), width = most(xs) - x0, depth = most(ys) - y0
  const side = Math.max(.05 * unit, Math.max(width, depth) / MOST), across = Math.ceil(width / side) + 4, down = Math.ceil(depth / side) + 4
  const left = x0 - 2 * side, top = y0 - 2 * side, cells = new Uint8Array(across * down) // 0 inside, 1 wall, 2 outside
  for (const outline of feet) {
    const reach = side * .71, from = [least(outline.map(([x]) => x)) - reach, least(outline.map(([, y]) => y)) - reach], to = [most(outline.map(([x]) => x)) + reach, most(outline.map(([, y]) => y)) + reach]
    for (let j = Math.max(0, Math.floor((from[1] - top) / side)); j < Math.min(down, Math.ceil((to[1] - top) / side)); j++) for (let i = Math.max(0, Math.floor((from[0] - left) / side)); i < Math.min(across, Math.ceil((to[0] - left) / side)); i++)
      if (!cells[j * across + i] && near(outline, left + (i + .5) * side, top + (j + .5) * side, reach)) cells[j * across + i] = 1
  }
  // From the edge of the page, everything that can be reached without crossing a wall is outside.
  const queue = new Int32Array(across * down)
  let last = 0
  const visit = cell => { if (!cells[cell]) { cells[cell] = 2; queue[last++] = cell } }
  visit(0)
  for (let first = 0; first < last; first++) {
    const cell = queue[first], i = cell % across
    if (i) visit(cell - 1)
    if (i < across - 1) visit(cell + 1)
    if (cell >= across) visit(cell - across)
    if (cell < across * (down - 1)) visit(cell + across)
  }
  const inside = cells.reduce((sum, cell) => sum + (cell === 0), 0), closed = inside * side * side > .35 * width * depth
  const at = (x, y) => { const i = Math.floor((x - left) / side), j = Math.floor((y - top) / side); return i < 0 || j < 0 || i >= across || j >= down ? 2 : cells[j * across + i] }

  function outward({ start, end, thickness = 0 }) {
    const x = end.x - start.x, y = end.y - start.y, long = Math.hypot(x, y), away = [-y / long, x / long]
    const covered = way => [.2, .35, .5, .65, .8].filter(part => {
      let px = start.x + x * part, py = start.y + y * part, far = thickness / 2 + 3 * side
      px += away[0] * way * far; py += away[1] * way * far
      if (closed) return at(px, py) !== 2
      // Walls that do not close: a side with another wall further on counts as inside.
      for (; px > left && py > top && px < left + across * side && py < top + down * side; px += away[0] * way * side, py += away[1] * way * side) if (at(px, py) === 1) return true
      return false
    }).length > 2
    const one = covered(1), other = covered(-1)
    return one === other ? null : one ? [-away[0], -away[1]] : away
  }
  return { closed, floor: strips(cells, across, down).map(([i, j, wide, high]) => [left + i * side, top + j * side, wide * side, high * side]), outward, whole: [x0, y0, width, depth] }
}

/** The inside and what is under the walls, as few rectangles. It ends just before the outside of the outer walls. */
function strips(cells, across, down) {
  const covered = (i, j) => { for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (cells[(j + b) * across + i + a] === 2) return false; return true }
  const done = [], open = new Map()
  for (let j = 2; j < down - 1; j++) {
    const now = new Map()
    if (j < down - 2) for (let i = 2; i < across - 2; i++) {
      if (!covered(i, j)) continue
      const from = i
      while (i < across - 2 && covered(i, j)) i++
      now.set(`${from}:${i}`, open.get(`${from}:${i}`) ?? [from, j, i - from, 0])
    }
    for (const [key, piece] of open) if (!now.has(key)) done.push(piece)
    open.clear()
    for (const [key, piece] of now) { piece[3]++; open.set(key, piece) }
  }
  return done
}
