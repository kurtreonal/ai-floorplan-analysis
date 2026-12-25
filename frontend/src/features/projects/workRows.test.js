import { beforeEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { listProjects } from '../../api/projects.js'
import { loadRows, projectRow, projectTasks, waitingLine } from './workRows.js'
import { loadCosts, loadWorkflow } from './useProjectPage.js'
import { loadPlans } from './useProjectPlans.js'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../api/projects.js', () => ({ listProjects: vi.fn() }))
vi.mock('./useProjectPage.js', () => ({ loadCosts: vi.fn(), loadWorkflow: vi.fn() }))
vi.mock('./useProjectPlans.js', () => ({ loadPlans: vi.fn() }))

const project = (id, workflow_stage, more) => ({ id, name: `House ${id}`, client_name: 'Carla', designer_name: 'Dan', intake_status: 'assigned', workflow_stage, created_at: '2026-12-01T09:00:00', updated_at: `2026-12-${10 + id}T09:00:00`, blueprint_availability: 'available_now', service_scopes: [], ...more })
const request = (id, stage, more) => project(id, stage, { intake_status: 'pending_admin', designer_name: null, ...more })
const NO_COSTS = { bids: null, quotations: null, decisions: null }
const plan = more => ({ id: 42, project_floor_id: 12, name: 'Ground floor', latest_job: { job_id: 31, status: 'completed' }, submission: null, ...more })
const line = row => [row.group, row.who, row.what]

describe('who a project waits for', () => {
  it.each([
    [request(1, 'submitted'), ['you', 'You', 'Check the request']], [request(1, 'returned_to_client'), ['Client', 'Client', 'Complete the request']],
    [request(1, 'for_validation'), ['you', 'You', 'Assign a designer']], [project(1, 'for_design'), ['Designer', 'Designer', 'Draw the plan']],
    [project(1, 'for_review'), ['you', 'You', 'Review the plan']], [project(1, 'for_approval'), ['Client', 'Client', 'Approve or reject the plan']],
    [project(1, 'client_rejected'), ['you', 'You', 'Send the plan back']], [project(1, 'in_progress'), ['work', 'Nobody', 'The work has started']], [project(1, 'completed'), ['work', 'Nobody', 'Finished']],
  ])('for an Admin: $workflow_stage', (item, expected) => expect(line(projectRow(item, 'ADMIN', { costs: NO_COSTS }))).toEqual(expected))

  it.each([
    ['for_design', [plan({ submission: { status: 'returned', revision_number: 1 } })], ['you', 'You', 'Correct the plan']], ['for_design', [plan()], ['you', 'You', 'Finish the plan']],
    ['for_design', [], ['you', 'You', 'Add the floor plan']], ['for_design', null, ['you', 'You', 'Work on the plan']],
    ['for_design', [plan({ latest_job: { job_id: 31, status: 'processing' } })], ['others', 'The software', 'Read the plan']],
    ['for_review', [plan({ submission: { status: 'submitted', revision_number: 1 } })], ['others', 'VED', 'Check the plan']],
    ['for_approval', null, ['others', 'Client', 'Approve or reject the plan']], ['client_approved', null, ['others', 'VED', 'Set the final bid']], ['in_progress', null, ['work', 'Nobody', 'The work has started']],
  ])('for a Designer: %s with %j', (stage, plans, expected) => expect(line(projectRow(project(1, stage), 'DESIGNER', { costs: NO_COSTS, plans }))).toEqual(expected))

  it('asks an Admin for a review when another plan of the project was sent', () => {
    expect(line(projectRow(project(1, 'for_approval'), 'ADMIN', { sent: [{ revision_number: 1 }] }))).toEqual(['you', 'You', 'Review the plan'])
  })

  it('names nobody as the designer of a request, and fits on one line on a phone', () => {
    expect(projectRow(request(1, 'submitted', { designer_name: 'Reviewing Admin' }), 'ADMIN').designer).toBeNull()
    expect(waitingLine(projectRow(project(1, 'for_approval'), 'ADMIN'))).toBe('Client: approve or reject the plan')
    expect(waitingLine(projectRow(project(1, 'in_progress'), 'ADMIN'))).toBe('The work has started')
  })
})

describe('the tasks of an Admin', () => {
  it('puts the most urgent kind first, then the project that waited longest', () => {
    const rows = [request(4, 'for_validation'), project(3, 'for_review'), project(2, 'for_review'), project(5, 'for_design'), request(6, 'submitted')].map(item => projectRow(item, 'ADMIN', { costs: NO_COSTS }))
    expect(projectTasks(rows).map(task => `${task.title} ${task.name}`)).toEqual(['Check the request for House 6', 'Review the plan for House 2', 'Review the plan for House 3', 'Assign a designer to House 4'])
  })

  it('says who sent a plan, when, and their note', () => {
    const sent = [{ review_id: 31, revision_number: 2, decided_at: new Date().toISOString(), note: 'Kitchen is new.' }]
    const [task] = projectTasks([projectRow(project(1, 'for_review'), 'ADMIN', { sent })])
    expect(task).toMatchObject({ text: 'Dan sent version 2 today: “Kitchen is new.”', label: 'Review the plan', href: '#/app/admin/reviews?plan=31', projectHref: '#/app/projects/1' })
    // Two plans of one project: the list, so that none is missed.
    expect(projectTasks([projectRow(project(1, 'for_review'), 'ADMIN', { sent: [...sent, ...sent] })])[0]).toMatchObject({ text: 'Dan sent 2 plans.', href: '#/app/admin/reviews' })
  })

  it('describes a request, also when it has no details yet', () => {
    const today = new Date().toISOString()
    const text = more => projectTasks([projectRow(request(1, 'submitted', { created_at: today, ...more }), 'ADMIN')])[0].text
    expect(text({ service_category: 'renovation', service_scopes: ['electrical'] })).toBe('Carla sent it today. Renovation, electrical.')
    expect(text()).toBe('Carla sent it today.')
  })

  it('only opens the final bid, so nothing is published from the home page', () => {
    const costs = { bids: { approved_bom: { total: '600.00', currency: 'PHP', incomplete: false }, finalizations: [{ id: 1, quotation_id: 4, grand_total: '700.00', currency: 'PHP' }], current_finalization_id: 1 }, quotations: [{ id: 4, version: 1, published_at: null }], decisions: [] }
    expect(projectTasks([projectRow(project(1, 'client_approved'), 'ADMIN', { workflow: { stage: 'client_approved', history: [] }, costs })])[0]).toMatchObject({ title: 'Publish the final bid for', label: 'Open the final bid', href: '#/app/projects/1/costs' })
  })
})

describe('loading the rows', () => {
  beforeEach(() => { vi.resetAllMocks(); workflowRequest.mockResolvedValue([]); loadCosts.mockResolvedValue(NO_COSTS); loadWorkflow.mockResolvedValue(null); loadPlans.mockResolvedValue([plan()]) })
  const { signal } = new AbortController()

  it('asks an Admin’s details only where the step depends on them', async () => {
    listProjects.mockResolvedValue([project(2, 'for_design'), project(1, 'client_approved'), request(3, 'submitted')])
    workflowRequest.mockResolvedValue([{ project_id: 2, status: 'submitted', revision_number: 1 }, { project_id: 1, status: 'approved' }])
    expect((await loadRows('ADMIN', signal)).map(row => [row.name, row.key])).toEqual([['House 1', 'bid'], ['House 2', 'review'], ['House 3', 'request']])
    expect(loadCosts.mock.calls.map(([id]) => id)).toEqual([1])
    expect(loadPlans).not.toHaveBeenCalled()
  })

  it('never asks a Designer’s page for Admin data, and keeps a project whose plans can’t be read', async () => {
    listProjects.mockResolvedValue([project(1, 'for_design'), project(2, 'for_approval')])
    loadPlans.mockRejectedValue(new Error('down'))
    expect((await loadRows('DESIGNER', signal)).map(row => row.key)).toEqual(['plans', 'plan-sent'])
    expect(workflowRequest.mock.calls.map(([path]) => path)).toEqual(['/projects/1/client-decisions'])
  })

  it('fails as a whole when the projects can’t be read', async () => {
    listProjects.mockRejectedValue(new Error('down'))
    await expect(loadRows('ADMIN', signal)).rejects.toThrow('down')
  })
})
