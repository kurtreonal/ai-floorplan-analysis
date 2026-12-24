/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { listFloorPlans } from '../../api/floorPlans.js'
import { listProcessingJobs } from '../../api/processingJobs.js'
import { listProjectFloors } from '../../api/projectFloors.js'
import { fetchProject, ProjectApiError, updateProject } from '../../api/projects.js'
import { ProjectDetailPage } from './ProjectDetailPage.jsx'

vi.mock('../../api/projects.js', async () => ({ ...await vi.importActual('../../api/projects.js'), fetchProject: vi.fn(), updateProject: vi.fn() }))
vi.mock('../../api/floorPlans.js', async () => ({ ...await vi.importActual('../../api/floorPlans.js'), listFloorPlans: vi.fn() }))
vi.mock('../../api/projectFloors.js', async () => ({ ...await vi.importActual('../../api/projectFloors.js'), listProjectFloors: vi.fn() }))
vi.mock('../../api/processingJobs.js', async () => ({ ...await vi.importActual('../../api/processingJobs.js'), listProcessingJobs: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../messages/ProjectMessagesButton.jsx', () => ({ ProjectMessagesButton: ({ project }) => <button type="button">Messages for {project.id}</button> }))

const PROJECT = { id: 7, name: 'Test house', client_id: 5, client_name: 'Carla', owner_id: 6, designer_name: 'Dan', location: 'Test town', contact_number: '0000000', allocated_budget: '1000.00', service_category: 'renovation', service_scopes: ['electrical', 'data'],
  preferred_start_date: null, blueprint_availability: 'later', intake_status: 'assigned', designer_instructions: 'Use the old panel.', details_revision: 'rev', created_at: '2026-12-01T09:00:00' }
const REQUEST = { ...PROJECT, owner_id: 1, designer_name: null, intake_status: 'pending_admin', designer_instructions: null, preferred_designer_id: 8, preferred_designer_name: 'Dina' }
const LISTED = [{ key: 'name', label: 'Project name', complete: true }, { key: 'floor_plans', label: 'Floor-plan files', complete: true }]
const BOM = { total: '600.00', currency: 'PHP', incomplete: false }
const BID = { id: 1, quotation_id: 4, currency: 'PHP', grand_total: '900.00', finalized_at: '2026-12-22T09:00:00' }
const ACCOUNTS = [[6, 'DESIGNER', 'Dan'], [8, 'DESIGNER', 'Dina'], [5, 'CLIENT', 'Carla']].map(([id, role, label]) => ({ id, role, label, username: `user${id}`, disabled: false }))

let server // What the server knows; each test changes it.
const button = name => screen.queryByRole('button', { name })
const press = name => fireEvent.click(screen.getByRole('button', { name }))
const writes = () => workflowRequest.mock.calls.filter(([, options]) => options?.method).map(([path, { method, body }]) => [method, path, body])
const card = () => within(screen.getByRole('region', { name: /^(Next step|Status)$/ }))
async function show(role = 'ADMIN', props) {
  const view = render(<ProjectDetailPage projectId={7} session={{ user: { id: 1, role } }} {...props}/>)
  await screen.findByRole('heading', { name: PROJECT.name }); await act(async () => {})
  return { ...view, tab: tab => view.rerender(<ProjectDetailPage projectId={7} session={{ user: { id: 1, role } }} {...props} tab={tab}/>) }
}
async function openMore(item) {
  fireEvent.keyDown(button('More'), { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: item }))
}
beforeEach(() => {
  server = { project: PROJECT, workflow: { stage: 'for_design', label: 'For design', history: [], checklist: [], allowed_next: [{ stage: 'for_review', label: 'For review' }] },
    'bid-finalizations': { approved_bom: null, finalizations: [], current_finalization_id: null }, quotations: [], 'client-decisions': [], '/admin/accounts': ACCOUNTS }
  fetchProject.mockImplementation(async () => server.project)
  workflowRequest.mockImplementation(async (path, options) => options?.method ? {} : server[path] ?? server[path.replace('/projects/7/', '')] ?? null)
  listProjectFloors.mockResolvedValue([]); listFloorPlans.mockResolvedValue([]); listProcessingJobs.mockResolvedValue([])
})
afterEach(() => { cleanup(); vi.resetAllMocks(); window.location.hash = '' })

describe('opening a project', () => {
  it('says that it is loading, then shows the name, client, place and progress', async () => {
    render(<ProjectDetailPage projectId={7} session={{ user: { role: 'DESIGNER' } }}/>)
    expect(screen.getByRole('status').textContent).toBe('Loading project details…')
    expect(await screen.findByRole('heading', { name: 'Test house' })).toBeTruthy()
    expect(fetchProject).toHaveBeenCalledWith(7, { signal: expect.any(AbortSignal) })
    expect(screen.getByText('Carla, Test town')).toBeTruthy()
    const steps = within(screen.getByRole('list', { name: 'Project progress' })).getAllByRole('listitem')
    expect(steps.map(step => step.children[1].textContent)).toEqual(['Request', 'Design', 'Approval', 'Final bid', 'Work'])
    expect(steps[1].getAttribute('aria-current')).toBe('step')
    expect(button('Messages for 7')).toBeTruthy()
  })

  it.each([[404, 'The requested project was not found.'], [403, 'You do not have access to this project.'], [503, 'Project details are temporarily unavailable.']])('shows a safe message for status %s', async (status, message) => {
    fetchProject.mockRejectedValue(new ProjectApiError('private details', status))
    render(<ProjectDetailPage projectId={999999} session={{ user: { role: 'DESIGNER' } }}/>)
    expect((await screen.findByRole('alert')).textContent).toBe(message)
    expect(screen.getByRole('link', { name: 'Back to Home' }).getAttribute('href')).toBe('#/app')
    expect(screen.queryByText('private details')).toBeNull()
  })

  it('asks for nothing when the address is wrong', () => {
    render(<ProjectDetailPage projectId={null}/>)
    expect(screen.getByRole('alert').textContent).toBe('The project address is invalid.')
    expect(fetchProject).not.toHaveBeenCalled()
  })

  it('goes to sign-in when the session ended', async () => {
    fetchProject.mockRejectedValue(new ProjectApiError('private', 401))
    render(<ProjectDetailPage projectId={7} session={{ user: { role: 'DESIGNER' } }}/>)
    await waitFor(() => expect(window.location.hash).toBe('#/signin?reason=session-expired'))
  })

  it('stops showing a project that the person may no longer open', async () => {
    server.project = { ...PROJECT, designer_name: 'Dan' }; server.workflow.stage = 'client_rejected'
    await show()
    fetchProject.mockRejectedValue(new ProjectApiError('private', 403))
    press('Send it back to the designer')
    expect(await screen.findByText('You do not have access to this project.')).toBeTruthy()
    expect(screen.queryByText('Carla, Test town')).toBeNull()
  })
})

describe('the tabs', () => {
  it('each have their own address, and the open one is marked', async () => {
    const page = await show('ADMIN', { tab: 'visits' })
    const tabs = within(screen.getByRole('navigation', { name: 'Project' })).getAllByRole('link')
    expect(tabs.map(tab => [tab.textContent, tab.getAttribute('href')])).toEqual([['Overview', '#/app/projects/7'], ['Plans', '#/app/projects/7/plans'], ['Costs', '#/app/projects/7/costs'], ['Visits', '#/app/projects/7/visits'], ['History', '#/app/projects/7/history']])
    expect(tabs.map(tab => tab.getAttribute('aria-current'))).toEqual([null, null, null, 'page', null])
    expect(screen.getByRole('heading', { name: 'Site visits' })).toBeTruthy()
    page.tab('history')
    expect(screen.getByText('Nothing has been recorded for this project yet.')).toBeTruthy()
    page.tab('plans')
    expect(screen.getByText('No floors yet')).toBeTruthy()
    // One page for the whole project: changing tabs does not load it again.
    expect(fetchProject).toHaveBeenCalledTimes(1)
  })
})

describe('for a Designer', () => {
  it('shows what the client asked for and the instructions, and nothing to manage', async () => {
    await show('DESIGNER')
    expect(screen.getByRole('link', { name: 'My work' }).getAttribute('href')).toBe('#/app')
    expect(screen.getByRole('heading', { name: 'What Carla asked for' })).toBeTruthy()
    expect(screen.getByText('Electrical and data')).toBeTruthy()
    expect(screen.getByText('Use the old panel.')).toBeTruthy()
    for (const name of ['More', 'Edit project details', 'Change the designer', 'Change the client', 'Save instructions']) expect(button(name)).toBeNull()
    expect(workflowRequest.mock.calls.some(([path]) => /bid-finalizations|admin/.test(path))).toBe(false)
  })

  it('opens the upload form from the next step', async () => {
    server.project = { ...PROJECT, blueprint_availability: 'available_now' }
    listProjectFloors.mockResolvedValue([{ id: 12, name: 'Ground floor', sort_order: 0 }])
    const page = await show('DESIGNER')
    const link = card().getByRole('link', { name: 'Add the floor plan' })
    expect(link.getAttribute('href')).toBe('#/app/projects/7/plans')
    fireEvent.click(link); page.tab('plans')
    expect(await screen.findByRole('heading', { name: 'Upload a plan' })).toBeTruthy()
    // It opens once: coming back later starts without the form.
    page.tab('overview'); page.tab('plans')
    expect(screen.queryByRole('heading', { name: 'Upload a plan' })).toBeNull()
  })
})

describe('a new request', () => {
  beforeEach(() => { server.project = REQUEST; server.workflow = { stage: 'submitted', label: 'Submitted', history: [{ stage: 'submitted', created_at: '2026-12-01T09:00:00' }], checklist: LISTED, allowed_next: [] } })

  // Required details, then accept or return with a note (T3.1, S19).
  it('can’t be accepted while a detail is missing, and goes back only with a note', async () => {
    server.workflow.checklist = [LISTED[0], { ...LISTED[1], complete: false }]
    await show()
    expect(screen.getByText(/^Still missing: floor-plan files\. You can accept/)).toBeTruthy()
    expect(button('Accept the request').disabled).toBe(true)
    press('Return it with the note')
    expect(screen.getByText('Write what is missing first.')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText(/^Note for Carla/))
    expect(writes()).toEqual([])
    fireEvent.change(screen.getByLabelText(/^Note for Carla/), { target: { value: ' Send the ground floor. ' } })
    server.workflow = { ...server.workflow, stage: 'returned_to_client', history: [...server.workflow.history, { stage: 'returned_to_client', note: 'Send the ground floor.', created_at: '2026-12-02T09:00:00' }] }
    press('Return it with the note')
    expect(await screen.findByRole('heading', { name: 'What you asked for' })).toBeTruthy()
    expect(writes()).toEqual([['POST', '/projects/7/workflow', { stage: 'returned_to_client', note: 'Send the ground floor.' }]])
    expect(card().getByText('Waiting for Carla')).toBeTruthy()
  })

  it('is accepted, then gets the designer the client asked for', async () => {
    await show()
    server.workflow = { ...server.workflow, stage: 'for_validation' }
    press('Accept the request')
    expect(await screen.findByRole('heading', { name: 'Who draws the plan?' })).toBeTruthy()
    expect(writes()).toEqual([['POST', '/projects/7/workflow', { stage: 'for_validation', note: null }]])
    expect((await screen.findByLabelText('Dina (asked for)')).checked).toBe(true)
    fireEvent.change(screen.getByLabelText(/^Instructions for the designer/), { target: { value: 'Keep the old panel.' } })
    server.project = { ...PROJECT, designer_name: 'Dina' }; server.workflow = { ...server.workflow, stage: 'for_design' }
    press('Assign the designer')
    expect(await screen.findByText('Dina draws the plan', { selector: 'h2' })).toBeTruthy()
    expect(writes()[1]).toEqual(['PUT', '/projects/7/assignment', { client_id: 5, designer_id: 8, designer_instructions: 'Keep the old panel.', expected_details_revision: 'rev' }])
  })

  it('shows the note and the reason when the server refuses', async () => {
    await show()
    workflowRequest.mockImplementation(async (path, options) => { if (options?.method) throw new Error('This request was already accepted.'); return null })
    press('Accept the request')
    expect(await screen.findByText('This request was already accepted.')).toBeTruthy()
  })

  it('lets the next step card go to the decision, from another tab too', async () => {
    const page = await show('ADMIN', { tab: 'visits' })
    press('Go to the decision')
    expect(window.location.hash).toBe('#/app/projects/7')
    page.tab('overview')
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Your decision' }))
  })

  it('has no decision for anyone but an Admin', async () => {
    await show('DESIGNER')
    expect(button('Accept the request')).toBeNull()
  })
})

describe('what an Admin manages', () => {
  it('keeps the rare actions in the More menu', async () => {
    await show()
    expect(screen.queryByText('Delete project')).toBeNull()
    fireEvent.keyDown(button('More'), { key: 'Enter' })
    expect((await screen.findAllByRole('menuitem')).map(item => item.textContent)).toEqual(['Edit project details', 'Move to another stage', 'Delete project'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete project' }))
    expect(await screen.findByRole('alertdialog', { name: 'Delete Test house?' })).toBeTruthy()
    press('Keep the project')
    await waitFor(() => expect(document.activeElement).toBe(button('More')))
  })

  it('shows the new stage after a move by hand', async () => {
    await show(); await openMore('Move to another stage')
    fireEvent.change(await screen.findByLabelText('Stage'), { target: { value: 'for_review' } })
    fireEvent.change(screen.getByLabelText('Why'), { target: { value: 'Fix' } })
    server.workflow = { ...server.workflow, stage: 'for_review' }
    press('Move the project')
    expect(await screen.findByRole('heading', { name: 'Check the plan' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('saves the instructions for the version it has', async () => {
    updateProject.mockResolvedValue({ ...PROJECT, designer_instructions: 'New text.', details_revision: 'next' })
    await show()
    expect(button('Save instructions').disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Instructions for the designer'), { target: { value: ' New text. ' } })
    press('Save instructions')
    await waitFor(() => expect(updateProject).toHaveBeenCalledWith(7, { designer_instructions: 'New text.', expected_details_revision: 'rev' }))
    await waitFor(() => expect(button('Save instructions').disabled).toBe(true))
  })

  it('opens the right form for the client and for the designer', async () => {
    await show()
    press('Change the designer')
    expect(await screen.findByRole('dialog', { name: 'Change the designer' })).toBeTruthy()
    press('Cancel'); press('Change the client')
    expect(await screen.findByRole('dialog', { name: 'Change the client' })).toBeTruthy()
  })
})

describe('the final steps of a project', () => {
  it('publishes the saved final bid from the card', async () => {
    server.workflow.stage = 'bid_finalized'
    server['bid-finalizations'] = { approved_bom: BOM, finalizations: [BID], current_finalization_id: 1 }
    server.quotations = [{ id: 4, version: 2, amount: '900.00', currency: 'PHP', source: 'bid_finalization', published_at: null, scope_summary: 'Final bid.' }]
    await show()
    server.quotations = [{ ...server.quotations[0], published_at: '2026-12-22T10:00:00' }]
    press('Publish the final bid')
    expect(await screen.findByRole('heading', { name: 'The final bid is with the client' })).toBeTruthy()
    expect(writes()).toEqual([['POST', '/projects/7/quotations/4/publish', undefined]])
  })

  it('points to the form when the costs are already open', async () => {
    server.workflow.stage = 'client_approved'; server['bid-finalizations'].approved_bom = BOM
    const page = await show()
    expect(card().getByRole('link', { name: 'Set the final bid' }).getAttribute('href')).toBe('#/app/projects/7/costs')
    page.tab('costs')
    expect(card().queryByRole('link')).toBeNull()
    expect(card().getByText(/Enter the floor area below, then save it\.$/)).toBeTruthy()
    await act(async () => {})
  })

  it('finishes the project only after a yes, and says when that fails', async () => {
    server.workflow.stage = 'in_progress'
    await show()
    press('Mark as finished')
    const question = within(await screen.findByRole('alertdialog', { name: 'Mark the project as finished?' }))
    expect(writes()).toEqual([])
    workflowRequest.mockImplementationOnce(async () => { throw new Error('Try again later.') })
    fireEvent.click(question.getByRole('button', { name: 'Mark as finished' }))
    expect(await question.findByText('Try again later.')).toBeTruthy()
    server.workflow = { ...server.workflow, stage: 'completed', history: [{ stage: 'completed', created_at: '2026-12-22T09:00:00' }] }
    fireEvent.click(question.getByRole('button', { name: 'Mark as finished' }))
    expect(await screen.findByRole('heading', { name: 'This project is finished' })).toBeTruthy()
    expect(writes()[1]).toEqual(['POST', '/projects/7/workflow', { stage: 'completed', note: null }])
  })
})
