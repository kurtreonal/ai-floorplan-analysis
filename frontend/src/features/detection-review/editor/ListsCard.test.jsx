/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { ItemsList } from './ListsCard.jsx'
vi.mock('./KindPicture.jsx', () => ({ KindPicture: () => null }))
afterEach(cleanup)

const kinds = { outlet: { name: 'Duplex outlet', family: 'outlet', mapped: true, legendId: 1 }, light: { name: 'Downlight', family: 'round-light', mapped: true, legendId: 2 }, panel: { name: 'Panel board', family: 'panel', mapped: true, legendId: 3 } }
const device = (id, x, y, disposition = 'accepted') => ({ id, center: { x, y }, disposition })
const draft = { symbols: [device('o1', 10, 10), device('o2', 10, 10, 'unresolved'), device('gone', 10, 10, 'rejected'), device('l1', 500, 500), device('p1', 60, 60)],
  wirings: [{ id: 'w1', points: [{ x: 10, y: 10 }, { x: 60, y: 60 }], disposition: 'accepted', circuit_id: 'C-7', device_attachments: [{ symbol_id: 'o1', point_index: 0 }, { symbol_id: 'p1', point_index: 1 }] }, { id: 'w2', points: [{ x: 10, y: 10 }, { x: 90, y: 90 }], disposition: 'accepted', device_attachments: [{ symbol_id: 'o2', point_index: 0 }] }, { id: 'old', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], disposition: 'rejected' }],
  walls: [{ id: 'wall-1', start: { x: 0, y: 0 }, end: { x: 300, y: 0 }, disposition: 'accepted' }], rooms: [{ id: 'r1', name: 'Kitchen', disposition: 'accepted', boundary: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] }, { id: 'r2', name: null, disposition: 'accepted', boundary: [{ x: 200, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 100 }] }] }
function list(kind = 'symbol', more, props) {
  const editor = { canEdit: true, draft, state: { record: { routing_context: { pixels_per_meter: 100 } } }, presentations: { o1: kinds.outlet, o2: kinds.outlet, gone: kinds.outlet, l1: kinds.light, p1: kinds.panel }, scores: { o2: .58 }, toCheck: [draft.symbols[1]], preferences: {}, selected: null,
    setSelected: vi.fn(), locateItem: vi.fn(), addEntity: vi.fn(), editWireNetwork: vi.fn(), ...more }
  function List() { const [shown, setShown] = useState(kind), [find, setFind] = useState(''); return <ItemsList editor={editor} kind={shown} onKind={setShown} find={find} onFind={setFind} {...props}/> }
  render(<List/>)
  return editor
}
const row = id => document.querySelector(`[data-item="${id}"]`), rows = () => [...document.querySelectorAll('[data-item]')].map(item => item.dataset.item)

it('lists devices by kind and tells apart two that lie on the same spot', () => {
  const editor = list()
  expect(rows()).toEqual(['o1', 'o2', 'l1', 'p1'])
  expect(within(screen.getByRole('region', { name: 'Outlets' })).getAllByRole('button').length).toBeGreaterThan(1)
  expect(row('o1').textContent).toMatch(/Duplex outlet 1Kitchen/)
  expect(row('o2').textContent).toMatch(/Duplex outlet 2Kitchen/)
  fireEvent.click(row('o2'))
  expect(editor.locateItem.mock.calls[0][0]).toEqual({ kind: 'symbol', id: 'o2' })
})
it.each(['outlet', ' ＯＵＴＬＥＴ  kitchen ', 'KITCHEN outlets'])('finds devices by name, kind and room: “%s”', words => {
  list()
  fireEvent.change(screen.getByLabelText('Find in this list'), { target: { value: words } })
  expect(rows()).toEqual(['o1', 'o2'])
})
it('says so when nothing matches, and starts a new list without the old search', () => {
  list()
  fireEvent.change(screen.getByLabelText('Find in this list'), { target: { value: 'chandelier' } })
  expect(screen.getByText('Nothing matches “chandelier”.')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('What to list'), { target: { value: 'room' } })
  expect(screen.getByLabelText('Find in this list').value).toBe('')
  expect(rows()).toEqual(['r1', 'r2'])
  expect(row('r2').textContent).toMatch(/Room without a name/)
})
it('counts only what is still on the plan', () => {
  list()
  expect([...screen.getByLabelText('What to list').options].map(option => option.textContent)).toEqual(['Devices, 4', 'Wires, 2', 'Walls, 1', 'Doors and windows, 0', 'Rooms, 2', 'Furniture, 0'])
})
it('lists furniture by room with its plan symbol, and finds it by name or room', () => {
  const piece = (id, kind, x, y) => ({ id, kind, center: { x, y }, turn_degrees: 0, source: 'manual' })
  const editor = list('furniture', { draft: { ...draft, furniture: [piece('f1', 'sofa', 50, 50), piece('f2', 'fridge', 40, 40), piece('f3', 'plant', 500, 500)] } })
  expect(rows()).toEqual(['f2', 'f1', 'f3']) // The last one stands in no room.
  expect(row('f2').textContent).toBe('FridgeKitchen')
  expect(row('f2').querySelector('svg path')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /in the middle/ })).toBeNull()
  fireEvent.change(screen.getByLabelText('Find in this list'), { target: { value: 'kitchen sofa' } })
  expect(rows()).toEqual(['f1'])
  fireEvent.click(row('f1'))
  expect(editor.locateItem.mock.calls[0][0]).toEqual({ kind: 'furniture', id: 'f1' })
})
it('shows the first device that needs an answer', () => {
  const editor = list()
  fireEvent.click(within(screen.getByText(/to check/).parentElement.parentElement).getByRole('button', { name: 'Show' }))
  expect(editor.locateItem).toHaveBeenCalledWith({ kind: 'symbol', id: 'o2' })
})
it('says where each wire runs and what is open in the wiring', () => {
  const editor = list('wiring')
  expect(row('w1').textContent).toMatch(/Wire 1Duplex outlet 1 to Panel board 1, Kitchen/)
  expect(row('w2').textContent).toMatch(/Loose end/)
  fireEvent.click(screen.getByRole('button', { name: 'Show the device without a wire' }))
  expect(editor.locateItem).toHaveBeenLastCalledWith({ kind: 'symbol', id: 'l1' })
  fireEvent.click(screen.getByRole('button', { name: 'Show the wire with a loose end' }))
  expect(editor.locateItem).toHaveBeenLastCalledWith({ kind: 'wiring', id: 'w2' })
  fireEvent.change(screen.getByLabelText('Find in this list'), { target: { value: 'c-7' } })
  expect(rows()).toEqual(['w1'])
})
it('brings back the wires to the panel that were removed, all at once', () => {
  const lost = { ...draft.wirings[2], origin: 'generated', source_device_id: 'mark' }, plan = { ...draft, wirings: [draft.wirings[0], lost], symbols: [...draft.symbols, { ...device('mark', 1, 1, 'rejected'), class_name: 'Circuit home-run notation' }] }
  const editor = list('wiring', { draft: plan })
  expect(screen.getByText('You removed 1 wire to the panel')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Bring back' }))
  expect(editor.editWireNetwork.mock.calls[0][0](plan).wirings.map(wire => wire.disposition)).toEqual(['accepted', 'unresolved'])
})
it('gives a way to add a wire, wall or room without the mouse', () => {
  const editor = list('wall')
  fireEvent.click(screen.getByRole('button', { name: 'Add a wall in the middle' }))
  expect(editor.addEntity).toHaveBeenCalledWith('wall')
})
it('lets someone who only looks find things, but not add or change them', () => {
  list('wiring', { canEdit: false })
  expect(rows()).toEqual(['w1', 'w2'])
  expect(screen.queryByRole('button', { name: /^(Add|Remove|Bring)/ })).toBeNull()
})

it('accepts every suggested homerun route at once', () => {
  const run = { id: 'run', origin: 'generated', algorithm: 'astar', disposition: 'unresolved', assignment_state: 'unresolved', installation_method: 'concealed_under_floor', source_device_id: 'mark', target_id: 'p1', target_kind: 'device', points: [{ x: 5, y: 60 }, { x: 60, y: 60 }] }
  const plan = { ...draft, wirings: [run], symbols: [...draft.symbols, device('mark', 5, 60)] }, presentations = { o1: kinds.outlet, o2: kinds.outlet, gone: kinds.outlet, l1: kinds.light, p1: kinds.panel, mark: { name: 'Homerun', family: 'annotation', mapped: true } }
  const editor = list('wiring', { draft: plan, presentations })
  expect(row('run').textContent).toMatch(/Homerun 1.*Panel board 1/)
  fireEvent.click(screen.getByRole('button', { name: 'Accept it' }))
  expect(editor.editWireNetwork.mock.calls[0][0](plan).wirings[0]).toMatchObject({ disposition: 'accepted', device_attachments: [{ symbol_id: 'mark' }, { symbol_id: 'p1' }] })
})
it('asks about guessed panels before their routes can be accepted, and takes one answer for all', () => {
  const homerun = { name: 'Homerun', family: 'annotation', mapped: true }, board = { ...device('p1', 60, 60), panel_name: 'LP' }
  const run = (id, from) => ({ id, origin: 'generated', algorithm: 'astar', disposition: 'unresolved', assignment_state: 'unresolved', panel_guess: true, installation_method: 'concealed_under_floor', source_device_id: from, target_id: 'p1', target_kind: 'device', points: [{ x: 5, y: from === 'm1' ? 60 : 20 }, { x: 60, y: 60 }] })
  const plan = { ...draft, wirings: [run('r1', 'm1'), run('r2', 'm2')], symbols: [board, device('p2', 300, 60), device('m1', 5, 60), device('m2', 5, 20)] }, pushDraft = vi.fn()
  const editor = list('wiring', { draft: plan, pushDraft, toCheck: [], presentations: { p1: kinds.panel, p2: kinds.panel, m1: homerun, m2: homerun } })
  expect(row('r1').textContent).toMatch(/Homerun 1.*LP.*Our guess/)
  expect(screen.queryByRole('button', { name: /^Accept/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Show the first homerun with a guessed panel' }))
  expect(editor.locateItem).toHaveBeenCalledWith({ kind: 'symbol', id: 'm1' })
  fireEvent.click(screen.getByRole('button', { name: 'They are all right' }))
  expect(pushDraft.mock.calls[0][0].symbols.map(symbol => symbol.homerun_panel_id ?? null)).toEqual([null, null, 'p1', 'p1'])
})
it('offers to place the panel when the homeruns have none', () => {
  const place = vi.fn(), homerun = { name: 'Homerun', family: 'annotation', mapped: true }
  list('wiring', { draft: { ...draft, wirings: [], symbols: [device('m1', 5, 60), device('m2', 5, 20)] }, toCheck: [], presentations: { m1: homerun, m2: homerun } }, { onPlacePanel: place })
  expect(screen.getByText(/homeruns have no panel/).textContent).toBe('2 homeruns have no panel')
  fireEvent.click(screen.getByRole('button', { name: 'Place the panel' }))
  expect(place).toHaveBeenCalledOnce()
})
it('shows what the scan suggests, and takes over all but the unsure ones', () => {
  const at = x => [{ x, y: 0 }, { x: x + 90, y: 0 }]
  const openings = [{ id: 'opening-0001', disposition: 'unresolved', kind: 'door', points: at(0) }, { id: 'opening-0002', disposition: 'unresolved', kind: 'door', unsure: true, points: at(100) }, { id: 'manual-opening-0001', disposition: 'added', kind: 'window', points: at(200) }]
  const editor = list('opening', { draft: { ...draft, openings }, acceptSuggestions: vi.fn() })
  expect(row('opening-0001').textContent).toBe('Door 1Suggested')
  expect(row('opening-0002').textContent).toBe('Door or windowSuggested')
  expect(row('manual-opening-0001').textContent).toMatch(/^Window 1/)
  fireEvent.click(screen.getByRole('button', { name: 'Accept 1 suggested door or window' }))
  expect(editor.acceptSuggestions).toHaveBeenCalledWith(['opening-0001'])
  fireEvent.click(screen.getByRole('button', { name: 'Show the first suggested door or window' }))
  expect(editor.locateItem).toHaveBeenCalledWith({ kind: 'opening', id: 'opening-0001' })
})
