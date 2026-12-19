/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { AdminDraftReviews } from './AdminDraftReviews.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const ROW = { review_id: 31, revision_number: 2, latest_revision_number: 2, status: 'submitted', project_id: 5, project_name: 'Synthetic project',
  floor_id: 6, floor_name: 'Ground floor', floor_plan_id: 7, processing_job_id: 8, message: 'Submitted', action_id: 90 }
const route = (preview) => (path) => path === '/admin/draft-submissions' ? Promise.resolve([ROW])
  : path === '/admin/draft-submissions/31/bom' ? (preview instanceof Error ? Promise.reject(preview) : Promise.resolve(preview))
  : Promise.resolve({ status: 'approved' })

async function openApprove() {
  render(<AdminDraftReviews />)
  fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
}

describe('approve dialog BOM check (panel audit A-05, decision D2)', () => {
  it('shows the priced subtotal and warns about unpriced and unmeasured items without blocking approval', async () => {
    workflowRequest.mockImplementation(route({ total: '200.00', currency: 'PHP', totals: { PHP: '200.00' }, incomplete: true, estimated: false, item_count: 3, unpriced_count: 2, unmeasured_count: 1 }))
    await openApprove()
    expect(await screen.findByText(/Priced subtotal for this plan:/)).toBeTruthy()
    expect(screen.getByText(/200\.00/)).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('2 items without a price and 1 item not fully measured. These are not in the subtotal. The Client will see this as a priced subtotal.')
    fireEvent.change(screen.getByLabelText(/Comment for the Designer/), { target: { value: 'Approved with gaps noted.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve & send comment' }))
    await waitFor(() => expect(workflowRequest).toHaveBeenCalledWith('/admin/draft-submissions/31', expect.objectContaining({ method: 'POST' })))
  })

  it('shows a plain total and no warning when every item is priced and measured', async () => {
    workflowRequest.mockImplementation(route({ total: '450.00', currency: 'PHP', totals: { PHP: '450.00' }, incomplete: false, estimated: false, item_count: 1, unpriced_count: 0, unmeasured_count: 0 }))
    await openApprove()
    expect(await screen.findByText(/Total for this plan:/)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('still allows approval when the BOM check fails', async () => {
    workflowRequest.mockImplementation(route(new Error('Open the saved proposal in its workspace and save its current revision before publishing the BOM.')))
    await openApprove()
    expect(await screen.findByText(/The BOM could not be checked: .*You can still approve\./)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Comment for the Designer/), { target: { value: 'Ok.' } })
    expect(screen.getByRole('button', { name: 'Approve & send comment' }).disabled).toBe(false)
  })

  it('does not check the BOM when returning a proposal', async () => {
    workflowRequest.mockImplementation(route({}))
    render(<AdminDraftReviews />)
    fireEvent.click(await screen.findByRole('button', { name: 'Return' }))
    expect(screen.queryByLabelText('BOM check')).toBeNull()
    expect(workflowRequest).not.toHaveBeenCalledWith('/admin/draft-submissions/31/bom', expect.anything())
  })
})

describe('plans are named, not numbered (panel audit A-13)', () => {
  it('shows the plan name in the table and the decision dialog', async () => {
    workflowRequest.mockImplementation((path) => path === '/admin/draft-submissions'
      ? Promise.resolve([{ ...ROW, floor_plan_name: 'Ground floor – Power layout' }]) : Promise.resolve({ total: '0.00', totals: {}, item_count: 0 }))
    await openApprove()
    expect(screen.getAllByText('Ground floor – Power layout').length).toBe(1)
    expect(document.querySelector('.proposal-decision-form p').textContent).toBe('Synthetic project · Ground floor – Power layout · Revision 2')
    expect(document.body.textContent).not.toMatch(/Plan 7\b/)
  })

  it('falls back to the plan number when an older API sends no name', async () => {
    workflowRequest.mockImplementation(route({ total: '0.00', totals: {}, item_count: 0 }))
    await openApprove()
    expect(document.querySelector('.proposal-decision-form p').textContent).toBe('Synthetic project · Plan 7 · Revision 2')
  })
})
