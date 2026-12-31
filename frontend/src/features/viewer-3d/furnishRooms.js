// Puts sample furniture into the rooms of a plan, by the name of the room. Only for the look of the 3D view: nothing here
// is saved, counted or priced. The same plan always gets the same furniture. A piece that does not fit is left out.
// Lengths are meters; x and y are those of the plan.
import { deviceFamily } from '../detection-review/devicePresentation.js'
import { cornersOf } from '../furniture/placing.js'
import { devicePlacement } from './devicePlacement.js'
import { PIECES } from './furniturePieces.js'
import { footprint } from './wallGeometry.js'

const USES = [
  ['bedroom', /\bbed ?room/i],
  ['bath', /\bbath|toilet|\bc\.?r\b\.?|comfort room|rest ?room|wash ?room|shower|lavatory|powder room|\bt\s*(&|and)\s*b\b|\bw\.?c\b/i],
  ['kitchen', /kitchen/i], ['living', /living|family room|\bsala\b/i], ['dining', /dining/i], ['office', /\boffice|\bstudy\b|work ?room/i],
]
/** What a room is for, by its name; null when the name does not say it clearly. Such a room stays empty,
 *  and so does "Bedroom 1 T&B", which can be the bedroom or its bathroom. */
export function roomUse(name) {
  const uses = USES.filter(([, words]) => words.test(String(name || ''))).map(([use]) => use)
  return uses.includes('bedroom') && uses.includes('bath') ? null : uses[0] ?? null
}

const GAP = .02, STEP = .1
const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

/** The four corners of an area: `wide` along the wall and `deep` from the wall into the room, both as [from, to]. */
function area([x, y], turn, wide, deep) {
  const cos = Math.cos(turn), sin = Math.sin(turn)
  return [[wide[0], deep[0]], [wide[1], deep[0]], [wide[1], deep[1]], [wide[0], deep[1]]].map(([a, b]) => [x + a * cos + b * sin, y - a * sin + b * cos])
}
/** Whether two areas with corners that all point outward lie over each other. Touching does not count. */
export function overlap(one, two) {
  for (const shape of [one, two]) for (let i = 0; i < shape.length; i++) {
    const a = shape[i], b = shape[(i + 1) % shape.length], long = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (long < 1e-9) continue
    const across = [(a[1] - b[1]) / long, (b[0] - a[0]) / long]
    let low = Infinity, high = -Infinity, least = Infinity, most = -Infinity
    for (const point of one) { const at = dot(point, across); low = Math.min(low, at); high = Math.max(high, at) }
    for (const point of two) { const at = dot(point, across); least = Math.min(least, at); most = Math.max(most, at) }
    if (high <= least + 1e-4 || most <= low + 1e-4) return false
  }
  return true
}
function within(shape, [x, y]) {
  let inside = false
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[i], [bx, by] = shape[j]
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside
  }
  return inside
}
/** Whether an area lies in the room completely, also where the room has a corner that points into it. */
export function insideRoom(room, corners) {
  const middle = [0, 1].map(axis => corners.reduce((sum, corner) => sum + corner[axis], 0) / corners.length)
  const shape = corners.map(corner => corner.map((value, axis) => value + (middle[axis] - value) * 1e-3)) // it may touch the edge
  return shape.every(corner => within(room, corner)) && !room.some((a, i) => {
    const b = room[(i + 1) % room.length]
    return shape.some((c, j) => { const d = shape[(j + 1) % shape.length]; return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0 }) || within(shape, a)
  })
}

const box = corners => [Math.min(...corners.map(([x]) => x)), Math.min(...corners.map(([, y]) => y)), Math.max(...corners.map(([x]) => x)), Math.max(...corners.map(([, y]) => y))]
const near = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]
const blocked = (list, corners, high = Infinity) => { const around = box(corners); return list.some(item => high > item.from && near(item.around, around) && overlap(item.corners, corners)) }
/** Something that furniture must leave free. Furniture that stays lower than `from` does not matter to it. */
const keep = (kind, corners, from = 0) => ({ kind, corners, from, around: box(corners) })

/** What sample furniture leaves free on a plan: the walls, the way through doors, the glass of windows, the devices on walls, and the plan's own furniture. */
export function obstaclesOf(scene) {
  const unit = scene.unitsPerMeter ?? 1, walls = scene.mountingWalls ?? scene.walls, list = [], solid = []
  for (const wall of walls) {
    const [cx, , cy] = wall.position, [long, , wide] = wall.size, turn = wall.rotation?.[1] || 0, middle = [cx / unit, cy / unit], half = [long / unit / 2, wide / unit / 2]
    const body = area(middle, turn, [-half[0], half[0]], [-half[1], half[1]])
    solid.push({ middle, half, along: [Math.cos(turn), -Math.sin(turn)] })
    list.push(keep('wall', body))
    // Where walls meet, their outlines reach further than their own length.
    if (wall.footprints) for (const outline of footprint(wall)) if (outline.length <= 4) list.push(keep('wall', outline.map(([x, y]) => [x / unit, y / unit])))
    const start = wall.start ?? { x: cx - Math.cos(turn) * long / 2, y: cy + Math.sin(turn) * long / 2 }
    for (const opening of wall.openings ?? []) {
      const foot = [start.x / unit, start.y / unit], from = opening.from / unit, to = opening.to / unit
      if (opening.kind === 'window') list.push(keep('window', area(foot, turn, [from, to], [-half[1] - .25, half[1] + .25]), opening.bottom / unit + .06))
      else { const free = half[1] + Math.max(.8, to - from) + .05; list.push(keep('door', area(foot, turn, [from - .05, to + .05], [-free, free]))) }
    }
  }
  for (const symbol of scene.symbols) {
    const family = symbol.presentation?.family || deviceFamily(symbol.classification?.name), { position, rotation, size, mount } = devicePlacement(symbol, scene, family)
    if (mount === 'ceiling') continue
    const at = [position[0] / unit, position[2] / unit], half = size[0] / unit / 2, bottom = (position[1] - scene.elevation - size[1] / 2) / unit
    if (mount === 'wall') list.push(family === 'panel' ? keep('device', area(at, rotation, [-half - .2, half + .2], [-.1, .9]), .05) : keep('device', area(at, rotation, [-half - .08, half + .08], [-.1, .45]), bottom - .1))
    else list.push(keep('device', area(at, 0, [-.2, .2], [-.2, .2])))
  }
  for (const item of scene.placedFurniture ?? []) if (item.kind !== 'rug') list.push(keep('own', cornersOf(item, scene.pixelsPerMeter).map(({ x, y }) => [x / scene.pixelsPerMeter, y / scene.pixelsPerMeter])))
  return { list, solid }
}

/** The sides of a room that have a wall, with the way into the room and how far the wall itself reaches into it. */
function sidesOf(room, solid) {
  const size = room.reduce((sum, a, i) => { const b = room[(i + 1) % room.length]; return sum + a[0] * b[1] - b[0] * a[1] }, 0), way = size > 0 ? 1 : -1
  return room.map((from, index) => {
    const to = room[(index + 1) % room.length], long = Math.hypot(to[0] - from[0], to[1] - from[1])
    if (long < .3) return { long: 0, inset: 0 }
    const along = [(to[0] - from[0]) / long, (to[1] - from[1]) / long], into = [-along[1] * way, along[0] * way]
    const spans = []
    let inset = 0
    for (const wall of solid) {
      if (Math.abs(dot(wall.along, along)) < .985) continue
      const off = [wall.middle[0] - from[0], wall.middle[1] - from[1]], face = dot(off, into) + wall.half[1], at = dot(off, along), low = Math.max(0, at - wall.half[0]), high = Math.min(long, at + wall.half[0])
      if (face < -.35 || face - 2 * wall.half[1] > .2 || high - low < .2) continue
      spans.push([low - .15, high + .15]); inset = Math.max(inset, face)
    }
    // Along the wall, the right side of a piece is at x = +1 in its own measure: see `area`.
    return { from, long, along, into, inset, spans: solid.length ? spans : [[0, long]], turn: Math.atan2(into[0], into[1]) }
  })
}

/** One room at a time: tries places for a piece and keeps the best that is free. */
function furnisher(room, { list, solid }) {
  const sides = sidesOf(room, solid), around = box(room), local = list.filter(item => near(item.around, [around[0] - .5, around[1] - .5, around[2] + .5, around[3] + .5])), taken = [], done = []
  const doors = local.filter(item => item.kind === 'door').map(({ corners }) => [0, 1].map(axis => (corners[0][axis] + corners[2][axis]) / 2))
  const toDoor = point => doors.length ? Math.min(...doors.map(door => Math.hypot(door[0] - point[0], door[1] - point[1]))) : 2
  const middle = [0, 1].map(axis => (around[axis] + around[axis + 2]) / 2)
  const free = (corners, high, before, flat) => insideRoom(room, corners) && !blocked(local, corners, high) && (flat || !blocked(taken, corners))
    && (!before || insideRoom(room, before) && !blocked(local.filter(item => item.kind === 'wall' || item.kind === 'own'), before) && !blocked(taken.filter(item => item.kind === 'piece'), before))
  function put(piece, spot, own) {
    const { size, high, front = 0, flat } = PIECES[piece], [wide, deep] = size(own), made = PIECES[piece].free
    const corners = area(spot.at, spot.turn, [-wide / 2, wide / 2], made ? [-deep / 2, deep / 2] : [0, deep]), before = !made && front ? area(spot.at, spot.turn, [-wide / 2, wide / 2], [deep, deep + front]) : null
    if (!free(corners, high, before, flat)) return null
    return () => {
      if (!flat) { taken.push({ ...keep('piece', corners) }); if (before) taken.push(keep('front', before)) }
      done.push({ piece, x: spot.at[0], y: spot.at[1], turn: spot.turn, ...own })
      return spot
    }
  }
  /** Against a wall. `score` says how good a place is; the first of equals wins. `own` may depend on the place. */
  function against(piece, own = {}, score = () => 0) {
    let best = null
    for (const [index, side] of sides.entries()) {
      if (!side.long) continue
      const [wide] = PIECES[piece].size(typeof own === 'function' ? own({ corner: 1 }) : own), before = sides.at(index - 1), after = sides[(index + 1) % sides.length]
      const low = Math.max(0, before.inset) + GAP + wide / 2, high = side.long - Math.max(0, after.inset) - GAP - wide / 2
      if (high < low) continue
      const steps = Math.ceil((high - low) / STEP), places = Array.from({ length: steps + 1 }, (_, step) => steps ? low + (high - low) * step / steps : low)
      for (const t of places) {
        if (!side.spans.some(([from, to]) => from <= t - wide / 2 && to >= t + wide / 2)) continue
        const off = Math.max(0, side.inset) + GAP, at = [side.from[0] + side.along[0] * t + side.into[0] * off, side.from[1] + side.along[1] * t + side.into[1] * off]
        // Which end of the wall is at the right of the piece.
        const right = Math.cos(side.turn) * side.along[0] - Math.sin(side.turn) * side.along[1] > 0, end = Math.min(t - low, high - t), corner = (high - t < t - low) === right ? 1 : -1
        const spot = { at, turn: side.turn, side, t, end, corner, centre: Math.abs(t - side.long / 2), door: toDoor(at) }, worth = score(spot)
        if (worth === null || best && worth <= best.worth + 1e-6) continue
        const place = put(piece, spot, typeof own === 'function' ? own(spot) : own)
        if (place) best = { worth, place }
      }
    }
    return best?.place() ?? null
  }
  /** Not at a wall, as near as possible to a point. */
  function standing(piece, to, turn, reach, own = {}) {
    let best = null
    for (let x = -reach; x <= reach + 1e-6; x += .15) for (let y = -reach; y <= reach + 1e-6; y += .15) {
      const at = [to[0] + x * Math.cos(turn) + y * Math.sin(turn), to[1] - x * Math.sin(turn) + y * Math.cos(turn)], worth = -Math.hypot(x, y)
      if (best && worth <= best.worth + 1e-6) continue
      const place = put(piece, { at, turn }, own)
      if (place) best = { worth, place }
    }
    return best?.place() ?? null
  }
  /** Beside what stands at a wall already: `off` meters along the wall and `far` into the room. */
  const beside = (piece, spot, off, far = 0, own = {}, turn = spot.turn) => put(piece, { at: [spot.at[0] + off * Math.cos(spot.turn) + far * Math.sin(spot.turn), spot.at[1] - off * Math.sin(spot.turn) + far * Math.cos(spot.turn)], turn }, own)?.() ?? null
  return { against, standing, beside, done, middle, long: Math.max(...sides.map(side => side.long)), turn: sides.reduce((a, b) => b.long > a.long ? b : a).turn ?? 0 }
}

const table = ({ standing, middle, turn }) => standing('diningTable', middle, turn, 1.5) ?? standing('diningTable', middle, turn, 1.5, { two: true }) ?? standing('diningTable', middle, turn + Math.PI / 2, 1.5, { two: true })
const corner = spot => -spot.end + Math.min(spot.door, 2.5) * .4 // in a corner, away from the door
const SETS = {
  bedroom({ against, beside }) {
    const calm = spot => Math.min(spot.door, 4) - spot.centre * .5
    const bed = [1.6, 1.1, .9].reduce((found, wide) => found ?? (spot => spot && { ...spot, wide })(against('bed', { wide, ...(wide < 1.3 && { cover: 'sage' }) }, calm)), null)
    if (bed) for (const way of [-1, 1]) beside('nightTable', bed, way * (bed.wide / 2 + .32), 0, { lamp: true })
    against('drawers', {}, corner); against('desk', {}, corner)
  },
  living({ against, beside }) {
    const calm = spot => Math.min(spot.door, 3) - spot.centre * .7 + spot.side.long * .1, sofa = against('sofa', {}, calm) ?? against('sofa', { long: 1.5 }, calm)
    if (sofa) {
      for (const wide of [2.9, 2.3, 1.8]) if (beside('rug', sofa, 0, .87 + wide * 10 / 29, { wide })) break
      beside('lowTable', sofa, 0, 1.75)
      // The screen stands at the wall that the sofa looks at.
      against('tvBench', {}, spot => dot(spot.side.into, sofa.side.into) > -.9 ? null : -Math.abs(dot([spot.at[0] - sofa.at[0], spot.at[1] - sofa.at[1]], sofa.side.along)))
    }
    against('armchair', {}, spot => sofa ? -Math.abs(Math.hypot(spot.at[0] - sofa.at[0], spot.at[1] - sofa.at[1]) - 2) : 0)
    against('plant', {}, corner)
  },
  kitchen(room) {
    const { against } = room
    const counter = [2.94, 2.4, 1.8, 1.3].reduce((found, long) => found ?? against('counter', { long }, corner), null)
    against('fridge', {}, spot => corner(spot) - (counter ? Math.hypot(spot.at[0] - counter.at[0], spot.at[1] - counter.at[1]) * .1 : 0))
    table(room)
  },
  dining(room) { table(room); room.against('drawers', {}, spot => -spot.centre); room.against('plant', {}, corner) },
  bath({ against }) {
    against('toilet', {}, corner); against('basin', { long: .8 }, spot => Math.min(spot.door, 1.5) - spot.end * .2) ?? against('basin', { long: .5 })
    against('shower', spot => ({ side: spot.corner }), spot => spot.end > .02 ? null : spot.door)
  },
  office({ against, size }) {
    for (let desk = 0; desk < Math.min(4, Math.max(1, Math.floor(size / 7))); desk++) if (!against('desk', {}, spot => Math.min(spot.door, 3) - spot.end * .1)) break
    against('drawers', {}, corner); against('plant', {}, corner)
  },
}

const SMALLEST = 1.2, LARGEST = 400 // square meters; outside this a room is too small, or it is not a room of a house
/** The sample furniture of a plan, as pieces with a place in meters. `confirmed` says whether its scale is certain:
 *  without that, a bed would have the wrong size, so there is none. A room where the Designer placed a piece gets none either. */
export function furnishPlan(scene, confirmed) {
  if (!confirmed) return []
  const unit = scene.unitsPerMeter ?? 1, rooms = scene.rooms.filter(room => room.use)
  if (!rooms.length) return []
  const obstacles = obstaclesOf(scene), own = (scene.placedFurniture ?? []).map(({ center }) => [center.x / scene.pixelsPerMeter, center.y / scene.pixelsPerMeter])
  return rooms.flatMap(room => {
    const shape = room.boundary.map(({ x, y }) => [x / unit, y / unit]).filter(([x, y], i, all) => { const next = all[(i + 1) % all.length]; return Math.hypot(next[0] - x, next[1] - y) > 1e-6 })
    const size = Math.abs(shape.reduce((sum, [ax, ay], i) => { const [bx, by] = shape[(i + 1) % shape.length]; return sum + ax * by - bx * ay }, 0) / 2)
    if (shape.length < 3 || size < SMALLEST || size > LARGEST || own.some(point => within(shape, point))) return []
    const work = furnisher(shape, obstacles)
    SETS[room.use]({ ...work, size })
    return work.done.map(piece => ({ ...piece, room: room.id }))
  })
}
/** The area that a piece covers, for the shade under it and for checks. */
export function pieceArea({ piece, x, y, turn, ...own }) {
  const { size, free } = PIECES[piece], [wide, deep] = size(own)
  return area([x, y], turn, [-wide / 2, wide / 2], free ? [-deep / 2, deep / 2] : [0, deep])
}
