/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { ReviewsPage } from './ReviewsPage.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../components/useMenuCounts.js', () => ({ refreshMenuCounts: vi.fn() }))

const ROW = { review_id: 31, revision_number: 2, latest_revision_number: 2, status: 'submitted', project_id: 5, project_name: 'Synthetic house', client_name: 'Carla Cruz', designer_name: 'Dan Reyes',
  floor_id: 6, floor_name: 'Ground floor', floor_plan_id: 7, floor_plan_name: 'Ground floor, power', processing_job_id: 8, message: null, note: 'The kitchen is new.', action_id: 90, decided_at: new Date().toISOString() }
const APPROVED = { ...ROW, review_id: 32, project_id: 9, project_name: 'Synthetic shop', status: 'approved', note: null, message: 'Good.', action_id: 91, latest_revision_number: 3 }
let rows
beforeEach(() => { rows = [ROW, APPROVED]; workflowRequest.mockImplementation((path, options) => { if (options?.method !== 'POST') return Promise.resolve(rows); rows = rows.filter(row => !path.endsWith(row.review_id)); return Promise.resolve({ status: 'returned' }) }) })
afterEach(() => { cleanup(); vi.resetAllMocks() })
const cells = row => within(row).getAllByRole('cell').map(cell => cell.textContent)

it('lists the plans that wait, each with its way in', async () => {
  render(<ReviewsPage/>)
  const row = (await screen.findByRole('rowheader', { name: /Synthetic house/ })).closest('tr')
  expect(cells(row).slice(0, 3)).toEqual(['Ground floor, power, version 2“The kitchen is new.”', 'Dan Reyes', 'Today'])
  expect(within(row).getByRole('link', { name: 'Review the plan for Synthetic house' }).getAttribute('href')).toBe('#/app/admin/reviews?plan=31')
  expect(within(row).getByRole('link', { name: 'Synthetic house' }).getAttribute('href')).toBe('#/app/projects/5')
  expect(screen.queryByText('Synthetic shop')).toBeNull()
  expect(within(screen.getByRole('navigation', { name: 'Reviews' })).getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([['Waiting for you1', '#/app/admin/reviews'], ['Approved1', '#/app/admin/reviews?show=approved']])
})

it('takes an approved plan back only with a comment', async () => {
  render(<ReviewsPage tab="approved"/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Take back the plan for Synthetic shop' }))
  const dialog = screen.getByRole('dialog', { name: 'Take back the plan for Synthetic shop?' })
  expect(dialog.textContent).toContain('Carla Cruz can no longer see the plan and its cost. Dan Reyes gets your comment and can change the plan.')
  expect(within(dialog).getByRole('button', { name: 'Keep it approved' })).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Take the plan back' }))
  const comment = within(dialog).getByLabelText('Comment for Dan Reyes')
  expect(within(dialog).getByText('Write a comment first.')).toBeTruthy()
  expect(document.activeElement).toBe(comment)
  expect(workflowRequest).toHaveBeenCalledTimes(1)
  fireEvent.change(comment, { target: { value: 'Move the panel.' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Take the plan back' }))
  expect(await screen.findByText('Synthetic shop is back with Dan Reyes. Carla Cruz can no longer see it.')).toBeTruthy()
  expect(workflowRequest).toHaveBeenCalledWith('/admin/draft-submissions/32', { method: 'POST', body: { approve: false, note: 'Move the panel.', expected_action_id: 91 } })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByText('No approved plans')).toBeTruthy()
  // Its button is gone with the row, so the keyboard goes on from the message.
  await waitFor(() => expect(document.activeElement.textContent).toContain('is back with Dan Reyes'))
})

it('says that the designer already works on a newer version', async () => {
  render(<ReviewsPage tab="approved"/>)
  const row = (await screen.findByRole('rowheader', { name: /Synthetic shop/ })).closest('tr')
  expect(within(row).getAllByText('Dan Reyes is working on version 3').length).toBeGreaterThan(0)
  expect(within(row).getAllByRole('link', { name: 'Ground floor, power, version 2' })[0].getAttribute('href')).toBe('#/app/admin/reviews?plan=32')
})

it('says so when nothing waits, and offers to try again after a failure', async () => {
  rows = []
  const { unmount } = render(<ReviewsPage/>)
  expect(await screen.findByText('No plan is waiting for you')).toBeTruthy()
  unmount()
  workflowRequest.mockRejectedValueOnce(new Error('down'))
  render(<ReviewsPage/>)
  expect((await screen.findByRole('alert')).textContent).toContain('The plans did not load')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No plan is waiting for you')).toBeTruthy()
})
