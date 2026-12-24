/* @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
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

// U8: the Client's pages say it themselves, so a second note would only repeat them.
it.each([['/api/client/projects'], ['/api/client/projects/5/request', 'PUT'], ['/api/client/projects/5/floor-plans/all'], ['/api/projects/5/client-decisions'], ['/api/projects/5/messages'], ['/api/projects/5/availability/1', 'DELETE']])('stays quiet about %s', async (path, method) => {
  render(<MutationNotifications/>)
  await send(path, method)
  await send('/api/projects/5/floors')
  await screen.findByText('Floor added.')
  expect(screen.getAllByRole('status')).toHaveLength(1)
})

// U9: the Admin's own pages say it themselves too. Reviews still has no message of its own.
it.each([['#/app/admin/prices', true], ['#/app/admin/users?show=new', true], ['#/app/settings?section=rates', true], ['#/app/admin/reviews', false], ['#/app/projects/5/costs', false]])('on %s it is quiet: %s', async (hash, quiet) => {
  window.location.hash = hash
  render(<MutationNotifications/>)
  await send('/api/admin/materials/4/prices')
  if (quiet) { await Promise.resolve(); expect(screen.queryByRole('status')).toBeNull() } else expect(await screen.findByText('Material pricing updated.')).toBeTruthy()
})
