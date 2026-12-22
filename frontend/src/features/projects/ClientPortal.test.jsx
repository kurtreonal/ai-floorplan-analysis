/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { ClientPortal } from './ClientPortal.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../viewer-3d/Viewer3DCanvas.jsx', () => ({ Viewer3DCanvas: () => null }))
vi.mock('../detection-review/DemoInterpretationCanvas.jsx', () => ({ DemoInterpretationCanvas: () => null }))
vi.mock('../estimation/PDFExportButton.jsx', () => ({ PDFExportButton: ({ decision }) => <span>PDF decision: {decision?.decision || 'none'}</span> }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const QUOTE = { id: 3, version: 1, amount: '1000.00', currency: 'PHP', valid_until: null, scope_summary: 'After our talk.', decision: null, can_decide: true, closed_reason: null, agreed_price: false, final_bid: false }
const PROJECT = { id: 5, name: 'Synthetic house', location: 'Quezon City', created_at: '2026-12-20T00:00:00Z', allocated_budget: '90000', approved_bom: null, approved: false, intake_status: 'pending_admin', workflow_stage: 'for_quotation', latest_quotation: QUOTE }
const missing = () => Promise.reject(Object.assign(new Error('Admin has not approved a layout for this project yet.'), { status: 404 }))
const serve = routes => workflowRequest.mockImplementation(path => { const answer = routes[path]; return typeof answer === 'function' ? answer() : Promise.resolve(answer) })

// T4.2: an early quotation comes before any published plan, so the project must still open.
it('opens a project that only has a quotation, and reloads it after a decision', async () => {
  let quotations = [QUOTE]
  serve({ '/client/projects': [PROJECT], '/client/projects/5/publication': missing, '/client/projects/5/quotations': () => Promise.resolve(quotations),
    '/projects/5/client-decisions': () => { quotations = [{ ...QUOTE, can_decide: false, decision: { decision: 'approved', reason: null, decided_at: '2026-12-22T09:00:00' } }]; return Promise.resolve({}) } })
  render(<ClientPortal/>)
  expect(await screen.findByText('Waiting for your decision: quotation')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'View quotation' }))
  expect(await screen.findByRole('article', { name: 'Quotation version 1' })).toBeTruthy()
  expect(screen.getByText('VED has not published a plan for this project yet.')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Approve quotation version 1' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm approval' }))
  expect(await screen.findByText(/^Approved on /)).toBeTruthy()
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Approve quotation version 1' })).toBeNull())
})

it('shows why a decision was refused beside the reloaded version, and gives the PDFs the decision', async () => {
  const plan = id => ({ project: { id: 5, name: 'Synthetic house' }, approved_at: '2026-12-22T08:00:00', publication_id: id, can_decide: true, decision: null, layouts: [],
    estimate: { kind: 'approved_bom', currency: 'PHP', totals: { PHP: id === 90 ? '600.00' : '900.00' }, items: [] } })
  let shown = plan(90)
  serve({ '/client/projects': [{ ...PROJECT, approved: true, latest_quotation: null, plan_can_decide: true }], '/client/projects/5/publication': () => Promise.resolve(shown),
    '/client/projects/5/quotations': [], '/client/projects/5/bid-summary': null,
    '/projects/5/client-decisions': () => { shown = { ...plan(91), can_decide: false, decision: { decision: 'approved', reason: null, decided_at: '2026-12-22T09:00:00' } }; return Promise.reject(Object.assign(new Error('VED has updated this plan or its costs.'), { status: 409 })) } })
  render(<ClientPortal/>)
  fireEvent.click(await screen.findByRole('button', { name: 'View project' }))
  expect(await screen.findAllByText('PDF decision: none')).toHaveLength(2)
  fireEvent.click(await screen.findByRole('button', { name: 'Approve the plan and its costs' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm approval' }))
  expect(await screen.findAllByText('PDF decision: approved')).toHaveLength(2)
  expect(screen.getByRole('alert').textContent).toBe('VED has updated this plan or its costs.')
})
