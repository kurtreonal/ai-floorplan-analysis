/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OpeningCard } from './OpeningCard.jsx'
afterEach(cleanup)

const wall = { id: 'wall-0001', disposition: 'accepted', start: { x: 0, y: 0 }, end: { x: 500, y: 0 } }
const door = { id: 'manual-opening-0001', disposition: 'added', kind: 'door', points: [{ x: 100, y: 0 }, { x: 190, y: 0 }] }
const window1 = { ...door, id: 'manual-opening-0002', kind: 'window', points: [{ x: 300, y: 0 }, { x: 420, y: 0 }] }
function card(opening, rest = {}) {
  const editor = { canEdit: true, draft: { walls: [wall], openings: [door, window1] }, preferences: {}, selectedEntity: opening, updateOpening: vi.fn(), removeOpening: vi.fn(), setSaveState: vi.fn(),
    state: { record: { routing_context: { pixels_per_meter: 100, opening_defaults: { door_width_meters: .9, door_height_meters: 2.2, window_width_meters: 1.2, window_sill_height_meters: 1, window_top_height_meters: 2.1 } } } }, ...rest }
  render(<OpeningCard editor={editor}/>)
  return editor
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const last = mock => JSON.parse(JSON.stringify(mock.mock.lastCall[0]))

it('changes the width around the middle and the place along the wall', () => {
  const { updateOpening, setSaveState } = card(door)
  type('Width, m', '1')
  expect(last(updateOpening).points.map(point => point.x)).toEqual([95, 195])
  type('From the wall’s start, m', '2')
  expect(last(updateOpening).points.map(point => Math.round(point.x))).toEqual([200, 290])
  type('Width, m', '4.5')
  expect(setSaveState).toHaveBeenCalledWith({ status: 'error', message: 'There is no room left on this wall.' })
})
it('says that a height nobody entered is an estimate, and forgets an entered one again', () => {
  const { updateOpening } = card({ ...door, top_height_meters: undefined })
  expect(screen.getByText(/2.2 m, is an estimate/)).toBeTruthy()
  expect(screen.queryByLabelText('Bottom, m')).toBeNull()
  type('Height, m', '2')
  expect(last(updateOpening).top_height_meters).toBe(2)
  type('Height, m', '')
  expect(last(updateOpening)).toEqual(door)
})
it('keeps the top of a window above its bottom', () => {
  const { updateOpening } = card(window1)
  type('Top, m', '0.5')
  expect(updateOpening).not.toHaveBeenCalled()
  type('Bottom, m', '0.4')
  expect(last(updateOpening).sill_height_meters).toBe(.4)
  expect(screen.queryByRole('button', { name: /other side/ })).toBeNull()
})
it('turns a door, makes it a window and removes it', () => {
  const { updateOpening, removeOpening } = card({ ...door, top_height_meters: 2, swing: 'end_left' })
  fireEvent.click(screen.getByRole('button', { name: 'Open to the other side' }))
  expect(last(updateOpening).swing).toBe('end_right')
  fireEvent.click(screen.getByRole('button', { name: 'Hinges at the other end' }))
  expect(last(updateOpening).swing).toBe('start_left')
  fireEvent.change(screen.getByLabelText('What it is'), { target: { value: 'window' } })
  expect(last(updateOpening)).toEqual({ ...door, kind: 'window' })
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  expect(removeOpening).toHaveBeenCalledWith(door.id)
})
it('tells when its wall is gone', () => {
  card(door, { draft: { walls: [{ ...wall, disposition: 'rejected' }], openings: [door] } })
  expect(screen.getByText(/not on a wall any more/)).toBeTruthy()
})
it('asks what a suggestion is before it counts', () => {
  const found = { id: 'opening-0001', disposition: 'unresolved', kind: 'door', points: door.points }
  const { acceptSuggestions, removeOpening } = card(found, { acceptSuggestions: vi.fn() })
  expect(screen.getByText('Is this a door?')).toBeTruthy()
  expect(screen.queryByLabelText('Width, m')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Door' })); fireEvent.click(screen.getByRole('button', { name: 'Window' })); fireEvent.click(screen.getByRole('button', { name: 'Neither' }))
  expect(acceptSuggestions.mock.calls).toEqual([[['opening-0001'], 'door'], [['opening-0001'], 'window']])
  expect(removeOpening).toHaveBeenCalledWith('opening-0001')
  cleanup(); card({ ...found, unsure: true }, { acceptSuggestions: vi.fn() })
  expect(screen.getByText('Door or window?')).toBeTruthy()
  cleanup(); card(found, { canEdit: false })
  expect(screen.queryByRole('button')).toBeNull()
})
