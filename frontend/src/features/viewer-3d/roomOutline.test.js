import { expect, it } from 'vitest'
import { roomOutline } from './roomOutline.js'

const room = points => points.map(([x, y]) => ({ x, y }))
it('goes round a room on its inside, whichever way the room was drawn', () => {
  const square = [[0, 0], [4, 0], [4, 3], [0, 3]]
  for (const points of [square, [...square].reverse()]) {
    const line = roomOutline(room(points), .1, .2)
    expect(line).toHaveLength(24)
    const xs = line.map(([x]) => x), ys = line.map(([, y]) => y)
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(value => Number(value.toFixed(6)))).toEqual([.1, 3.9, .1, 2.9])
  }
})
it('follows the corner of an L and does not cut it', () => {
  const line = roomOutline(room([[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]), .1, .2)
  expect(line).toContainEqual([expect.closeTo(1.9), expect.closeTo(1.9)])
  expect(line.every(([x, y]) => !(x > 1.95 && y > 1.95))).toBe(true)
})
it('draws nothing for a room without an area, and survives a corner that is there twice', () => {
  expect(roomOutline(room([[0, 0], [1, 0]]), .1, .2)).toEqual([])
  expect(roomOutline(room([[0, 0], [4, 0], [4, 0], [4, 3], [0, 3]]), .1, .2).flat().every(Number.isFinite)).toBe(true)
})
