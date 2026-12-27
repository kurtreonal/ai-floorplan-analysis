import { expect, it } from 'vitest'
import { buildWallTopology } from '../../geometry/wallTopology.js'
import { planInside, wallShown } from './planInside.js'
import { joinedWallGeometry } from './wallGeometry.js'

const walls = lines => buildWallTopology(lines.map(([x0, y0, x1, y1], index) => ({ id: `w${index}`, start: { x: x0, y: y0 }, end: { x: x1, y: y1 }, thickness: .2, height: 3, elevation: 0 }))).walls
const on = (floor, x, y) => floor.some(([left, top, wide, deep]) => x >= left && x <= left + wide && y >= top && y <= top + deep)
// An L: 8 m wide at the top, 4 m at the bottom, with one wall between two rooms.
const house = walls([[0, 0, 8, 0], [8, 0, 8, 4], [8, 4, 4, 4], [4, 4, 4, 8], [4, 8, 0, 8], [0, 8, 0, 0], [0, 4, 4, 4]])

it('finds the floor inside the walls, also of an L, under the doors and not outside', () => {
  const { closed, floor } = planInside(house)
  expect(closed).toBe(true)
  for (const [x, y] of [[1, 1], [7, 3], [2, 6], [2, 4]]) expect([x, y, on(floor, x, y)]).toEqual([x, y, true])
  for (const [x, y] of [[6, 6], [-.3, 4], [8.3, 2], [4.3, 7]]) expect([x, y, on(floor, x, y)]).toEqual([x, y, false])
  expect(floor.length).toBeLessThan(20)
})
it('knows which way each outer wall faces, and that a wall between rooms faces no way', () => {
  const { outward } = planInside(house), way = index => outward(house[index])?.map(value => Math.round(value) + 0) ?? null
  expect([0, 1, 2, 3, 4, 5, 6].map(way)).toEqual([[0, -1], [1, 0], [0, 1], [1, 0], [0, 1], [-1, 0], null])
})
it('says so when the walls do not go round, and still finds the outside', () => {
  const open = walls([[0, 0, 8, 0], [8, 0, 8, 5], [0, 0, 0, 5]]), { closed, outward, whole } = planInside(open)
  expect(closed).toBe(false)
  expect(whole.map(value => Number(value.toFixed(2)))).toEqual([-.1, -.1, 8.2, 5.1])
  expect(outward(open[1]).map(value => Math.round(value) + 0)).toEqual([1, 0])
  expect(planInside([])).toMatchObject({ closed: false, floor: [] })
})
it('shows a wall from its inside and takes it away when it would hide the rooms', () => {
  expect(wallShown({ x: 0, y: -.5, z: -1 }, [0, -1])).toBe(1)
  expect(wallShown({ x: 0, y: -.5, z: 1 }, [0, -1])).toBe(0)
  expect(wallShown({ x: 0, y: -1, z: 0 }, [0, -1])).toBe(0) // from above
})
it('cuts the lower part off a wall and leaves the upper part exactly where it was', () => {
  const heights = geometry => { const { array } = geometry.attributes.position, all = Array.from({ length: array.length / 3 }, (_, index) => array[index * 3 + 1]); return [Math.min(...all), Math.max(...all)].map(value => Number(value.toFixed(4))) }
  expect(heights(joinedWallGeometry(house[0]))).toEqual([0, 3])
  expect(heights(joinedWallGeometry(house[0], 1.4))).toEqual([1.4, 3])
})
