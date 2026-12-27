import { describe, expect, it } from 'vitest'
import { doorIntoRoom, doorSwing, openingHeights, openingStart, openingWall, openingWidth, placeOpening, pullOpening, turnDoor } from './openings.js'

const wall = { id: 'wall-1', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } }, side = { id: 'wall-2', start: { x: 100, y: 0 }, end: { x: 100, y: 80 } }
const door = { id: 'manual-opening-0001', disposition: 'added', kind: 'door', points: [{ x: 10, y: 0 }, { x: 30, y: 0 }] }
const xs = place => place.points.map(point => point.x)

describe('a door or window on a wall', () => {
  it('goes to the nearest wall in reach and stays inside it', () => {
    expect(placeOpening({ x: 50, y: 6 }, 20, { walls: [wall, side], reach: 10 })).toEqual({ wallId: 'wall-1', points: [{ x: 40, y: 0 }, { x: 60, y: 0 }] })
    expect(xs(placeOpening({ x: 3, y: 1 }, 20, { walls: [wall], reach: 10 }))).toEqual([0, 20])
    expect(placeOpening({ x: 97, y: 40 }, 20, { walls: [wall, side], reach: 10 }).wallId).toBe('wall-2')
    expect(placeOpening({ x: 50, y: 40 }, 20, { walls: [wall], reach: 10 })).toBeNull()
    expect(placeOpening({ x: 50, y: 0 }, 20, { walls: [{ ...wall, disposition: 'rejected' }], reach: 10 })).toBeNull()
  })
  it('never lies on another one and says when there is no room', () => {
    expect(xs(placeOpening({ x: 25, y: 0 }, 20, { walls: [wall], openings: [door] }))).toEqual([30, 50])
    expect(xs(placeOpening({ x: 25, y: 0 }, 20, { walls: [wall], openings: [door], exceptId: door.id }))).toEqual([15, 35])
    expect(placeOpening({ x: 25, y: 0 }, 80, { walls: [wall], openings: [door] }).problem).toMatch('no room')
    expect(placeOpening({ x: 25, y: 0 }, 120, { walls: [wall] }).problem).toMatch('too short')
  })
  it('gets wider or narrower from one end, up to the next one', () => {
    const other = { ...door, id: 'b', points: [{ x: 60, y: 0 }, { x: 80, y: 0 }] }, options = { walls: [wall], openings: [door, other], least: 5 }
    expect(xs(pullOpening(door, 1, { x: 45, y: 9 }, options))).toEqual([10, 45])
    expect(xs(pullOpening(door, 1, { x: 95, y: 0 }, options))).toEqual([10, 60])
    expect(xs(pullOpening(door, 1, { x: 0, y: 0 }, options))).toEqual([10, 15])
    expect(xs(pullOpening(door, 0, { x: -20, y: 0 }, options))).toEqual([0, 30])
  })
  it('knows its wall, its width and its place', () => {
    expect(openingWall(door, [side, wall])).toBe(wall)
    expect(openingWall({ ...door, points: [{ x: 10, y: 5 }, { x: 30, y: 5 }] }, [wall])).toBeUndefined()
    expect([openingWidth(door), openingStart(door, wall)]).toEqual([20, 10])
  })
  it('uses the usual heights until someone measures', () => {
    expect(openingHeights(door)).toEqual({ sill: 0, top: 2.1 })
    expect(openingHeights({ kind: 'window', top_height_meters: 1.8 }, { window_sill_height_meters: 1, window_top_height_meters: 2.4 })).toEqual({ sill: 1, top: 1.8 })
  })
  it('opens to the chosen side from the chosen end', () => {
    const leaf = item => { const { hinge, leaf: end } = doorSwing(item); return [hinge.x, Math.round(end.x), Math.round(end.y)] }
    expect(leaf(door)).toEqual([10, 10, -20])
    expect(leaf(turnDoor(door, 'side'))).toEqual([10, 10, 20])
    expect(leaf(turnDoor(door, 'hinges'))).toEqual([30, 30, -20])
    expect(turnDoor(turnDoor(door, 'hinges'), 'side').swing).toBe('end_right')
  })
  it('opens a new door into the room, when only one side has one', () => {
    const room = { disposition: 'accepted', boundary: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }] }, above = { ...room, boundary: room.boundary.map(({ x, y }) => ({ x, y: -y })) }
    expect(doorIntoRoom(door, [room]).swing).toBe('start_right')
    for (const rooms of [[], [above], [room, above], [{ ...room, disposition: 'rejected' }]]) expect(doorIntoRoom(door, rooms)).toBe(door)
    expect(doorIntoRoom({ ...door, kind: 'window' }, [room]).swing).toBeUndefined()
  })
})
