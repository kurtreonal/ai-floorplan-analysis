import { describe, expect, it } from 'vitest'
import { openingWall } from '../../geometry/openings.js'
import { acceptOpenings, answeredOpenings, suggestedOpenings } from './openingSuggestions.js'
import { deleteConnectedWall } from './wallDrawing.js'

const p = (x, y) => ({ x, y })
const wall = (id, start, end) => ({ id, disposition: 'unresolved', start, end })
const candidate = (id, type, start, end, swing = null) => ({ id, opening_type: type, start, end, swing, wall_ref: 'wall-0001' })
const plan = (walls, candidates) => ({ walls, openings: suggestedOpenings(candidates, []) })

describe('doors and windows the scan suggests', () => {
  it('start as suggestions, without the ones someone answered', () => {
    const found = suggestedOpenings([candidate('opening-0001', 'door', p(10, 0), p(20, 0), 'end_left'), candidate('opening-0002', 'window', p(30, 0), p(40, 0)), candidate('opening-0003', 'unknown', p(50, 0), p(60, 0))], [{ id: 'opening-0002' }])
    expect(found).toEqual([
      { id: 'opening-0001', disposition: 'unresolved', kind: 'door', points: [p(10, 0), p(20, 0)], swing: 'end_left' },
      { id: 'opening-0003', disposition: 'unresolved', kind: 'door', points: [p(50, 0), p(60, 0)], unsure: true },
    ])
    expect(answeredOpenings([...found, { id: 'manual-opening-0001', disposition: 'added' }])).toHaveLength(1)
  })

  it('carry the wall over the gap when one is accepted, up to the wall behind it', () => {
    const draft = plan([wall('wall-0001', p(0, 0), p(100, 0)), wall('wall-0002', p(145, .4), p(300, .4)), wall('wall-0003', p(100, 0), p(100, 90))], [candidate('opening-0001', 'door', p(102, 0), p(142, 0), 'start_right')])
    const { draft: next, lost } = acceptOpenings(draft, ['opening-0001']), [door] = next.openings
    expect(lost).toEqual([])
    expect(next.walls[0]).toEqual({ id: 'wall-0001', disposition: 'corrected', start: p(0, 0), end: p(145, .4) })
    expect(next.walls.slice(1)).toEqual(draft.walls.slice(1))
    expect(door).toMatchObject({ kind: 'door', disposition: 'accepted', swing: 'start_right' })
    expect(openingWall(door, next.walls)?.id).toBe('wall-0001')
    expect(draft.walls[0].end).toEqual(p(100, 0))
  })

  it('leave a wall that already runs through alone, and reach only as far as needed at a free end', () => {
    const draft = plan([wall('wall-0001', p(0, 0), p(200, 0)), wall('wall-0002', p(0, 50), p(0, 100)), wall('wall-0003', p(400, 50), p(400, 100))], [candidate('opening-0001', 'window', p(50, 0), p(90, 0)), candidate('opening-0002', 'door', p(0, 12), p(0, 48)), candidate('opening-0003', 'door', p(400, 12), p(400, 48))])
    const next = acceptOpenings(draft, ['opening-0001', 'opening-0002', 'opening-0003']).draft
    expect(next.walls[0]).toBe(draft.walls[0])
    expect(next.walls[1]).toMatchObject({ start: p(0, 0), end: p(0, 100) }) // the corner is near
    expect(next.walls[2]).toMatchObject({ start: p(400, 12), end: p(400, 100) })
  })

  it('take the answer to “Door or window?” and drop a swing that a window cannot have', () => {
    const draft = plan([wall('wall-0001', p(0, 0), p(200, 0))], [candidate('opening-0001', 'unknown', p(50, 0), p(90, 0)), candidate('opening-0002', 'door', p(120, 0), p(150, 0), 'end_left')])
    const first = acceptOpenings(draft, ['opening-0001'], 'door').draft, second = acceptOpenings(first, ['opening-0002'], 'window').draft
    expect(second.openings[0]).toEqual({ id: 'opening-0001', disposition: 'corrected', kind: 'door', points: [p(50, 0), p(90, 0)] })
    expect(second.openings[1]).toEqual({ id: 'opening-0002', disposition: 'corrected', kind: 'window', points: [p(120, 0), p(150, 0)] })
  })

  it('say when there is no wall for one, and change nothing', () => {
    const draft = plan([wall('wall-0001', p(0, 500), p(200, 500))], [candidate('opening-0001', 'door', p(50, 0), p(90, 0))])
    expect(acceptOpenings(draft, ['opening-0001'])).toEqual({ draft, lost: ['opening-0001'] })
  })

  it('do not stand in the way of deleting a wall, but accepted ones do', () => {
    const draft = plan([wall('wall-0001', p(0, 0), p(200, 0))], [candidate('opening-0001', 'door', p(50, 0), p(90, 0))])
    expect(deleteConnectedWall(draft, 'wall-0001').walls[0].disposition).toBe('rejected')
    expect(() => deleteConnectedWall(acceptOpenings(draft, ['opening-0001']).draft, 'wall-0001')).toThrow('door or window')
  })
})
