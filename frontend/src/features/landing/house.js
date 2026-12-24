// One made-up house, in meters. The sign-in picture and the landing page plan and 3D view all
// draw from it, so their rooms, devices, wiring and quantities always agree. No client data.
export const HOUSE = { width: 11, depth: 8, wall: 0.16, ceiling: 2.6 }

// from, to, and the openings along the wall: start, end and kind (window, door or gap)
const WALLS = [
  [[0, 0], [11, 0], [[1.2, 2.7, 'window'], [5, 6.5, 'window'], [9, 9.9, 'window']]],
  [[0, 8], [11, 8], [[2.1, 3.1, 'door'], [4.6, 6.4, 'window'], [8.6, 10.2, 'window']]],
  [[0, 0], [0, 8], [[4.9, 6.5, 'window']]],
  [[11, 0], [11, 8], [[4.6, 6.2, 'window']]],
  [[4, 0], [4, 3.6], []],
  [[7.6, 0], [7.6, 8], [[4.2, 5.9, 'gap']]],
  [[0, 3.6], [7.6, 3.6], [[2.9, 3.7, 'door'], [4.4, 5.2, 'door']]],
  [[7.6, 3], [11, 3], [[7.95, 8.75, 'door']]],
].map(([a, b, openings]) => {
  const vertical = a[0] === b[0]
  const [start, end, across] = vertical ? [a[1], b[1], a[0]] : [a[0], b[0], a[1]]
  return { vertical, start, end, across, openings }
})

export const ROOMS = [
  { id: 'bed1', name: 'Bedroom 1', box: [0, 0, 4, 3.6], label: [1.42, 2.55], shortLabel: ['Bedroom 1', 1.42, 2.62] },
  { id: 'bed2', name: 'Bedroom 2', box: [4, 0, 7.6, 3.6], label: [6.45, 2.6], shortLabel: ['Bedroom 2', 6.25, 2.62] },
  { id: 'bath', name: 'Bathroom', box: [7.6, 0, 11, 3], label: [8.3, 0.56], shortLabel: ['Bath', 8.12, 0.52] },
  { id: 'living', name: 'Living room', box: [0, 3.6, 7.6, 8], label: [5.4, 6.75], shortLabel: ['Living room', 5.05, 6.75] },
  { id: 'kitchen', name: 'Kitchen', box: [7.6, 3, 11, 8], label: [8.55, 4.35], shortLabel: ['Kitchen', 8.8, 4.5] },
].map((room) => ({ ...room, area: (room.box[2] - room.box[0]) * (room.box[3] - room.box[1]) }))

// sure: how certain the sample software is, in percent. Two devices are left to check.
export const DEVICES = [
  ['o1', 'outlet', 0.35, 7, 'living', 96], ['o2', 'outlet', 0.35, 4.4, 'living', 94], ['o3', 'outlet', 0.35, 1.8, 'bed1', 95],
  ['o4', 'outlet', 3.65, 1.4, 'bed1', 91], ['o5', 'outlet', 4.35, 1.4, 'bed2', 93], ['o6', 'outlet', 7.25, 1.8, 'bed2', 90],
  ['o7', 'outlet', 7.25, 7, 'living', 58], ['o8', 'outlet', 10.65, 3.9, 'kitchen', 92], ['o9', 'outlet', 10.65, 6.9, 'kitchen', 95],
  ['s1', 'switch', 2.5, 3.25, 'bed1', 89], ['s2', 'switch', 5.6, 3.25, 'bed2', 92], ['s3', 'switch', 3.5, 7.65, 'living', 88],
  ['s4', 'switch', 7.95, 6.5, 'kitchen', 90], ['s5', 'switch', 9.1, 2.65, 'bath', 87],
  ['l1', 'light', 2, 1.7, 'bed1', 97], ['l2', 'light', 5.8, 1.7, 'bed2', 97], ['l3', 'light', 3.5, 5.7, 'living', 96],
  ['l4', 'light', 9.3, 5.7, 'kitchen', 95], ['l5', 'light', 9.3, 1.4, 'bath', 54],
  ['p1', 'panel', 1.5, 7.65, 'living', 98],
].map(([id, kind, x, y, room, sure]) => ({ id, kind, x, y, room, sure }))
export const roomName = (id) => ROOMS.find((room) => room.id === id).name.toLowerCase()
export const PANEL = DEVICES.find((device) => device.kind === 'panel')
export const LIGHTS = DEVICES.filter((device) => device.kind === 'light')

/** The rooms that are lit: the switch is on, and the plan still has a light there. */
export const litRooms = (lit, devices) => new Set(devices.filter((device) => device.kind === 'light' && lit.has(device.room)).map((device) => device.room))

// Height of each kind of device above the floor. Wiring runs at the ceiling and drops to it.
const HEIGHT = { outlet: 0.3, switch: 1.2, light: HOUSE.ceiling, panel: 1.6 }

// The wiring is a tree that starts at the panel: point, the point before it, x, y.
const NODES = Object.fromEntries([
  ['p1', null, 1.5, 7.65], ['a1', 'p1', 0.35, 7.65], ['o1', 'a1', 0.35, 7], ['o2', 'o1', 0.35, 4.4], ['o3', 'o2', 0.35, 1.8],
  ['a2', 'o3', 0.35, 0.35], ['a3', 'a2', 3.65, 0.35], ['o4', 'a3', 3.65, 1.4], ['a4', 'a3', 4.35, 0.35], ['o5', 'a4', 4.35, 1.4],
  ['a5', 'a4', 7.25, 0.35], ['o6', 'a5', 7.25, 1.8], ['b1', 'p1', 7.25, 7.65], ['o7', 'b1', 7.25, 7], ['b2', 'b1', 10.65, 7.65],
  ['o9', 'b2', 10.65, 6.9], ['o8', 'o9', 10.65, 3.9], ['c1', 'p1', 1.5, 5.7], ['c2', 'c1', 3.2, 5.7], ['l3', 'c2', 3.5, 5.7],
  ['c4', 'l3', 7.95, 5.7], ['l4', 'c4', 9.3, 5.7], ['s4', 'c4', 7.95, 6.5], ['c5', 'l4', 9.3, 2.65], ['l5', 'c5', 9.3, 1.4],
  ['s5', 'c5', 9.1, 2.65], ['s3', 'l3', 3.5, 7.65], ['c6', 'c2', 3.2, 1.7], ['c7', 'c6', 2.5, 1.7], ['l1', 'c7', 2, 1.7],
  ['s1', 'c7', 2.5, 3.25], ['c8', 'c6', 5.6, 1.7], ['l2', 'c8', 5.8, 1.7], ['s2', 'c8', 5.6, 3.25],
].map(([id, before, x, y]) => [id, { id, before, x, y }]))

/** The points from the panel to one device, panel first. */
function chain(id) {
  const points = []
  for (let node = NODES[id]; node; node = NODES[node.before]) points.unshift(node)
  return points
}

const round = (value) => Math.round(value * 10) / 10
// A line through the points, and its length for drawing it.
function run(line) {
  const length = line.slice(1).reduce((sum, point, index) => sum + Math.hypot(point[0] - line[index][0], point[1] - line[index][1]), 0)
  return { path: `M${line.map((point) => point.map(round).join(' ')).join('L')}`, length: Math.ceil(length) + 2 }
}
export const points = (list) => list.map((point) => point.map(round).join(',')).join(' ')

/** How long the wiring to the given devices is, in meters, with the drops. Shared stretches count once. */
export function wiringLength(devices) {
  const stretches = new Map()
  for (const device of devices) {
    const nodes = chain(device.id)
    nodes.slice(1).forEach((node, index) => stretches.set(node.id, [nodes[index], node]))
  }
  const flat = [...stretches.values()].reduce((sum, [a, b]) => sum + Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 0)
  const drops = devices.reduce((sum, device) => sum + HOUSE.ceiling - HEIGHT[device.kind], 0)
  return round(flat + drops)
}

// ---- 2D plan -------------------------------------------------------------------------------
export const PLAN = { width: 832, height: 620, scale: 64, left: 64, top: 62 }
export const planPoint = (x, y) => [PLAN.left + x * PLAN.scale, PLAN.top + y * PLAN.scale]

/** One line per device, from the panel along the walls. */
export const planRun = (device) => run(chain(device.id).map((node) => planPoint(node.x, node.y)))

/** Lines of the plan: walls, the three thin lines of a window, and doors with their swing. */
export const PLAN_WALLS = WALLS.flatMap(({ vertical, start, end, across, openings }) => {
  const at = (along) => (vertical ? planPoint(across, along) : planPoint(along, across))
  const parts = []
  let from = start - HOUSE.wall / 2
  for (const [open, close, kind] of [...openings, [end + HOUSE.wall / 2]]) {
    parts.push({ kind: 'wall', from: at(from), to: at(open) })
    if (kind === 'window') {
      const a = at(open), b = at(close), shift = Math.max((HOUSE.wall * PLAN.scale) / 2 - 1, 4)
      for (const step of [-shift, 0, shift])
        parts.push({ kind, from: vertical ? [a[0] + step, a[1]] : [a[0], a[1] + step], to: vertical ? [b[0] + step, b[1]] : [b[0], b[1] + step] })
    }
    if (kind === 'door') {
      const a = at(open), b = at(close), radius = (close - open) * PLAN.scale, side = across === 3 ? 1 : -1
      const tip = [a[0], a[1] + side * radius]
      parts.push({ kind, from: a, to: tip, swing: `M${tip.join(' ')}A${radius} ${radius} 0 0 ${side < 0 ? 1 : 0} ${b.join(' ')}` })
    }
    from = close
  }
  return parts
})

// ---- 3D picture ----------------------------------------------------------------------------
// Seen from above and turned 45 degrees. The numbers match the approved drawing.
const SIZE = 52, TURN = 0.7071, TILT = 0.6, RISE = 0.7
const CUT = 1.25, SILL = 0.7 // walls are cut low so the rooms show
export const housePoint = (x, y, z = 0) => [
  HOUSE.depth * TURN * SIZE + 40 + (x - y) * TURN * SIZE,
  140 + (x + y) * TURN * TILT * SIZE - z * RISE * SIZE,
]

// The part of the 3D picture that fills the same box as the plan, and the CSS transform that lays
// the plan on the floor of that picture.
export const HOUSE_VIEW = { x: -24, y: -6, width: 827, height: 616 }
export const PLAN_TILT = (() => {
  const across = PLAN.width / HOUSE_VIEW.width, down = PLAN.height / HOUSE_VIEW.height, turn = (TURN * SIZE) / PLAN.scale
  const [x, y] = housePoint(-PLAN.left / PLAN.scale, -PLAN.top / PLAN.scale)
  const move = [((x - HOUSE_VIEW.x) / HOUSE_VIEW.width) * 100, ((y - HOUSE_VIEW.y) / HOUSE_VIEW.height) * 100]
  const matrix = [turn * across, turn * TILT * down, -turn * across, turn * TILT * down, 0, 0]
  return `translate(${move.map((n) => `${n.toFixed(3)}%`).join(',')}) matrix(${matrix.map((n) => +n.toFixed(4)).join(',')})`
})()
const face = (...corners) => points(corners.map((corner) => housePoint(...corner)))

export const devicePoint = (device) => housePoint(device.x, device.y, HEIGHT[device.kind])

export const HOUSE_SHADOW = face([-0.08, 8.08], [11.08, 8.08], [11.08, -0.08], [12.1, 0.9], [12.1, 9.1], [0.95, 9.1])

export const HOUSE_FLOORS = ROOMS.map(({ id, box: [x0, y0, x1, y1] }) => {
  const lamp = LIGHTS.find((light) => light.room === id)
  const [cx, cy] = housePoint(lamp.x, lamp.y), radius = { living: 1.9, kitchen: 1.45 }[id] ?? 1.2
  return { id, points: face([x0, y0], [x1, y0], [x1, y1], [x0, y1]), pool: { cx: round(cx), cy: round(cy), rx: round(radius * SIZE), ry: round(radius * SIZE * TILT) } }
})

/** Every visible side of every wall, far ones first so the near ones cover them. */
export const HOUSE_WALLS = WALLS.flatMap(({ vertical, start, end, across, openings }) => {
  const half = HOUSE.wall / 2, blocks = []
  const add = (from, to, height) => {
    const count = Math.max(1, Math.ceil((to - from) / 0.8))
    for (let i = 0; i < count; i++) {
      const a = from + ((to - from) * i) / count, b = from + ((to - from) * (i + 1)) / count
      blocks.push({ box: vertical ? [across - half, a, across + half, b] : [a, across - half, b, across + half], height, last: i === count - 1, vertical })
    }
  }
  let from = start - half
  for (const [open, close, kind] of [...openings, [end + half]]) {
    add(from, open, CUT)
    if (kind === 'window') add(open, close, SILL)
    from = close
  }
  return blocks
}).sort((a, b) => a.box.reduce((sum, n) => sum + n) - b.box.reduce((sum, n) => sum + n)).flatMap(({ box: [x0, y0, x1, y1], height: z, last, vertical }) => [
  (vertical || last) && { side: 'right', points: face([x1, y0, z], [x1, y1, z], [x1, y1], [x1, y0]) },
  (!vertical || last) && { side: 'left', points: face([x0, y1, z], [x1, y1, z], [x1, y1], [x0, y1]) },
  { side: 'top', points: face([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]) },
].filter(Boolean))

/** One line per device, from the panel along the ceiling and down to the device. */
export function houseRun(device) {
  const line = [housePoint(PANEL.x, PANEL.y, HEIGHT.panel), ...chain(device.id).map((node) => housePoint(node.x, node.y, HOUSE.ceiling))]
  if (device.kind !== 'light') line.push(devicePoint(device))
  return run(line)
}
