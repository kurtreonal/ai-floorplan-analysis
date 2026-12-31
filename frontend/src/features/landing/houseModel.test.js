import { expect, it } from 'vitest'
import { cornersOf } from '../furniture/placing.js'
import { bodyHeight, insideRoom, overlap } from '../viewer-3d/furnishRooms.js'
import { DEVICES, heightOf, HOUSE, onWall, ROOMS, WALL_PARTS } from './house.js'
import { FURNITURE } from './houseModel.js'

const box = (left, top, right, bottom) => [[left, top], [right, top], [right, bottom], [left, bottom]]
/** The floor along a stretch of a wall, so far to both sides of its middle line. */
const along = ({ vertical, across, from, to }, far) => vertical ? box(across - far, from, across + far, to) : box(from, across - far, to, across + far)
const floor = item => cornersOf(item, 1).map(({ x, y }) => [x, y])

it('furnishes the sample house without standing in a wall, a doorway, before a device or in each other', () => {
  const standing = FURNITURE.filter(({ kind }) => kind !== 'rug')
  for (const item of standing) {
    const place = floor(item), name = `${item.kind} at ${item.center.x}, ${item.center.y}`
    expect(ROOMS.filter(({ box: sides }) => insideRoom(box(...sides), place)), `${name} is in one room`).toHaveLength(1)
    for (const part of WALL_PARTS) expect(overlap(along(part, { door: .85, gap: .65 }[part.kind] ?? HOUSE.wall / 2), place), `${name} and a ${part.kind}`).toBe(false)
    for (const device of DEVICES) if (device.kind !== 'light' && bodyHeight(item.kind) > heightOf(device) - .1) {
      const { x, y, facing: [right, down] } = onWall(device), before = [[-.1, 0], [.1, 0], [.1, .4], [-.1, .4]].map(([side, out]) => [x + out * right + side * down, y + out * down + side * right])
      expect(overlap(before, place), `${name} and ${device.kind} ${device.id}`).toBe(false)
    }
  }
  standing.forEach((one, index) => standing.slice(index + 1).forEach(two => expect(overlap(floor(one), floor(two)), `${one.kind} and ${two.kind}`).toBe(false)))
  expect(FURNITURE.length).toBeGreaterThan(20)
})
