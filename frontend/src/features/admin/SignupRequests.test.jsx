/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { SignupRequests } from './SignupRequests.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const PENDING = { id: 7, name: 'New Client', email: 'new@example.test', status: 'pending', last_seen_at: '2026-12-17T09:00:00' }

describe('sign-up requests (T2.1)', () => {
  it('activates a pending request and refreshes the user list', async () => {
    workflowRequest.mockResolvedValueOnce([PENDING]).mockResolvedValueOnce({ status: 'activated', user_id: 40 })
    const changed = vi.fn(); window.addEventListener('ved:accounts-changed', changed)
    render(<SignupRequests />)
    fireEvent.click(await screen.findByRole('button', { name: 'Activate New Client' }))
    await waitFor(() => expect(workflowRequest).toHaveBeenLastCalledWith('/admin/signup-requests/7/activate', { method: 'POST' }))
    await waitFor(() => expect(screen.getByText('No pending sign-up requests.')).toBeTruthy())
    expect(changed).toHaveBeenCalled()
    window.removeEventListener('ved:accounts-changed', changed)
  })

  it('shows a registration with its details and says whether the client was emailed (U3)', async () => {
    const form = { ...PENDING, source: 'form', phone_number: '0917 555 0142', location: 'Imus, Cavite' }
    workflowRequest.mockResolvedValueOnce([form, { ...form, id: 8, name: 'Second Client', email: 'second@example.test' }])
      .mockResolvedValueOnce({ status: 'activated', user_id: 40, emailed: true }).mockResolvedValueOnce({ status: 'activated', user_id: 41, emailed: false })
    render(<SignupRequests />)
    expect(await screen.findByText('new@example.test · 0917 555 0142 · Imus, Cavite')).toBeTruthy()
    expect(screen.getAllByText(/^Registered /)).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Activate New Client' }))
    expect((await screen.findByRole('status')).textContent).toBe('The account is open. We emailed new@example.test.')
    fireEvent.click(await screen.findByRole('button', { name: 'Activate Second Client' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('The account is open, but no email was sent. Tell Second Client that they can sign in.'))
  })

  it('rejects a request without refreshing accounts', async () => {
    workflowRequest.mockResolvedValueOnce([PENDING]).mockResolvedValueOnce({ status: 'rejected' })
    render(<SignupRequests />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reject New Client' }))
    await waitFor(() => expect(workflowRequest).toHaveBeenLastCalledWith('/admin/signup-requests/7/reject', { method: 'POST' }))
  })
})
