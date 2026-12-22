/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { ClientApprovals } from './ClientApprovals.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const peso = value => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'PHP' }).format(value)
const OPEN = { decision: null, can_decide: true, closed_reason: null, agreed_price: false, final_bid: false, currency: 'PHP', valid_until: null }
const PLAN = { publication_id: 90, decision: null, can_decide: true, layouts: [{ id: 'review-1', floor_id: 1, floor_name: 'Ground floor', version: 3 }],
  estimate: { totals: { PHP: '600.00' }, incomplete: false, budget_comparison: { allocated_budget: '90000.00', currency: 'PHP', estimated_total: '600.00', remaining: '89400.00', over_budget: '0', status: 'within_budget', incomplete: false } } }
const BID = { ...OPEN, id: 7, version: 7, amount: '41294.40', final_bid: true, scope_summary: 'Final bid from the approved BOM.' }
const AGREED = { ...OPEN, id: 6, version: 6, amount: '36002.40', scope_summary: 'First offer.', can_decide: false, agreed_price: true, decision: { decision: 'approved', reason: null, decided_at: '2026-12-22T09:00:00' } }
const show = (props, onDecided = vi.fn()) => { render(<ClientApprovals projectId={5} publication={null} quotations={[]} onDecided={onDecided} {...props}/>); return onDecided }

// T4.2 (panel items S10, S11): the figures to check, then approve with one confirm step.
it('shows both open decisions apart, with the plans, budget and amounts from the backend', () => {
  show({ publication: PLAN, quotations: [BID, AGREED] })
  const plan = within(screen.getByRole('article', { name: 'Plan and costs' }))
  expect(plan.getByText('Ground floor · Version 3')).toBeTruthy()
  expect(within(plan.getByRole('region', { name: 'Budget comparison' })).getByText(peso(90000))).toBeTruthy()
  const bid = within(screen.getByRole('article', { name: 'Final bid (quotation version 7)' }))
  expect(bid.getByText(peso(41294.4))).toBeTruthy()
  expect(bid.getByText(/^You agreed to .*36,002\.40 \(version 6\) earlier\./)).toBeTruthy()
  expect(screen.getAllByText('Waiting for your decision')).toHaveLength(2)
  expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual([
    'Approve the plan and its costs', 'Reject the plan and its costs', 'Approve the final bid', 'Reject the final bid'])
  expect(screen.getByText(/^Approved on .* · Agreed price$/)).toBeTruthy()
})

it('approves with one confirm step that says the decision is final', async () => {
  workflowRequest.mockResolvedValueOnce({ id: 1 })
  const onDecided = show({ publication: PLAN })
  fireEvent.click(screen.getByRole('button', { name: 'Approve the plan and its costs' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Approve the plan and its costs?' }))
  expect(dialog.getByText(/You can't change it afterwards/)).toBeTruthy()
  expect(workflowRequest).not.toHaveBeenCalled()
  fireEvent.click(dialog.getByRole('button', { name: 'Confirm approval' }))
  await waitFor(() => expect(onDecided).toHaveBeenCalledWith(''))
  expect(workflowRequest.mock.calls).toEqual([['/projects/5/client-decisions', { method: 'POST', body: { subject_type: 'publication', subject_id: 90, decision: 'approved', reason: null } }]])
})

it('needs a reason to reject', async () => {
  workflowRequest.mockResolvedValueOnce({ id: 1 })
  const onDecided = show({ quotations: [BID] })
  fireEvent.click(screen.getByRole('button', { name: 'Reject the final bid' }))
  const reason = screen.getByLabelText('Reason for VED')
  fireEvent.change(reason, { target: { value: '   ' } })
  fireEvent.submit(reason.closest('form'))
  expect(screen.getByRole('alert').textContent).toBe('Tell VED why you are rejecting this.')
  expect(workflowRequest).not.toHaveBeenCalled()
  fireEvent.change(reason, { target: { value: ' Over budget. ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Confirm rejection' }))
  await waitFor(() => expect(onDecided).toHaveBeenCalledWith(''))
  expect(workflowRequest).toHaveBeenCalledWith('/projects/5/client-decisions', { method: 'POST', body: { subject_type: 'quotation', subject_id: 7, decision: 'rejected', reason: 'Over budget.' } })
})

it('reloads with the message when the version changed, and keeps the dialog on other failures', async () => {
  workflowRequest.mockRejectedValueOnce(Object.assign(new Error('Try again later.'), { status: 503 }))
    .mockRejectedValueOnce(Object.assign(new Error('VED has updated this plan or its costs.'), { status: 409 }))
  const onDecided = show({ publication: PLAN })
  fireEvent.click(screen.getByRole('button', { name: 'Approve the plan and its costs' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm approval' }))
  expect((await screen.findByRole('alert')).textContent).toBe('Try again later.')
  expect(onDecided).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirm approval' }))
  await waitFor(() => expect(onDecided).toHaveBeenCalledWith('VED has updated this plan or its costs.'))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('offers no decision on a decided or closed version, and says why', () => {
  show({ publication: { ...PLAN, can_decide: false, decision: { decision: 'rejected', reason: 'Move the outlets.', decided_at: '2026-12-22T09:00:00' } },
    quotations: [{ ...BID, can_decide: false, closed_reason: 'This final bid was made from an earlier version.' }] })
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.getByText(/^Rejected on /)).toBeTruthy()
  expect(screen.getByText('Move the outlets.')).toBeTruthy()
  expect(screen.getByText('This final bid was made from an earlier version.')).toBeTruthy()
})
