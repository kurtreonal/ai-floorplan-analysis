/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { ClientRequestEdit } from './ClientRequestEdit.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const REQUEST = { id: 9, name: 'Synthetic request', location: 'Quezon City', contact_number: '0917 555 0101', preferred_start_date: null,
  blueprint_availability: 'later', service_category: 'renovation', service_scopes: ['electrical'], allocated_budget: '90000.00',
  return_note: 'Please confirm the site location.', editable: true }

// T3.1b (panel item S19): the Client edits a returned request and sends it again.
it('edits a returned request and sends it again', async () => {
  workflowRequest.mockResolvedValueOnce(REQUEST).mockResolvedValueOnce({ ...REQUEST, editable: false })
  const onSaved = vi.fn()
  render(<ClientRequestEdit project={{ id: 9 }} onSaved={onSaved} />)
  expect((await screen.findByText('Please confirm the site location.')).closest('p').textContent).toBe('Returned by Admin: Please confirm the site location.')
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Makati City' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send updated request' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Your updated request was sent. Admin will review it again.'))
  const [path, options] = workflowRequest.mock.calls[1]
  expect([path, options.method]).toEqual(['/client/projects/9/request', 'PUT'])
  expect(options.body).toMatchObject({ name: 'Synthetic request', location: 'Makati City', allocated_budget: '90000.00',
    service_category: 'renovation', service_scopes: ['electrical'], blueprint_availability: 'later' })
})

it('shows no form when the request is not open for editing', async () => {
  workflowRequest.mockResolvedValueOnce({ ...REQUEST, editable: false, return_note: null })
  render(<ClientRequestEdit project={{ id: 9 }} />)
  expect(await screen.findByText(/This request is not open for editing/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Send updated request' })).toBeNull()
})
