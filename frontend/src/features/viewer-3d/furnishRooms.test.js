import { expect, it } from 'vitest'
import { buildPlanScene } from '../detection-review/draftRoomScene.js'
import { furniturePiece } from '../furniture/catalog.js'
import { cornersOf } from '../furniture/placing.js'
import { bodyHeight, furnishPlan, insideRoom, obstaclesOf, overlap, roomUse } from './furnishRooms.js'

const SCALE = 100, SIZES = { pixels_per_meter: SCALE, estimated: false, ceiling_height_meters: 2.7 }
const at = ([x, y]) => ({ x: (x + 1) * SCALE, y: (y + 1) * SCALE })
/** A made-up plan: rooms with a wall on every side, and doors, windows and devices at places in meters. */
function plan(rooms, { doors = [], windows = [], devices = [], sizes = SIZES, walls } = {}) {
  let count = 0
  const sides = walls ?? rooms.flatMap(({ shape }) => shape.map((from, i) => [from, shape[(i + 1) % shape.length]]))
  const draft = {
    rooms: rooms.map(({ name, shape }, i) => ({ id: `room-${i}`, disposition: 'added', name, boundary: shape.map(at) })),
    walls: sides.map(([from, to], i) => ({ id: `wall-${i}`, disposition: 'added', start: at(from), end: at(to), thickness_meters: .16, height_meters: 2.7 })),
    openings: [...doors.map(points => ['door', points]), ...windows.map(points => ['window', points])].map(([kind, points]) => ({ id: `opening-${count++}`, disposition: 'added', kind, points: points.map(at) })),
    symbols: devices.map(([, x, y, height], i) => ({ id: `device-${i}`, disposition: 'added', center: at([x, y]), mounting_height_meters: height, mounting_reference: 'device_center' })), wirings: [],
  }
  const presentations = Object.fromEntries(devices.map(([family], i) => [`device-${i}`, { family, label: family }]))
  return { draft, scene: buildPlanScene(draft, 2000, 2000, presentations, sizes) }
}
const square = (wide, deep) => [[0, 0], [wide, 0], [wide, deep], [0, deep]], names = scene => scene.furniture.map(({ kind }) => kind)
/** What a piece covers of the floor, in meters, from its back left corner around. */
const floorOf = piece => cornersOf(piece, SCALE).map(({ x, y }) => [x / SCALE, y / SCALE])
/** Everything a piece must not do, checked for every piece on its own. */
function check(scene) {
  const { list } = obstaclesOf(scene), unit = scene.unitsPerMeter, areas = scene.furniture.map(piece => ({ ...piece, corners: floorOf(piece) }))
  for (const { kind, corners, room } of areas) {
    const boundary = scene.rooms.find(({ id }) => id === room).boundary.map(({ x, y }) => [x / unit, y / unit])
    expect(insideRoom(boundary, corners), `${kind} stays in its room`).toBe(true)
    for (const item of list) if (bodyHeight(kind) > item.from) expect(overlap(item.corners, corners), `${kind} is clear of a ${item.kind}`).toBe(false)
  }
  const standing = areas.filter(({ kind }) => kind !== 'rug')
  standing.forEach((one, i) => standing.slice(i + 1).forEach(two => expect(overlap(one.corners, two.corners), `${one.kind} and ${two.kind}`).toBe(false)))
}

it.each([['Bedroom 1', 'bedroom'], ["Master's Bed Room", 'bedroom'], ['T&B', 'bath'], ['C.R.', 'bath'], ['Dirty kitchen', 'kitchen'], ['Living / dining', 'living'], ['Dining room', 'dining'], ['Home office', 'office'],
  ['Stairs', null], ['Laundry and wash area', null], ['', null], [null, null]])('knows what "%s" is for: %s', (name, use) => expect(roomUse(name)).toBe(use))

it('furnishes each kind of room, and never over a wall, a door, a window or a device', () => {
  const rooms = [['Bedroom', 'bed_'], ['Living room', 'sofa'], ['Kitchen', 'kitchen_sink'], ['Dining', 'dining_set_'], ['Bathroom', 'toilet'], ['Office', 'desk_with_chair']]
  for (const [name, main] of rooms) for (const [wide, deep] of [[4, 3.6], [3, 4.2], [6, 5]]) {
    const { scene } = plan([{ name, shape: square(wide, deep) }], { doors: [[[.4, deep], [1.3, deep]]], windows: [[[1, 0], [2.2, 0]]],
      devices: [['outlet', .1, 1.5, .3], ['outlet', wide - .1, 2, .3], ['switch', 1.6, deep - .1, 1.2], ['panel', wide - .1, .8, 1.5], ['round-light', wide / 2, deep / 2, 2.6]] })
    expect(names(scene).join(), `${name} ${wide} × ${deep}`).toContain(main)
    check(scene)
  }
})
it('keeps to the real shape of a room, also of an L', () => {
  const shape = [[0, 0], [6, 0], [6, 2.8], [3, 2.8], [3, 6], [0, 6]]
  for (const name of ['Living room', 'Bedroom', 'Kitchen', 'Office']) for (const points of [shape, [...shape].reverse()]) {
    const { scene } = plan([{ name, shape: points }], { doors: [[[6, 1], [6, 1.9]]] })
    expect(scene.furniture.length).toBeGreaterThan(2)
    check(scene)
  }
})
it('fits a room that is turned', () => {
  const turn = ([x, y]) => [4 + x * .8 - y * .6, x * .6 + y * .8]
  const { scene } = plan([{ name: 'Bedroom', shape: square(4, 3.6).map(turn) }], { doors: [[turn([.4, 3.6]), turn([1.3, 3.6])]] })
  expect(names(scene)).toContain('bed_double')
  check(scene)
})
it('leaves out what does not fit in a tiny room', () => {
  const tiny = name => plan([{ name, shape: square(1.2, 1.5) }], { doors: [[[.2, 1.5], [.9, 1.5]]] }).scene
  expect(tiny('Bedroom').furniture).toEqual([])
  expect(names(tiny('Toilet'))).not.toContain('shower')
  check(tiny('Toilet'))
  expect(plan([{ name: 'Kitchen', shape: square(1, 1) }]).scene.furniture).toEqual([])
})
it('knows a room by its name, and does not guess', () => {
  expect(['Bedroom 2', 'Washroom', 'W.C.', 'C.R.', 'T&B', 'Living / Dining', 'Home office'].map(roomUse)).toEqual(['bedroom', 'bath', 'bath', 'bath', 'bath', 'living', 'office'])
  expect(['Bedroom 1 T&B', 'Bath of bedroom 1', 'Wash area', 'Stairs', '', null].map(roomUse)).toEqual([null, null, null, null, null, null])
})
it('leaves a room empty when its name does not say what it is for', () => {
  expect(plan([{ name: null, shape: square(4, 4) }, { name: 'Stairs', shape: square(4, 4).map(([x, y]) => [x + 5, y]) }]).scene.furniture).toEqual([])
})
it('leaves a room to the Designer who placed something in it, and keeps clear of furniture that reaches into another', () => {
  const rooms = [{ name: 'Bedroom', shape: square(4, 3.6) }, { name: 'Living room', shape: [[4, 0], [9, 0], [9, 3.6], [4, 3.6]] }], { draft } = plan(rooms), piece = (kind, spot, more) => ({ id: 'furniture-0001', kind, center: at(spot), turn_degrees: 0, ...more })
  const show = furniture => buildPlanScene({ ...draft, furniture }, 2000, 2000, {}, SIZES), inRooms = scene => [...new Set(scene.furniture.map(({ room }) => room))]
  expect(inRooms(show([]))).toEqual(['room-0', 'room-1'])
  for (const kind of ['chair', 'rug']) expect(inRooms(show([piece(kind, [2, 2])]))).toEqual(['room-1'])
  const wide = piece('meeting_table', [3.9, 1.8], { size_meters: [3, 1.2, .75] }), scene = show([wide]) // Its middle is in the bedroom.
  expect(inRooms(scene)).toEqual(['room-1'])
  for (const sample of scene.furniture.filter(({ kind }) => kind !== 'rug')) expect(overlap(floorOf(sample), [[2.4, 1.2], [5.4, 1.2], [5.4, 2.4], [2.4, 2.4]].map(([x, y]) => [x + 1, y + 1])), sample.kind).toBe(false)
})
it('shows none without a scale that is certain', () => {
  const room = [{ name: 'Bedroom', shape: square(4, 4) }]
  expect(plan(room).scene.furniture.length).toBeGreaterThan(0)
  for (const sizes of [null, {}, { ...SIZES, estimated: true }]) expect(plan(room, { sizes }).scene.furniture).toEqual([])
})
it('always gives the same plan the same furniture, and never changes the plan', () => {
  const make = () => plan([{ name: 'Bedroom', shape: square(4, 3.6) }, { name: 'Living room', shape: square(5, 4).map(([x, y]) => [x + 4, y]) }], { doors: [[[4, 1], [4, 1.9]]], devices: [['outlet', .1, 1, .3]] })
  const one = make(), before = structuredClone(one.draft)
  expect(make().scene.furniture).toEqual(one.scene.furniture)
  expect(one.draft).toEqual(before)
  const { furniture, ...rest } = one.scene
  expect(furniture.length).toBeGreaterThan(4)
  expect(JSON.stringify(rest)).not.toMatch(/night_table|tv_bench/)
})
it('puts nothing with its back to an open side', () => {
  const { scene } = plan([{ name: 'Living room', shape: square(5, 5) }], { walls: [[[0, 0], [5, 0]], [[0, 0], [0, 5]]] })
  for (const piece of scene.furniture) if (furniturePiece(piece.kind).place === 'wall') {
    const [left, right] = floorOf(piece)
    expect(Math.min(...[0, 1].map(axis => Math.max(left[axis], right[axis]) - 1)), piece.kind).toBeLessThan(.2)
  }
})
it('puts the kitchen in one row, and everything the way it is saved on a plan', () => {
  const { scene } = plan([{ name: 'Kitchen', shape: square(4, 3.4) }], { doors: [[[3, 3.4], [3.8, 3.4]]] }), row = ['kitchen_sink', 'kitchen_counter', 'stove'].map(name => scene.furniture.find(({ kind }) => kind === name))
  const [sink, counter, stove] = row.map(({ center, turn_degrees: turn }) => [center.x * Math.cos(turn * Math.PI / 180) + center.y * Math.sin(turn * Math.PI / 180), turn])
  expect([(counter[0] - sink[0]) / SCALE, (stove[0] - counter[0]) / SCALE]).toEqual([expect.closeTo(1.1), expect.closeTo(.9)]) // Side by side, from left to right.
  expect(new Set([sink[1], counter[1], stove[1]]).size).toBe(1)
  expect(Object.keys(sink && row[0]).sort()).toEqual(['center', 'kind', 'room', 'turn_degrees'])
})
it('is quick on a large plan', () => {
  const rooms = Array.from({ length: 45 }, (_, i) => ({ name: ['Bedroom', 'Living room', 'Kitchen', 'Bathroom', 'Office'][i % 5], shape: square(1.9, 1.9).map(([x, y]) => [x * 1 + (i % 9) * 2, y + Math.floor(i / 9) * 2]) }))
  const { scene } = plan(rooms), start = performance.now()
  furnishPlan(scene, true)
  expect(performance.now() - start).toBeLessThan(1500)
})
