import { Box3, BoxGeometry, BufferAttribute, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Vector3 } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { furniturePiece } from '../furniture/catalog.js'
import { arrowWay, floorOf, furnitureNow, furnitureShapes, loadFurniture, matrixOf, pullAt, standOf } from './furnitureModels.js'
import { readModel } from './loadModel.js'

vi.mock('./loadModel.js', () => ({ readModel: vi.fn() }))
beforeEach(() => vi.clearAllMocks())

const part = (shape, look) => new Mesh(shape, new MeshStandardMaterial(look))
/** A shape with the soft shade that a model file has for each of its points. */
function shaded(shape, light) {
  const { count } = shape.attributes.position
  return shape.setAttribute('color', new BufferAttribute(new Float32Array(count * 4).fill(light), 4))
}

describe('the model of a piece', () => {
  it('becomes one shape with the color, the shade and the dullness of each part, and one more for its glass', () => {
    const wood = part(shaded(new BoxGeometry(1, 1, 1), .5), { color: '#ffffff', roughness: .6 }), steel = part(new BoxGeometry(.2, .2, .2), { color: '#ff0000', roughness: .1 }), glass = part(new BoxGeometry(1, 2, .02), { transparent: true, opacity: .2 })
    steel.position.y = 2
    const shapes = furnitureShapes(new Group().add(wood, steel, glass)), { position, color, uv, normal } = shapes.solid.attributes
    expect(Object.keys(shapes)).toEqual(['solid', 'glass'])
    expect([position.count, normal.count, color.count]).toEqual([48, 48, 48])
    expect(new Box3().setFromBufferAttribute(position).max.y).toBeCloseTo(2.1)
    expect([color.getX(0), color.getY(0), uv.getX(0)]).toEqual([.5, .5, expect.closeTo(.6)])
    expect([color.getX(40), color.getY(40), uv.getX(40)]).toEqual([1, 0, expect.closeTo(.1)])
  })
  it('shows both sides of a leaf', () => {
    const { solid } = furnitureShapes(new Group().add(part(new PlaneGeometry(1, 1), { side: DoubleSide }))), { normal } = solid.attributes
    expect(solid.index.count).toBe(12)
    expect([normal.getZ(0), normal.getZ(4)]).toEqual([1, -1])
    const [a, b, c] = [0, 1, 2].map(corner => new Vector3().fromBufferAttribute(solid.attributes.position, solid.index.getX(6 + corner)))
    expect(b.sub(a).cross(c.sub(a)).z).toBeLessThan(0) // Its back looks backward.
  })
  it('is loaded once, and a file that cannot be read is a plain box until the next try', async () => {
    readModel.mockRejectedValueOnce(new Error('offline'))
    const box = await loadFurniture('stove'), [wide, deep, high] = furniturePiece('stove').size
    expect(new Box3().setFromBufferAttribute(box.solid.attributes.position).getSize(new Vector3()).toArray()).toEqual([wide, high, deep].map(value => expect.closeTo(value)))
    expect(furnitureNow('stove')).toBeNull()
    readModel.mockResolvedValue(new Group().add(part(new BoxGeometry(1, 1, 1), { color: new Color('#fff') })))
    const [one, two] = await Promise.all([loadFurniture('stove'), loadFurniture('stove')])
    expect(one).toBe(two); expect(furnitureNow('stove')).toBe(one); expect(readModel.mock.calls).toEqual([['/furniture/v1/stove.glb'], ['/furniture/v1/stove.glb']])
  })
})

describe('where a piece stands', () => {
  const scene = { sourceScale: .02, unitsPerMeter: 2, elevation: 3 }, item = { kind: 'sofa', center: { x: 100, y: 50 }, turn_degrees: 0 } // 100 pixels make a meter.
  it('has the same middle, front and corners as on the plan', () => {
    const [wide, deep] = furniturePiece('sofa').size
    for (const [turn, front] of [[0, [0, 1]], [90, [-1, 0]], [180, [0, -1]], [270, [1, 0]]]) {
      const place = matrixOf(standOf({ ...item, turn_degrees: turn }, scene)), middle = new Vector3().applyMatrix4(place), ahead = new Vector3(0, 0, deep / 2).applyMatrix4(place).sub(middle)
      expect(middle.toArray()).toEqual([2, 3, 1])
      expect([ahead.x, ahead.z].map(value => value / deep)).toEqual(front.map(value => expect.closeTo(value)))
      const corners = floorOf({ ...item, turn_degrees: turn }, scene), back = new Vector3(-wide / 2, 0, -deep / 2).applyMatrix4(place)
      expect(corners[0]).toEqual([expect.closeTo(back.x), expect.closeTo(back.z)])
    }
  })
  it('is as large as someone made it', () => {
    const { size } = furniturePiece('sofa')
    expect(standOf({ ...item, size_meters: [size[0] * 2, size[1], size[2] / 2] }, scene).scale).toEqual([4, 1, 2].map(value => expect.closeTo(value)))
  })
})

describe('how the camera sees it', () => {
  const camera = new PerspectiveCamera(42, 1.5, .01, 100), scene = { sourceScale: .01, unitsPerMeter: 1 }
  it('lets a wall pull from as far as on the flat plan, and never from more than 80 cm', () => {
    const point = { x: 500, y: 500 }
    camera.position.set(5, 5, 5)
    const near = pullAt(point, camera, 600, scene)
    camera.position.set(5, 8, 5)
    expect(pullAt(point, camera, 600, scene) / near).toBeCloseTo(8 / 5)
    expect(near).toBeCloseTo(28 * 2 * Math.tan(21 * Math.PI / 180) / 600 * 5 * 100)
    camera.position.set(5, 80, 5)
    expect(pullAt(point, camera, 600, scene)).toBeCloseTo(80)
  })
  it('sends an arrow key the way it points on the screen', () => {
    const ways = () => ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].map(key => Object.values(arrowWay(key, camera)).map(value => value + 0))
    camera.position.set(0, 5, 5); camera.lookAt(0, 0, 0); camera.updateMatrixWorld()
    expect(ways()).toEqual([[0, -1], [1, 0], [0, 1], [-1, 0]])
    camera.position.set(-5, 5, 1); camera.lookAt(0, 0, 0); camera.updateMatrixWorld() // From the left side: up is to the right on the plan.
    expect(ways()).toEqual([[1, 0], [0, 1], [-1, 0], [0, -1]])
    expect(arrowWay('Tab', camera)).toBeNull()
  })
})
