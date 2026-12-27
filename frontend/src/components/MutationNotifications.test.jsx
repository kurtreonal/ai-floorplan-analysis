/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { API_BASE_URL } from '../api/auth.js'
import { MutationNotifications } from './MutationNotifications.jsx'

const real = window.fetch
beforeEach(() => { window.fetch = vi.fn(async () => ({ ok: true })) })
afterEach(() => { cleanup(); window.fetch = real; window.location.hash = '' })
const send = (path, method = 'POST') => window.fetch(`${API_BASE_URL}${path}`, { method })

it('says that a change was saved', async () => {
  render(<MutationNotifications/>)
  await send('/api/projects/5/floors')
  expect((await screen.findByRole('status')).textContent).toContain('Floor added.')
})

it('stays quiet when a reading is stopped, and says what failed', async () => {
  render(<MutationNotifications/>)
  await send('/api/processing-jobs/8/cancel')
  window.dispatchEvent(new CustomEvent('ved:notification', { detail: { message: 'Not saved.', kind: 'error' } }))
  expect((await screen.findByRole('alert')).textContent).toBe('Not saved.')
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Close this message' }))
  expect(screen.queryByRole('alert')).toBeNull()
})

// U8: the Client's pages say it themselves, so a second note would only repeat them. U11: so does the material list.
it.each([['/api/floor-plans/5/interpretation/working-copy', 'PUT'], ['/api/floor-plans/5/interpretation/placement-proposals'], ['/api/floor-plans/5/interpretation/placement-hints'], ['/api/client/projects'], ['/api/client/projects/5/request', 'PUT'], ['/api/client/projects/5/floor-plans/all'], ['/api/projects/5/client-decisions'], ['/api/projects/5/messages'], ['/api/projects/5/availability/1', 'DELETE'], ['/api/projects/5/client-pricing/automatic']])('stays quiet about %s', async (path, method) => {
  render(<MutationNotifications/>)
  await send(path, method)
  await send('/api/projects/5/floors')
  await screen.findByText('Floor added.')
  expect(screen.getAllByRole('status')).toHaveLength(1)
})

// U9: the Admin's own pages say it themselves too.
it.each([['#/app/admin/prices', true], ['#/app/admin/users?show=new', true], ['#/app/settings?section=rates', true], ['#/app/admin/reviews', true], ['#/app/admin/reviews?plan=31', true], ['#/app/projects/5/costs', false]])('on %s it is quiet: %s', async (hash, quiet) => {
  window.location.hash = hash
  render(<MutationNotifications/>)
  await send('/api/admin/materials/4/prices')
  if (quiet) { await Promise.resolve(); expect(screen.queryByRole('status')).toBeNull() } else expect(await screen.findByText('Prices saved.')).toBeTruthy()
})
