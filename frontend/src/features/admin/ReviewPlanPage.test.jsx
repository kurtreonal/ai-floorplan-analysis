/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { applicationDefaults } from '../../api/applicationDefaults.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { fetchProject } from '../../api/projects.js'
import { money } from '../projects/projectSteps.js'
import { ReviewPlanPage } from './ReviewPlanPage.jsx'

const drawn = vi.hoisted(() => ({ props: null }))
vi.mock('../../api/applicationDefaults.js', () => ({ applicationDefaults: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../api/projects.js', async original => ({ ...await original(), fetchProject: vi.fn() }))
vi.mock('../../components/useMenuCounts.js', () => ({ refreshMenuCounts: vi.fn() }))
vi.mock('../viewer-3d/PlanView3D.jsx', () => ({ PlanView3D: () => null }))
vi.mock('../detection-review/PlanCanvas.jsx', () => ({ PlanCanvas: props => { drawn.props = props; return null } }))

const ROW = { review_id: 31, revision_number: 2, latest_revision_number: 2, status: 'submitted', project_id: 5, project_name: 'Synthetic house', client_name: 'Carla Cruz', designer_name: 'Dan Reyes',
  floor_id: 6, floor_name: 'Ground floor', floor_plan_id: 7, floor_plan_name: 'Ground floor, power', processing_job_id: 8, message: null, note: null, action_id: 90, decided_at: new Date().toISOString() }
const symbol = (id, disposition) => ({ id, disposition, class_id: 1, class_name: 'Duplex outlet', symbol_legend_id: null, center: { x: 5, y: 5 }, bounds: { x: 4, y: 4, width: 2, height: 2 } })
const DRAFT = { walls: [], rooms: [], openings: [], observed_wiring: [], generated_wiring: [], symbols: [symbol('symbol-0001', 'accepted'), symbol('symbol-0002', 'accepted')] }
const PLAN = { project: { id: 5, name: 'Synthetic house' }, layouts: [{ id: 'review-31', floor_id: 6, floor_name: 'Ground floor', version: 2, kind: 'sent_draft', width: 100, height: 80, draft: DRAFT }], scores: { 'symbol-0001': .58, 'symbol-0002': .97 }, legend_artwork: {} }
const item = (name, unit_price, cost) => ({ name, quantity: '2', unit: 'pcs', unit_price, cost, currency: 'PHP' })
const BOM = { total: '200.00', currency: 'PHP', totals: { PHP: '200.00' }, incomplete: true, estimated: false, item_count: 3, unpriced_count: 1, unmeasured_count: 1, items: [item('Outlet', '100.00', '200.00'), item('Plate', null, null), item('Wire', '5.00', null)] }
const VISIT = { id: 1, status: 'completed' }
const refuse = (message, status) => Promise.reject(Object.assign(new Error(message), { status }))
let answers
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  answers = { '/admin/draft-submissions': [ROW], '/admin/draft-submissions/31/plan': PLAN, '/admin/draft-submissions/31/bom': BOM, '/projects/5/workflow': { stage: 'for_review', history: [] }, '/projects/5/site-visits': [VISIT] }
  workflowRequest.mockImplementation((path, options) => { const answer = answers[options?.method === 'POST' ? 'send' : path]; return typeof answer === 'function' ? Promise.resolve().then(() => answer(options)) : Promise.resolve(answer) })
  fetchProject.mockResolvedValue({ id: 5, name: 'Synthetic house', client_name: 'Carla Cruz', designer_name: 'Dan Reyes', intake_status: 'assigned' })
  applicationDefaults.mockResolvedValue({ settings: { require_site_visit_before_publication: true } })
})
afterEach(() => { cleanup(); vi.resetAllMocks() })
const open = () => render(<ReviewPlanPage reviewId={31}/>)
const button = name => screen.getByRole('button', { name })
const write = text => fireEvent.change(screen.getByLabelText('Comment for Dan Reyes'), { target: { value: text } })
const sent = () => workflowRequest.mock.calls.filter(([, options]) => options?.method === 'POST')

it('says where wires leave for another floor, on the drawing and below it', async () => {
  answers['/admin/draft-submissions/31/plan'] = { ...PLAN, layouts: [{ ...PLAN.layouts[0], passages: [{ x: 5, y: 5, floor_name: 'Basement' }] }] }
  open()
  await screen.findByRole('heading', { name: 'Devices' })
  expect(screen.getByRole('list', { name: 'Marks on the drawing' }).textContent).toContain('Wires go on to Basement')
  await waitFor(() => expect(drawn.props?.passages).toEqual([{ x: 5, y: 5, floor: 'Basement', text: 'To Basement' }]))
})
it('shows the plan that was sent, its cost, then the decision', async () => {
  document.documentElement.scrollTop = 900 // A long list, scrolled down.
  open()
  expect(document.documentElement.scrollTop).toBe(0)
  expect(await screen.findByRole('heading', { level: 1, name: 'Synthetic house' })).toBeTruthy()
  expect(screen.getByText('Carla Cruz. Ground floor, power, version 2, sent by Dan Reyes today.')).toBeTruthy()
  await screen.findByRole('heading', { name: 'Devices' })
  const parts = ['The plan', 'Devices', 'The software was unsure', 'Materials', 'Your decision'].map(name => screen.getByRole('heading', { name }))
  parts.slice(1).forEach((part, index) => expect(parts[index].compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
  expect(screen.getByRole('list', { name: 'Marks on the drawing' }).textContent).toContain('Duplex outlet')
  expect(screen.getByRole('link', { name: 'Open the full plan' }).getAttribute('href')).toContain('#/app/projects/5/')
  // The number on the drawing and the one in the list belong together.
  await waitFor(() => expect(drawn.props?.flags).toEqual({ 'symbol-0001': 1 }))
  expect(screen.getByText('Score 0.58. Dan Reyes confirmed it.')).toBeTruthy()
  fireEvent.click(button('Go to the decision'))
  expect(document.activeElement).toBe(parts.at(-1))
})

it('names the gaps in the cost and still lets the plan go (panel audit A-05, decision D2)', async () => {
  answers.send = { status: 'approved' }
  open()
  const materials = await screen.findByRole('region', { name: 'Materials' })
  expect(await within(materials).findByText('2 of 3 items with a price')).toBeTruthy()
  expect(within(materials).getByText(money(200))).toBeTruthy()
  expect(within(materials).getByText('1 item has no price. 1 part is not fully measured.')).toBeTruthy()
  expect(within(materials).queryByRole('table')).toBeNull()
  fireEvent.click(button('Show the material list'))
  expect(within(within(materials).getByRole('table')).getAllByRole('rowheader').map(cell => cell.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Plate')]))
  write('Approved with gaps noted.')
  fireEvent.click(button('Approve and send to the client'))
  const dialog = screen.getByRole('alertdialog', { name: 'Send the plan to Carla Cruz?' })
  expect(dialog.textContent).toContain(`The subtotal is ${money(200)}, and 1 item has no price yet, and 1 part is not fully measured.`)
  expect(sent()).toEqual([])
  answers['/admin/draft-submissions'] = [{ ...ROW, status: 'approved', message: 'Approved with gaps noted.', action_id: 91 }]
  answers['/projects/5/workflow'] = { stage: 'for_approval', history: [] }
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send it to Carla Cruz' }))
  expect(await screen.findByText('Approved today and sent to Carla Cruz')).toBeTruthy()
  expect(sent()).toEqual([['/admin/draft-submissions/31', { method: 'POST', body: { approve: true, note: 'Approved with gaps noted.', expected_action_id: 90 } }]])
  expect(screen.getByRole('heading', { name: 'The plan is with the client' })).toBeTruthy()
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Your decision' })))
  expect(button('Take the plan back')).toBeTruthy()
})

it('still allows approval when the cost can’t be checked', async () => {
  answers['/admin/draft-submissions/31/bom'] = () => refuse('Save the plan again first.', 409)
  open()
  expect((await screen.findByText(/The cost could not be checked/)).textContent).toBe('The cost could not be checked: Save the plan again first. You can still approve.')
  write('Ok.')
  expect(button('Approve and send to the client').disabled).toBe(false)
})

it('returns the plan at once, but never without a comment', async () => {
  answers.send = { status: 'returned' }
  open()
  fireEvent.click(await screen.findByRole('button', { name: 'Return to Dan Reyes' }))
  expect(screen.getByText('Write a comment first.')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByLabelText('Comment for Dan Reyes'))
  expect(sent()).toEqual([])
  write('Move the panel.')
  answers['/admin/draft-submissions'] = [] // A returned plan leaves the list.
  fireEvent.click(button('Return to Dan Reyes'))
  expect(await screen.findByText('Returned to Dan Reyes today')).toBeTruthy()
  expect(screen.getByText('The comment for Dan Reyes: “Move the panel.”')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'The plan is back with the designer' })).toBeTruthy()
  expect(sent()[0][1].body).toEqual({ approve: false, note: 'Move the panel.', expected_action_id: 90 })
})

it('keeps the comment when the server refuses', async () => {
  answers.send = () => refuse('The designer sent a newer version.', 409)
  open()
  await screen.findByLabelText('Comment for Dan Reyes')
  write('Good.')
  fireEvent.click(button('Approve and send to the client'))
  fireEvent.click(button('Send it to Carla Cruz'))
  expect(await screen.findByText('The designer sent a newer version.')).toBeTruthy()
  fireEvent.click(button('Not yet'))
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  expect(screen.getByLabelText('Comment for Dan Reyes').value).toBe('Good.')
})

it.each([
  ['a completed visit', [VISIT], true, 'The site visit is completed, so the plan can go to the client.', false],
  ['no completed visit', [{ id: 1, status: 'scheduled' }], true, 'The plan cannot go to the client before a site visit is completed.', true],
  ['no visit when none is required', [], false, null, false],
])('with %s it says whether the plan can go', async (_, visits, required, words, blocked) => {
  answers['/projects/5/site-visits'] = visits
  applicationDefaults.mockResolvedValue({ settings: { require_site_visit_before_publication: required } })
  open()
  await screen.findByRole('button', { name: 'Return to Dan Reyes' })
  if (words) expect(await screen.findByText(words, { exact: false })).toBeTruthy()
  else { await waitFor(() => expect(applicationDefaults).toHaveBeenCalled()); expect(screen.queryByText(/site visit/)).toBeNull() }
  expect(button('Approve and send to the client').disabled).toBe(blocked)
  expect(button('Return to Dan Reyes').disabled).toBe(false)
})

it('says so when the plan no longer waits, or did not load', async () => {
  answers['/admin/draft-submissions'] = []
  const { unmount } = open()
  expect(await screen.findByText('This plan is not waiting for you')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'All reviews' }).getAttribute('href')).toBe('#/app/admin/reviews')
  unmount()
  answers['/admin/draft-submissions'] = () => refuse('down', 503)
  open()
  expect((await screen.findByRole('alert')).textContent).toContain('This plan did not load')
})

it('can be decided without the drawing, and warns to look at it first', async () => {
  answers['/admin/draft-submissions/31/plan'] = () => refuse('Unreadable.', 422)
  open()
  expect(await screen.findByText('The drawing did not load')).toBeTruthy()
  expect(button('Approve and send to the client').disabled).toBe(false)
})

it('says which version “the full plan” opens when the designer went on', async () => {
  answers['/admin/draft-submissions'] = [{ ...ROW, latest_revision_number: 4 }]
  open()
  expect(await screen.findByText('Dan Reyes is working on version 4. “Open the full plan” shows that one.')).toBeTruthy()
})
