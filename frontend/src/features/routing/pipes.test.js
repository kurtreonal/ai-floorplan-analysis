import { Box3, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { dashes, pipeColor, pipeGeometry, sweptRuns } from './pipes.js'
import { WIRING_COLORS } from './wiringDesign.js'

const ceiling = { ownerId: 'w', points: [[0, 3, 0], [4, 3, 0]], anchors: [[0, 3, 0], [4, 3, 0]] }, drop = { ownerId: 'w', points: [[4, 3, 0], [4, 1, 0]], anchors: [[4, 3, 0], [4, 1, 0]], segment: { previewDrop: true } }
const size = ({ geometry }) => new Box3().setFromBufferAttribute(geometry.attributes.position).getSize(new Vector3()).toArray().map(value => Number(value.toFixed(3)))

it('goes round the corner where the wiring turns down, in the color of the ceiling, and changes nothing that is stored', () => {
  const before = structuredClone([ceiling, drop]), [along, down] = sweptRuns([ceiling, drop], .13)
  expect(along.points).toEqual([[0, 3, 0], [4, 3, 0], [4, 2.87, 0]])
  expect(down.points).toEqual([[4, 2.87, 0], [4, 1, 0]])
  // The corner itself may be round now, but both ends of the wiring stay exact.
  expect(along.anchors).not.toContainEqual([4, 3, 0])
  expect([along.points[0], down.points.at(-1)]).toEqual([[0, 3, 0], [4, 1, 0]])
  expect([ceiling, drop]).toEqual(before)
})
it('leaves a corner sharp where more wiring meets, or where the wiring belongs to another circuit', () => {
  const branch = { ownerId: 'w', points: [[4, 3, 0], [8, 3, 0]], anchors: [] }
  expect(sweptRuns([ceiling, drop, branch], .13).map(run => run.points)).toEqual([ceiling, drop, branch].map(run => run.points))
  expect(sweptRuns([ceiling, { ...drop, ownerId: 'other' }], .13).map(run => run.points)).toEqual([ceiling.points, drop.points])
})
it('draws a pipe as thick as asked, with round ends, and a suggested one in pieces', () => {
  const whole = pipeGeometry({ points: ceiling.points }, .018), broken = pipeGeometry({ points: ceiling.points }, .018, { dashed: true })
  expect(size(whole)[0]).toBeCloseTo(4.036, 2)
  expect(size(whole)[1]).toBeCloseTo(.036, 2)
  expect(broken.geometry.attributes.position.count).toBeGreaterThan(whole.geometry.attributes.position.count)
  expect(pipeGeometry({ points: [[1, 1, 1], [1, 1, 1]] }, .018)).toBeNull()
})
it('cuts the pieces of a suggested pipe along the whole way, round corners too', () => {
  const pieces = dashes([new Vector3(0, 0, 0), new Vector3(1, 0, 0), new Vector3(1, 0, 1)], .3, .2), long = piece => piece.slice(1).reduce((sum, point, index) => sum + point.distanceTo(piece[index]), 0)
  expect(pieces.map(piece => Number(long(piece).toFixed(6)))).toEqual([.3, .3, .3, .3])
  expect(pieces[2].map(point => point.toArray())).toEqual([[1, 0, 0], [1, 0, .3]].map(point => point.map(value => expect.closeTo(value, 6))))
})
it('keeps a color for each kind of wiring, brighter than on paper', () => {
  const kinds = ['ceiling', 'wall', 'underground', 'unresolved', 'selected']
  expect(new Set(kinds.map(kind => pipeColor(WIRING_COLORS[kind]))).size).toBe(kinds.length)
  expect(pipeColor(WIRING_COLORS.ceiling)).toBe('#fa8e01')
  expect(pipeColor('#123456')).toBe('#123456')
})
