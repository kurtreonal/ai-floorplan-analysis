/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { leaveNote } from '../../lib/leftNote.js'
import { ClientPortal } from './ClientPortal.jsx'
import { money } from './projectSteps.js'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../viewer-3d/PlanView3D.jsx', () => ({ PlanView3D: () => null }))
vi.mock('../detection-review/PlanCanvas.jsx', () => ({ PlanCanvas: () => null }))
vi.mock('../estimation/PDFExportButton.jsx', () => ({ PDFExportButton: ({ decision }) => <span>PDF decision: {decision?.decision || 'none'}</span> }))
vi.mock('../messages/ProjectMessagesPanel.jsx', () => ({ ProjectMessagesPanel: ({ focus }) => <p>Messages panel, {focus ? 'writing' : 'reading'}</p> }))
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn() })
afterEach(() => { cleanup(); vi.resetAllMocks(); window.location.hash = '' })

const QUOTE = { id: 3, version: 1, amount: '1000.00', currency: 'PHP', valid_until: null, scope_summary: 'After our talk.', published_at: '2026-12-21T09:00:00', decision: null, can_decide: true, closed_reason: null, agreed_price: false, final_bid: false }
const PROJECT = { id: 5, name: 'Synthetic house', location: 'Quezon City', created_at: '2026-12-20T00:00:00', allocated_budget: '90000', approved_bom: null, intake_status: 'pending_admin', workflow_stage: 'for_quotation', latest_quotation: null, plan_can_decide: false, assigned_designer_name: null, requested_designer_name: null, allowed_layout_types: ['power'] }
const REQUEST = { id: 5, name: 'Synthetic house', location: 'Quezon City', contact_number: '0917 555 0101', preferred_start_date: null, blueprint_availability: 'later', service_category: 'renovation', service_scopes: ['data'], allocated_budget: '90000.00', return_note: null, returned_at: null, terms_to_agree: null }
const YES = { decision: 'approved', reason: null, decided_at: '2026-12-22T09:00:00' }
const plan = (id, more = {}) => ({ project: { id: 5, name: 'Synthetic house' }, publication_id: id, can_decide: true, decision: null, layouts: [{ id: 'a', floor_id: 1, floor_name: 'Ground floor', version: 3, kind: 'old', geometry: null }], legend_artwork: {},
  estimate: { currency: 'PHP', totals: { PHP: '600.00' }, incomplete: false, budget_comparison: { allocated_budget: '90000.00', currency: 'PHP', remaining: '89400.00' }, items: [{ name: 'Outlet', quantity: '4', unit: 'pcs', unit_price: '150.00', cost: '600.00' }] }, ...more })
const refuse = (message, status) => Promise.reject(Object.assign(new Error(message), { status }))
const answers = {}
function serve(routes) {
  Object.keys(answers).forEach(key => delete answers[key])
  Object.assign(answers, { '/client/projects': [PROJECT], '/client/projects/5/request': REQUEST, '/client/projects/5/quotations': [], '/client/projects/5/publication': () => refuse('No plan yet.', 404), '/client/projects/5/bid-summary': null,
    '/client/projects/5/timeline': [], '/client/projects/5/files': [], '/client/projects/5/site-visits': [], '/projects/5/availability': { writable: true, slots: [], limits: { min_minutes: 30, max_days_ahead: 365 } } }, routes)
  workflowRequest.mockImplementation((path, options) => { const answer = answers[path]; return typeof answer === 'function' ? Promise.resolve().then(() => answer(options)) : Promise.resolve(answer) })
}
const open = (tab = 'overview', projectId = 5) => render(<ClientPortal user={{}} route={{ view: 'project', projectId, tab }}/>)
const tabs = () => within(screen.getByRole('navigation', { name: 'More about this project' })).getAllByRole('link').map(link => link.textContent)

// T4.2: an early quotation comes before any published plan, so the project must still open.
it('opens a project that only has a quotation, and keeps the answer on the page', async () => {
  serve({ '/client/projects': [{ ...PROJECT, latest_quotation: QUOTE }], '/client/projects/5/quotations': [QUOTE],
    '/projects/5/client-decisions': () => { const quotation = { ...QUOTE, can_decide: false, agreed_price: true, decision: YES }; answers['/client/projects/5/quotations'] = [quotation]; answers['/client/projects'] = [{ ...PROJECT, latest_quotation: quotation }]; return {} } })
  open()
  expect(await screen.findByRole('heading', { name: 'Decide on the quotation' })).toBeTruthy()
  expect(within(screen.getByRole('region', { name: 'Quotation 1' })).getByText(money(1000))).toBeTruthy()
  expect(tabs()).toEqual(['Messages', 'Visits', 'History'])
  fireEvent.click(screen.getByRole('button', { name: 'Approve' })); fireEvent.click(screen.getByRole('button', { name: 'Yes, approve' }))
  const done = await screen.findByRole('heading', { name: 'You approved the quotation' })
  await waitFor(() => expect(document.activeElement).toBe(done))
  expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
})

it('shows the plan, then its cost, then the decision, and gives the PDF the answer', async () => {
  serve({ '/client/projects': [{ ...PROJECT, intake_status: 'assigned', workflow_stage: 'for_approval', plan_can_decide: true }], '/client/projects/5/publication': plan(90),
    '/projects/5/client-decisions': () => { answers['/client/projects/5/publication'] = plan(91, { can_decide: false, decision: YES }); return refuse('VED has updated this plan or its costs.', 409) } })
  open()
  expect(await screen.findByText('PDF decision: none')).toBeTruthy()
  const [drawing, cost, decision] = ['The plan', 'Materials and cost', 'Your decision'].map(name => screen.getByRole('heading', { name }))
  expect(drawing.compareDocumentPosition(cost) & cost.compareDocumentPosition(decision) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getByRole('rowheader', { name: 'Under your budget' }).closest('tr').textContent).toContain(money(89400))
  fireEvent.click(screen.getByRole('button', { name: 'Approve' })); fireEvent.click(screen.getByRole('button', { name: 'Yes, approve' }))
  expect((await screen.findByText('VED has updated this plan or its costs.')).closest('[role=status],[role=alert]')).toBeTruthy()
  expect(await screen.findByText('PDF decision: approved')).toBeTruthy()
})

it('asks about the plan first, and keeps an open quotation in its own tab', async () => {
  serve({ '/client/projects': [{ ...PROJECT, intake_status: 'assigned', workflow_stage: 'for_approval', plan_can_decide: true, latest_quotation: QUOTE }], '/client/projects/5/publication': plan(90), '/client/projects/5/quotations': [QUOTE] })
  open('costs')
  expect(await screen.findByRole('heading', { name: 'Decide on the plan and its cost' })).toBeTruthy()
  expect(tabs()).toEqual(['Messages', 'Visits', 'Quotation', 'History'])
  expect(within(screen.getByRole('region', { name: 'Quotation 1' })).getByText('After our talk.')).toBeTruthy()
  expect(screen.getAllByRole('button', { name: 'Approve' })).toHaveLength(2)
})

it('says that nothing is left of the budget only when every price is known', async () => {
  const estimate = { ...plan(90).estimate, incomplete: true }
  serve({ '/client/projects': [{ ...PROJECT, intake_status: 'assigned', workflow_stage: 'for_approval', plan_can_decide: true }], '/client/projects/5/publication': plan(90, { estimate }) })
  open()
  expect(await screen.findByRole('rowheader', { name: 'Priced so far' })).toBeTruthy()
  expect(screen.queryByRole('rowheader', { name: 'Under your budget' })).toBeNull()
  cleanup()
  answers['/client/projects/5/publication'] = plan(90, { estimate: { ...estimate, budget_comparison: { ...estimate.budget_comparison, remaining: '-50.00' } } })
  open()
  expect((await screen.findByRole('rowheader', { name: 'Over your budget' })).closest('tr').textContent).toContain(money(50))
})

it('tells the Client when the number of wires in one conduit is an estimate', async () => {
  const estimate = { ...plan(90).estimate, conduit_fill_estimated: true }
  serve({ '/client/projects': [{ ...PROJECT, intake_status: 'assigned', workflow_stage: 'for_approval', plan_can_decide: true }], '/client/projects/5/publication': plan(90, { estimate }) })
  open()
  expect(await screen.findByText(/^The number of wires in one conduit is an estimate\./)).toBeTruthy()
})

it('shows the final bid beside the price agreed before', async () => {
  const bid = { ...QUOTE, id: 7, version: 2, amount: '1200.00', final_bid: true }, agreed = { ...QUOTE, can_decide: false, agreed_price: true, decision: YES }
  serve({ '/client/projects': [{ ...PROJECT, intake_status: 'assigned', workflow_stage: 'bid_finalized', latest_quotation: bid }], '/client/projects/5/publication': plan(90, { can_decide: false, decision: YES }), '/client/projects/5/quotations': [bid, agreed] })
  open()
  expect(await screen.findByRole('heading', { name: 'Decide on the final bid' })).toBeTruthy()
  expect(screen.getByRole('rowheader', { name: /^Quotation 1, agreed / }).closest('tr').textContent).toContain(money(1000))
  expect(screen.getByText(`${money(1000)} stays the agreed price unless you approve this bid.`)).toBeTruthy()
  expect(tabs()).toEqual(['Plan', 'Messages', 'Visits', 'Earlier quotations', 'History'])
  expect(screen.getByRole('heading', { name: 'The plan you approved' })).toBeTruthy()
})

it('has an address for every tab, and Message VED opens the messages', async () => {
  serve({})
  open('history')
  expect((await screen.findByRole('link', { name: 'History' })).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('link', { name: 'Visits' }).getAttribute('href')).toBe('#/app/projects/5/visits')
  expect(screen.getByText('Nothing has happened on this project yet.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Message VED' }))
  expect(window.location.hash).toBe('#/app/projects/5/messages')
})

it('does not open a project of someone else', async () => {
  serve({})
  open('overview', 6)
  expect((await screen.findByRole('alert')).textContent).toBe('It is not one of your projects, or VED removed it.')
  expect(workflowRequest.mock.calls.map(([path]) => path)).toEqual(['/client/projects'])
})

it('shows what was sent, and what came of the step before', async () => {
  leaveNote('Your request was sent to VED.')
  serve({ '/client/projects': [{ ...PROJECT, workflow_stage: 'submitted' }], '/client/projects/5/files': [{ id: 1, name: 'Pending floor 1', plans: [{ id: 2, display_name: null, name: 'Pending floor 1 – Power layout', original_filename: 'ground.pdf' }] }] })
  open()
  expect((await screen.findByText('ground.pdf')).textContent).toBe('ground.pdfFloor 1, Power layout')
  await waitFor(() => expect(document.activeElement.textContent).toBe('Your request was sent to VED.'))
  expect(screen.queryByRole('button', { name: 'Change these details' })).toBeNull()
})

// T3.1b (panel item S19): the Client corrects a returned request and sends it again.
const RETURNED = { ...PROJECT, workflow_stage: 'returned_to_client', return_note: 'Please add the address.', returned_by_name: 'Synthetic Admin', returned_at: '2026-12-22T09:00:00' }
const puts = () => workflowRequest.mock.calls.filter(([, options]) => options?.method === 'PUT')
it('corrects a returned request and sends it again', async () => {
  serve({ '/client/projects': [RETURNED], '/client/projects/5/request': options => { if (options?.method === 'PUT') answers['/client/projects'] = [{ ...PROJECT, workflow_stage: 'submitted' }]; return REQUEST } })
  open()
  expect(await screen.findByRole('heading', { name: '“Please add the address.”' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Change these details' }))
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Makati City' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
  expect(await screen.findByText('Your request was sent again.')).toBeTruthy()
  expect(puts()).toHaveLength(1)
  expect(puts()[0][1].body).toMatchObject({ name: 'Synthetic house', location: 'Makati City', allocated_budget: '90000.00', service_category: 'renovation', service_scopes: ['data'], blueprint_availability: 'later', terms_version: null })
})

// T2.2: a new agreement is needed only when the text changed since this request was sent.
it('asks to agree again when the process and terms changed, and keeps what was typed', async () => {
  let terms = { version: 2, body: 'Second text.' }
  serve({ '/client/projects': [RETURNED], '/client/projects/5/request': options => {
    if (options?.method !== 'PUT') return { ...REQUEST, terms_to_agree: terms }
    if (options.body.terms_version !== 2) return REQUEST
    terms = { version: 3, body: 'Third text.' }
    return Promise.reject(Object.assign(new Error('VED updated its process and terms.'), { status: 409, code: 'TERMS_NOT_AGREED' }))
  } })
  open()
  expect(await screen.findByText('Second text.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Change these details' }))
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Makati City' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
  expect(screen.getByText('Tick this box to send the request.')).toBeTruthy()
  expect(puts()).toHaveLength(0)
  fireEvent.click(screen.getByRole('checkbox', { name: /version 2/ })); fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
  expect(await screen.findByText('Third text.')).toBeTruthy()
  expect(screen.getByLabelText('Location').value).toBe('Makati City')
  expect(screen.getByRole('checkbox', { name: /version 3/ }).checked).toBe(false)
  fireEvent.click(screen.getByRole('checkbox', { name: /version 3/ })); fireEvent.click(screen.getByRole('button', { name: 'Send again' }))
  await waitFor(() => expect(puts().map(([, options]) => options.body.terms_version)).toEqual([2, 3]))
})
