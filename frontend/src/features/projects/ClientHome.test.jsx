/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { timeRange } from './availabilityTimes.js'
import { ClientHome } from './ClientHome.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const base = { created_at: '2026-12-20T00:00:00', allocated_budget: '90000', assigned_designer_name: null, requested_designer_name: null, latest_quotation: null, plan_can_decide: false, next_site_visit: null }
const quote = { version: 1, amount: '1000.00', currency: 'PHP', published_at: '2026-12-21T09:00:00', can_decide: true, final_bid: false, decision: null }
const show = projects => { workflowRequest.mockResolvedValue(projects); render(<ClientHome user={{ display_name: 'Nina Synthetic' }}/>) }

it('puts what needs an answer first, with one main button for the page', async () => {
  show([{ ...base, id: 1, name: 'Waiting house', workflow_stage: 'submitted' }, { ...base, id: 2, name: 'Quoted shop', workflow_stage: 'for_quotation', latest_quotation: quote },
    { ...base, id: 3, name: 'Returned office', workflow_stage: 'returned_to_client', return_note: 'Add the address.' }])
  const yours = within(await screen.findByRole('region', { name: 'Waiting for you' }))
  expect(yours.getByRole('link', { name: 'See the quotation: Quoted shop' }).getAttribute('href')).toBe('#/app/projects/2')
  expect(yours.getByRole('link', { name: 'Fix the request: Returned office' }).getAttribute('href')).toBe('#/app/projects/3')
  expect(within(screen.getByRole('region', { name: 'Waiting for VED' })).getAllByRole('link').map(link => link.textContent)).toEqual(['Open project'])
  expect(screen.getAllByRole('link').filter(link => link.dataset.variant === 'default')).toHaveLength(1)
})

// T3.2 and T5.2: the next visit, and the way to the free times.
it('lists booked visits and says so when there is none', async () => {
  show([{ ...base, id: 7, name: 'Visited house', workflow_stage: 'site_visit_scheduled', next_site_visit: { scheduled_start: '2099-01-06T13:00:00', scheduled_end: '2099-01-06T14:00:00' } }, { ...base, id: 8, name: 'Other house', workflow_stage: 'submitted' }])
  const visits = within(await screen.findByRole('region', { name: 'Site visits' }))
  expect(visits.getByText(timeRange('2099-01-06T13:00:00', '2099-01-06T14:00:00'))).toBeTruthy()
  expect(visits.getByRole('link', { name: 'Your free times for Visited house' }).getAttribute('href')).toBe('#/app/projects/7/visits')
  expect(visits.getByText(/^No visit is booked for your other projects\./)).toBeTruthy()
})

it('starts a new Client with their first request', async () => {
  show([])
  expect(await screen.findByRole('heading', { name: 'Welcome, Nina' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Start a request' }).getAttribute('href')).toBe('#/app/projects/new')
  expect(screen.getByText('VED checks your request')).toBeTruthy()
})

it('can load the list again after a problem', async () => {
  workflowRequest.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([{ ...base, id: 1, name: 'Waiting house', workflow_stage: 'completed' }])
  render(<ClientHome/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('region', { name: 'Finished projects' })).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Site visits' })).toBeNull()
})
