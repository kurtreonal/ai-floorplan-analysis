/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { SiteVisitsPanel } from './SiteVisitsPanel.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const STARTED = { id: 1, scheduled_start: '2020-01-06T09:00:00', scheduled_end: '2020-01-06T11:00:00', status: 'scheduled', notes: 'Meet at the gate.', scheduled_by_name: 'Synthetic Admin' }
const UPCOMING = { id: 2, scheduled_start: '2099-01-06T13:00:00', scheduled_end: '2099-01-06T14:00:00', status: 'scheduled', notes: null, scheduled_by_name: 'Synthetic Designer' }

// T3.2 (panel items S21, S6): schedule future visits; complete only started ones.
it('schedules a visit and reloads the list', async () => {
  workflowRequest.mockResolvedValueOnce([]).mockResolvedValueOnce(UPCOMING).mockResolvedValueOnce([UPCOMING])
  const onChanged = vi.fn()
  render(<SiteVisitsPanel projectId={7} onChanged={onChanged} />)
  expect(await screen.findByText('No site visits yet.')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2099-01-06T13:00' } })
  fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2099-01-06T14:00' } })
  fireEvent.change(screen.getByLabelText(/Notes/), { target: { value: ' Bring the plan. ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Schedule visit' }))
  await waitFor(() => expect(onChanged).toHaveBeenCalled())
  expect(workflowRequest).toHaveBeenCalledWith('/projects/7/site-visits', { method: 'POST', body: { scheduled_start: '2099-01-06T13:00', scheduled_end: '2099-01-06T14:00', notes: 'Bring the plan.' } })
  expect(await screen.findByText('Scheduled by Synthetic Designer')).toBeTruthy()
})

it('refuses an end that is not after the start without calling the server', async () => {
  workflowRequest.mockResolvedValueOnce([])
  render(<SiteVisitsPanel projectId={7} />)
  await screen.findByText('No site visits yet.')
  fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2099-01-06T13:00' } })
  fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2099-01-06T12:00' } })
  // The browser's own min check blocks a normal submit; submitting directly tests the panel's check.
  fireEvent.submit(screen.getByRole('button', { name: 'Schedule visit' }).closest('form'))
  expect((await screen.findByRole('alert')).textContent).toBe('The visit must end after it starts.')
  expect(workflowRequest).toHaveBeenCalledTimes(1)
})

it('offers Mark completed only for a visit that has started, and cancels a visit', async () => {
  workflowRequest.mockResolvedValueOnce([STARTED, UPCOMING]).mockResolvedValueOnce({ ...UPCOMING, status: 'cancelled' }).mockResolvedValueOnce([STARTED, { ...UPCOMING, status: 'cancelled' }])
  render(<SiteVisitsPanel projectId={7} />)
  const item = text => screen.getByText(text).closest('li')
  await screen.findByText('Meet at the gate.')
  expect(within(item('Meet at the gate.')).getByRole('button', { name: 'Mark completed' })).toBeTruthy()
  expect(within(item('Scheduled by Synthetic Designer')).queryByRole('button', { name: 'Mark completed' })).toBeNull()
  fireEvent.click(within(item('Scheduled by Synthetic Designer')).getByRole('button', { name: 'Cancel visit' }))
  await waitFor(() => expect(workflowRequest).toHaveBeenCalledWith('/projects/7/site-visits/2', { method: 'PATCH', body: { status: 'cancelled' } }))
  expect(await within(await waitFor(() => item('Scheduled by Synthetic Designer'))).findByText('Cancelled')).toBeTruthy()
})
