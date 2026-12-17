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

  it('rejects a request without refreshing accounts', async () => {
    workflowRequest.mockResolvedValueOnce([PENDING]).mockResolvedValueOnce({ status: 'rejected' })
    render(<SignupRequests />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reject New Client' }))
    await waitFor(() => expect(workflowRequest).toHaveBeenLastCalledWith('/admin/signup-requests/7/reject', { method: 'POST' }))
  })
})
