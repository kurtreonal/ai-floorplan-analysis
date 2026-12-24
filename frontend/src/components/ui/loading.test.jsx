// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Loading, PageLoading } from './loading.jsx'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })
const pass = ms => act(() => { vi.advanceTimersByTime(ms) })

it('says what is loading, and only after a while that it is slow', () => {
  render(<Loading label="Loading prices…"/>)
  expect(screen.getByRole('status').textContent).toBe('Loading prices…')
  pass(3900)
  expect(screen.queryByText(/Still loading/)).toBeNull()
  pass(200)
  expect(screen.getByRole('status').textContent).toMatch(/Still loading\. This takes longer than usual\./)
})

it('keeps the gray shapes away from screen readers', () => {
  const { container } = render(<Loading label="Loading prices…" rows={4}/>)
  const shapes = [...container.querySelectorAll('[data-slot=skeleton]')]
  expect(shapes).toHaveLength(12)
  expect(shapes.every(shape => shape.getAttribute('aria-hidden') === 'true')).toBe(true)
})

it('shows the wire while a whole page opens', () => {
  const { container, unmount } = render(<PageLoading label="Opening the plan…"/>)
  expect(screen.getByText('Opening the plan…')).toBeTruthy()
  expect(container.querySelector('[data-slot=wire]').getAttribute('aria-hidden')).toBe('true')
  pass(4000)
  expect(screen.getByText(/It is still working/)).toBeTruthy()
  unmount()
  expect(vi.getTimerCount()).toBe(0)
})
