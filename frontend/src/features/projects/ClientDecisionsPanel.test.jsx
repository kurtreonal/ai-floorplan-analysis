/* @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { ClientDecisionsPanel } from './ClientDecisionsPanel.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const BASE = { reason: null, decided_at: '2026-12-22T09:00:00', decided_by_name: 'Test Client', final_bid: false, amount: '600.00', currency: 'PHP', agreed_price: false, outdated: false }

// T4.1 (panel items S10, S12): the Admin sees who decided and when.
it('lists each decision with its subject, person, time and reason', async () => {
  workflowRequest.mockResolvedValueOnce([
    { ...BASE, id: 3, subject_type: 'quotation', subject_version: 2, decision: 'approved', final_bid: true, amount: '41294.40', agreed_price: true },
    { ...BASE, id: 2, subject_type: 'quotation', subject_version: 1, decision: 'rejected', reason: 'Too high.' },
    { ...BASE, id: 1, subject_type: 'publication', subject_version: 90, decision: 'approved', outdated: true },
  ])
  render(<ClientDecisionsPanel projectId={7} />)
  const final = (await screen.findByText(/^Final bid, quotation version 2 · /)).closest('li')
  expect(workflowRequest).toHaveBeenCalledWith('/projects/7/client-decisions', expect.anything())
  expect(within(final).getByText('Approved')).toBeTruthy()
  expect(within(final).getByText('Agreed price')).toBeTruthy()
  expect(within(final).getByText(/2026.* · Test Client/)).toBeTruthy()
  const rejected = screen.getByText(/^Quotation version 1 · /).closest('li')
  expect(within(rejected).getByText('Rejected')).toBeTruthy()
  expect(within(rejected).getByText('Too high.')).toBeTruthy()
  expect(within(rejected).queryByText('Agreed price')).toBeNull()
  const plan = screen.getByText(/^Approved plan and BOM · /).closest('li')
  expect(within(plan).getByText('For an earlier version of the plan or its costs')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})

it('says when there is no decision yet, and shows a load error', async () => {
  workflowRequest.mockResolvedValueOnce([])
  render(<ClientDecisionsPanel projectId={7} />)
  expect(await screen.findByText('The Client has not decided on anything yet.')).toBeTruthy()
  cleanup()
  workflowRequest.mockRejectedValueOnce(new Error('Could not load.'))
  render(<ClientDecisionsPanel projectId={7} />)
  expect((await screen.findByRole('alert')).textContent).toBe('Could not load.')
})

// T2.2: staff see that the Client agreed, to which version, when, and the exact text.
it('shows the agreement to the process and terms with its text', async () => {
  workflowRequest.mockResolvedValueOnce([{ ...BASE, id: 1, amount: null, currency: null, subject_type: 'process_terms', subject_version: 2, decision: 'approved', terms_body: 'Second text.' }])
  render(<ClientDecisionsPanel projectId={7} />)
  const row = within((await screen.findByText('Process and terms version 2')).closest('li'))
  expect(row.getByText('Agreed')).toBeTruthy()
  expect(row.getByText(/2026.* · Test Client/)).toBeTruthy()
  expect(row.getByText('Second text.').closest('details')).toBeTruthy()
})
