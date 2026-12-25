/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { ClientDecision } from './ClientDecision.jsx'
import { decisionWords } from './decisionWords.js'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const OPEN = { decision: null, can_decide: true, closed_reason: null }
const show = (item, kind = 'plan') => {
  const onDecided = vi.fn()
  render(<ClientDecision projectId={5} subject={{ subject_type: kind === 'plan' ? 'publication' : 'quotation', subject_id: 90 }} item={{ ...OPEN, ...item }} words={decisionWords(kind, { price: '₱600.00' })} onDecided={onDecided}/>)
  return onDecided
}
const press = name => fireEvent.click(screen.getByRole('button', { name }))

// T4.2 (panel items S10, S11): approve with one confirm step.
it('approves with one more step that says the answer is final', async () => {
  workflowRequest.mockResolvedValueOnce({ id: 1 })
  const onDecided = show()
  press('Approve')
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Approve the plan and its cost?' }))
  expect(screen.getByText(/You cannot change this answer later/)).toBeTruthy()
  expect(workflowRequest).not.toHaveBeenCalled()
  press('Yes, approve')
  await waitFor(() => expect(onDecided).toHaveBeenCalledWith())
  expect(workflowRequest.mock.calls).toEqual([['/projects/5/client-decisions', { method: 'POST', body: { subject_type: 'publication', subject_id: 90, decision: 'approved', reason: null } }]])
})

it('needs a reason to reject', async () => {
  workflowRequest.mockResolvedValueOnce({ id: 1 })
  const onDecided = show({}, 'bid')
  press('Reject')
  const reason = screen.getByLabelText('Your reason')
  expect(document.activeElement).toBe(reason)
  fireEvent.change(reason, { target: { value: '   ' } }); press('Reject the bid')
  expect(screen.getByText('Write why, so VED knows what to change.')).toBeTruthy()
  expect(workflowRequest).not.toHaveBeenCalled()
  fireEvent.change(reason, { target: { value: ' Over budget. ' } }); press('Reject the bid')
  await waitFor(() => expect(onDecided).toHaveBeenCalledWith())
  expect(workflowRequest).toHaveBeenCalledWith('/projects/5/client-decisions', { method: 'POST', body: { subject_type: 'quotation', subject_id: 90, decision: 'rejected', reason: 'Over budget.' } })
})

it('reloads with the message when the version changed, and keeps the question on other failures', async () => {
  workflowRequest.mockRejectedValueOnce(Object.assign(new Error('Try again later.'), { status: 503 })).mockRejectedValueOnce(Object.assign(new Error('VED has updated this plan or its costs.'), { status: 409 }))
  const onDecided = show()
  press('Approve'); press('Yes, approve')
  expect((await screen.findByRole('alert')).textContent).toBe('Try again later.')
  expect(onDecided).not.toHaveBeenCalled()
  press('Yes, approve')
  await waitFor(() => expect(onDecided).toHaveBeenCalledWith('VED has updated this plan or its costs.'))
  expect(await screen.findByRole('button', { name: 'Approve' })).toBeTruthy()
})

it('offers no answer on a decided or closed version, and says why', () => {
  show({ can_decide: false, decision: { decision: 'rejected', reason: 'Move the outlets.', decided_at: '2026-12-22T09:00:00' } })
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.getByText(/Move the outlets\./)).toBeTruthy()
  cleanup()
  show({ can_decide: false, closed_reason: 'This final bid was made from an earlier version.' }, 'bid')
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.getByText('This final bid was made from an earlier version.')).toBeTruthy()
})
