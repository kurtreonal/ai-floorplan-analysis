// Doors and windows cut into the walls of the 3D view. Lengths are scene units; heights count from the foot of the wall.
import { openingHeights, USUAL_SIZES } from '../../geometry/openings.js'

const EPS = 1e-7
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

/** How far a point is along a wall, from its start. */
export function alongWall({ start, end }, point) {
  const x = end.x - start.x, y = end.y - start.y
  return ((point.x - start.x) * x + (point.y - start.y) * y) / Math.hypot(x, y)
}

/** Walls with what is cut into them. Each item: { id, kind, wallId, points in scene units, swing, heights in meters }.
 *  One nobody could name yet ("unknown") cuts nothing. */
export function withOpenings(walls, items, unit, sizes = USUAL_SIZES) {
  return walls.map(wall => {
    const openings = items.filter(item => item.wallId === wall.id && ['door', 'window', 'opening'].includes(item.kind)).flatMap(item => {
      const [a, b] = item.points.map(point => alongWall(wall, point)), { sill, top } = openingHeights(item.kind === 'opening' ? { ...item, kind: 'door' } : item, sizes)
      const bottom = sill * unit, height = Math.min(top * unit, wall.height)
      return Math.abs(a - b) > EPS && height - bottom > EPS ? [{ id: item.id, kind: item.kind, swing: item.swing, from: Math.min(a, b), to: Math.max(a, b), turned: a > b, bottom, top: height }] : []
    })
    return openings.length ? { ...wall, openings } : wall
  })
}

/** The part of an outline between two places along the wall. */
function strip(outline, wall, from, to) {
  let result = outline
  for (const [at, sign] of [[from, 1], [to, -1]]) {
    if (!Number.isFinite(at)) continue
    const next = []
    result.forEach((point, index) => {
      const other = result[(index + 1) % result.length], p = (alongWall(wall, point) - at) * sign, q = (alongWall(wall, other) - at) * sign
      if (p >= -EPS) next.push(point)
      if (p > EPS && q < -EPS || p < -EPS && q > EPS) next.push(mix(point, other, p / (p - q)))
    })
    result = next
  }
  return result.length > 2 ? result : null
}

/** What stays of `ranges` without `holes`; both are lists of [bottom, top]. */
function without(ranges, holes) {
  return holes.reduce((left, [low, high]) => left.flatMap(([from, to]) => [[from, Math.min(to, low)], [Math.max(from, high), to]].filter(([a, b]) => b - a > EPS)), ranges)
}

/** The wall in upright pieces: `outlines` on the floor, the heights that are `solid`, and the open `sides` at a door or window. */
export function wallPieces(wall) {
  const openings = wall.openings || [], cuts = [...new Set(openings.flatMap(({ from, to }) => [from, to]))].sort((a, b) => a - b)
  const solid = index => {
    const from = cuts[index - 1] ?? -Infinity, to = cuts[index] ?? Infinity
    return without([[0, wall.height]], openings.filter(item => item.from <= from + EPS && item.to >= to - EPS).map(item => [item.bottom, item.top]))
  }
  return Array.from({ length: cuts.length + 1 }, (_, index) => {
    const from = cuts[index - 1] ?? -Infinity, to = cuts[index] ?? Infinity, ranges = solid(index)
    const outlines = cuts.length ? wall.footprints.map(outline => strip(outline, wall, from, to)).filter(Boolean) : wall.footprints
    const sides = [[from, index - 1], [to, index + 1]].filter(([at]) => Number.isFinite(at)).flatMap(([at, next]) => {
      const open = without(ranges, solid(next)), on = point => Math.abs(alongWall(wall, point) - at) < EPS * 10
      return open.length ? outlines.flatMap(outline => outline.map((point, i) => [point, outline[(i + 1) % outline.length]]).filter(edge => edge.every(on)).map(edge => ({ edge, ranges: open }))) : []
    })
    const boundary = wall.boundary.flatMap(([a, b]) => {
      const p = alongWall(wall, a), q = alongWall(wall, b), low = Math.min(p, q), high = Math.max(p, q)
      if (!cuts.length) return [[a, b]]
      if (high - low < EPS) return low >= from - EPS && low < to - EPS ? [[a, b]] : []
      const start = Math.max(low, from), stop = Math.min(high, to)
      if (stop - start < EPS) return []
      const at = value => mix(a, b, (value - p) / (q - p))
      return [p < q ? [at(start), at(stop)] : [at(stop), at(start)]]
    })
    return { outlines, solid: ranges, sides, boundary }
  })
}

/** The foot of a wall on the floor, without the places where one can walk through. */
export const wallFeet = wall => wallPieces(wall).filter(({ solid }) => solid[0]?.[0] < EPS).flatMap(({ outlines }) => outlines)
