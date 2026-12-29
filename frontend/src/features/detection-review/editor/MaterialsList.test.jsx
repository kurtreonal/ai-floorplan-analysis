/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MaterialsList } from './MaterialsList.jsx'
afterEach(cleanup)

const part = more => ({ material_name: 'Outlet set', quantity: 2, unit: 'piece', unit_price: 100, currency: 'PHP', line_total: 200, ...more })
const planning = { cost_summary: { currencies: { PHP: { total: 1250 } } }, display_groups: [
  { key: 'd', kind: 'device', name: 'Duplex outlet', members: [{ id: 's1' }, { id: 's2' }], components: [part()] },
  { key: 'w', kind: 'path', name: 'Wiring paths — Ceiling', members: [{ id: 'c1' }], components: [part({ material_kind: 'wire', material_name: 'THHN', quantity: 30, unit: 'meter', unit_price: 35, line_total: 1050 }), part({ material_kind: 'conduit', material_name: 'PVC pipe', quantity: 10, unit: 'meter', unit_price: null, line_total: null, measured_meters: 10 })] }] }
function list(studioBOM = { planning }, more) {
  const editor = { studioBOM, canEdit: true, setSelected: vi.fn(), setLayers: vi.fn(), openProduct: vi.fn(), openMaterialDefaults: vi.fn(), openScale: vi.fn(), ...more }, actions = { onPrices: vi.fn(), onDownload: vi.fn(), onUpload: vi.fn(), onLayoutTypes: vi.fn() }
  render(<MaterialsList editor={editor} {...actions}/>)
  return { ...editor, ...actions }
}

it('waits for the server and says what is missing', () => {
  list(null)
  expect(screen.getByText('Working out the material list…')).toBeTruthy()
  cleanup(); list({})
  expect(screen.getByRole('status').textContent).toMatch(/Set the scale of the plan first/)
  cleanup(); list({ planning: { display_groups: [] } })
  expect(screen.getByText(/Nothing to count yet/)).toBeTruthy()
})
it('shows the amounts the server worked out, and the total', () => {
  list()
  expect(screen.getByText('Total materials').nextElementSibling.textContent).toMatch(/1,250\.00/)
  expect(screen.getByText(/The wiring route is 10 m long/)).toBeTruthy()
  expect(screen.getByText(/^30 mtrs, in the ceiling × /)).toBeTruthy()
  expect(screen.getByText(/estimates for planning/)).toBeTruthy()
})
it('shows a line on the plan, and leads to the price that is missing', () => {
  const editor = list()
  fireEvent.click(screen.getAllByTitle('Show on the plan')[0])
  expect(editor.setSelected).toHaveBeenCalledWith({ kind: 'symbol', id: 's2', items: [{ kind: 'symbol', id: 's1' }, { kind: 'symbol', id: 's2' }] })
  fireEvent.click(screen.getByRole('button', { name: 'Choose its price' }))
  expect(editor.openProduct).toHaveBeenCalledWith({ kind: 'wiring', id: 'c1' })
})
it('never calls a list with open lines the total', () => {
  const editor = list({ planning: { ...planning, cost_summary: { ...planning.cost_summary, incomplete: true }, excluded_device_groups: 2, display_groups: [{ key: 'w', kind: 'wiring', name: 'Wiring', members: [{ id: 'c1' }], components: [part({ material_kind: 'wire', unit: 'source pixel' })] }] } })
  expect(screen.getByText('Total so far')).toBeTruthy()
  expect(screen.queryByText('Total materials')).toBeNull()
  expect(screen.getByText('No length without a scale')).toBeTruthy()
  expect(screen.getByText(/2 types of device are/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Set the scale' }))
  expect(editor.openScale).toHaveBeenCalledWith('scale')
})
const mark = (id, y) => ({ id, class_name: 'Homerun direct to panelboard', disposition: 'accepted', center: { x: 0, y } }), board = { id: 'p1', class_name: 'Panelboard', disposition: 'accepted', center: { x: 500, y: 0 } }
const way = (id, from, more) => ({ id, origin: 'generated', algorithm: 'astar', disposition: 'unresolved', assignment_state: 'unresolved', installation_method: 'concealed_under_floor', source_device_id: from, target_id: 'p1', target_kind: 'device', points: [{ x: 0, y: 0 }, { x: 500, y: 0 }], ...more })
const plan = (symbols, wirings) => ({ draft: { symbols, wirings, walls: [], rooms: [] }, presentations: {}, state: { record: { routing_context: { pixels_per_meter: 100 } } }, locateItem: vi.fn(), editWireNetwork: vi.fn() })
it('says how much wire to the panel is not in the total, and counts it on request', () => {
  const editor = list(undefined, plan([mark('h1', 0), mark('h2', 50), board], [way('r1', 'h1'), way('r2', 'h2', { points: [{ x: 0, y: 50 }, { x: 500, y: 50 }, { x: 500, y: 0 }] })]))
  expect(screen.getByText(/2 wires to the panel, about 10.5 m on the plan, not counted yet/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Count 2 wires to the panel' }))
  const next = editor.editWireNetwork.mock.lastCall[0](editor.draft)
  expect(next.wirings.map(wire => [wire.disposition, wire.assignment_state])).toEqual([['accepted', null], ['accepted', null]])
  cleanup(); list(undefined, { ...plan([mark('h1', 0), board], next.wirings.slice(0, 1)) })
  expect(screen.queryByText(/not counted yet/)).toBeNull()
})
it('keeps the amount of homeruns nobody accepted beside the total', () => {
  const waiting_homeruns = { path_ids: ['r1'], totals: { PHP: '771.00' }, incomplete: false }
  list({ planning: { ...planning, waiting_homeruns } }, plan([mark('h1', 0), board], [way('r1', 'h1')]))
  expect(screen.getByText('Total materials').nextElementSibling.textContent).toMatch(/1,250\.00/)
  expect(screen.getByText('Homeruns not accepted yet').nextElementSibling.textContent).toMatch(/771\.00/)
  expect(screen.getByText('Not in the total')).toBeTruthy()
  cleanup()
  const unpriced = list({ planning: { display_groups: [], waiting_homeruns: { ...waiting_homeruns, totals: {}, incomplete: true } } }, plan([mark('h1', 0), board], [way('r1', 'h1')]))
  fireEvent.click(screen.getByRole('button', { name: 'Choose the wire' }))
  expect(unpriced.openMaterialDefaults).toHaveBeenCalled()
  cleanup()
  const editor = list({ planning: { display_groups: [], waiting_homeruns: { ...waiting_homeruns, totals: {}, incomplete: true } } }, { ...plan([mark('h1', 0), board], [way('r1', 'h1')]), state: { record: { routing_context: {} } } })
  fireEvent.click(screen.getByRole('button', { name: 'Set the scale' }))
  expect(editor.openScale).toHaveBeenCalledWith('scale')
})
it('lists the fittings, and says when VED has no price for one', () => {
  const fitting = (name, more) => ({ key: name, kind: 'fitting', name, members: [{ id: 'r1' }], components: [part({ kind: 'fitting', material_kind: 'fitting', material_name: name, quantity: 3, unit_price: 5, line_total: 15, ...more })] })
  list({ planning: { ...planning, homerun_bends: 1, display_groups: [fitting('EMT elbow 3/4"'), fitting('Junction box', { material_name: null, unit_price: null, line_total: null })] } })
  expect(screen.getByText('EMT elbow 3/4"')).toBeTruthy()
  expect(screen.getByText('Junction box')).toBeTruthy()
  expect(screen.getAllByText('No product or price in VED’s list yet')).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'Choose its price' })).toBeNull()
  expect(screen.getByText(/1 turn of a homerun is not 90 degrees/)).toBeTruthy()
})
it.each([[[], 'Add the panel to the plan.'], [[board, { ...board, id: 'p2' }], 'Choose the panel.']])('names the homeruns that have no wire at all', (panels, what) => {
  list(undefined, plan([mark('h1', 0), mark('h2', 50), ...panels], []))
  expect(screen.getByText(new RegExp(`2 homeruns have no wire yet. ${what}`))).toBeTruthy()
})
it('says that the wire is being worked out once the panel is chosen, and to draw the wire when the way is blocked', () => {
  const chosen = plan([{ ...mark('h1', 0), homerun_panel_id: 'p1' }, board, { ...board, id: 'p2' }], [])
  list(undefined, { ...chosen, homeruns: { status: 'working' } }); expect(screen.getByText(/1 homerun has no wire yet. Working out the wire/)).toBeTruthy()
  cleanup(); list(undefined, chosen); expect(screen.getByText(/1 homerun has no wire yet. Draw the wire to the panel/)).toBeTruthy()
})
it('does not count a wire to a guessed panel, and shows the homerun to answer for', () => {
  const editor = list(undefined, plan([mark('h1', 0), mark('h2', 0), board, { ...board, id: 'p2' }], [way('r1', 'h1'), way('r2', 'h2', { panel_guess: true })]))
  expect(screen.getByText(/not counted yet. Confirm the panel for 1 of them first/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show a wire to the panel' })); expect(editor.locateItem).toHaveBeenCalledWith({ kind: 'symbol', id: 'h2' })
  fireEvent.click(screen.getByRole('button', { name: 'Count 1 wire to the panel' })); expect(editor.editWireNetwork.mock.lastCall[0](editor.draft).wirings.map(wire => wire.disposition)).toEqual(['accepted', 'unresolved'])
})
it('counts a wire in the ceiling, as an estimate, when the drawing does not say where it runs', () => {
  const editor = list(undefined, plan([mark('h1', 0), mark('h2', 0), board], [way('r1', 'h1'), way('r2', 'h2', { installation_method: 'unknown' })]))
  fireEvent.click(screen.getByRole('button', { name: 'Count 2 wires to the panel' }))
  expect(editor.editWireNetwork.mock.lastCall[0](editor.draft).wirings.map(wire => [wire.disposition, wire.installation_method, wire.place_assumed])).toEqual([['accepted', 'concealed_under_floor', undefined], ['accepted', 'concealed_in_ceiling', true]])
})
it.each([[{ place_assumed: true }, ', estimated'], [{ panel_height_assumed: true }, ', estimated'], [{}, '']])('says that a length is estimated when its place or its panel height was assumed (%o)', (more, words) => {
  list({ planning: { ...planning, display_groups: [{ key: 'w', kind: 'path', name: 'Wiring paths — Ceiling', members: [{ id: 'c1' }], components: [part({ material_kind: 'wire', unit: 'meter', quantity: 12, ...more })] }] } })
  expect(screen.getByText(content => content.includes(`in the ceiling${words} ×`))).toBeTruthy()
})

it('names a shared conduit, and says why others keep their own', () => {
  const shared = { key: 's', kind: 'path', name: 'Shared conduit — Ceiling', members: [{ id: 'c1' }, { id: 'c2' }], components: [part({ material_kind: 'conduit', material_name: 'PVC pipe', shared_conduit: true, quantity: 2, unit: 'length', measured_meters: 3.5 })] }
  list({ planning: { ...planning, display_groups: [...planning.display_groups, shared], homerun_conduits: [{ shared: true, path_ids: ['c1', 'c2'] }, { shared: false, reason: 'too_many', path_ids: ['c3'] }] } })
  expect(screen.getByRole('button', { name: 'Shared conduit' }).parentElement.textContent).toMatch(/in the ceiling/)
  expect(screen.getByText(/An electrician must confirm/)).toBeTruthy()
  expect(screen.getByText(/The conduits are 13\.5 m long/)).toBeTruthy() // The wires run further than the conduits they share.
  expect(screen.getByText('1 homerun runs beside another but keeps its own conduit, because the wires do not fit in one.')).toBeTruthy()
  expect(screen.queryByText(/has not set how many/)).toBeNull()
})
it('warns that the wire count is an estimate, until an electrician has checked it', () => {
  const said = /Estimated wire count\.\s*An electrician must check how many wires may go in one conduit\./, entry = { shared: true, path_ids: ['c1', 'c2'] }
  const note = () => screen.queryAllByText((_, node) => node.tagName === 'P' && said.test(node.textContent)).length
  list({ planning: { ...planning, homerun_conduits: [{ ...entry, estimated: true }] } })
  expect(note()).toBe(1)
  cleanup()
  list({ planning: { ...planning, homerun_conduits: [{ ...entry, estimated: false }] } })
  expect(note()).toBe(0)
})
it('leads to the homerun when something about the floor of its panel is missing, not to the scale of this plan', () => {
  const other_floors = [{ mark_id: 'h0', state: 'ok' }, { mark_id: 'h1', state: 'height' }], locateItem = vi.fn(), scaled = { state: { record: { routing_context: { pixels_per_meter: 20 } } }, locateItem }
  const row = { key: 'w', kind: 'wiring', name: 'Wiring', members: [{ id: 'c1' }], components: [part({ material_kind: 'wire', unit: 'source pixel' })] }
  list({ planning: { display_groups: [row], other_floors } }, scaled)
  expect(screen.getByText('No length yet. The panel is on another floor')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Set the scale' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'See what is missing' }))
  expect(locateItem).toHaveBeenCalledWith({ kind: 'symbol', id: 'h1' })
  cleanup()
  list({ planning: { display_groups: [], other_floors, waiting_homeruns: { path_ids: ['r1'], totals: {}, incomplete: true } } }, scaled)
  expect(screen.getByRole('button', { name: 'See what is missing' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Choose the wire' })).toBeNull()
})
