/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { timeRange } from './availabilityTimes.js'
import { ClientAvailabilityButton } from './ClientAvailability.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const LIMITS = { min_minutes: 30, max_days_ahead: 365, max_upcoming: 30 }
const FREE = { id: 1, starts_at: '2099-01-06T09:00:00', ends_at: '2099-01-06T12:00:00', has_visit: false }
const BOOKED = { id: 2, starts_at: '2099-01-07T09:00:00', ends_at: '2099-01-07T12:00:00', has_visit: true }
const listing = (slots, more = {}) => ({ client_name: 'Synthetic Client', writable: true, slots, windows: [], limits: LIMITS, ...more })
const project = { id: 7, name: 'Synthetic project' }
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submit = () => fireEvent.submit(screen.getByRole('button', { name: 'Add time' }).closest('form'))

it('lets the Client add a time and remove one without a booked visit', async () => {
  workflowRequest.mockResolvedValueOnce(listing([BOOKED])).mockResolvedValueOnce(listing([FREE, BOOKED])).mockResolvedValueOnce(listing([BOOKED]))
  render(<ClientAvailabilityButton canEdit project={project}/>)
  expect(workflowRequest).not.toHaveBeenCalled() // nothing loads until it is opened
  fireEvent.click(screen.getByRole('button', { name: 'Your free times' }))
  expect(await screen.findByText('Site visit booked')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull()
  type('Date', '2099-01-06'); type('From', '09:00'); type('To', '12:00'); submit()
  const remove = await screen.findByRole('button', { name: `Remove ${timeRange(FREE.starts_at, FREE.ends_at)}` })
  // Local times as typed, with no time zone added.
  expect(workflowRequest).toHaveBeenCalledWith('/projects/7/availability', { method: 'POST', body: { starts_at: '2099-01-06T09:00', ends_at: '2099-01-06T12:00' } })
  expect(screen.getByLabelText('Date').value).toBe('')
  fireEvent.click(remove)
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull())
  expect(workflowRequest).toHaveBeenLastCalledWith('/projects/7/availability/1', { method: 'DELETE' })
})

it('checks past and reversed times before sending, and keeps the form when the server refuses', async () => {
  workflowRequest.mockResolvedValueOnce(listing([])).mockRejectedValueOnce(Object.assign(new Error('This overlaps a time you already added.'), { status: 422 }))
  render(<ClientAvailabilityButton canEdit project={project}/>)
  fireEvent.click(screen.getByRole('button', { name: 'Your free times' }))
  await screen.findByText(/have not added any times yet/)
  type('Date', '2020-01-06'); type('From', '09:00'); type('To', '12:00'); submit()
  expect((await screen.findByRole('alert')).textContent).toBe('Choose a time in the future.')
  type('Date', '2099-01-06'); type('To', '08:00'); submit()
  expect(screen.getByRole('alert').textContent).toBe('The time must end after it starts.')
  expect(workflowRequest).toHaveBeenCalledTimes(1)
  type('To', '12:00'); submit()
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('overlaps'))
  expect(screen.getByLabelText('Date').value).toBe('2099-01-06')
})

it('reloads the times when one can no longer be removed', async () => {
  workflowRequest.mockResolvedValueOnce(listing([FREE])).mockRejectedValueOnce(Object.assign(new Error('A site visit is booked in this time.'), { status: 409 })).mockResolvedValueOnce(listing([{ ...FREE, has_visit: true }]))
  render(<ClientAvailabilityButton canEdit project={project}/>)
  fireEvent.click(screen.getByRole('button', { name: 'Your free times' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Remove/ }))
  expect(await screen.findByText('Site visit booked')).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toContain('booked')
})

it('is read-only for the Admin and the Designer', async () => {
  workflowRequest.mockResolvedValueOnce(listing([FREE]))
  render(<ClientAvailabilityButton project={{ id: 7 }}/>)
  fireEvent.click(screen.getByRole('button', { name: 'Client’s free times' }))
  expect(await screen.findByText(timeRange(FREE.starts_at, FREE.ends_at))).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Remove|Add time/ })).toBeNull()
})

it('shows the end date only when a time runs past midnight', () => {
  expect(timeRange('2099-01-06T09:00:00', '2099-01-06T12:00:00').match(/2099/g)).toHaveLength(1)
  expect(timeRange('2099-01-06T22:00:00', '2099-01-07T02:00:00').match(/2099/g)).toHaveLength(2)
})
