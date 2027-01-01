import { describe, expect, it } from 'vitest'
import { buildDraftRoomScene, buildPlanScene, roomShows } from './draftRoomScene.js'
const room = { id: 'r1', disposition: 'accepted', boundary: [{ x: 20, y: 10 }, { x: 80, y: 10 }, { x: 80, y: 50 }, { x: 20, y: 50 }] }
describe('relative draft room preview', () => {
  it('uses the same room coordinates without approving or mutating them', () => {
    const draft = { rooms: [structuredClone(room)], symbols: [{ id: 'ignored' }] }
    const before = JSON.stringify(draft)
    const scene = buildDraftRoomScene(draft, 100, 60)
    expect(scene.rooms[0].boundary[0]).toEqual({ x: 2, y: 1 })
    expect(scene.walls).toHaveLength(0) // a room box is not wall evidence
    expect(scene.previewOnly).toBe(true)
    expect(scene.unit).toBe('relative')
    expect(scene.symbols).toEqual([])
    expect(JSON.stringify(draft)).toBe(before)
  })
  it('updates geometry, excludes rejected rooms and supports flat previews', () => {
    expect(buildDraftRoomScene({ rooms: [{ ...room, disposition: 'rejected' }] }, 100, 60).walls).toHaveLength(0)
    expect(buildDraftRoomScene({ rooms: [room] }, 100, 60, 0).walls).toHaveLength(0)
    const moved = { ...room, boundary: room.boundary.map((p) => ({ x: p.x + 10, y: p.y })) }
    expect(buildDraftRoomScene({ rooms: [moved] }, 100, 60).rooms[0].boundary[0].x).toBe(3)
  })
  it('renders 3D walls directly from draft.walls and excludes rejected walls', () => {
    const wall1 = { id: 'wall-1', disposition: 'accepted', start: { x: 10, y: 10 }, end: { x: 90, y: 10 }, estimated_thickness_pixels: 8 }
    const wall2 = { id: 'wall-2', disposition: 'rejected', start: { x: 10, y: 10 }, end: { x: 10, y: 50 } }
    const draft = { walls: [wall1, wall2], rooms: [] }
    const scene = buildDraftRoomScene(draft, 100, 60, 0.8)
    expect(scene.walls).toHaveLength(1)
    expect(scene.walls[0].id).toBe('wall-1')
    expect(scene.walls[0].position[0]).toBeCloseTo(5) // (1 + 9) / 2
    expect(scene.walls[0].position[1]).toBeCloseTo(0.4) // relativeHeight / 2
    expect(scene.walls[0].position[2]).toBeCloseTo(1) // (1 + 1) / 2
    expect(scene.walls[0].size[0]).toBeCloseTo(8) // length = 80 * (10/100) = 8
  })
  it('rejects unsafe dimensions and malformed/out-of-bounds points', () => {
    expect(() => buildDraftRoomScene({ rooms: [room] }, 0, 60)).toThrow()
    expect(() => buildDraftRoomScene({ rooms: [room] }, 100, 60, Infinity)).toThrow()
    expect(() => buildDraftRoomScene({ rooms: [{ ...room, boundary: [{ x: -1, y: 0 }, ...room.boundary] }] }, 100, 60)).toThrow()
    expect(() => buildDraftRoomScene({ rooms: [{ ...room, boundary: [room.boundary[0], room.boundary[2], room.boundary[1], room.boundary[3]] }] }, 100, 60)).toThrow(/crosses/)
  })
  it('renders named devices in source-aligned relative coordinates without creating mounting heights', () => {
    const draft = { walls: [], rooms: [], symbols: [
      { id: 'symbol-0001', disposition: 'unresolved', center: { x: 75, y: 50 } },
      { id: 'symbol-0002', disposition: 'rejected', center: { x: 80, y: 40 } },
      { id: 'symbol-0003', disposition: 'accepted', center: { x: 999, y: 40 } },
    ] }
    const before = structuredClone(draft)
    const scene = buildDraftRoomScene(draft, 400, 300, 0.8, { 'symbol-0001': { name: 'Troffer light', family: 'troffer', mapped: false } })
    expect(scene.symbols).toHaveLength(1)
    expect(scene.symbols[0]).toMatchObject({ position: [1.875, 0, 1.25], status: 'unresolved', presentation: { name: 'Troffer light' } })
    expect(scene.invalidSymbolCount).toBe(1)
    expect(scene.sourceScale).toBe(0.025)
    expect(draft).toEqual(before)
    draft.symbols[0].center.x = 100
    expect(buildDraftRoomScene(draft, 400, 300).symbols[0].position[0]).toBe(2.5)
  })
})

it('knows which rooms the 3D view can show, so “Look inside” never opens an empty picture', () => {
  const room = (...points) => ({ boundary: points.map(([x, y]) => ({ x, y })) }), shows = item => roomShows(item, 100, 100)
  expect(shows(room([0, 0], [50, 0], [50, 50]))).toBe(true)
  expect([room([0, 0], [50, 0]), room([0, 0], [150, 0], [50, 50]), room([0, 0], [50, 50], [50, 0], [0, 50]), room([0, 0], [NaN, 0], [50, 50])].map(shows)).toEqual([false, false, false, false])
})

it('gives 3D the furniture of the plan as it is, and only on a plan with a scale', () => {
  const furniture = [{ id: 'furniture-0001', kind: 'sofa', center: { x: 50, y: 30 }, turn_degrees: 0 }], draft = { rooms: [room], walls: [], symbols: [], wirings: [], furniture }, own = (change, sizes = { pixels_per_meter: 20 }) => buildPlanScene({ ...draft, ...change }, 100, 60, {}, sizes).placedFurniture
  expect(own()).toBe(furniture) // The same list, so another change of the plan does not draw it again.
  expect(own({ furniture: [...furniture, { ...furniture[0], id: 'furniture-0002', kind: 'spaceship' }] })).toEqual(furniture)
  expect([own({}, {}), own({}, null), own({ furniture: undefined })]).toEqual([[], [], []])
})
