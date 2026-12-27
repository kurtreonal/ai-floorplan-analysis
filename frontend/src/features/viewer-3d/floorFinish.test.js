import { expect, it } from 'vitest'
import { chanceFrom, drawPlanks, drawTiles, floorFor } from './floorFinish.js'

/** Remembers the areas that are painted. */
function paper() {
  const areas = []
  return { areas, fillRect: (...area) => areas.push(area), strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }
}
const covered = (areas, x, y) => areas.some(([left, top, wide, deep]) => x >= left - 1e-9 && x <= left + wide + 1e-9 && y >= top - 1e-9 && y <= top + deep + 1e-9)

it('lays tiles where the name of a room clearly says that it is wet, and wood everywhere else', () => {
  for (const name of ['Bathroom', 'T&B', 'Toilet and Bath', 'C.R.', 'CR', 'Comfort room', 'Powder room', 'Male toilet', 'Wash area']) expect([name, floorFor(name)]).toEqual([name, 'small-tile'])
  for (const name of ['Kitchen', 'DIRTY KITCHEN', 'Laundry', 'Service area', 'Pantry']) expect([name, floorFor(name)]).toEqual([name, 'tile'])
  for (const name of ['Living room', 'Bedroom 1', 'Master bedroom with bath', 'Office', 'Crew room', 'Secretary', '', null, undefined]) expect([name, floorFor(name)]).toEqual([name, 'wood'])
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
