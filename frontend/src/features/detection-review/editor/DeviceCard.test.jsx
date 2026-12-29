// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DeviceCard } from './DeviceCard.jsx'

afterEach(cleanup)
const device = (id, x, more) => ({ id, center: { x, y: 50 }, disposition: 'added', ...more })
const presentations = { m1: { name: 'Homerun', family: 'annotation', mapped: true }, m2: { name: 'Homerun', family: 'annotation', mapped: true }, p1: { name: 'Panel board', family: 'panel', mapped: true }, p2: { name: 'Panel board', family: 'panel', mapped: true } }
const plan = { symbols: [device('m1', 10), device('m2', 20), device('p1', 200), device('p2', 300)], wirings: [], walls: [], rooms: [] }
function card(draft = plan, more = {}, props = {}) {
  const editor = { canEdit: true, draft, presentations, state: { record: { candidate: { payload: { symbols: { items: [] } } } }, legends: [] }, scores: {}, toCheck: [], selectedEntity: draft.symbols[0], selected: { kind: 'symbol', id: 'm1' }, pushDraft: vi.fn(), saveReview: vi.fn(), editWireNetwork: vi.fn(), ...more }
  render(<DeviceCard editor={editor} onMove={vi.fn()} {...props}/>)
  return editor
}
const chosen = editor => editor.pushDraft.mock.calls[0][0].symbols.map(symbol => symbol.homerun_panel_id ?? null)

it('asks which panel a homerun goes to when the drawing has several, for this mark only', () => {
  const editor = card()
  expect(screen.getByRole('heading', { name: 'Which panel does this go to?' })).toBeTruthy()
  const goes = screen.getByRole('combobox', { name: 'Goes to' })
  expect([...goes.options].map(option => option.text)).toEqual(['Not chosen', 'Panel board 1', 'Panel board 2'])
  fireEvent.change(goes, { target: { value: 'p2' } })
  expect(chosen(editor)).toEqual(['p2', null, null, null])
})

it('can answer for the other homeruns without a panel at the same time', () => {
  const editor = card()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Also for the other homerun not confirmed yet' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Goes to' }), { target: { value: 'p1' } })
  expect(chosen(editor)).toEqual(['p1', 'p1', null, null])
})

it('works the way out once a panel is chosen, without saving, and never asks with one panel', () => {
  const chosen = { ...plan, symbols: [{ ...plan.symbols[0], homerun_panel_id: 'p2' }, ...plan.symbols.slice(1)] }
  card(chosen, { homeruns: { status: 'working', notes: ['m1: no permitted orthogonal route to the panel.'] } })
  expect(screen.queryByRole('heading')?.textContent).not.toBe('Which panel does this go to?')
  expect(screen.getByText('Working it out…')).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'No way to the panel was found' })).toBeNull()
  cleanup()
  const retry = vi.fn()
  card(chosen, { homeruns: { status: 'failed', notes: null, retry } })
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(retry).toHaveBeenCalledOnce()
  cleanup()
  card({ ...plan, symbols: plan.symbols.slice(0, 3) })
  expect(screen.queryByRole('combobox', { name: 'Goes to' })).toBeNull()
})

it('says when no way was found, instead of asking to save again', () => {
  const symbols = [{ ...plan.symbols[0], homerun_panel_id: 'p2' }, ...plan.symbols.slice(1)]
  card({ ...plan, symbols }, { state: { legends: [], record: { candidate: { payload: { symbols: { items: [] } } }, review: { symbols }, draft_wiring_limitations: ['m1: no permitted orthogonal route to the panel.'] } } })
  expect(screen.getByRole('heading', { name: 'No way to the panel was found' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull()
})

it.each([[1, 'It crosses a wall, above the ceiling'], [3, 'It crosses 3 walls, above the ceiling'], [0, 'suggested it. Compare it']])('says when the suggested way crosses walls (%i)', (walls, words) => {
  const wire = { id: 'manual-route-0001', origin: 'generated', algorithm: 'astar', disposition: 'unresolved', assignment_state: 'unresolved', installation_method: 'concealed_in_ceiling', source_device_id: 'm1', target_id: 'p1', target_kind: 'device', points: [{ x: 10, y: 50 }, { x: 200, y: 50 }] }
  const notes = walls ? [`m1: this homerun crosses ${walls} wall(s), above the ceiling or under the floor.`] : ['m2: this homerun crosses 2 wall(s), above the ceiling or under the floor.']
  card({ ...plan, symbols: plan.symbols.slice(0, 3), wirings: [wire] }, { state: { legends: [], record: { candidate: { payload: { symbols: { items: [] } } }, draft_wiring_limitations: notes } } })
  expect(screen.getByRole('heading', { name: 'Is this way to the panel right?' }).parentElement.textContent).toContain(words)
})

it('says when this plan has no panel to go to', () => {
  const place = vi.fn()
  card({ ...plan, symbols: plan.symbols.slice(0, 2) }, { state: { legends: [], record: { candidate: { payload: { symbols: { items: [] } } }, draft_wiring_limitations: ['m1: select a plan containing one compatible power panel before proposing its homerun.'] } } }, { onPlacePanel: place })
  expect(screen.getByRole('heading', { name: 'No panel on this plan' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Place the panel' }))
  expect(place).toHaveBeenCalledOnce()
})

const guess = { id: 'manual-route-0001', origin: 'generated', algorithm: 'astar', disposition: 'unresolved', assignment_state: 'unresolved', panel_guess: true, installation_method: 'concealed_in_ceiling', source_device_id: 'm1', target_id: 'p1', target_kind: 'device', points: [{ x: 10, y: 50 }, { x: 200, y: 50 }] }
it('marks a guessed panel and asks about it before the route can be accepted', () => {
  const editor = card({ ...plan, wirings: [guess] })
  expect(screen.getByRole('heading', { name: 'Does this go to Panel board 1?' })).toBeTruthy()
  expect(screen.getByRole('combobox', { name: 'Goes to' }).selectedOptions[0].text).toBe('Panel board 1, our guess')
  expect(screen.queryByRole('button', { name: 'Accept this route' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Yes, it does' }))
  expect(chosen(editor)).toEqual(['p1', null, null, null])
})
it('takes another panel for all homeruns without a sure panel at once', () => {
  const editor = card({ ...plan, wirings: [guess, { ...guess, id: 'manual-route-0002', source_device_id: 'm2' }] })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Also for the other homerun not confirmed yet' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Goes to' }), { target: { value: 'p2' } })
  expect(chosen(editor)).toEqual(['p2', 'p2', null, null])
})
it.each([['there was no time left to route this homerun.', 'This way was not worked out in time'], ['choose the intended homerun terminal before routing.', 'Which wire leaves this homerun?'], ['written panel identity is not resolved; no panel was guessed.', 'The panel on this mark was not found'], ['', 'No wire to the panel yet']])('says why a homerun has no route: %s', (said, title) => {
  const again = vi.fn()
  card({ ...plan, symbols: plan.symbols.slice(0, 3) }, { homeruns: { status: 'ready', notes: said ? [`m1: ${said}`] : [], again } })
  expect(screen.getByRole('heading', { name: title })).toBeTruthy()
  if (!said.includes('no time')) return
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(again).toHaveBeenCalledOnce()
})
it('gives a panel a name, and takes an empty one away', () => {
  const updateSymbol = vi.fn(), board = { ...plan.symbols[2], panel_name: 'L' }
  card(plan, { selectedEntity: board, selected: { kind: 'symbol', id: 'p1' }, updateSymbol })
  const name = screen.getByRole('textbox', { name: 'Name' })
  fireEvent.change(name, { target: { value: 'LP' } }); fireEvent.change(name, { target: { value: ' ' } })
  expect(updateSymbol.mock.calls.map(([symbol]) => symbol.panel_name)).toEqual(['LP', null])
})

it('says that the usual panel height is an estimate until a height is typed', () => {
  const show = more => { cleanup(); const panel = { ...plan.symbols[2], ...more }; card(plan, { selectedEntity: panel, state: { legends: [], record: { candidate: { payload: { symbols: { items: [] } } }, routing_context: { mounting_defaults: { panel: 1.8 } } } } }) }
  show(); expect(screen.getByLabelText(/^Height, m/).placeholder).toBe('1.8'); expect(screen.getByText('Estimated. Type the real height.')).toBeTruthy()
  show({ mounting_height_meters: 1.8, mounting_reference: 'device_center', mounting_height_source: 'ved_default' }); expect(screen.getByText('Estimated. Type the real height.')).toBeTruthy()
  show({ mounting_height_meters: 1.5, mounting_height_source: 'designer' }); expect(screen.queryByText('Estimated. Type the real height.')).toBeNull()
})

it('lets a route be accepted when the drawing does not say where it runs', () => {
  const wire = { id: 'manual-route-0001', origin: 'generated', algorithm: 'astar', disposition: 'unresolved', assignment_state: 'unresolved', installation_method: 'unknown', source_device_id: 'm1', target_id: 'p1', target_kind: 'device', points: [{ x: 10, y: 50 }, { x: 200, y: 50 }] }
  const editor = card({ ...plan, symbols: plan.symbols.slice(0, 3), wirings: [wire] }, { editWireNetwork: vi.fn() })
  expect(screen.getByText(/counts in the ceiling, as an estimate/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Accept this route' }))
  expect(editor.editWireNetwork.mock.lastCall[0](editor.draft).wirings[0]).toMatchObject({ disposition: 'accepted', installation_method: 'concealed_in_ceiling', place_assumed: true })
})

it.each([
  [{ shared: true, path_ids: ['r1', 'r2', 'r3'] }, {}, 'Shared with 2 homeruns', 'Give it its own', true],
  [{ shared: true, estimated: true, path_ids: ['r1', 'r2'] }, {}, 'Shared with another homerun', 'Give it its own', true],
  [null, { conduit_separate: true }, 'Its own, as you chose', 'Let it share', false],
  [{ shared: false, reason: 'too_many', path_ids: ['r1'] }, {}, 'Its own. The wires do not fit in one conduit', null],
  [{ shared: false, reason: 'no_wire', path_ids: ['r1'] }, {}, 'Its own, until the wire is chosen', null],
  [{ shared: false, reason: 'no_number', path_ids: ['r1'] }, {}, 'Its own. VED has not set how many wires fit in one conduit', null],
])('says which conduit an accepted homerun runs in (%#)', (entry, more, words, answer, apart) => {
  const wire = { id: 'r1', origin: 'generated', algorithm: 'astar', disposition: 'accepted', installation_method: 'concealed_in_ceiling', source_device_id: 'm1', target_id: 'p1', target_kind: 'device', points: [{ x: 10, y: 50 }, { x: 200, y: 50 }], ...more }
  const draft = { ...plan, symbols: plan.symbols.slice(0, 3), wirings: [wire] }, editor = card(draft, { studioBOM: { planning: { homerun_conduits: entry ? [entry] : [] } } })
  expect(screen.getByText('Conduit').nextElementSibling.textContent).toBe(words)
  expect(Boolean(screen.queryByText('Estimated. An electrician must check how many wires may go in one conduit.'))).toBe(Boolean(entry?.estimated))
  if (!answer) return expect(screen.queryByRole('button', { name: /share|its own/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: answer }))
  expect(editor.editWireNetwork.mock.lastCall[0](draft).wirings[0].conduit_separate).toBe(apart)
})

const beyond = { floor_plan_id: 9, floor_plan_page_id: 19, panel_id: 'x', center: { x: 200, y: 50 }, other_center: { x: 1, y: 1 } }
const state = more => ({ record: { floor_plan_id: 3, candidate: { payload: { symbols: { items: [] }, source_plane: { width_pixels: 400, height_pixels: 300 } } } }, legends: [], ...more })
const alone = { ...plan, symbols: plan.symbols.slice(0, 1) }

it('offers a panel on another floor only when the project has a plan there', () => {
  card(alone, { state: state({ plansElsewhere: false }) })
  expect(screen.getByRole('heading', { name: 'No panel on this plan' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'It is on another floor' })).toBeNull()
  cleanup()
  card(alone, { state: state({ plansElsewhere: true }) })
  expect(screen.getByRole('button', { name: 'It is on another floor' })).toBeTruthy()
  expect([...screen.getByRole('combobox', { name: 'Goes to' }).options].map(option => option.text)).toEqual(['Not chosen', 'A panel on another floor…'])
  cleanup()
  // One panel here: the software goes to it, and the designer can say that it is another one.
  card({ ...plan, symbols: plan.symbols.slice(0, 3), wirings: [{ ...guess, panel_guess: false, target_id: 'p1' }] }, { state: state({ plansElsewhere: true }) })
  expect([...screen.getByRole('combobox', { name: 'Goes to' }).options].map(option => option.text)).toEqual(['Panel board 1', 'A panel on another floor…'])
})

it('names the panel on the other floor, asks what is missing, and can go back to a panel here', () => {
  const wire = { ...guess, panel_guess: false, target_kind: 'other_floor', target_id: 'm1', points: [{ x: 10, y: 50 }, { x: 200, y: 50 }] }
  const draft = { ...plan, symbols: [{ ...plan.symbols[0], homerun_other_floor: beyond }, ...plan.symbols.slice(1)], wirings: [wire] }
  const editor = card(draft, { state: state({ plansElsewhere: true }), studioBOM: { planning: { other_floors: [{ mark_id: 'm1', state: 'height', floor_name: 'Basement', panel_name: 'LP' }] } } })
  const goes = screen.getByRole('combobox', { name: 'Goes to' })
  expect(goes.selectedOptions[0].text).toBe('LP on Basement')
  expect(screen.getByRole('heading', { name: 'What is the height between this floor and Basement?' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Is this way to LP on Basement right?' })).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'Which panel does this go to?' })).toBeNull()
  fireEvent.change(goes, { target: { value: 'p2' } })
  expect(editor.pushDraft.mock.calls[0][0].symbols[0]).toMatchObject({ homerun_panel_id: 'p2', homerun_other_floor: null })
})
