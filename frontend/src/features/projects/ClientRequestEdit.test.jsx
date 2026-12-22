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

// T2.2: a new agreement is needed only when the text changed since this request was sent.
it('asks to agree again when the process and terms changed', async () => {
  workflowRequest.mockResolvedValueOnce({ ...REQUEST, terms_to_agree: { version: 2, body: 'Second text.' } })
    .mockRejectedValueOnce(Object.assign(new Error('VED updated its process and terms.'), { status: 409, code: 'TERMS_NOT_AGREED' }))
    .mockResolvedValueOnce({ ...REQUEST, terms_to_agree: { version: 3, body: 'Third text.' } }).mockResolvedValueOnce(REQUEST)
  const onSaved = vi.fn()
  render(<ClientRequestEdit project={{ id: 9 }} onSaved={onSaved} />)
  expect(await screen.findByText('Second text.')).toBeTruthy()
  const send = () => screen.getByRole('button', { name: 'Send updated request' })
  expect(send().disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Makati City' } })
  fireEvent.click(screen.getByRole('checkbox', { name: /version 2/ })); fireEvent.click(send())
  expect(await screen.findByText('Third text.')).toBeTruthy()
  expect(screen.getByLabelText('Location').value).toBe('Makati City')
  await waitFor(() => expect(screen.getByRole('checkbox', { name: /version 3/ }).checked).toBe(false))
  fireEvent.click(screen.getByRole('checkbox', { name: /version 3/ }))
  await waitFor(() => expect(send().disabled).toBe(false)); fireEvent.click(send())
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(workflowRequest.mock.calls.filter(([, options]) => options?.method === 'PUT').map(([, options]) => options.body.terms_version)).toEqual([2, 3])
})
