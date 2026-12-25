// Doors and windows the scan suggests. They stay suggestions until someone says what they are.
import { openingWall } from '../../geometry/openings.js'

const EDGE = .5 // pixels: closer than this, two ends are the same place
const live = item => item.disposition !== 'rejected'
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const isSuggestion = opening => opening.disposition === 'unresolved'

/** What the scan found and nobody answered yet, in the shape of the plan. `unsure`: a door or a window. */
export function suggestedOpenings(candidates, answered) {
  const known = new Set(answered.map(item => item.id))
  return candidates.filter(item => !known.has(item.id)).map(({ id, opening_type: type, start, end, swing }) => ({
    id, disposition: 'unresolved', kind: type === 'window' ? 'window' : 'door', points: [start, end].map(({ x, y }) => ({ x, y })),
    ...(type === 'door' && swing ? { swing } : {}), ...(['door', 'window'].includes(type) ? {} : { unsure: true }),
  }))
}

/** The walls with one of them under the whole opening. A scanned wall often stops at a door, and goes on after it. */
function wallUnder(opening, walls) {
  if (openingWall(opening, walls)) return { walls, points: opening.points }
  const width = distance(...opening.points)
  let best = null
  for (const wall of walls.filter(live)) {
    const length = distance(wall.start, wall.end)
    if (length < 1e-6) continue
    const x = (wall.end.x - wall.start.x) / length, y = (wall.end.y - wall.start.y) / length
    const ends = opening.points.map(point => ({ along: (point.x - wall.start.x) * x + (point.y - wall.start.y) * y, beside: Math.abs((point.x - wall.start.x) * y - (point.y - wall.start.y) * x) }))
    const from = Math.min(...ends.map(end => end.along)), to = Math.max(...ends.map(end => end.along)), beside = Math.max(...ends.map(end => end.beside))
    const gap = Math.max(from - length, -to, 0)
    if (beside > width * .2 || gap > width * .4) continue
    if (!best || gap + beside < best.gap + best.beside) best = { wall, length, x, y, ends, from, to, gap, beside }
  }
  if (!best) return null
  const { wall, length, x, y, ends, from, to } = best, at = along => ({ x: wall.start.x + x * along, y: wall.start.y + y * along })
  // The wall reaches over the gap, up to the wall that goes on behind it when there is one.
  const reach = (end, edge, forward) => {
    if ((end - edge) * forward <= 0) return null
    const next = walls.filter(other => live(other) && other.id !== wall.id).flatMap(other => [other.start, other.end])
      .map(point => ({ point, along: (point.x - wall.start.x) * x + (point.y - wall.start.y) * y, beside: Math.abs((point.x - wall.start.x) * y - (point.y - wall.start.y) * x) }))
      .filter(({ along, beside }) => beside <= EDGE && (along - end) * forward > -EDGE && (along - end) * forward < width * .4)
      .sort((one, other) => (one.along - other.along) * forward)[0]
    return next && (next.along - end) * forward >= 0 ? next.point : at(end)
  }
  const start = reach(from, 0, -1) || wall.start, end = reach(to, length, 1) || wall.end
  const longer = { ...wall, start, end, disposition: wall.disposition === 'added' ? 'added' : 'corrected' }
  // A wall that goes on behind the gap may lie a fraction beside this one, so the points go onto the longer wall.
  const total = distance(start, end), onto = point => { const t = ((point.x - start.x) * (end.x - start.x) + (point.y - start.y) * (end.y - start.y)) / total ** 2; return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t } }
  return { walls: walls.map(item => item.id === wall.id && (start !== wall.start || end !== wall.end) ? longer : item), points: ends.map(({ along }) => onto(at(along))) }
}

/** The plan with these suggestions taken over, each as `kind` when that is given. `lost` have no wall to stand in. */
export function acceptOpenings(draft, ids, kind = null) {
  const wanted = new Set(ids), lost = []
  let walls = draft.walls
  const openings = draft.openings.map(item => {
    if (!wanted.has(item.id) || !isSuggestion(item)) return item
    const place = wallUnder(item, walls)
    if (!place) { lost.push(item.id); return item }
    walls = place.walls
    const { unsure, swing, ...rest } = item, chosen = kind || item.kind
    return { ...rest, kind: chosen, points: place.points, disposition: chosen === item.kind && !unsure ? 'accepted' : 'corrected', ...(chosen === 'door' && swing ? { swing } : {}) }
  })
  return { draft: lost.length === wanted.size ? draft : { ...draft, walls, openings }, lost }
}

/** Only answers are saved. Suggestions come from the scan each time the plan opens. */
export const answeredOpenings = openings => (openings || []).filter(item => !isSuggestion(item))
