/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SeveralCard } from './SeveralCard.jsx'
afterEach(cleanup)

const draft = { rooms: [], walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 9, y: 0 }, disposition: 'accepted' }], symbols: ['s1', 's2', 's3'].map((id, index) => ({ id, center: { x: index, y: 0 }, symbol_legend_id: 1, disposition: 'accepted' })),
  wirings: [{ id: 'c1', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }], disposition: 'added', installation_method: 'concealed_in_ceiling', device_attachments: [{ symbol_id: 's1', point_index: 0 }] }] }
function card(items, more) {
  const editor = { canEdit: true, draft, state: { record: { routing_context: { pixels_per_meter: 100 } }, legends: [{ id: 1, class_id: 1, name: 'Outlet' }, { id: 2, class_id: 2, name: 'Switch' }] }, availableLegendIds: [1, 2], saveState: {}, batchItems: items.map(id => ({ id, kind: { s: 'symbol', w: 'wall', c: 'wiring' }[id[0]] })), pushDraft: vi.fn(), openBatchProduct: vi.fn(), setSelected: vi.fn(), ...more }
  render(<SeveralCard editor={editor}/>)
  return editor
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } }), press = name => fireEvent.click(screen.getByRole('button', { name }))

it('says what is chosen and asks only what fits it', () => {
  card(['s1', 's2', 'c1'])
  expect(screen.getByRole('heading', { name: '2 devices and 1 wire' })).toBeTruthy()
  expect(screen.getByLabelText('Runs along')).toBeTruthy()
  expect(screen.queryByLabelText('Wall height, m')).toBeNull()
})
it('changes all of them in one step, and says so', () => {
  const editor = card(['s1', 's2'])
  press('Change all of them')
  expect(screen.getByRole('status').textContent).toMatch(/Fill in what should change/)
  expect(editor.pushDraft).not.toHaveBeenCalled()
  type('Height above the floor, m', '1.2'); press('Change all of them')
  expect(editor.pushDraft).toHaveBeenCalledOnce()
  expect(editor.pushDraft.mock.calls[0][0].symbols.map(row => row.mounting_height_meters)).toEqual([1.2, 1.2, undefined])
  expect(screen.getByRole('status').textContent).toBe('Changed.')
})
it('says what is wrong and changes nothing', () => {
  const editor = card(['s1', 's2'])
  type('Height above the floor, m', '101')
  fireEvent.submit(document.querySelector('form'))
  expect(screen.getByRole('alert').textContent).toBe('Enter a number from 0 to 100.')
  expect(editor.pushDraft).not.toHaveBeenCalled()
})
it('removes devices and wires in one step and frees the wires that stay', () => {
  const editor = card(['s1', 's2'])
  fireEvent.click(screen.getByRole('button', { name: /^Remove/ }))
  const next = editor.pushDraft.mock.calls[0][0]
  expect(next.symbols.map(row => row.disposition)).toEqual(['rejected', 'rejected', 'accepted'])
  expect(next.wirings[0]).toMatchObject({ disposition: 'added', device_attachments: [] })
  expect(editor.setSelected).toHaveBeenCalledWith(null)
})
it('lets someone who only looks clear the choice and nothing else', () => {
  card(['s1', 's2'], { canEdit: false })
  expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Clear'])
})
