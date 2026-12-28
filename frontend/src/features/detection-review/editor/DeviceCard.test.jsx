// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DeviceCard } from './DeviceCard.jsx'

afterEach(cleanup)
const device = (id, x, more) => ({ id, center: { x, y: 50 }, disposition: 'added', ...more })
const presentations = { m1: { name: 'Homerun', family: 'annotation', mapped: true }, m2: { name: 'Homerun', family: 'annotation', mapped: true }, p1: { name: 'Panel board', family: 'panel', mapped: true }, p2: { name: 'Panel board', family: 'panel', mapped: true } }
const plan = { symbols: [device('m1', 10), device('m2', 20), device('p1', 200), device('p2', 300)], wirings: [], walls: [], rooms: [] }
function card(draft = plan, more = {}) {
  const editor = { canEdit: true, draft, presentations, state: { record: { candidate: { payload: { symbols: { items: [] } } } }, legends: [] }, scores: {}, toCheck: [], selectedEntity: draft.symbols[0], selected: { kind: 'symbol', id: 'm1' }, pushDraft: vi.fn(), saveReview: vi.fn(), editWireNetwork: vi.fn(), ...more }
  render(<DeviceCard editor={editor} onMove={vi.fn()}/>)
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
  fireEvent.click(screen.getByRole('checkbox', { name: 'Also for the other homerun without a panel' }))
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
  card({ ...plan, symbols: plan.symbols.slice(0, 2) }, { state: { legends: [], record: { candidate: { payload: { symbols: { items: [] } } }, draft_wiring_limitations: ['m1: select a plan containing one compatible power panel before proposing its homerun.'] } } })
  expect(screen.getByRole('heading', { name: 'No panel on this plan' })).toBeTruthy()
})
