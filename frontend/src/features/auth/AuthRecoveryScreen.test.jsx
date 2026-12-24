// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AuthRecoveryScreen } from './AuthRecoveryScreen.jsx'

afterEach(cleanup)

it('says VED cannot be reached, without details, and offers another try', () => {
  const retry = vi.fn()
  render(<AuthRecoveryScreen onRetry={retry}/>)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'VED did not open' }))
  expect(screen.getByRole('alert').textContent).not.toMatch(/SQL|AUTH_|database|detail/)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(retry).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('link', { name: 'Back to the home page' }).getAttribute('href')).toBe('#/')
})
