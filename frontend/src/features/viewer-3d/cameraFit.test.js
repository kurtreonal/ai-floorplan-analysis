import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { arc, fitDistance } from './cameraFit.js'

describe('the camera', () => {
  const box = { width: 12, height: 3, depth: 8 }
  it.each([['from the corner', [1, .9, 1], 1.6], ['from above', [0, 1, 0], 1.6], ['on a narrow phone', [1, .9, 1], .5]])('stands far enough away to show the whole plan %s, and no further', (_name, direction, aspect) => {
    const distance = fitDistance(box, direction, { fov: 45, aspect, margin: 1 }), camera = new PerspectiveCamera(45, aspect, .01, 1000)
    camera.position.copy(new Vector3(...direction).setLength(distance))
    if (direction[0] === 0) camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0); camera.updateMatrixWorld()
    const corners = [-6, 6].flatMap(x => [-1.5, 1.5].flatMap(y => [-4, 4].map(z => new Vector3(x, y, z).project(camera)))), edge = Math.max(...corners.flatMap(({ x, y }) => [Math.abs(x), Math.abs(y)]))
    expect(edge).toBeCloseTo(1, 5)
  })
  it('leaves room for the buttons around the plan', () => {
    const view = { fov: 45, aspect: 1.6 }
    expect(fitDistance(box, [1, 1, 1], view)).toBeGreaterThan(fitDistance(box, [1, 1, 1], { ...view, margin: 1 }))
  })
  it('goes around the plan the short way, never through it', () => {
    const from = new Vector3(-1, 0, -10), to = new Vector3(1, 0, -10), way = arc(from, to)
    expect(way(0).distanceTo(from)).toBeLessThan(1e-3)
    expect(way(1).distanceTo(to)).toBeLessThan(1e-3)
    expect(way(.5).z).toBeLessThan(-9.9) // Not around the other side.
    const across = arc(new Vector3(10, 0, 0), new Vector3(-10, 0, 0))
    expect(across(.5).length()).toBeCloseTo(10)
  })
  it('turns by the angle it is asked for', () => {
    const start = new Vector3(0, 0, 10), turned = arc(start, start, Math.PI / 2)(1)
    expect(turned.x).toBeCloseTo(10)
  })
})
