import { describe, expect, it } from 'vitest'
import { editSeveral } from './severalEdits.js'

const draft = { rooms: [], walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 9, y: 0 }, disposition: 'accepted' }, { id: 'w2', start: { x: 0, y: 5 }, end: { x: 9, y: 5 }, disposition: 'added' }],
  symbols: [{ id: 's1', center: { x: 1, y: 1 }, symbol_legend_id: 1, custom_unit_price: 50, disposition: 'unresolved' }, { id: 's2', center: { x: 2, y: 2 }, symbol_legend_id: 1, disposition: 'added' }, { id: 's3', center: { x: 3, y: 3 }, symbol_legend_id: 1, disposition: 'unresolved' }],
  wirings: [{ id: 'c1', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }], disposition: 'added', installation_method: 'concealed_in_ceiling' }, { id: 'c2', points: [{ x: 0, y: 9 }, { x: 5, y: 9 }], disposition: 'added', installation_method: 'concealed_under_floor' }] }
const legends = [{ id: 1, name: 'Outlet' }, { id: 2, name: '2 gang switch' }], pick = (...ids) => ids.map(id => ({ id, kind: { s: 'symbol', w: 'wall', c: 'wiring' }[id[0]] }))
const edit = (items, values, more) => editSeveral({ draft, items, values, legends, ...more })

describe('changing several things at once', () => {
  it('changes only what was chosen and filled in', () => {
    const next = edit(pick('s1', 's2'), { legend: '2', deviceHeight: '1.4' })
    expect(next.symbols[0]).toMatchObject({ symbol_legend_id: 2, custom_unit_price: null, gang_count_confirmed: true, mounting_height_meters: 1.4, disposition: 'corrected' })
    expect(next.symbols[1].disposition).toBe('added')
    expect(next.symbols[2]).toBe(draft.symbols[2])
    expect(edit(pick('s1'), { legend: '', deviceHeight: '' })).toBe(draft)
    expect(draft.symbols[0].symbol_legend_id).toBe(1)
  })
  it('sets the height and thickness of walls, in meters only when the plan has a scale', () => {
    expect(edit(pick('w1'), { wallHeight: '2.7', thickness: '0.15' }, { pixelsPerMeter: 100 }).walls[0]).toMatchObject({ height_meters: 2.7, thickness_meters: .15, estimated_thickness_pixels: 15, disposition: 'corrected' })
    const plain = edit(pick('w1'), { thickness: '15' }).walls[0]
    expect(plain.estimated_thickness_pixels).toBe(15)
    expect(plain.thickness_meters).toBeUndefined()
  })
  it('sets where wires run, their circuit and their number, and a height or a depth for each place', () => {
    const next = edit(pick('c1', 'c2'), { circuit: 'C-4', conductors: '3', wireHeight: '2.6', depth: '0.3' })
    expect(next.wirings).toMatchObject([{ circuit_id: 'C-4', conductor_count: 3, height_above_floor_meters: 2.6 }, { circuit_id: 'C-4', conductor_count: 3, height_above_floor_meters: -.3 }])
    expect(edit(pick('c1'), { method: 'concealed_under_floor' }).wirings[0]).toMatchObject({ installation_method: 'concealed_under_floor', line_style: 'dashed' })
  })
  it('refuses what cannot be, in plain words, and changes nothing', () => {
    expect(() => edit(pick('s1'), { deviceHeight: '-1' })).toThrow('Enter a number from 0 to 100.')
    expect(() => edit(pick('s1'), { legend: '99' })).toThrow('Choose a type from the list.')
    expect(() => edit(pick('c1'), { conductors: '2.5' })).toThrow('The number of separate wires must be a whole number.')
    const low = { ...draft, wirings: [{ ...draft.wirings[1], height_above_floor_meters: -.3 }] }
    expect(() => editSeveral({ draft: low, items: pick('c2'), values: { method: 'concealed_in_ceiling' }, legends })).toThrow(/Enter a height above the floor/)
  })
})
