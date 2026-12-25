/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { WallLengthForm } from './WallCard.jsx'
afterEach(cleanup)

const wall = { id: 'w', start: { x: 10, y: 10 }, end: { x: 100, y: 10 } }
const form = props => { const onUpdate = vi.fn(), onError = vi.fn(); render(<WallLengthForm wall={wall} onUpdate={onUpdate} onError={onError} {...props}/>); return { onUpdate, onError } }
const set = (length, unit) => { fireEvent.change(screen.getByLabelText('Exact length'), { target: { value: length } }); if (unit) fireEvent.change(screen.getByLabelText('In'), { target: { value: unit } }); fireEvent.click(screen.getByRole('button', { name: 'Set the length' })) }

it.each([['2', 'm', 210], ['250', 'cm', 260], ['1500', 'mm', 160], ['10', 'ft', 314.8]])('gives a wall the length %s %s from its start', (length, unit, end) => {
  const { onUpdate } = form({ pixelsPerMeter: 100 })
  set(length, unit)
  expect(onUpdate.mock.calls[0][0].start).toEqual(wall.start)
  expect(onUpdate.mock.calls[0][0].end.x).toBeCloseTo(end)
})
it('counts pixels of the drawing while the plan has no scale', () => {
  const { onUpdate } = form()
  expect(screen.getByLabelText('In').disabled).toBe(true)
  expect(screen.getByText(/no scale yet/)).toBeTruthy()
  set('50')
  expect(onUpdate.mock.calls[0][0].end).toEqual({ x: 60, y: 10 })
})
