import { describe, expect, it } from 'vitest'
import { FURNITURE } from './catalog.js'
import { changed, copyOf, cornersOf, follow, fullTurn, pickUp, placeOf, turnHand, turnTo, wallsAt } from './placing.js'

const wall = (id, [x1, y1], [x2, y2], more) => ({ id, disposition: 'accepted', start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness_meters: .1, ...more })
/** A room of 4 by 3 m at 100 pixels a meter. Its walls are 10 cm thick, so it is free from 105 to 495 and from 105 to 395. */
const ROOM = [wall('top', [100, 100], [500, 100]), wall('right', [500, 100], [500, 400]), wall('bottom', [500, 400], [100, 400]), wall('left', [100, 400], [100, 100])]
const near = { walls: ROOM, scale: 100, reach: 28 }
const put = (kind, x, y, more) => follow(pickUp({ kind }, ROOM, 100), { x, y }, { ...near, ...more })
const stands = (center, turn) => ({ center: { x: expect.closeTo(center[0], 1), y: expect.closeTo(center[1], 1) }, turn })
const bed = { id: 'furniture-0001', kind: 'bed_single', center: { x: 156, y: 206 }, turn_degrees: 0, source: 'manual' }

describe('a piece at a wall', () => {
  it('puts its back 1 cm from the wall it is near, with its front into the room', () => {
    expect(put('bed_single', 300, 210)).toMatchObject({ ...stands([300, 206], 0), atWall: true })
    expect(put('bed_single', 440, 250)).toMatchObject(stands([394, 250], 90))
    expect(put('bed_single', 300, 330)).toMatchObject(stands([300, 294], 180))
    expect(put('bed_single', 170, 250)).toMatchObject(stands([206, 250], 270))
  })

  it('stands free away from the walls, and keeps the turn it had', () => {
    expect(put('bed_single', 300, 250)).toMatchObject({ ...stands([300, 250], 0), atWall: false })
    const hand = put('sofa', 440, 250)
    expect(hand.turn).toBe(90)
    expect(follow(hand, { x: 300, y: 250 }, near)).toMatchObject({ ...stands([300, 250], 90), atWall: false })
  })

  it('slides into a corner and only goes to the other wall when it is clearly nearer', () => {
    expect(put('bed_single', 130, 200)).toMatchObject(stands([156, 206], 0)) // 1 cm from both walls
    expect(put('bed_single', 175, 200)).toMatchObject(stands([156, 206], 0)) // the corner pulls
    expect(put('bed_single', 108, 200)).toMatchObject(stands([206, 200], 270))
  })

  it('touches what stands at the same wall already, but not a rug or what stands elsewhere', () => {
    expect(put('night_table', 235, 130, { others: [bed] })).toMatchObject(stands([228.5, 127], 0))
    expect(put('night_table', 235, 130, { others: [{ ...bed, kind: 'rug' }] })).toMatchObject(stands([235, 127], 0))
    expect(put('night_table', 235, 130, { others: [{ ...bed, center: { x: 156, y: 294 } }] })).toMatchObject(stands([235, 127], 0))
  })

  it('takes another of its sides to the wall when it is turned there', () => {
    let hand = turnHand(put('sofa', 300, 150), 90)
    hand = follow(hand, { x: 300, y: 150 }, near)
    expect(hand).toMatchObject({ ...stands([300, 206], 90), side: 90 })
    // In a corner too, where the turn must not send it back to the wall beside it.
    const corner = follow(turnHand(put('bed_single', 156, 206), 90), { x: 156, y: 206 }, near)
    expect(corner).toMatchObject(stands([206, 156], 90))
    expect(follow(corner, { x: 300, y: 206 }, near)).toMatchObject(stands([300, 156], 90)) // the wall holds it while the point stays as far
    expect(follow(follow(corner, { x: 300, y: 160 }, near), { x: 300, y: 206 }, near)).toMatchObject({ ...stands([300, 206], 90), atWall: false })
    expect(follow(turnHand(put('sofa', 300, 250), -90), { x: 300, y: 250 }, near)).toMatchObject(stands([300, 250], 270))
  })

  it('goes to a slanted wall, and forgets removed walls and those of the room behind', () => {
    const slant = [wall('slant', [100, 100], [400, 400])]
    const hand = follow(pickUp({ kind: 'sofa' }, slant, 100), { x: 300, y: 250 }, { ...near, walls: slant })
    expect(hand.turn).toBe(225)
    expect(wallsAt({ kind: 'sofa', center: hand.center, turn_degrees: hand.turn }, slant, 100)).toEqual([expect.objectContaining({ side: 0 })])
    expect(put('sofa', 300, 150, { walls: [{ ...ROOM[0], disposition: 'rejected' }] }).atWall).toBe(false)
    expect(put('sofa', 300, 150, { walls: [...ROOM, wall('behind', [310, 100], [310, 0])] })).toMatchObject(stands([300, 150], 0))
    expect(put('sofa', 300, 150, { walls: [...ROOM, wall('crossing', [390, 100], [390, 400])] })).toMatchObject(stands([284, 150], 0))
  })

  it('stands in the middle where the walls leave less room than it needs', () => {
    expect(put('sofa', 180, 150, { walls: [...ROOM, wall('crossing', [250, 100], [250, 400])] })).toMatchObject(stands([175, 150], 0))
  })
})

describe('a piece in the hand', () => {
  it('goes to no wall when it is one for the middle of a room, or when the plan has no size', () => {
    expect(put('dining_set_4', 300, 130)).toMatchObject({ ...stands([300, 130], 0), atWall: false })
    expect(put('sofa', 300, 130, { scale: undefined }).atWall).toBe(false)
  })

  it('keeps the side that stood at the wall, and a turn that a person chose', () => {
    const side = { ...bed, center: { x: 206, y: 156 }, turn_degrees: 90 }
    expect(pickUp(side, ROOM, 100)).toMatchObject({ side: 90, atWall: true })
    expect(follow(pickUp(side, ROOM, 100), { x: 300, y: 160 }, near)).toMatchObject(stands([300, 156], 90))
    const slanted = { ...bed, center: { x: 300, y: 250 }, turn_degrees: 30 }
    expect(follow(pickUp(slanted, ROOM, 100), { x: 300, y: 200 }, near)).toMatchObject({ ...stands([300, 200], 30), atWall: false })
    expect(follow(pickUp({ ...slanted, turn_degrees: 180 }, ROOM, 100), { x: 300, y: 200 }, near)).toMatchObject(stands([300, 206], 0))
  })

  it('is saved with its center on the sheet and a turn below 360', () => {
    expect(placeOf({ center: { x: -4, y: 210.12345 }, turn: 360 }, 400, 200)).toEqual({ center: { x: 0, y: 200 }, turn_degrees: 0 })
    expect(placeOf({ center: { x: 12.3456, y: 7 }, turn: -90 }, 400, 200)).toEqual({ center: { x: 12.35, y: 7 }, turn_degrees: 270 })
    expect([fullTurn(359.999), fullTurn(-.001), fullTurn(725.5)]).toEqual([0, 0, 5.5])
  })
})

describe('a piece that changes', () => {
  it('stays at its walls with another turn, kind or size', () => {
    expect(changed(bed, { turn_degrees: 90 }, ROOM, 100)).toEqual({ ...bed, center: { x: 206, y: 156 }, turn_degrees: 90 })
    expect(changed(bed, { kind: 'bed_double_deck' }, ROOM, 100)).toEqual({ ...bed, kind: 'bed_double_deck', center: { x: 157, y: 220 } })
    expect(changed({ ...bed, center: { x: 444, y: 206 } }, { size_meters: [1.2, 1.9, .95] }, ROOM, 100)).toEqual({ ...bed, center: { x: 434, y: 201 }, size_meters: [1.2, 1.9, .95] })
    // Turned to a slant, no corner of it is in a wall.
    const slanted = changed(bed, { turn_degrees: 20 }, ROOM, 100)
    expect(Math.min(...cornersOf(slanted, 100).map(({ x }) => x))).toBeCloseTo(106, 1)
    expect(Math.min(...cornersOf(slanted, 100).map(({ y }) => y))).toBeCloseTo(106, 1)
  })

  it('turns around its middle when it stands free or the plan has no size', () => {
    const free = { ...bed, center: { x: 300, y: 250 } }
    expect(changed(free, { turn_degrees: 90 }, ROOM, 100)).toEqual({ ...free, turn_degrees: 90 })
    expect(changed(bed, { turn_degrees: 90 }, ROOM, null)).toEqual({ ...bed, turn_degrees: 90 })
  })

  it('has an own size only when it is not the usual one', () => {
    const wide = { ...bed, size_meters: [1.2, 2, .95] }
    expect(changed(wide, { size_meters: undefined }, [], 100)).toEqual(bed)
    expect(changed(wide, { size_meters: [1, 2, .95] }, [], 100)).toEqual(bed)
    expect(changed(wide, { kind: 'bed_double', size_meters: undefined }, [], 100)).toEqual({ ...bed, kind: 'bed_double' })
  })
})

it('turns clockwise on the plan, as the shapes of the drawing do', () => {
  const [backLeft, backRight] = cornersOf({ ...bed, center: { x: 0, y: 0 }, turn_degrees: 90 }, 100)
  expect([backLeft.x, backLeft.y, backRight.x, backRight.y].map(Math.round)).toEqual([100, -50, 100, 50])
  const center = { x: 0, y: 0 }
  expect([[0, 9], [-9, 0], [0, -9], [9, 0], [-9, 9]].map(([x, y]) => turnTo(center, { x, y }))).toEqual([0, 90, 180, 270, 45])
  expect(turnTo(center, { x: -3, y: 100 })).toBe(0)
  expect(turnTo(center, { x: -20, y: 100 })).toBe(11)
})

it('knows for every piece whether it goes to a wall', () => {
  for (const { id, size: [wide, deep], place } of FURNITURE) {
    const hand = follow(pickUp({ kind: id }, ROOM, 100), { x: 300, y: 105 + deep * 50 }, near)
    expect(hand.atWall, id).toBe(place === 'wall')
    if (hand.atWall) expect(cornersOf({ kind: id, center: hand.center, turn_degrees: hand.turn }, 100)[0], id).toEqual({ x: expect.closeTo(300 - wide * 50, 5), y: expect.closeTo(106, 5) })
  }
})

describe('a copy', () => {
  const sheet = { walls: ROOM, scale: 100, width: 700, height: 600 }, copy = (item, furniture, point = null) => copyOf(item, point, { ...sheet, furniture })
  const cabinet = { id: 'furniture-0001', kind: 'kitchen_counter', center: { x: 200, y: 136 }, turn_degrees: 0, source: 'manual' }

  it('stands right beside the piece at the same wall', () => {
    expect(copy(cabinet, [cabinet])).toEqual({ center: { x: 320, y: 136 }, turn_degrees: 0 })
    expect(copy({ ...cabinet, center: { x: 434, y: 136 } }, [{ ...cabinet, center: { x: 434, y: 136 } }])).toEqual({ center: { x: 314, y: 136 }, turn_degrees: 0 })
  })

  it('goes past what stands there, and touches it', () => {
    const table = { ...cabinet, id: 'furniture-0002', kind: 'night_table', center: { x: 128.5, y: 127 } }, double = { ...cabinet, id: 'furniture-0003', kind: 'bed_double', center: { x: 226, y: 208.5 } }
    expect(copy(table, [table, double])).toEqual({ center: { x: 323.5, y: 127 }, turn_degrees: 0 })
  })

  it('stays in the room, off the walls and near the piece when there is no room', () => {
    const small = [wall('top', [100, 100], [240, 100]), wall('right', [240, 100], [240, 400]), wall('left', [100, 400], [100, 100])]
    const only = { ...cabinet, center: { x: 170, y: 136 } }
    expect(copyOf(only, null, { ...sheet, walls: small, furniture: [only] })).toEqual({ center: { x: 170, y: 201 }, turn_degrees: 0 }) // 5 cm in front of it
    const full = [wall('bottom', [240, 220], [100, 220]), ...small]
    expect(copyOf(only, null, { ...sheet, walls: full, furniture: [only] })).toEqual({ center: { x: 200, y: 166 }, turn_degrees: 0 })
  })

  it('goes to the pointer, and to the wall there', () => {
    expect(copy(cabinet, [cabinet], { x: 300, y: 380 })).toEqual({ center: { x: 300, y: 364 }, turn_degrees: 180 })
    expect(copy(cabinet, [cabinet], { x: 300, y: 250 })).toEqual({ center: { x: 300, y: 250 }, turn_degrees: 0 })
    expect(copyOf(cabinet, { x: 300, y: 380 }, { ...sheet, furniture: [], snapping: false })).toEqual({ center: { x: 300, y: 380 }, turn_degrees: 0 })
  })

  it('lies over other furniture only when it is a rug, or when they are rugs', () => {
    const rug = { ...cabinet, kind: 'rug', center: { x: 300, y: 250 } }, table = { ...rug, id: 'furniture-0002', kind: 'coffee_table', center: { x: 420, y: 250 } }
    expect(copyOf(rug, null, { ...sheet, walls: [], furniture: [rug, table] }).center).toEqual({ x: 535, y: 250 })
    expect(copyOf(table, null, { ...sheet, walls: [], furniture: [{ ...rug, center: { x: 535, y: 250 } }, table] }).center).toEqual({ x: 535, y: 250 })
  })
})
