/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { keyboardRing } from './keyboardRing.js'
afterEach(cleanup)

it('frames the drawing only for someone who arrived with Tab', () => {
  render(<div {...keyboardRing} tabIndex={0} data-testid="plan"><button>Inside</button></div>)
  const plan = screen.getByTestId('plan'), arrived = vi.spyOn(plan, 'matches')
  arrived.mockReturnValue(false); fireEvent.focus(plan)
  expect(plan.hasAttribute('data-ring')).toBe(false)
  arrived.mockReturnValue(true); fireEvent.focus(plan)
  expect(plan.hasAttribute('data-ring')).toBe(true)
  fireEvent.blur(plan)
  expect(plan.hasAttribute('data-ring')).toBe(false)
  fireEvent.focus(screen.getByText('Inside'))
  expect(plan.hasAttribute('data-ring')).toBe(false)
})
