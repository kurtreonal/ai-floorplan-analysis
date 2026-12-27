import { expect, it } from 'vitest'
import { deviceView } from './deviceView.js'

const from = ({ eye, lookAt }) => eye.map((value, axis) => value - lookAt[axis])

it('stands in front of a device on a wall, whichever way it faces', () => {
  for (const rotation of [0, Math.PI / 2, Math.PI, -1]) {
    const away = from(deviceView({ mount: 'wall', position: [2, 1.2, 3], size: [.07, .115, .018], rotation }))
    expect(away[0] * Math.sin(rotation) + away[2] * Math.cos(rotation)).toBeCloseTo(.6)
  }
})
it('stands further from a large panel, looks at a lamp from below, and at a mark on the floor from above', () => {
  const panel = from(deviceView({ mount: 'wall', position: [0, 1.5, 0], size: [.45, .6, .15], rotation: 0 }))
  expect(Math.hypot(...panel)).toBeGreaterThan(1.5)
  expect(from(deviceView({ mount: 'ceiling', position: [0, 3, 0], size: [.6, .09, 1.2], rotation: 0 }))[1]).toBeLessThan(-1)
  expect(from(deviceView({ mount: 'plan', position: [0, 0, 0], size: [.1, .1, .1], rotation: 0 }))[1]).toBeGreaterThan(.3)
})
it('keeps the size of the plan, and never goes under the floor', () => {
  const small = from(deviceView({ mount: 'wall', position: [0, .03, 0], size: [.012, .0075, .0018], rotation: 0 }, .1))
  expect(Math.hypot(...small)).toBeLessThan(.08)
  expect(deviceView({ mount: 'ceiling', position: [0, .8, 0], size: [.6, .09, 1.2], rotation: 0 }, 1, .4).eye[1]).toBeCloseTo(.7)
})
