// Homeruns to one panel often use the same path. On screen they are drawn beside each other there, so that every one can be
// seen and clicked. This is for the drawing only: the points of a wire, its length and the materials never change.
import { live } from '../editor/planTodo.js'
import { isHomerun } from '../homerunRoutes.js'

const GAP = 5, WIDEST = 30 // pixels on the screen, between two lines and for all of them together
const SAME = .5 // pixels of the drawing

/** The wires that go from a homerun mark to its panel. */
export function homerunWires({ symbols, wirings }, presentations) {
  const marks = new Set(symbols.filter(symbol => live(symbol) && isHomerun(symbol, presentations)).map(symbol => symbol.id))
  return wirings.filter(wire => live(wire) && wire.origin === 'generated' && marks.has(wire.source_device_id))
}

/** For every wire, and every piece of it: its place among the `count` wires that lie on each other there. */
export function homerunLanes(wires) {
  const lanes = new Map(wires.map(wire => [wire.id, wire.points.slice(1).map(() => ({ lane: 0, count: 1 }))]))
  const pieces = wires.flatMap(({ id, points }) => points.slice(1).flatMap((b, index) => {
    const a = points[index], level = Math.abs(a.y - b.y) <= SAME
    if (!level && Math.abs(a.x - b.x) > SAME) return []
    const [low, high] = (level ? [a.x, b.x] : [a.y, b.y]).sort((one, other) => one - other)
    return [{ id, index, level, line: level ? a.y : a.x, low, high }]
  })).sort((one, other) => one.level - other.level || one.low - other.low)
  const groups = []
  for (const piece of pieces) {
    const met = groups.filter(group => group.some(other => other.level === piece.level && Math.abs(other.line - piece.line) <= SAME && Math.min(other.high, piece.high) - Math.max(other.low, piece.low) > SAME))
    const joined = [...met.flat(), piece]
    for (const group of met) groups.splice(groups.indexOf(group), 1)
    groups.push(joined)
  }
  for (const group of groups) {
    const ids = [...new Set(group.map(piece => piece.id))].sort()
    for (const { id, index } of group) lanes.get(id)[index] = { lane: ids.indexOf(id), count: ids.length }
  }
  return lanes
}

/** The points to draw a wire with, each piece in its own lane. `scale` is how far the plan is zoomed in. */
export function lanePoints({ points }, lanes, scale) {
  const aside = index => {
    const place = lanes[index]
    return !place || place.count < 2 ? 0 : (place.lane - (place.count - 1) / 2) * Math.min(GAP, WIDEST / (place.count - 1)) / scale
  }
  return points.map((point, at) => {
    const moved = { ...point }
    for (const index of [at, at - 1]) {
      const a = points[index], b = points[index + 1]
      if (!a || !b) continue
      if (Math.abs(a.y - b.y) <= SAME) moved.y = point.y + aside(index)
      else if (Math.abs(a.x - b.x) <= SAME) moved.x = point.x + aside(index)
    }
    return moved
  })
}

/** Where the length of a wire can be read: the middle of its longest piece that it shares with the fewest others. */
export function labelPlace({ points }, lanes) {
  const pieces = points.slice(1).map((b, index) => ({ a: points[index], b, count: lanes[index]?.count || 1, length: Math.hypot(b.x - points[index].x, b.y - points[index].y) }))
  const { a, b } = pieces.sort((one, other) => one.count - other.count || other.length - one.length)[0]
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}
