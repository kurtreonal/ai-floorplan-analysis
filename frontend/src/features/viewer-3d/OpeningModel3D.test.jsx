import { expect, it, vi } from 'vitest'
import { buildDraftRoomScene } from '../detection-review/draftRoomScene.js'
import { CanonicalScene } from './CanonicalScene.jsx'
import { OpeningModel3D } from './OpeningModel3D.jsx'
import { lowWall } from './wallGeometry.js'

vi.mock('react', async original => ({ ...await original(), useMemo: run => run(), useEffect: () => {} }))

const p = (x, y) => ({ x, y })
const draft = { rooms: [], symbols: [], walls: [{ id: 'wall-1', disposition: 'accepted', start: p(0, 100), end: p(1000, 100), height_meters: 3, thickness_meters: .2 }],
  openings: [{ id: 'door', disposition: 'added', kind: 'door', points: [p(100, 100), p(200, 100)] }, { id: 'window', disposition: 'added', kind: 'window', points: [p(500, 100), p(400, 100)], sill_height_meters: 1 }, { id: 'gone', disposition: 'rejected', kind: 'door', points: [p(700, 100), p(800, 100)] }] }
// 100 pixels are a meter and the plan is 10 m long, so one unit of the scene is a meter.
const scene = (change = {}, preview = {}) => buildDraftRoomScene({ ...draft, ...change }, 1000, 800, 3, {}, { pixelsPerMeter: 100, ...preview })
const found = (node, name) => [node].flat(9).flatMap(item => item?.props ? [...(item.props.name === name ? [item] : []), ...found(item.props.children, name)] : [])

it('puts them where they are on the drawing, with measured heights before the usual ones', () => {
  const [wall] = scene().walls
  expect(wall.openings).toEqual([{ id: 'door', kind: 'door', swing: undefined, from: 1, to: 2, turned: false, bottom: 0, top: 2.1 }, { id: 'window', kind: 'window', swing: undefined, from: 4, to: 5, turned: true, bottom: 1, top: 2.1 }])
  const doorTop = (change, preview) => scene(change, preview).walls[0].openings[0].top
  expect(doorTop({}, { openingDefaults: { door_height_meters: 2.4, window_top_height_meters: 2, window_sill_height_meters: 1 } })).toBeCloseTo(2.4)
  // A published version keeps the sizes it was drawn with.
  expect(doorTop({ opening_defaults: { door_height_meters: 2, window_top_height_meters: 2, window_sill_height_meters: 1 } }, { openingDefaults: { door_height_meters: 2.4 } })).toBeCloseTo(2)
})
it('leaves a plan without them as it was', () => {
  expect(scene({ openings: [] })).toEqual(scene({ openings: undefined }))
  expect(scene({ openings: [] }).walls[0]).not.toHaveProperty('openings')
})
it('stands in its cut, turned as it was drawn', () => {
  const [wall] = scene().walls, [door, glass] = wall.openings
  const shown = OpeningModel3D({ opening: door, wall })
  expect(shown.props.position.map(value => Number(value.toFixed(6)))).toEqual([1.5, 0, 1])
  const angle = swing => found(OpeningModel3D({ opening: { ...door, swing }, wall }), 'door-leaf')[0].props.rotation[1]
  expect(['start_left', 'start_right', 'end_left', 'end_right'].map(swing => Math.round(angle(swing) / Math.PI * 180))).toEqual([90, -90, -90, 90])
  expect(OpeningModel3D({ opening: glass, wall }).props.rotation[1]).toBeCloseTo(Math.PI)
})
it('is cut off with a low wall, and gone when nothing of it is left', () => {
  const [wall] = scene().walls, [, glass] = wall.openings
  expect(OpeningModel3D({ opening: glass, wall: lowWall(wall, 1.25) })).not.toBeNull()
  expect(OpeningModel3D({ opening: glass, wall: lowWall(wall, .9) })).toBeNull()
})
it('can be picked in the editor, and only looked at elsewhere', () => {
  const pick = vi.fn(), stop = vi.fn(), plan = scene(), model = props => [CanonicalScene({ scene: plan, ...props })].flatMap(function walk(item) { return Array.isArray(item) ? item.flatMap(walk) : item?.type === OpeningModel3D ? [item] : item?.props ? walk(item.props.children) : [] })
  const [door] = model({ onSelectOpening: pick, selectedItems: [{ kind: 'opening', id: 'door' }] })
  expect(door.props.selected).toBe(true)
  door.props.onClick({ stopPropagation: stop })
  expect(pick.mock.calls[0][0]).toBe('door')
  expect(model({})[0].props.onClick).toBeUndefined()
  expect(found(OpeningModel3D(model({})[0].props), 'opening-pick')).toEqual([])
})
