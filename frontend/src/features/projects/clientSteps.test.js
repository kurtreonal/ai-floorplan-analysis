import { describe, expect, it } from 'vitest'
import { clientRow, clientView, waitingFor } from './clientSteps.js'
import { money } from './projectSteps.js'

const base = { id: 5, name: 'Synthetic house', created_at: '2026-12-20T00:00:00', allocated_budget: '90000', assigned_designer_name: null, requested_designer_name: null, latest_quotation: null, plan_can_decide: false }
const quotation = { version: 1, amount: '1000.00', currency: 'PHP', published_at: '2026-12-21T09:00:00', can_decide: true, final_bid: false, decision: null, agreed_price: false }
const at = project => { const { steps } = clientView({ ...base, ...project }); return [steps.findIndex(step => step.state === 'now'), steps.find(step => step.state === 'now').note] }

// T4.2: what still needs an answer comes from the server, never from the stage alone.
describe('what waits for the Client', () => {
  it.each([
    ['a returned request', { workflow_stage: 'returned_to_client' }, 'returned'],
    ['a quotation before any plan', { workflow_stage: 'for_quotation', latest_quotation: quotation }, 'quotation'],
    ['a final bid', { workflow_stage: 'bid_finalized', latest_quotation: { ...quotation, final_bid: true } }, 'bid'],
    ['a plan before its final bid', { workflow_stage: 'bid_finalized', plan_can_decide: true, latest_quotation: { ...quotation, final_bid: true } }, 'plan'],
    ['an answered quotation', { workflow_stage: 'for_quotation', latest_quotation: { ...quotation, can_decide: false } }, null],
    ['a request VED is checking', { workflow_stage: 'submitted' }, null],
  ])('%s', (_name, project, expected) => expect(waitingFor({ ...base, ...project })).toBe(expected))
})

describe('where the project is', () => {
  const said = answer => ({ ...quotation, can_decide: false, decision: { decision: answer } })
  it.each([
    [{ workflow_stage: 'submitted' }, 0, 'VED is checking it'],
    [{ workflow_stage: 'for_design', assigned_designer_name: 'Synthetic Designer' }, 1, 'Synthetic Designer draws the plan'],
    [{ workflow_stage: 'for_approval', plan_can_decide: true }, 2, 'Waiting for you'],
    [{ workflow_stage: 'client_rejected' }, 1, 'VED is changing the plan'],
    [{ workflow_stage: 'client_rejected', latest_quotation: { ...said('rejected'), final_bid: true } }, 3, 'With VED'],
    [{ workflow_stage: 'bid_finalized', latest_quotation: { ...said('approved'), final_bid: true } }, 3, 'You approved it'],
    [{ workflow_stage: 'in_progress' }, 4, 'VED is working on it'],
  ])('%o', (project, step, note) => expect(at(project)).toEqual([step, note]))
})

describe('one project on the list', () => {
  // T3.1 (panel item S19) and U8: who returned the request, when and why.
  it('shows the note of a returned request, and a long note only on the project page', () => {
    const returned = { ...base, workflow_stage: 'returned_to_client', returned_by_name: 'Synthetic Admin', returned_at: '2020-02-03T09:00:00', return_note: 'Please add the address.' }
    expect(clientRow(returned)).toMatchObject({ what: 'Please add the address.', action: 'Fix the request', facts: expect.stringMatching(/^Synthetic Admin from VED returned your request on .*2020\.$/) })
    expect(clientRow({ ...returned, return_note: 'x'.repeat(200) }).what).toBe('Correct your request')
    expect(clientRow({ ...base, intake_status: 'pending_admin', workflow_stage: 'submitted', return_note: 'Old note.' }).what).toBe('Your request is with VED')
  })
  // T2.3 (panel item S9): the Client's wish until VED decides, then the assigned designer.
  it('names the wished designer until VED assigns one', () => {
    const facts = project => clientRow({ ...base, ...project }).facts
    expect(facts({ workflow_stage: 'submitted', requested_designer_name: 'Designer A' })).toBe('You asked for Designer A.')
    expect(facts({ workflow_stage: 'for_review', requested_designer_name: 'Designer A', assigned_designer_name: 'Designer B' })).toBe('Designer: Designer B.')
    expect(facts({ workflow_stage: 'submitted' })).toBe('')
  })
  it('gives the amount beside the budget, and says when prices are missing', () => {
    expect(clientRow({ ...base, workflow_stage: 'for_quotation', latest_quotation: quotation }).facts).toContain(`The price is ${money(1000)} and your budget is ${money(90000)}.`)
    expect(clientRow({ ...base, workflow_stage: 'for_approval', plan_can_decide: true, approved_bom: { totals: { PHP: '600.00' }, incomplete: true } }).facts).toBe(`The materials cost ${money(600)} so far and your budget is ${money(90000)}.`)
  })
})
