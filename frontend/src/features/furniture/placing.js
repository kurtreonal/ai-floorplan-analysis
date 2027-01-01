// Where a piece of furniture stands, and how it goes against a wall. The plan, the 3D view and the card share this.
// Points are in pixels of the drawing, and `scale` is how many of them make a meter. A turn is in degrees, clockwise on
// the plan: with 0 the back of a piece is up and its front is down.
import { furniturePiece } from './catalog.js'

/** What the server takes, in meters: a side and a height. */
export const SIDE = [.1, 10], HIGH = [.005, 5]
/** A wall pulls a piece from so far, in pixels of the screen. */
export const WALL_PULL = 28
const GAP = .01 // It stands so far from a wall that the two do not touch in 3D.
const TOUCH = .05 // So near a wall it counts as standing at it.

const turned = ([x, y], turn) => { const angle = turn * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle); return [x * cos - y * sin, x * sin + y * cos] }
const dot = ([x, y], [right, down]) => x * right + y * down
/** A turn from 0 up to 360, to a hundredth of a degree. */
export const fullTurn = turn => { const value = Math.round((turn % 360 + 360) % 360 * 100) / 100; return value === 360 ? 0 : value }
/** The turn with which the front of a piece looks at a point. Near every eighth of a circle it takes that one. */
export function turnTo(center, point) {
  const turn = Math.atan2(center.x - point.x, point.y - center.y) * 180 / Math.PI, eighth = Math.round(turn / 45) * 45
  return fullTurn(Math.abs(turn - eighth) < 4 ? eighth : Math.round(turn))
}

/** How wide, deep and high a piece on the plan is, in meters: its own size, or the usual one of its kind. */
export const sizeOf = item => item.size_meters ?? furniturePiece(item.kind)?.size ?? [1, 1, 1]
/** The corners of a piece on the plan, from its back left one around. */
export function cornersOf(item, scale) {
  const [wide, deep] = sizeOf(item)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const [right, down] = turned([x * wide / 2 * scale, y * deep / 2 * scale], item.turn_degrees); return { x: item.center.x + right, y: item.center.y + down } })
}
/** How far a piece reaches from its center in a direction, in meters. */
const reachOf = (item, way) => { const [wide, deep] = sizeOf(item); return Math.abs(dot(turned([wide / 2, 0], item.turn_degrees), way)) + Math.abs(dot(turned([0, deep / 2], item.turn_degrees), way)) }

/** The walls as lines with a direction and a thickness. */
const linesOf = (walls, scale) => walls.flatMap(({ disposition, start, end, thickness_meters: meters, estimated_thickness_pixels: pixels }) => {
  const x = end.x - start.x, y = end.y - start.y, long = Math.hypot(x, y)
  return disposition === 'rejected' || !long ? [] : [{ from: start, along: [x / long, y / long], long, half: (meters > 0 ? meters * scale : pixels || 12) / 2 }]
})
/** A point beside a wall: how far along it, the way from the wall to the point, and how far from the face on that side. */
function beside({ from, along: [x, y], half }, point) {
  const right = point.x - from.x, down = point.y - from.y, across = down * x - right * y, side = across < 0 ? -1 : 1
  return { at: right * x + down * y, into: [-y * side, x * side], far: Math.abs(across) - half }
}
/** The turn of a piece whose back is at a wall, when `into` is the way from the wall into the room. */
const backTo = ([x, y]) => fullTurn(Math.atan2(-x, y) * 180 / Math.PI)
/** Which side of a piece looks at a wall: 0 is its back, 90 its left side. Null when it stands at a slant to it. */
function sideTo(into, turn) {
  const off = fullTurn(turn - backTo(into)), quarter = Math.round(off / 90)
  return Math.abs(off - quarter * 90) > 1 ? null : quarter % 4 * 90
}

/** The walls a piece stands at, its back first: which side is there, and the way into the room. */
export function wallsAt(item, walls, scale) {
  const found = []
  for (const line of scale > 0 ? linesOf(walls, scale) : []) {
    const { at, into, far } = beside(line, item.center), side = sideTo(into, item.turn_degrees), half = reachOf(item, line.along) * scale
    const gap = Math.abs(far / scale - reachOf(item, into))
    if (side !== null && gap <= TOUCH && at + half > 0 && at - half < line.long) found.push({ side, into, gap })
  }
  return found.sort((one, other) => Number(one.side !== 0) - Number(other.side !== 0) || one.gap - other.gap)
}

/** Takes a piece in the hand: a new one, or one from the plan. The side it has at a wall stays its side for walls. One that
 *  stands at a slant to every wall keeps its turn, so it goes to none; neither does one that stands free in a room. */
export function pickUp(item, walls, scale) {
  const turn = item.turn_degrees ?? 0, hand = { kind: item.kind, size: sizeOf(item), turn, side: null, atWall: false }
  if (furniturePiece(item.kind)?.place !== 'wall') return hand
  const [wall] = item.center ? wallsAt(item, walls, scale) : []
  if (wall) return { ...hand, side: wall.side, atWall: true }
  return !item.center || linesOf(walls, scale).some(({ along: [x, y] }) => sideTo([-y, x], turn) !== null) ? { ...hand, side: 0 } : hand
}
/** Turns what is in the hand. At a wall another of its sides goes to that wall, which holds it from further away at first:
 *  the point is still as far from the wall as the old side needed. */
export const turnHand = (hand, by) => ({ ...hand, turn: fullTurn(hand.turn + by), ...hand.atWall && { side: (hand.side + by + 360) % 360, held: Math.abs(hand.size[0] - hand.size[1]) / 2 } })

/** The piece in the hand at a point: at the wall there, or free in the room. `others` is the furniture that stands already
 *  and `reach`, in pixels, is how far a wall pulls. It gives the hand back with its center and its turn. */
export function follow(hand, point, { walls, others = [], scale, reach }) {
  const free = { ...hand, center: point, atWall: false, held: 0 }
  if (hand.side === null || !(scale > 0)) return free
  const [wide, deep] = hand.size.map(meters => meters * scale), [toWall, half] = hand.side % 180 ? [wide / 2, deep / 2] : [deep / 2, wide / 2], lines = linesOf(walls, scale)
  let best = null
  for (const line of lines) {
    const { at, into, far } = beside(line, point), turn = fullTurn(backTo(into) + hand.side)
    const held = turn === hand.turn && hand.held ? Math.min(hand.held, Math.max(0, far - toWall) / scale) : 0
    if (far > toWall + reach + held * scale || at < -line.half || at > line.long + line.half) continue
    // It stays at its wall while it slides into a corner, until the point is clearly nearer to the other wall.
    const cost = far - (turn === hand.turn ? Math.abs(toWall - half) + .2 * scale : 0)
    if (!best || cost < best.cost) best = { line, at, into, turn, held, cost }
  }
  if (!best) return free
  const { line, at, into, turn, held } = best, { from, along } = line
  // From where to where something reaches along this wall, when it stands in the depth that the piece needs.
  const spanOf = corners => {
    const spots = corners.map(({ x, y }) => [x - from.x, y - from.y]), deep = spots.map(spot => dot(spot, into) - line.half), long = spots.map(spot => dot(spot, along))
    return Math.max(...deep) < .02 * scale || Math.min(...deep) > 2 * toWall - .02 * scale ? null : { low: Math.min(...long), high: Math.max(...long), near: Math.min(...deep) }
  }
  const before = span => at < (span.low + span.high) / 2, pulls = []
  let low = -Infinity, high = Infinity
  for (const other of lines) {
    if (other === line || Math.abs(dot(other.along, along)) > .3) continue
    const [x, y] = other.along, end = { x: other.from.x + x * other.long, y: other.from.y + y * other.long }
    const span = spanOf([other.from, end].flatMap(spot => [-1, 1].map(way => ({ x: spot.x - y * other.half * way, y: spot.y + x * other.half * way }))))
    if (span && before(span)) high = Math.min(high, span.low - GAP * scale - half)
    else if (span) low = Math.max(low, span.high + GAP * scale + half)
  }
  for (const other of others) {
    const span = other.kind === 'rug' ? null : spanOf(cornersOf(other, scale))
    if (span && Math.abs(span.near) < 2 * TOUCH * scale) pulls.push(before(span) ? span.low - half : span.high + half)
  }
  // Between two walls that stand closer than the piece is wide, it goes in the middle.
  const spot = low > high ? (low + high) / 2 : Math.min(high, Math.max(low, at))
  const [pulled = spot] = [low, high, ...pulls].filter(value => value >= low && value <= high && Math.abs(value - spot) <= reach).sort((one, other) => Math.abs(one - spot) - Math.abs(other - spot)), off = line.half + toWall + GAP * scale
  return { ...hand, turn, held, atWall: true, center: { x: from.x + along[0] * pulled + into[0] * off, y: from.y + along[1] * pulled + into[1] * off } }
}

/** What is saved of the piece in the hand. Its center stays on the sheet. */
export const placeOf = ({ center, turn }, width, height) => ({
  center: { x: Math.round(Math.min(width, Math.max(0, center.x)) * 100) / 100, y: Math.round(Math.min(height, Math.max(0, center.y)) * 100) / 100 },
  turn_degrees: fullTurn(turn),
})

/** Whether two shapes with four corners lie side by side: one of their edges has the other shape on its far side. */
const apart = (one, other, spare) => [[one, other], [other, one]].some(([from, to]) => from.some((corner, index) => {
  const next = from[(index + 1) % 4], long = Math.hypot(next.x - corner.x, next.y - corner.y) || 1, far = ({ x, y }) => ((x - corner.x) * (next.y - corner.y) - (y - corner.y) * (next.x - corner.x)) / long
  const side = Math.sign(far(from[(index + 2) % 4]))
  return to.every(point => far(point) * side <= spare)
}))
const bodyOf = ({ from, along: [x, y], long, half }) => [[0, -1], [long, -1], [long, 1], [0, 1]].map(([at, side]) => ({ x: from.x + x * at - y * half * side, y: from.y + y * at + x * half * side }))
/** Whether the straight way between two points goes through a wall. */
function crosses({ from, along, long }, one, other) {
  const [first, second] = [one, other].map(({ x, y }) => (y - from.y) * along[0] - (x - from.x) * along[1])
  if (first * second > 0) return false
  const part = first / (first - second), at = (one.x + (other.x - one.x) * part - from.x) * along[0] + (one.y + (other.y - one.y) * part - from.y) * along[1]
  return at >= 0 && at <= long
}

/** Where a copy of a piece goes: to a point and the wall there, or beside the piece in the same room where nothing stands. */
export function copyOf(item, point, { walls, furniture, scale, width, height, snapping = true }) {
  const spot = (x, y) => { const [right, down] = turned([x, y], item.turn_degrees); return { x: item.center.x + right, y: item.center.y + down } }
  const place = center => placeOf({ center, turn: item.turn_degrees }, width, height)
  if (!(scale > 0)) return place(point || spot(20, 20))
  const around = { walls: snapping ? walls : [], others: furniture, scale, reach: .3 * scale }, hand = pickUp(item, around.walls, scale)
  if (point) return placeOf(follow(hand, point, around), width, height)
  const lines = linesOf(walls, scale), rug = item.kind === 'rug', taken = [...lines.map(bodyOf), ...furniture.filter(other => (other.kind === 'rug') === rug).map(other => cornersOf(other, scale))]
  const [wide, deep] = sizeOf(item).map((meters, index) => (meters + (hand.atWall && !index ? 0 : .05)) * scale)
  for (const [x, y] of [[wide, 0], [0, deep]]) for (let step = 1; step <= 8; step++) for (const way of [step, -step]) {
    const next = hand.atWall && x ? follow(hand, spot(x * way, y * way), around) : { center: spot(x * way, y * way), turn: item.turn_degrees }, { center } = next
    if (next.turn !== item.turn_degrees || center.x < 0 || center.y < 0 || center.x > width || center.y > height || lines.some(line => crosses(line, item.center, center))) continue
    const corners = cornersOf({ ...item, center }, scale)
    if (taken.every(other => apart(corners, other, .02 * scale))) return place(center)
  }
  return place(spot(.3 * scale, .3 * scale))
}

/** A piece with another turn, size or kind. What stands at a wall stays at it, also in a corner. */
export function changed(item, change, walls, scale) {
  const next = { ...item, ...change }, usual = furniturePiece(next.kind)?.size, ways = []
  if (!next.size_meters || next.size_meters.every((value, index) => value === usual?.[index])) delete next.size_meters
  let { x, y } = item.center
  for (const { into } of wallsAt(item, walls, scale)) {
    if (ways.some(way => Math.abs(dot(way, into)) > .3)) continue // Between two walls it stays at one of them.
    const more = (reachOf(next, into) - reachOf(item, into)) * scale
    x += into[0] * more; y += into[1] * more; ways.push(into)
  }
  return { ...next, center: { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 } }
}
