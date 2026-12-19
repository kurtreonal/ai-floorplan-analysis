/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { beginOAuthSignIn } from '../../api/auth.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { SignInPage } from './SignInPage.jsx'

vi.mock('../../api/auth.js', () => ({ beginOAuthSignIn: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function session(status = 'unauthenticated', extra = {}) {
  return {
    status,
    user: status === 'authenticated' ? { display_name: 'VED Designer' } : null,
    signOut: vi.fn(),
    retry: vi.fn(),
    isSigningOut: false,
    error: null,
    ...extra,
  }
}

describe('explicit sign-in and account switching', () => {
  it('does not start OAuth until Sign in with Google is clicked', () => {
    render(<SignInPage session={session()} />)
    expect(beginOAuthSignIn).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }))
    expect(beginOAuthSignIn).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Connecting…' }).disabled).toBe(true)
  })

  it('does not start sign-in while restoring an existing session', () => {
    render(<SignInPage session={session('loading')} />)
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull()
    expect(beginOAuthSignIn).not.toHaveBeenCalled()
  })

  it('lets an authenticated user switch without automatically starting OAuth', () => {
    const current = session('authenticated')
    render(<SignInPage session={current} />)
    expect(screen.getByRole('link', { name: 'Open workspace' }).getAttribute('href')).toBe('#/app')
    fireEvent.click(screen.getByRole('button', { name: 'Switch account' }))
    expect(current.signOut).toHaveBeenCalledTimes(1)
    expect(beginOAuthSignIn).not.toHaveBeenCalled()
  })

  it('disables switching while sign-out is in progress', () => {
    const current = session('authenticated', { isSigningOut: true })
    render(<SignInPage session={current} />)
    fireEvent.click(screen.getByRole('button', { name: 'Signing out…' }))
    expect(current.signOut).not.toHaveBeenCalled()
  })

  it('shows a failed sign-out and keeps the current account switchable', () => {
    render(<SignInPage session={session('authenticated', {
      error: 'We couldn’t sign you out. Please try again.',
    })} />)
    expect(screen.getByRole('alert').textContent).toMatch(/sign you out/)
    expect(screen.getByRole('button', { name: 'Switch account' }).disabled).toBe(false)
  })

  it('keeps the explicit retry action on session failure', () => {
    const current = session('error')
    render(<SignInPage session={current} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(current.retry).toHaveBeenCalledTimes(1)
    expect(beginOAuthSignIn).not.toHaveBeenCalled()
  })
})

describe('Google-style password sign-in', () => {
  it('asks for the email or username first, then the password, with forgot password on that step', () => {
    render(<SignInPage session={session()} />)
    expect(screen.queryByLabelText('Password')).toBeNull()
    fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'admin@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('admin@example.test')).toBeTruthy()
    expect(screen.getByLabelText('Password')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))
    expect(screen.getByLabelText('Email or username').value).toBe('admin@example.test')
    expect(screen.getByRole('button', { name: 'Send code' })).toBeTruthy()
  })

  it('goes back to change the email or username', () => {
    render(<SignInPage session={session()} />)
    fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'designer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(screen.getByLabelText('Email or username').value).toBe('designer')
  })
})

describe('password sign-in opens the workspace at once (A-11)', () => {
  afterEach(() => { window.location.hash = '' })

  it('hands the signed-in user to the session before leaving sign-in, without a refetch', async () => {
    const user = { id: 7, display_name: 'Synthetic Designer', role: 'DESIGNER' }
    workflowRequest.mockResolvedValueOnce(user)
    window.location.hash = '#/signin'
    const hashWhenSignedIn = []
    const current = session('unauthenticated', { signedIn: vi.fn(() => hashWhenSignedIn.push(window.location.hash)) })
    render(<SignInPage session={current} />)
    fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'synthetic-designer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only-value' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(window.location.hash).toBe('#/app'))
    expect(workflowRequest).toHaveBeenCalledWith('/auth/password-login', { method: 'POST', body: { username: 'synthetic-designer', password: 'test-only-value' } })
    expect(current.signedIn).toHaveBeenCalledWith(user)
    expect(hashWhenSignedIn).toEqual(['#/signin'])  // the session is authenticated before #/app mounts
    expect(current.retry).not.toHaveBeenCalled()
  })

  it('stays on the password step with the error when the password is wrong', async () => {
    workflowRequest.mockRejectedValueOnce(new Error('The username or password is incorrect.'))
    window.location.hash = '#/signin'
    const current = session('unauthenticated', { signedIn: vi.fn() })
    render(<SignInPage session={current} />)
    fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'synthetic-designer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-value' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('The username or password is incorrect.')).toBeTruthy()
    expect(current.signedIn).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('#/signin')
  })
})

describe('Google sign-up requests (T2.1)', () => {
  afterEach(() => { window.location.hash = '' })

  it('tells an unknown Google user that Admin will review the request', () => {
    window.location.hash = '#/signin?auth_error=account-pending'
    render(<SignInPage session={session()} />)
    expect(screen.getByRole('status').textContent).toMatch(/VED Admin will review your request/)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps a rejected or unknown account blocked with a plain message', () => {
    window.location.hash = '#/signin?auth_error=account-not-provisioned'
    render(<SignInPage session={session()} />)
    expect(screen.getByRole('alert').textContent).toMatch(/cannot sign in to VED/)
  })
})
