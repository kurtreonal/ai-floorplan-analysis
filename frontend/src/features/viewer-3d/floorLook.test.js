import { expect, it } from 'vitest'
import { chanceFrom, drawPlanks, drawTiles, FLOOR_CHOICES, floorFor, floorOf, floorSide, withFloor } from './floorLook.js'

/** Remembers the areas that are painted. */
function paper() {
  const areas = []
  return { areas, fillRect: (...area) => areas.push(area), strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }
}
const covered = (areas, x, y) => areas.some(([left, top, wide, deep]) => x >= left - 1e-9 && x <= left + wide + 1e-9 && y >= top - 1e-9 && y <= top + deep + 1e-9)

it('lays tiles where the name of a room clearly says that it is wet, and wood everywhere else', () => {
  for (const name of ['Bathroom', 'T&B', 'Toilet and Bath', 'C.R.', 'CR', 'W.C.', 'WC', 'Comfort room', 'Powder room', 'Male toilet', 'Wash area']) expect([name, floorFor(name)]).toEqual([name, 'small-tile'])
  for (const name of ['Kitchen', 'DIRTY KITCHEN', 'Laundry', 'Service area', 'Pantry']) expect([name, floorFor(name)]).toEqual([name, 'tile'])
  for (const name of ['Living room', 'Bedroom 1', 'Master bedroom with bath', 'Office', 'Crew room', 'Secretary', '', null, undefined]) expect([name, floorFor(name)]).toEqual([name, 'wood'])
})
it('takes the chosen floor before the usual one, and an unknown one never', () => {
  const kitchen = { id: 'r', name: 'Kitchen' }
  expect(floorOf(kitchen)).toBe('tile')
  for (const [finish] of FLOOR_CHOICES) { expect(floorOf({ ...kitchen, floor_finish: finish })).toBe(finish); expect(floorSide(finish)).toBeGreaterThan(1) }
  expect(floorOf({ ...kitchen, floor_finish: 'marble' })).toBe('tile')
})
it('leaves no trace of a floor that is automatic again', () => {
  const room = { id: 'r', disposition: 'accepted', name: null, boundary: [] }, before = JSON.stringify(room)
  expect(withFloor(room, 'carpet')).toEqual({ ...room, floor_finish: 'carpet' })
  expect(JSON.stringify(withFloor(withFloor(room, 'carpet'), ''))).toBe(before)
  expect(JSON.stringify(room)).toBe(before)
})
it('covers the whole area and is the same every time', () => {
  const [one, two] = [paper(), paper()]
  for (const pen of [one, two]) { drawPlanks(pen, 5.12, 5.12, chanceFrom(), true); drawTiles(pen, [0, 0, 4.8, 4.8], .3, 74, chanceFrom()) }
  expect(one.areas).toEqual(two.areas)
  const planks = paper(); drawPlanks(planks, 5.12, 5.12, chanceFrom(), true)
  for (let x = .01; x < 5.12; x += .13) for (let y = .01; y < 5.12; y += .11) expect(covered(planks.areas, x, y)).toBe(true)
})
it('goes on without a seam when the picture of the planks repeats', () => {
  const planks = paper(); drawPlanks(planks, 5.12, 5.12, chanceFrom(), true)
  // What sticks out on the left comes in again on the right.
  const out = planks.areas.filter(([x]) => x < -1e-9)
  expect(out.length).toBeGreaterThan(20)
  for (const [x, y, wide] of out) expect(planks.areas.some(other => Math.abs(other[0] - x - 5.12) < 1e-9 && other[1] === y && other[2] === wide)).toBe(true)
})
