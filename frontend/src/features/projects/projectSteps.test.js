import { describe, expect, it } from 'vitest'
import { bidState, money, projectView } from './projectSteps.js'

const PROJECT = { id: 7, client_name: 'Carla', designer_name: 'Dan', intake_status: 'assigned', created_at: '2026-12-01T09:00:00', blueprint_availability: 'available_now' }
const BOM = { total: '600.00', currency: 'PHP', incomplete: false }
const BID = { id: 1, quotation_id: 4, grand_total: '41507.16', currency: 'PHP' }
const bids = (approved_bom, ...finalizations) => ({ approved_bom, finalizations, current_finalization_id: finalizations[0]?.id ?? null })
const quotation = published_at => ({ id: 4, version: 2, published_at })
const answer = (decision, more) => ({ id: 1, subject_type: 'quotation', subject_id: 4, final_bid: true, decision, decided_at: '2026-12-22T09:00:00', ...more })
const plan = (more = {}) => ({ id: 42, project_floor_id: 12, name: 'Ground floor', latest_job: { job_id: 31, status: 'completed' }, submission: null, ...more })
const NO_COSTS = { bids: null, quotations: null, decisions: null }
const view = (stage, more) => projectView({ project: PROJECT, workflow: { stage, history: [] }, role: 'ADMIN', plans: [], costs: NO_COSTS, ...more })
const states = ({ steps }) => steps.map(step => step.state).join(' ')

describe('the five steps', () => {
  it.each([
    ['submitted', 'now later later later later', { project: { ...PROJECT, intake_status: 'pending_admin' } }],
    ['for_quotation', 'now later later later later', { project: { ...PROJECT, intake_status: 'pending_admin' } }],
    ['for_design', 'done now later later later'], ['for_review', 'done now later later later'],
    ['for_approval', 'done done now later later'], ['client_rejected', 'done done now later later'],
    ['client_approved', 'done done done now later'], ['bid_finalized', 'done done done now later'],
    ['client_rejected', 'done done done now later', { costs: { ...NO_COSTS, decisions: [answer('rejected')] } }],
    ['in_progress', 'done done done done now'], ['completed', 'done done done done done'],
  ])('puts %s at “%s”', (stage, expected, more) => expect(states(view(stage, more))).toBe(expected))

  it('treats a stage it does not know as design, and never crashes without the workflow', () => {
    expect(states(view('something_new'))).toBe('done now later later later')
    expect(states(projectView({ project: PROJECT, workflow: null, role: 'DESIGNER', plans: null, costs: NO_COSTS }))).toBe('done now later later later')
  })
})

describe('what an Admin does next', () => {
  const request = { ...PROJECT, intake_status: 'pending_admin' }
  const task = (stage, more) => { const { next } = view(stage, more); return [next.kind, next.title, next.action?.label, next.action?.task || next.action?.href] }

  it.each([
    ['submitted', { project: request }, ['next', 'Check the request from Carla', 'Go to the decision', 'decision']],
    ['returned_to_client', { project: request }, ['wait', 'The request is back with the client', undefined, undefined]],
    ['for_validation', { project: request }, ['next', 'Assign a designer', 'Choose a designer', 'decision']],
    ['for_design', {}, ['wait', 'Dan draws the plan', undefined, undefined]],
    ['for_review', {}, ['next', 'Check the plan', 'Open Reviews', '#/app/admin/reviews']],
    ['for_approval', {}, ['wait', 'The plan is with the client', undefined, undefined]],
    ['client_rejected', {}, ['next', 'Carla rejected the plan', 'Send it back to the designer', 'redesign']],
    ['in_progress', {}, ['wait', 'The project is under way', 'Mark as finished', 'finish']],
    ['completed', {}, ['wait', 'This project is finished', undefined, undefined]],
  ])('%s', (stage, more, expected) => expect(task(stage, more)).toEqual(expected))

  it('names what a request still misses', () => {
    const checklist = [{ label: 'Project name', complete: true }, { label: 'Phone number', complete: false }, { label: 'Floor-plan files', complete: false }]
    expect(view('submitted', { project: request, workflow: { stage: 'submitted', history: [], checklist } }).next.text).toMatch(/^Still missing: phone number and floor-plan files\./)
  })

  it.each([
    ['no list yet', { bids: bids(null) }, 'Send the material list', '#/app/projects/7/costs'],
    ['something without a price', { bids: bids({ ...BOM, incomplete: true }) }, 'Complete the material list', '#/app/projects/7/estimates'],
    ['a complete list', { bids: bids(BOM) }, 'Set the final bid', 'bid'],
    ['an old bid after a new plan', { bids: { ...bids(BOM, BID), current_finalization_id: null } }, 'Set the final bid again', 'bid'],
    ['a saved bid', { bids: bids(BOM, BID), quotations: [quotation(null)] }, 'Publish the final bid', 'publish'],
    ['a sent bid', { bids: bids(BOM, BID), quotations: [quotation('2026-12-21T09:00:00')] }, 'The final bid is with the client', undefined],
    ['an approved bid', { bids: bids(BOM, BID), quotations: [quotation('2026-12-21T09:00:00')], decisions: [answer('approved')] }, 'Start the work', 'start'],
    ['costs that can’t be read', NO_COSTS, 'Set the final bid', '#/app/projects/7/costs'],
  ])('with %s', (_, costs, title, action) => {
    const { next } = view('bid_finalized', { costs: { ...NO_COSTS, ...costs } })
    expect([next.title, next.action?.task || next.action?.href]).toEqual([title, action])
  })

  it('asks for a new bid when the client rejected the last one, with the reason', () => {
    const { next } = view('client_rejected', { costs: { bids: bids(BOM, BID), quotations: [quotation('2026-12-21T09:00:00')], decisions: [answer('rejected', { reason: ' Too high. ' })] } })
    expect(next.title).toBe('Set a new final bid')
    expect(next.text).toBe('Carla rejected the last one. “Too high.”')
  })
})

describe('what a Designer does next', () => {
  const next = (plans, more) => view('for_design', { role: 'DESIGNER', plans, ...more }).next
  const EDITOR = '#/app/projects/7/floors/12/floor-plans/42/interpretation/31'

  it.each([
    ['no plan', [], {}, 'Add the floor plan', '#/app/projects/7/plans'],
    ['a client without a plan', [], { project: { ...PROJECT, blueprint_availability: 'unavailable' } }, 'Start a blank plan', '#/app/projects/7/plans'],
    ['a plan that was not read', [plan({ latest_job: null })], {}, 'Find the devices', '#/app/projects/7/plans'],
    ['a plan being read', [plan({ latest_job: { job_id: 31, status: 'processing' } })], {}, 'It is reading Ground floor', undefined],
    ['a plan that was not sent', [plan()], {}, 'Finish Ground floor', EDITOR],
    ['a returned plan', [plan({ submission: { status: 'returned', decided_by_name: 'Ana', decided_at: '2026-12-22T09:00:00', message: 'Move the panel.' } })], {}, 'Correct Ground floor', EDITOR],
    ['a sent plan', [plan({ submission: { status: 'submitted' } })], {}, 'VED is checking the plan', undefined],
    ['plans that can’t be read', null, {}, 'Work on the plan', '#/app/projects/7/plans'],
  ])('with %s', (_, plans, more, title, href) => {
    const step = next(plans, more)
    expect([step.title, step.action?.href]).toEqual([title, href])
  })

  it('puts a returned plan before everything else, with the note', () => {
    const returned = plan({ id: 43, name: 'Roof', submission: { status: 'returned', decided_by_name: 'Ana', decided_at: '2026-12-22T09:00:00', message: 'Move the panel.' } })
    expect(next([plan(), returned]).text).toMatch(/^Ana returned it .*: “Move the panel\.”$/)
  })

  it.each([['for_approval', 'Waiting for Carla'], ['client_rejected', 'Waiting for VED'], ['client_approved', 'Waiting for VED'], ['in_progress', 'The work has started'], ['completed', 'Finished']])('only waits in %s', (stage, lead) => {
    const step = view(stage, { role: 'DESIGNER', plans: [plan()] }).next
    expect([step.kind, step.lead, step.action]).toEqual(['wait', lead, undefined])
  })
})

it('shows amounts in pesos and knows no bid before the costs are loaded', () => {
  expect(money('41507.16')).toMatch(/41,507\.16/)
  expect(bidState(NO_COSTS)).toBeNull()
  expect(bidState()).toBeNull()
})
