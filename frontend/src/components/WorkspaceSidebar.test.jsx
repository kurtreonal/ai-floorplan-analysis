/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../api/clientWorkflow.js'
import { UserPreferencesProvider } from '../features/settings/UserPreferences.jsx'
import { parseProjectRoute } from '../routes/projectRoutes.js'
import { refreshMenuCounts } from './useMenuCounts.js'
import { WorkspaceSidebar } from './WorkspaceSidebar.jsx'

vi.mock('../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

let answers
beforeEach(() => {
  answers = {
    '/conversations': { items: [], unread: 0, next_before: null }, '/admin/draft-submissions': [], '/admin/signup-requests': [],
    '/notifications': { items: [], instructions: [], unread: { system: 1, comments: 2 }, latest: {} },
  }
  workflowRequest.mockImplementation(async path => { if (!(path in answers)) throw new Error(`Unexpected ${path}`); return answers[path] })
})
afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks() })

const session = role => ({ user: { id: 3, display_name: 'Test Person', email: 'person@example.com', role }, signOut: vi.fn(), isSigningOut: false })
const menu = (role, route = '/app', props = {}) => <UserPreferencesProvider userId={3} loadSharedDefaults={false}><WorkspaceSidebar projectRoute={parseProjectRoute(route)} session={props.session || session(role)} {...props}/></UserPreferencesProvider>
const names = () => within(screen.getByRole('navigation')).getAllByRole('link').map(link => link.textContent)
const current = () => within(screen.getByRole('navigation')).getAllByRole('link').filter(link => link.getAttribute('aria-current') === 'page').map(link => link.textContent)

it.each([
  ['ADMIN', ['Home', 'Projects', 'Reviews', 'Messages', 'Prices and materials', 'People', 'Settings']],
  ['DESIGNER', ['My work', 'Projects', 'Messages', 'Symbol labelling']],
  ['CLIENT', ['My projects', 'Messages']],
])('gives a %s only their own menu', async (role, items) => {
  render(menu(role))
  expect(names()).toEqual(items)
  expect(current()).toEqual([items[0]])
  await waitFor(() => expect(workflowRequest).toHaveBeenCalledWith('/conversations', expect.anything()))
  // Only an Admin's page asks for the reviews and the sign-ups.
  expect(workflowRequest.mock.calls.some(([path]) => path.startsWith('/admin'))).toBe(role === 'ADMIN')
})

it.each([
  ['/app/projects', 'Projects'], ['/app/clients', 'Projects'], ['/app/projects/15', 'Projects'], ['/app/projects/15/floors/2/layout', 'Projects'],
  ['/app/admin/reviews', 'Reviews'], ['/app/messages?open=project-7', 'Messages'], ['/app/admin/legends', 'Prices and materials'],
  ['/app/admin/users', 'People'], ['/app/settings?section=users', 'People'], ['/app/settings?section=defaults', 'Settings'], ['/app/admin/activity', 'Settings'], ['/app/admin/labelling', 'Settings'],
])('marks where %s belongs for an Admin', (route, item) => {
  render(menu('ADMIN', route))
  expect(current()).toEqual([item])
})

it('marks nothing on Your account', () => {
  render(menu('CLIENT', '/app/account'))
  expect(current()).toEqual([])
})

it('counts what waits and reads the numbers again when something changes', async () => {
  answers['/conversations'].unread = 3
  answers['/admin/draft-submissions'] = [{ status: 'submitted' }, { status: 'approved' }]
  answers['/admin/signup-requests'] = [{ status: 'pending' }, { status: 'pending' }, { status: 'rejected' }]
  render(menu('ADMIN'))
  expect(await screen.findByRole('link', { name: 'Messages, 3 waiting' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Reviews, 1 waiting' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'People, 2 waiting' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Menu, 6 waiting' })).toBeTruthy()
  answers['/conversations'] = { unread: 0 }
  act(() => refreshMenuCounts())
  expect(await screen.findByRole('link', { name: 'Messages' })).toBeTruthy()
})

it('keeps the last number when the server cannot answer', async () => {
  answers['/conversations'].unread = 2
  render(menu('CLIENT'))
  await screen.findByRole('link', { name: 'Messages, 2 waiting' })
  delete answers['/conversations']
  await act(async () => refreshMenuCounts())
  expect(screen.getByRole('link', { name: 'Messages, 2 waiting' })).toBeTruthy()
})

it('opens the account, theme and signing out from the profile button', async () => {
  const signedIn = session('CLIENT')
  render(menu('CLIENT', '/app', { session: signedIn }))
  fireEvent.keyDown(screen.getByRole('button', { name: /Test Person.*Client/ }), { key: 'Enter' })
  const opened = await screen.findByRole('menu')
  expect(within(opened).getByText('person@example.com')).toBeTruthy()
  expect(within(opened).getByRole('menuitem', { name: 'Your account' }).getAttribute('href')).toBe('#/app/account')
  const dark = within(opened).getByRole('menuitemcheckbox', { name: 'Dark theme' })
  expect(dark.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(dark)
  expect(document.documentElement.dataset.theme).toBe('dark')
  // The menu stays open, so the change can be seen and undone.
  expect(within(screen.getByRole('menu')).getByRole('menuitemcheckbox').getAttribute('aria-checked')).toBe('true')
  fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Sign out' }))
  expect(signedIn.signOut).toHaveBeenCalledTimes(1)
})

it('does not leave an editor with unsaved changes', async () => {
  const route = '/app/projects/15/floors/2/layout'
  const { rerender } = render(menu('DESIGNER', route, { navigationBlocked: true }))
  expect(fireEvent.click(screen.getByRole('link', { name: 'My work' }))).toBe(false)
  expect(screen.getByRole('alert').textContent).toContain('Save or cancel')
  rerender(menu('DESIGNER', route))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(fireEvent.click(screen.getByRole('link', { name: 'My work' }))).toBe(true)
})

it('unfolds on a phone and closes after choosing', () => {
  render(menu('ADMIN'))
  const button = screen.getByRole('button', { name: 'Menu' })
  expect(button.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(button)
  expect(button.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(screen.getByRole('link', { name: 'People' }))
  expect(button.getAttribute('aria-expanded')).toBe('false')
})

it('shows the Designer updates from Admin in the menu', async () => {
  render(menu('DESIGNER'))
  fireEvent.click(await screen.findByRole('button', { name: 'Updates, 3 waiting' }))
  const panel = await screen.findByRole('dialog', { name: 'Updates' })
  expect(within(panel).getAllByRole('tab').map(tab => tab.textContent.trim())).toEqual(['System1', 'Comments2'])
})

it('opens the menu over the plan editor and gives the focus back', async () => {
  render(menu('DESIGNER', '/app/projects/15/floors/9/floor-plans/81/interpretation/103'))
  const trigger = screen.getByRole('button', { name: 'Open the menu' })
  fireEvent.click(trigger)
  const dialog = await screen.findByRole('dialog', { name: 'Menu' })
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
  fireEvent.click(within(dialog).getByRole('link', { name: 'My work' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(trigger)
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close the menu' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  await waitFor(() => expect(document.activeElement).toBe(trigger))
})
