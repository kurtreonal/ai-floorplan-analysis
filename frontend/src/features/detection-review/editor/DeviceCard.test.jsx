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

it('offers to save once a panel is chosen, and never asks with one panel', () => {
  const editor = card({ ...plan, symbols: [{ ...plan.symbols[0], homerun_panel_id: 'p2' }, ...plan.symbols.slice(1)] })
  expect(screen.queryByRole('heading', { name: 'Which panel does this go to?' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(editor.saveReview).toHaveBeenCalledOnce()
  cleanup()
  card({ ...plan, symbols: plan.symbols.slice(0, 3) })
  expect(screen.queryByRole('combobox', { name: 'Goes to' })).toBeNull()
})

it('says when walls close the way off, instead of asking to save again', () => {
  const symbols = [{ ...plan.symbols[0], homerun_panel_id: 'p2' }, ...plan.symbols.slice(1)]
  card({ ...plan, symbols }, { state: { legends: [], record: { candidate: { payload: { symbols: { items: [] } } }, review: { symbols }, draft_wiring_limitations: ['m1: no permitted wall-safe orthogonal route to the panel.'] } } })
  expect(screen.getByRole('heading', { name: 'No way to the panel was found' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull()
})
