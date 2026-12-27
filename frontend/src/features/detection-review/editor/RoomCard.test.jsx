// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { reviewGeometryPayload } from '../devicePresentation.js'
import { buildDraftRoomScene } from '../draftRoomScene.js'
import { RoomCard } from './RoomCard.jsx'

afterEach(cleanup)
const boundary = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }]
const kitchen = { id: 'room-0001', disposition: 'accepted', name: 'Kitchen', boundary }, hall = { ...kitchen, id: 'room-0002', name: 'Hall' }, gone = { ...kitchen, id: 'room-0003', disposition: 'rejected' }
function open(room = kitchen, more = {}) {
  const editor = { canEdit: true, state: { record: { routing_context: { pixels_per_meter: 10 } } }, preferences: { units: 'metric' }, draft: { rooms: [room, hall, gone], symbols: [] }, selectedEntity: room, updateSelected: vi.fn(), pushDraft: vi.fn(), ...more }
  render(<RoomCard editor={editor} onLookInside={vi.fn()}/>)
  return editor
}
const pick = name => screen.getByRole('radio', { name })

it('offers the looks of a floor and says that they cost nothing', () => {
  const editor = open()
  expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['', 'light_wood', 'dark_wood', 'light_tile', 'dark_tile', 'concrete', 'carpet'])
  expect(pick(/^Automatic/).checked).toBe(true)
  expect(screen.getByText('Tiles, by the room’s name')).toBeTruthy()
  expect(screen.getByText('Only how it looks in 3D. It is not in the materials, the cost or the report.')).toBeTruthy()
  fireEvent.click(pick('Dark wood'))
  expect(editor.updateSelected).toHaveBeenCalledExactlyOnceWith({ ...kitchen, floor_finish: 'dark_wood' })
})
it('goes back to the automatic floor without a trace', () => {
  const editor = open({ ...kitchen, floor_finish: 'carpet' })
  expect(pick('Carpet').checked).toBe(true)
  fireEvent.click(pick(/^Automatic/))
  expect(editor.updateSelected.mock.calls[0][0]).toStrictEqual(kitchen)
})
it('gives every room the same floor in one step, and leaves removed rooms alone', () => {
  const room = { ...kitchen, floor_finish: 'concrete' }, editor = open(room)
  fireEvent.click(screen.getByRole('button', { name: 'Use for all rooms' }))
  expect(editor.pushDraft).toHaveBeenCalledOnce()
  expect(editor.pushDraft.mock.calls[0][0].rooms).toStrictEqual([room, { ...hall, floor_finish: 'concrete' }, gone])
  cleanup(); open()
  expect(screen.queryByRole('button', { name: 'Use for all rooms' })).toBeNull() // all are automatic
})
it('cannot be changed by someone who only looks', () => {
  open(kitchen, { canEdit: false })
  expect(screen.getAllByRole('radio').every(radio => radio.matches(':disabled'))).toBe(true)
})
it('is saved only when it was chosen, and shows in 3D also while the names are hidden', () => {
  const draft = { walls: [], symbols: [], rooms: [{ ...kitchen, floor_finish: 'carpet' }, hall] }
  expect(reviewGeometryPayload(draft).rooms).toStrictEqual([{ ...kitchen, floor_finish: 'carpet' }, hall])
  expect(buildDraftRoomScene({ ...draft, rooms: [...draft.rooms, { ...kitchen, id: 'room-0004' }] }, 100, 80).rooms.map(room => room.floor)).toEqual(['carpet', 'wood', 'tile'])
})
