/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { FURNITURE, FURNITURE_GROUPS } from '../../furniture/catalog.js'
import { FurnitureFlyout } from './FurnitureFlyout.jsx'
afterEach(cleanup)

const tiles = () => [...document.querySelectorAll('section section button')], names = () => tiles().map(tile => tile.textContent)
function list(props) {
  const all = { value: null, task: null, onTask: vi.fn(), onChoose: vi.fn(), onClose: vi.fn(), ...props }
  render(<FurnitureFlyout {...all}/>)
  return all
}
const find = words => fireEvent.change(screen.getByLabelText('Find a piece'), { target: { value: words } })

it('shows every piece by its room, with its plan symbol and its name', () => {
  const { onChoose } = list({ value: 'sofa' })
  expect(screen.getAllByRole('region').slice(1).map(group => group.getAttribute('aria-label'))).toEqual(FURNITURE_GROUPS)
  expect(names()).toEqual(FURNITURE.map(piece => piece.name))
  expect(tiles().every(tile => tile.querySelector('svg path'))).toBe(true)
  expect(screen.getByRole('button', { name: 'Sofa' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(within(screen.getByRole('region', { name: 'Bedroom' })).getByRole('button', { name: 'Double deck bed' }))
  expect(onChoose.mock.calls[0][0]).toBe('bed_double_deck')
})

const BEDROOM = ['Single bed', 'Double bed', 'Double deck bed', 'Night table', 'Wardrobe', 'Chest of drawers', 'Dressing table']
it.each([['bed', ['Single bed', 'Double bed', 'Double deck bed', 'Night table']], ['Bedroom', BEDROOM], ['bedr', BEDROOM], ['bunk', ['Double deck bed']], ['  REF ', ['Fridge']], ['aparador', ['Wardrobe']], ['table 6', ['Dining table, 6 chairs']], ['bathroom sink', ['Wash basin']]])('finds pieces by name, room and other words for them: “%s”', (words, expected) => {
  list()
  find(words)
  expect(names().toSorted()).toEqual(expected.toSorted())
})

it('says so when nothing matches', () => {
  list()
  find('piano')
  expect(tiles()).toEqual([])
  expect(screen.getByText('Nothing matches “piano”.')).toBeTruthy()
})

it('asks for the scale first', () => {
  const { onTask, onChoose } = list({ task: { label: 'Set the scale', action: 'scale' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sofa' }))
  expect(onChoose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Set the scale' }))
  expect(onTask).toHaveBeenCalledOnce()
})
