/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { workflowRequest } from '../../api/clientWorkflow.js'
import { useHashRoute } from '../../routes/useHashRoute.js'
import { AuthPages } from './AuthPages.jsx'

vi.mock('../../api/auth.js', () => ({ beginOAuthSignIn: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const SESSION = { status: 'unauthenticated', error: null, retry: vi.fn(), signedIn: vi.fn() }
const FORM = {
  'First name': 'Liza ', 'Last name': 'Ramos', Email: 'liza@example.test', 'Phone number': '0917 555 0142',
  'City or town': 'Imus, Cavite', Password: 'test-only-value',
}
const SENT = { first_name: 'Liza', middle_name: null, last_name: 'Ramos', email: 'liza@example.test', phone_number: '0917 555 0142', location: 'Imus, Cavite', password: 'test-only-value' }
const CHALLENGE = { challenge_id: 'c'.repeat(32), expires_in: 300, resend_after: 60 }

function Pages() { return <AuthPages route={useHashRoute()} session={SESSION}/> }
function open(hash = '#/register') { window.location.hash = hash; render(<Pages/>) }
function type(label, value) { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }
function press(name) { fireEvent.click(screen.getByRole('button', { name })) }
function heading(name) { return screen.findByRole('heading', { level: 1, name }) }
function refuse(status, message) { workflowRequest.mockRejectedValueOnce(Object.assign(new Error(message), { status })) }
async function openCodeStep() {
  workflowRequest.mockResolvedValueOnce(CHALLENGE)
  open()
  for (const [label, value] of Object.entries(FORM)) type(label, value)
  press('Create account')
  await heading('Check your email')
}

beforeEach(() => { workflowRequest.mockReset() })
afterEach(() => { cleanup(); vi.clearAllMocks(); window.location.hash = '' })

describe('register (U3)', () => {
  it('goes from the form to the code to waiting for VED, without opening a session', async () => {
    await openCodeStep()
    expect(workflowRequest).toHaveBeenLastCalledWith('/auth/register', { method: 'POST', body: SENT })
    expect(screen.getByText('liza@example.test')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })))

    workflowRequest.mockResolvedValueOnce({ status: 'pending' })
    type('Code', '12345'); press('Confirm email')
    await heading('Your account is waiting for VED')
    expect(workflowRequest).toHaveBeenLastCalledWith('/auth/register/confirm', { method: 'POST', body: { challenge_id: CHALLENGE.challenge_id, code: '12345' } })
    expect(screen.getAllByRole('listitem').map((item) => item.querySelector('p').textContent)).toEqual(['Email confirmed', 'VED checks your details', 'We email you'])
    expect(screen.getByRole('link', { name: 'Back to the home page' }).getAttribute('href')).toBe('#/')
    expect(SESSION.signedIn).not.toHaveBeenCalled()
  })

  it('names every missing field, sends nothing and starts at the first one', () => {
    open()
    press('Create account')
    for (const text of ['Enter your first name.', 'Enter your last name.', 'Enter an email address, for example liza@example.com.', 'Enter a phone number with at least 7 digits.', 'Enter your city or town.', 'Choose a password.']) expect(screen.getByText(text)).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('First name'))
    expect(screen.getByLabelText('Middle name (optional)').getAttribute('aria-invalid')).toBeNull()
    expect(workflowRequest).not.toHaveBeenCalled()
  })

  it.each([['Email', 'liza', 'Enter an email address, for example liza@example.com.'], ['Phone number', '555 01', 'Enter a phone number with at least 7 digits.'], ['Phone number', 'call me 0917 555 0142', 'Enter a phone number with at least 7 digits.'], ['Password', 'short', 'This is too short.']])('checks %s before sending', (label, value, text) => {
    open()
    for (const [name, good] of Object.entries(FORM)) type(name, good)
    type(label, value); press('Create account')
    expect(screen.getByText(text)).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText(label))
    expect(workflowRequest).not.toHaveBeenCalled()
  })

  it('never offers a role or asks for one', () => {
    open()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(document.body.textContent).not.toMatch(/designer|role/i)
  })

  it('tells a wrong code from one that no longer works', async () => {
    await openCodeStep()
    type('Code', '12'); press('Confirm email')
    expect(screen.getByText('The code has 5 digits. Check your email and try again.')).toBeTruthy()
    expect(workflowRequest).toHaveBeenCalledTimes(1)
    refuse(400, 'The code is incorrect. Check all five digits.')
    type('Code', '11111'); press('Confirm email')
    expect(await screen.findByText('The code is incorrect. Check all five digits.')).toBeTruthy()
    refuse(400, 'This code is invalid or expired. Request a new code.')
    press('Confirm email')
    expect(await screen.findByText('This code no longer works.')).toBeTruthy()
  })

  it('sends the same form again for a new code, and says when it is too soon', async () => {
    await openCodeStep()
    refuse(429, 'Please wait at least 60 seconds between codes.')
    press('Send a new code')
    expect(await screen.findByText('Please wait at least 60 seconds between codes.')).toBeTruthy()
    const next = { ...CHALLENGE, challenge_id: 'd'.repeat(32) }
    workflowRequest.mockResolvedValueOnce(next)
    press('Send a new code')
    await screen.findByRole('button', { name: 'New code sent' })
    expect(workflowRequest).toHaveBeenLastCalledWith('/auth/register', { method: 'POST', body: SENT })
    workflowRequest.mockResolvedValueOnce({ status: 'pending' })
    type('Code', '12345'); press('Confirm email')
    await waitFor(() => expect(workflowRequest).toHaveBeenLastCalledWith('/auth/register/confirm', { method: 'POST', body: { challenge_id: next.challenge_id, code: '12345' } }))
  })

  it('keeps what was typed when the email is changed', async () => {
    await openCodeStep()
    press('Use another email')
    await heading('Create your account')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Email')))
    expect(screen.getByLabelText('City or town').value).toBe('Imus, Cavite')
    expect(screen.getByLabelText('Password').value).toBe('test-only-value')
  })

  it('keeps the form when VED cannot take it', async () => {
    refuse(500, 'private details')
    open()
    for (const [label, value] of Object.entries(FORM)) type(label, value)
    press('Create account')
    expect(await screen.findByText('VED cannot create your account right now.')).toBeTruthy()
    expect(document.body.textContent).not.toContain('private details')
    expect(screen.getByLabelText('First name').value).toBe('Liza ')
  })

  it('opens from the sign-in page and takes a typed email along', async () => {
    open('#/signin')
    type('Email or username', 'liza@example.test')
    window.location.hash = screen.getByRole('link', { name: 'Create an account' }).getAttribute('href')
    await heading('Create your account')
    expect(screen.getByLabelText('Email').value).toBe('liza@example.test')
  })
})

describe('sign in before VED opens the account (U3)', () => {
  it('says the account is waiting', async () => {
    workflowRequest.mockRejectedValueOnce(Object.assign(new Error('VED has not opened your account yet.'), { status: 403, code: 'ACCOUNT_WAITING' }))
    open('#/signin')
    type('Email or username', 'liza@example.test'); type('Password', 'test-only-value'); press('Sign in')
    expect((await screen.findByRole('status')).textContent).toBe('VED has not opened your account yet.We will email you when it is ready.')
  })
})
