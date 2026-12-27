/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { beginOAuthSignIn } from '../../api/auth.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { AuthPages } from './AuthPages.jsx'
import { useHashRoute } from '../../routes/useHashRoute.js'

vi.mock('../../api/auth.js', () => ({ beginOAuthSignIn: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const NAME = 'Email or username'
const retry = vi.fn()
let hashWhenSignedIn

// The real route and a session that behaves like useAuthSession.
function Pages({ status = 'unauthenticated', error = null }) {
  const [session, setSession] = useState({ status, error })
  const signedIn = (user) => { hashWhenSignedIn = window.location.hash; setSession({ status: 'authenticated', user }) }
  return <AuthPages route={useHashRoute()} session={{ ...session, retry, signedIn }}/>
}
function open(hash = '#/signin', props) { window.location.hash = hash; render(<Pages {...props}/>) }
function type(label, value) { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }
function press(name) { fireEvent.click(screen.getByRole('button', { name })) }
function refuse(status, message) { workflowRequest.mockRejectedValueOnce(Object.assign(new Error(message), { status })) }

beforeEach(() => { workflowRequest.mockReset() })
afterEach(() => { cleanup(); vi.clearAllMocks(); window.location.hash = '' })

describe('sign in', () => {
  it('asks for the name and the password together', () => {
    open()
    expect(screen.getByLabelText(NAME)).toBeTruthy()
    expect(screen.getByLabelText('Password').type).toBe('password')
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
  })

  it('hands the signed-in user to the session before leaving, without a refetch (A-11)', async () => {
    const user = { id: 7, display_name: 'Synthetic Designer', role: 'DESIGNER' }
    workflowRequest.mockResolvedValueOnce(user)
    open()
    type(NAME, ' synthetic-designer '); type('Password', 'test-only-value'); press('Sign in')
    await waitFor(() => expect(window.location.hash).toBe('#/app'))
    expect(workflowRequest).toHaveBeenCalledWith('/auth/password-login', { method: 'POST', body: { username: 'synthetic-designer', password: 'test-only-value' } })
    expect(hashWhenSignedIn).toBe('#/signin')
    expect(retry).not.toHaveBeenCalled()
  })

  it.each([[401, 'Email, username or password is incorrect.'], [422, 'username: String should match pattern']])('says the same for a wrong name and a wrong password (%s), and keeps the name', async (status, message) => {
    refuse(status, message)
    open()
    type(NAME, 'liza@example.test'); type('Password', 'wrong-value'); press('Sign in')
    expect((await screen.findByRole('alert')).textContent).toBe('Email, username or password is incorrect.Check them and try again, or reset your password.')
    expect(screen.getByLabelText(NAME).value).toBe('liza@example.test')
    expect(screen.getByLabelText('Password').getAttribute('aria-invalid')).toBe('true')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Password')))
    expect(window.location.hash).toBe('#/signin')
  })

  it('points to the empty field and sends nothing', () => {
    open()
    press('Sign in')
    expect(screen.getByRole('alert').textContent).toBe('Enter your email or username, and your password.')
    expect(document.activeElement).toBe(screen.getByLabelText(NAME))
    type(NAME, 'liza'); press('Sign in')
    expect(document.activeElement).toBe(screen.getByLabelText('Password'))
    expect(screen.getByLabelText(NAME).getAttribute('aria-invalid')).toBeNull()
    expect(workflowRequest).not.toHaveBeenCalled()
  })

  it.each([
    [429, 'Too many attempts. Try again in 15 minutes.', /Too many attempts. Try again in 15 minutes/],
    [500, 'private SQL text', /VED cannot sign you in right now/],
    [undefined, 'Failed to fetch', /VED cannot sign you in right now/],
  ])('explains a refused request (%s) without private details', async (status, message, shown) => {
    refuse(status, message)
    open()
    type(NAME, 'liza'); type('Password', 'test-only-value'); press('Sign in')
    expect((await screen.findByRole('alert')).textContent).toMatch(shown)
    expect(document.body.textContent).not.toMatch(/private SQL|Failed to fetch/)
    expect(screen.getByLabelText(NAME).value).toBe('liza')
  })

  it('shows and hides the password', () => {
    open()
    press('Show password')
    expect(screen.getByLabelText('Password').type).toBe('text')
    press('Hide password')
    expect(screen.getByLabelText('Password').type).toBe('password')
  })
})

describe('sessions', () => {
  it('sends someone who is already signed in straight to the app', async () => {
    open('#/signin', { status: 'authenticated' })
    await waitFor(() => expect(window.location.hash).toBe('#/app'))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('does not offer sign-in while it checks for a session', () => {
    open('#/signin', { status: 'loading' })
    expect(screen.getByRole('status').textContent).toMatch(/Checking/)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('rechecks the session without starting Google when VED could not be reached', () => {
    open('#/signin', { status: 'error', error: '{"detail":"private SQL"}' })
    expect(document.body.textContent).not.toContain('private SQL')
    press('Try again')
    expect(retry).toHaveBeenCalledOnce()
    expect(beginOAuthSignIn).not.toHaveBeenCalled()
  })

  it('says why sign-in opened when someone followed a link into the app', () => {
    open('#/signin?reason=authentication-required')
    expect(screen.getByRole('status').textContent).toMatch(/Sign in to continue/)
  })
})

describe('Google', () => {
  it('starts only when it is chosen', () => {
    open()
    expect(beginOAuthSignIn).not.toHaveBeenCalled()
    press('Continue with Google')
    expect(beginOAuthSignIn).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Opening Google…' }).disabled).toBe(true)
  })

  it('tells a new Google user that VED has to open the account (T2.1)', () => {
    open('#/signin?auth_error=account-pending')
    expect(screen.getByRole('status').textContent).toMatch(/VED has not opened your account yet.*We will email you/)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps a rejected Google account out with a plain message', () => {
    open('#/signin?auth_error=account-not-provisioned')
    expect(screen.getByRole('alert').textContent).toMatch(/cannot sign in to VED/)
  })

  it('never repeats what the address says about a failure', () => {
    open('#/signin?auth_error=service-unavailable&error=private-technical-details')
    expect(screen.getByRole('alert').textContent).toContain('Google sign-in did not finish')
    expect(document.body.textContent).not.toContain('private-technical-details')
    expect(beginOAuthSignIn).not.toHaveBeenCalled()
  })
})

describe('forgot password', () => {
  const CHALLENGE = 'a'.repeat(32), NEW = 'test-only-new-value'
  async function reachCode() {
    workflowRequest.mockResolvedValueOnce({ challenge_id: CHALLENGE })
    open('#/forgot')
    type(NAME, 'liza@example.test'); press('Send the code')
    await screen.findByRole('heading', { name: 'Choose a new password' })
  }

  it('takes the typed name along from sign-in', async () => {
    open()
    type(NAME, 'liza@example.test')
    window.location.hash = '#/forgot'
    await screen.findByRole('heading', { name: 'Reset your password' })
    expect(screen.getByLabelText(NAME).value).toBe('liza@example.test')
  })

  it('sends a code, then saves the new password with it', async () => {
    await reachCode()
    expect(workflowRequest).toHaveBeenLastCalledWith('/auth/recover', { method: 'POST', body: { identifier: 'liza@example.test' } })
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Choose a new password' })))
    expect(document.body.textContent).toMatch(/If the account exists/)
    workflowRequest.mockResolvedValue({})
    type('Code', '12345'); type('New password', NEW); press('Save the new password')
    await screen.findByRole('heading', { name: 'Your password was changed' })
    expect(workflowRequest.mock.calls.slice(1)).toEqual([
      ['/auth/verify-code', { method: 'POST', body: { challenge_id: CHALLENGE, code: '12345' } }],
      ['/auth/reset-password', { method: 'POST', body: { password: NEW, confirm_password: NEW } }],
    ])
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('#/signin')
  })

  it('checks the code and the password before sending them', async () => {
    await reachCode()
    type('Code', '12'); type('New password', 'short'); press('Save the new password')
    expect(screen.getByText('Enter the 5 numbers from the email.')).toBeTruthy()
    expect(screen.getByText('This is too short.')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Code'))
    expect(workflowRequest).toHaveBeenCalledTimes(1)
  })

  it('tells a wrong code from one that no longer works', async () => {
    await reachCode()
    type('Code', '12345'); type('New password', NEW)
    refuse(400, 'The code is incorrect. Check all five digits.')
    press('Save the new password')
    expect(await screen.findByText('The code is incorrect. Check all five digits.')).toBeTruthy()
    refuse(400, 'This code is invalid or expired. Request a new code.')
    press('Save the new password')
    expect(await screen.findByText('This code no longer works.')).toBeTruthy()
  })

  it('does not use the code twice when only the password step failed', async () => {
    await reachCode()
    type('Code', '12345'); type('New password', NEW)
    workflowRequest.mockResolvedValueOnce({}); refuse(undefined, 'Failed to fetch')
    press('Save the new password')
    expect(await screen.findByText('VED cannot reset your password right now.')).toBeTruthy()
    workflowRequest.mockResolvedValueOnce({})
    press('Save the new password')
    await screen.findByRole('heading', { name: 'Your password was changed' })
    expect(workflowRequest.mock.calls.filter(([path]) => path === '/auth/verify-code')).toHaveLength(1)
  })

  it('sends another code, and says when it is too soon', async () => {
    await reachCode()
    refuse(429, 'Please wait at least 60 seconds between codes.')
    press('Send a new code')
    expect(await screen.findByText('Please wait at least 60 seconds between codes.')).toBeTruthy()
    workflowRequest.mockResolvedValueOnce({ challenge_id: 'b'.repeat(32) })
    press('Send a new code')
    expect(await screen.findByRole('button', { name: 'New code sent' })).toBeTruthy()
  })
})
