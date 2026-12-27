import { describe, expect, it } from 'vitest'
import { Box3, Raycaster, Vector3, Mesh, MeshBasicMaterial, DoubleSide } from 'three'
import { buildWallTopology } from '../../geometry/wallTopology.js'
import { joinedWallGeometry, lowWall } from './wallGeometry.js'
import { wallFeet, wallPieces, withOpenings } from './wallCuts.js'

const p = (x, y) => ({ x, y })
const wall = (id, start, end) => ({ id, start, end, thickness: .2, height: 3, elevation: 0 })
const door = { id: 'd', kind: 'door', wallId: 'a', points: [p(1, 0), p(2, 0)] }
const glass = { id: 'w', kind: 'window', wallId: 'a', points: [p(4, 0), p(3, 0)], sill_height_meters: 1, top_height_meters: 2 }
const cut = (items, walls = [wall('a', p(0, 0), p(5, 0))]) => withOpenings(buildWallTopology(walls).walls, items, 1)
/** How many times a line straight through the wall meets it. */
const hits = (model, x, y) => new Raycaster(new Vector3(x, y, -5), new Vector3(0, 0, 1)).intersectObject(new Mesh(joinedWallGeometry(model), new MeshBasicMaterial({ side: DoubleSide }))).length
/** The volume of a closed shape; a missing or turned face makes it wrong. */
function volume(geometry) {
  const at = geometry.attributes.position, point = i => new Vector3().fromBufferAttribute(at, i)
  let sum = 0
  for (let i = 0; i < at.count; i += 3) sum += point(i).dot(point(i + 1).cross(point(i + 2))) / 6
  return Math.abs(sum)
}

describe('doors and windows cut into a wall', () => {
  it('opens the wall only where they are', () => {
    const [model] = cut([door, glass])
    expect(hits(model, .5, 1)).toBe(2)
    expect(hits(model, 1.5, 1)).toBe(0)
    expect(hits(model, 1.5, 2.5)).toBe(2)
    expect([.5, 1.5, 2.5].map(y => hits(model, 3.4, y))).toEqual([2, 0, 2])
  })
  it('stays a closed body, with sides, a sill and a top', () => {
    const [whole] = cut([]), [model] = cut([door, glass])
    expect(volume(joinedWallGeometry(whole))).toBeCloseTo(3)
    expect(volume(joinedWallGeometry(model))).toBeCloseTo(3 - .2 * 2.1 - .2)
    const size = geometry => new Box3().setFromBufferAttribute(geometry.attributes.position)
    expect(size(joinedWallGeometry(model))).toEqual(size(joinedWallGeometry(whole)))
  })
  it('leaves a wall without them exactly as it was', () => {
    const [plain] = buildWallTopology([wall('a', p(0, 0), p(5, 0))]).walls
    expect(withOpenings([plain], [door], 1)[0]).not.toBe(plain)
    expect(withOpenings([plain], [{ ...door, wallId: 'b' }, { ...door, kind: 'unknown' }], 1)[0]).toBe(plain)
    expect(wallPieces(plain)).toEqual([{ outlines: plain.footprints, solid: [[0, 3]], sides: [], boundary: plain.boundary }])
  })
  it('works on joined and slanting walls', () => {
    const walls = [wall('a', p(0, 0), p(4, 3)), wall('b', p(4, 3), p(8, 0)), wall('c', p(4, 3), p(4, 8))]
    const at = t => p(4 * t, 3 * t), models = cut([{ ...door, points: [at(.4), at(.6)] }], walls), whole = cut([], walls)
    const total = list => list.reduce((sum, model) => sum + model.footprints.length, 0)
    expect(total(models)).toBe(total(whole))
    const area = outline => Math.abs(outline.reduce((sum, a, i) => { const b = outline[(i + 1) % outline.length]; return sum + a.x * b.y - a.y * b.x }, 0)) / 2
    const feet = model => wallFeet(model).reduce((sum, outline) => sum + area(outline), 0)
    expect(feet(whole[0]) - feet(models[0])).toBeCloseTo(.2)
    expect(models[1]).toEqual(whole[1])
  })
  it('works on low walls, where only the lower part is left', () => {
    const [model] = cut([door, glass]), low = lowWall(model, 1.2)
    expect(volume(joinedWallGeometry(low))).toBeCloseTo(1.2 - .2 * 1.2 - .2 * .2)
    expect(volume(joinedWallGeometry(lowWall(model, .8)))).toBeCloseTo(.8 - .2 * .8)
  })
  it('keeps the direction it was drawn in, and never cuts higher than the wall', () => {
    const [model] = cut([{ ...door, top_height_meters: 9 }, glass])
    expect(model.openings.map(({ from, to, turned, bottom, top }) => [from, to, turned, bottom, top])).toEqual([[1, 2, false, 0, 3], [3, 4, true, 1, 2]])
    expect(hits(model, 1.5, 2.9)).toBe(0)
  })
})
