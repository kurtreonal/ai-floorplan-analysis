import { expect, it } from 'vitest'
import { rulerPoint } from './rulerPoint.js'

const walls = [{ start: { x: 50, y: 50 }, end: { x: 250, y: 50 } }], devices = [{ center: { x: 100, y: 100 } }, { center: { x: 200, y: 100 }, disposition: 'rejected' }], near = { walls, devices, reach: 10 }

it('puts an end on the wall corner, the wall or the device that is near, and leaves it where it is otherwise', () => {
  expect(rulerPoint({ x: 54, y: 47 }, near)).toEqual({ x: 50, y: 50 })
  expect(rulerPoint({ x: 150, y: 56 }, near)).toEqual({ x: 150, y: 50 })
  expect(rulerPoint({ x: 104, y: 97 }, near)).toEqual({ x: 100, y: 100 })
  expect(rulerPoint({ x: 203, y: 102 }, near)).toEqual({ x: 203, y: 102 })
  expect(rulerPoint({ x: 54, y: 47 }, { reach: 10 })).toEqual({ x: 54, y: 47 })
})
it('stays straight while Shift is held', () => {
  expect(rulerPoint({ x: 180, y: 58 }, { ...near, from: { x: 50, y: 50 }, straight: true })).toEqual({ x: 180, y: 50 })
})
