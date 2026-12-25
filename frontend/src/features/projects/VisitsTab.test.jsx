/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { VisitsTab } from './VisitsTab.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })
// Visit answers come in order; the Client's free times (T5.2) are a separate address.
function serve(visits, windows = []) {
  const answers = [...visits]
  workflowRequest.mockImplementation(async path => {
    if (path.endsWith('/availability')) return { windows: typeof windows === 'function' ? windows() : windows }
    const answer = answers.shift()
    if (answer instanceof Error) throw answer
    return answer
  })
}
const PROJECT = { id: 7, client_name: 'Carla' }
const calls = part => workflowRequest.mock.calls.filter(([path]) => path.includes(part))

const STARTED = { id: 1, scheduled_start: '2020-01-06T09:00:00', scheduled_end: '2020-01-06T11:00:00', status: 'scheduled', notes: 'Meet at the gate.', scheduled_by_name: 'Synthetic Admin' }
const UPCOMING = { id: 2, scheduled_start: '2099-01-06T13:00:00', scheduled_end: '2099-01-06T14:00:00', status: 'scheduled', notes: null, scheduled_by_name: 'Synthetic Designer' }

// T3.2 (panel items S21, S6): schedule future visits; complete only started ones.
it('schedules a visit and reloads the list', async () => {
  serve([[], UPCOMING, [UPCOMING]])
  const onChanged = vi.fn()
  render(<VisitsTab project={PROJECT} onChanged={onChanged}/>)
  expect(await screen.findByText('No site visits yet')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2099-01-06T13:00' } })
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2099-01-06T14:00' } })
  fireEvent.change(screen.getByLabelText(/Notes/), { target: { value: ' Bring the plan. ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Book the visit' }))
  await waitFor(() => expect(onChanged).toHaveBeenCalled())
  expect(workflowRequest).toHaveBeenCalledWith('/projects/7/site-visits', { method: 'POST', body: { scheduled_start: '2099-01-06T13:00', scheduled_end: '2099-01-06T14:00', notes: 'Bring the plan.' } })
  expect(await screen.findByText('Booked by Synthetic Designer')).toBeTruthy()
})

it('refuses an end that is not after the start without calling the server', async () => {
  serve([[]])
  render(<VisitsTab project={PROJECT} onChanged={() => {}}/>)
  await screen.findByText('No site visits yet')
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2099-01-06T13:00' } })
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2099-01-06T12:00' } })
  // The browser's own min check blocks a normal submit; submitting directly tests the page's check.
  fireEvent.submit(screen.getByRole('button', { name: 'Book the visit' }).closest('form'))
  expect((await screen.findByRole('alert')).textContent).toBe('The visit must end after it starts.')
  expect(calls('site-visits')).toHaveLength(1)
})

it('offers “Mark as done” only for a visit that has started, and cancels a visit after a yes', async () => {
  serve([[STARTED, UPCOMING], { ...UPCOMING, status: 'cancelled' }, [STARTED, { ...UPCOMING, status: 'cancelled' }]])
  render(<VisitsTab project={PROJECT} onChanged={() => {}}/>)
  const item = text => screen.getByText(text).closest('li')
  await screen.findByText(/^Meet at the gate\./)
  expect(within(item(/^Meet at the gate\./)).getByRole('button', { name: 'Mark as done' })).toBeTruthy()
  expect(within(item('Booked by Synthetic Designer')).queryByRole('button', { name: 'Mark as done' })).toBeNull()
  fireEvent.click(within(item('Booked by Synthetic Designer')).getByRole('button', { name: 'Cancel visit' }))
  const question = within(await screen.findByRole('alertdialog'))
  expect(calls('site-visits/2')).toHaveLength(0)
  fireEvent.click(question.getByRole('button', { name: 'Cancel visit' }))
  await waitFor(() => expect(workflowRequest).toHaveBeenCalledWith('/projects/7/site-visits/2', { method: 'PATCH', body: { status: 'cancelled' } }))
  expect(await within(await waitFor(() => item('Booked by Synthetic Designer'))).findByText('Cancelled')).toBeTruthy()
})

// T5.2: while the Client has free times, only those can be booked.
it('says that any time can be booked while the Client gave no free times', async () => {
  serve([[]])
  render(<VisitsTab project={PROJECT} onChanged={() => {}}/>)
  expect(await screen.findByText(/Carla has not given any free times/)).toBeTruthy()
  expect(screen.getByLabelText('From').max).toBe('')
})

it('limits the visit to the chosen free time and reloads the times after a refusal', async () => {
  const first = { starts_at: '2099-01-06T09:00:00', ends_at: '2099-01-06T12:00:00' }, second = { starts_at: '2099-01-08T13:00:00', ends_at: '2099-01-08T15:00:00' }
  let windows = [first, second]
  serve([[], Object.assign(new Error('The Client is not free for this whole visit.'), { status: 422 })], () => windows)
  render(<VisitsTab project={PROJECT} onChanged={() => {}}/>)
  const select = await screen.findByLabelText('When Carla is free')
  const limits = () => [screen.getByLabelText('From').min, screen.getByLabelText('To').max]
  expect(limits()).toEqual(['2099-01-06T09:00', '2099-01-06T12:00'])
  fireEvent.change(select, { target: { value: second.starts_at } })
  expect(limits()).toEqual(['2099-01-08T13:00', '2099-01-08T15:00'])
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2099-01-08T13:00' } })
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2099-01-08T14:00' } })
  windows = [first]
  fireEvent.click(screen.getByRole('button', { name: 'Book the visit' }))
  expect((await screen.findByRole('alert')).textContent).toContain('not free')
  await waitFor(() => expect(within(screen.getByLabelText('When Carla is free')).getAllByRole('option')).toHaveLength(1))
  expect(limits()).toEqual(['2099-01-06T09:00', '2099-01-06T12:00'])
})
