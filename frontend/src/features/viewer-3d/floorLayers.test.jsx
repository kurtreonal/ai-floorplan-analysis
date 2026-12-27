import { expect, it, vi } from 'vitest'
import { CanonicalScene } from './CanonicalScene.jsx'
import { FLOOR_LAYERS } from './look3d.js'
vi.mock('react', async original => ({ ...await original(), useMemo: make => make(), useEffect: () => {} }))
vi.mock('./floorFinish.js', async original => ({ ...await original(), floorPicture: () => null }))
vi.mock('./look3d.js', async original => ({ ...await original(), groundTexture: () => null }))

/** Every mesh of the scene, with the parts that a component draws. */
function meshes(node, found = []) {
  if (Array.isArray(node)) node.forEach(child => meshes(child, found))
  else if (node?.type === 'mesh') found.push(node.props)
  else if (['FloorBetween3D', 'PlanGround3D', 'RoomSurface', 'RoomOutline'].includes(node?.type?.name)) meshes(node.type(node.props), found)
  else if (node?.props) meshes(node.props.children, found)
  return found
}
const at = (x, y) => ({ x, y }), room = { id: 'r', name: 'Kitchen', floor: 'tile', boundary: [at(0, 0), at(4, 0), at(4, 4), at(0, 4)] }
const wall = (id, [ax, ay, bx, by]) => ({ id, elevation: 0, height: 3, footprints: [[at(ax, ay), at(bx, ay), at(bx, by), at(ax, by)]], boundary: [] })
const scene = { width: 10, depth: 8, elevation: 2, unitsPerMeter: .5, rooms: [room], symbols: [], routeSegments: [], walls: [wall('n', [-.1, -.1, 8.1, 0]), wall('s', [-.1, 4, 8.1, 4.1]), wall('w', [-.1, 0, 0, 4]), wall('e', [8, 0, 8.1, 4])] }
const offset = mesh => [].concat(mesh.children).find(child => child?.props?.polygonOffset)?.props

it('has every floor layer above the one before, in height and in depth', () => {
  const layers = Object.values(FLOOR_LAYERS)
  layers.slice(1).forEach((layer, index) => {
    const below = layers[index]
    expect(layer.height).toBeGreaterThan(below.height)
    expect(below.offset.polygonOffsetUnits - layer.offset.polygonOffsetUnits).toBeGreaterThanOrEqual(4)
    expect(layer.offset.polygonOffsetFactor).toBeLessThanOrEqual(below.offset.polygonOffsetFactor)
  })
  // Nothing comes forward, or it would cover a rug.
  expect(layers.every(({ offset: { polygonOffsetUnits, polygonOffsetFactor } }) => polygonOffsetUnits >= 0 && polygonOffsetFactor >= 0)).toBe(true)
})
it('never has the floor between the rooms at the height or the depth of the floor of a room', () => {
  const all = meshes(CanonicalScene({ scene, signs: true, selectedRoomId: 'r' })), named = name => all.find(mesh => mesh.name === name)
  const order = ['floor-between', 'room-floor'].map(named)
  expect(order.every(Boolean)).toBe(true)
  const [between, floor] = order
  expect(floor.position[1] - between.position[1]).toBeCloseTo(.01 * scene.unitsPerMeter)
  expect(offset(between).polygonOffsetUnits).toBeGreaterThan(offset(floor).polygonOffsetUnits)
  const slab = named('presentation-platform')
  expect(slab.position[1] + slab.children[0].props.args[1] / 2).toBeLessThan(between.position[1])
  expect(offset(slab).polygonOffsetUnits).toBeGreaterThan(offset(between).polygonOffsetUnits)
})
