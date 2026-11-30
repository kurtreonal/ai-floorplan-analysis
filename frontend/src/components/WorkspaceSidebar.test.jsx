/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkspaceSidebar } from './WorkspaceSidebar.jsx'

afterEach(cleanup)
const session = { user: { display_name: 'VED Designer', role: 'DESIGNER' }, signOut: vi.fn(), isSigningOut: false }

it('uses real project routes, marks the current view and keeps administration Admin-only', () => {
  render(<WorkspaceSidebar projectRoute={{ view: 'layout', projectId: 15, projectFloorId: 2 }} session={session} />)
  expect(screen.getByRole('link', { name: /^Project 15/ }).getAttribute('href')).toBe('#/app/projects/15')
  expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBeNull()
  expect(screen.getByRole('link', { name: 'Clients' }).getAttribute('href')).toBe('#/app/clients')
  expect(screen.getByRole('link', { name: 'User settings' }).getAttribute('href')).toBe('#/app/settings')
  expect(screen.queryByRole('link', { name: 'Administration' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(session.signOut).toHaveBeenCalledTimes(1)
  cleanup()
  render(<WorkspaceSidebar projectRoute={{ view: 'settings', projectId: null }} session={session} />)
  expect(screen.getByRole('link', { name: 'User settings' }).getAttribute('aria-current')).toBe('page')
})

it('does not invent floor links and exposes administration only for Admin', () => {
  render(<WorkspaceSidebar projectRoute={{ view: 'project', projectId: 15 }} session={{ ...session, user: { role: 'ADMIN' } }} />)
  expect(screen.queryByRole('link', { name: /2D editor|3D viewer/ })).toBeNull()
  expect(screen.getByRole('link', { name: 'Administration' }).getAttribute('href')).toBe('#/app/admin/users')
  expect(screen.getByRole('link', { name: 'Admin settings' })).toBeTruthy()
})

it('does not bypass the editor save guard through a sidebar link', () => {
  const projectRoute = { view: 'layout', projectId: 15, projectFloorId: 2 }
  const { rerender } = render(<WorkspaceSidebar projectRoute={projectRoute} session={session} navigationBlocked />)
  expect(fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))).toBe(false)
  expect(screen.getByRole('alert').textContent).toContain('Save or cancel')
  rerender(<WorkspaceSidebar projectRoute={projectRoute} session={session} navigationBlocked={false} />)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))).toBe(true)
})

it('opens an accessible modal navigation sheet and closes on navigation', async () => {
  render(<WorkspaceSidebar projectRoute={{ view: 'dashboard' }} session={session} />)
  const trigger = screen.getByRole('button', { name: 'Open workspace navigation' })
  fireEvent.click(trigger)
  const dialog = await screen.findByRole('dialog', { name: 'Workspace navigation' })
  expect(dialog.getAttribute('aria-describedby')).toBeTruthy()
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
  fireEvent.click(within(dialog).getByRole('link', { name: 'Dashboard' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(trigger)
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close navigation' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  await waitFor(() => expect(document.activeElement).toBe(trigger))
})
