/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { beginOAuthSignIn } from '../../api/auth.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { AccountPage } from './AccountPage.jsx'
import { UserPreferencesProvider } from './UserPreferences.jsx'
import { formatDisplayLength, normalizePreferences, preferenceKey } from './userPreferences.js'
vi.mock('../../api/applicationDefaults.js',()=>({applicationDefaults:vi.fn(async()=>({settings:{display_units:'metric',editor_snapping:true,show_blueprint:true,show_walls:true,show_symbols:true,show_wiring:true},revision:0,writable:true}))}))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../api/auth.js', async original => ({ ...await original(), beginOAuthSignIn: vi.fn() }))

let methods, refused
beforeEach(() => {
  methods = { username: 'test.person', email: 'person@example.com', password_changed_at: '2025-06-02T10:00:00', email_delivery: true, google_linked: false }
  refused = null
  workflowRequest.mockImplementation(async (path, options) => {
    if (path === '/auth/methods') return methods
    if (refused && options?.method) throw new Error(refused)
    if (path === '/auth/emails' || path === '/auth/password-code') return { challenge_id: 'c1', destination: 'p***@example.com' }
    if (path === '/auth/verify-code') return { email: 'new@example.com' }
    return null
  })
})
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.resetAllMocks() })
const page = (id, role = 'DESIGNER') => <UserPreferencesProvider key={id} userId={id}><AccountPage user={{ id, role, display_name: 'Test Person' }}/></UserPreferencesProvider>
const sent = () => workflowRequest.mock.calls.filter(([, options]) => options?.method).map(([path, options]) => [options.method, path, options.body])

it('saves validated preferences per user and restores them after reload', async () => {
  const view = render(page(10))
  fireEvent.click(await screen.findByLabelText('Dark'))
  fireEvent.click(screen.getByLabelText('Feet'))
  fireEvent.click(screen.getByLabelText('Walls'))
  expect(document.querySelector('.studio-preferences-root').dataset.theme).toBe('dark')
  expect(JSON.parse(localStorage.getItem(preferenceKey(10)))).toMatchObject({ theme: 'dark', units: 'imperial', walls: false })
  view.rerender(page(11))
  expect((await screen.findByLabelText('Same as this device')).checked).toBe(true)
  expect(screen.getByLabelText('Walls').checked).toBe(true)
  view.rerender(page(10))
  expect((await screen.findByLabelText('Feet')).checked).toBe(true)
  expect(screen.getByLabelText('Walls').checked).toBe(false)
})

it('tracks system theme changes and cleans up the listener', () => {
  let changed
  const removeEventListener = vi.fn()
  vi.spyOn(window, 'matchMedia', 'get').mockReturnValue(() => ({ matches: false, addEventListener: (_, cb) => { changed = cb }, removeEventListener }))
  const view = render(page(1))
  act(() => changed({ matches: true }))
  expect(document.querySelector('.studio-preferences-root').dataset.theme).toBe('dark')
  view.unmount()
  expect(removeEventListener).toHaveBeenCalled()
})

it('handles corrupted or unavailable storage without changing engineering data', async () => {
  localStorage.setItem(preferenceKey(1), '{bad')
  render(page(1))
  expect((await screen.findByLabelText('Same as this device')).checked).toBe(true)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
  fireEvent.click(screen.getByLabelText('Dark'))
  expect(screen.getByRole('alert').textContent).toContain('could not be saved')
  expect(formatDisplayLength(0.3048, 'imperial')).toBe('1.000 ft')
  expect(normalizePreferences({ theme: 'invalid', walls: 'false' })).toMatchObject({ theme: 'system', walls: true })
})

it('shows who is signed in, and the plan editor choices only to people who draw', async () => {
  const view = render(page(1, 'CLIENT'))
  await screen.findByText('person@example.com')
  expect(screen.getByText('Works with your email or your username, test.person.', { exact: false }).textContent).toContain('Last changed on')
  expect(screen.getByText('Client')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Ask VED' }).getAttribute('href')).toBe('#/app/messages?new')
  expect(screen.queryByRole('heading', { name: 'Plan editor' })).toBeNull()
  view.rerender(page(2, 'ADMIN'))
  expect(await screen.findByRole('heading', { name: 'Plan editor' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'People' }).getAttribute('href')).toBe('#/app/admin/users')
})

it('changes the email with a code sent to the new address', async () => {
  render(page(1))
  fireEvent.click(await screen.findByRole('button', { name: 'Change your email' }))
  const dialog = await screen.findByRole('dialog', { name: 'Change your email' })
  fireEvent.change(within(dialog).getByLabelText('New email'), { target: { value: 'nobody' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send the code' }))
  expect(within(dialog).getByRole('alert').textContent).toContain('Enter an email address')
  expect(sent()).toEqual([])
  fireEvent.change(within(dialog).getByLabelText('New email'), { target: { value: ' new@example.com ' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send the code' }))
  const code = await within(dialog).findByLabelText('Code')
  await waitFor(() => expect(document.activeElement).toBe(code))
  expect(within(dialog).getByText(/The code went to new@example.com/)).toBeTruthy()
  fireEvent.change(code, { target: { value: '12345' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm the email' }))
  expect(await screen.findByText('Your email is changed. Codes now go to the new address.')).toBeTruthy()
  expect(screen.getByText('new@example.com')).toBeTruthy()
  expect(sent()).toEqual([['POST', '/auth/emails', { email: 'new@example.com' }], ['POST', '/auth/verify-code', { challenge_id: 'c1', code: '12345' }]])
})

it('changes the password with a code, and keeps the form when the server refuses', async () => {
  render(page(1))
  fireEvent.click(await screen.findByRole('button', { name: 'Change your password' }))
  const dialog = await screen.findByRole('dialog', { name: 'Change your password' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send the code' }))
  fireEvent.change(await within(dialog).findByLabelText('Code'), { target: { value: '12' } })
  fireEvent.change(within(dialog).getByLabelText('New password'), { target: { value: 'short' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save the new password' }))
  expect(within(dialog).getAllByRole('alert').map(alert => alert.textContent)).toEqual(['Enter the 5 numbers from the email.', 'This is too short.'])
  fireEvent.change(within(dialog).getByLabelText('Code'), { target: { value: '12345' } })
  fireEvent.change(within(dialog).getByLabelText('New password'), { target: { value: 'made-up-value' } })
  refused = 'This code is not correct.'
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save the new password' }))
  expect((await within(dialog).findByRole('alert')).textContent).toBe('This code is not correct.')
  expect(within(dialog).getByLabelText('New password').value).toBe('made-up-value')
  refused = null
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save the new password' }))
  expect(await screen.findByText('Your password is changed. Your other devices are signed out.')).toBeTruthy()
  expect(screen.getByText(/Last changed today/)).toBeTruthy()
  expect(sent().at(-1)).toEqual(['PUT', '/auth/credentials', { username: 'test.person', password: 'made-up-value', confirm_password: 'made-up-value', challenge_id: 'c1', code: '12345' }])
})

it('connects Google, and asks before disconnecting it', async () => {
  const view = render(page(1))
  fireEvent.click(await screen.findByRole('button', { name: 'Connect Google' }))
  await waitFor(() => expect(beginOAuthSignIn).toHaveBeenCalledTimes(1))
  view.unmount()
  methods = { ...methods, google_linked: true }
  render(page(1))
  fireEvent.click(await screen.findByRole('button', { name: 'Disconnect Google' }))
  const dialog = await screen.findByRole('alertdialog', { name: 'Disconnect Google?' })
  expect(sent()).toEqual([['POST', '/auth/link-google', undefined]])
  fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }))
  expect(await screen.findByText('Google is disconnected. Sign in with your password.')).toBeTruthy()
  expect(sent().at(-1)).toEqual(['DELETE', '/auth/link-google', undefined])
})

it('never lets the last way to sign in be removed', async () => {
  methods = { username: null, email: null, password_changed_at: null, email_delivery: false, google_linked: true }
  render(page(1))
  expect(await screen.findByText(/VED cannot send email right now/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Change your email' }).disabled).toBe(true)
  expect(screen.getByRole('button', { name: 'Set a password' }).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog.textContent).toContain('Set a password first')
  expect(within(dialog).getByRole('button', { name: 'Disconnect' }).disabled).toBe(true)
})
