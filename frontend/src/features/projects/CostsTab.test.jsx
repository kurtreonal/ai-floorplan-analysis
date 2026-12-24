/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { CostsTab } from './CostsTab.jsx'
import { money } from './projectSteps.js'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const PROJECT = { id: 7, client_name: 'Carla', allocated_budget: '900.00' }
const BOM = { publication_id: 9, total: '600.00', currency: 'PHP', incomplete: false }
const RATES = { kind: 'preview', extra_charge_percent: '5.00', labor_rate_per_square_meter: '450.50', markup_percent: '12.50' }
const FINAL = { id: 1, quotation_id: 4, currency: 'PHP', material_total: '600.00', extra_charge_percent: '5.00', extra_charge_amount: '30.00', labor_rate: '450.50', floor_area_square_meters: '80.50', labor_amount: '36265.25',
  subtotal: '36895.25', markup_percent: '12.50', markup_amount: '4611.91', grand_total: '41507.16', finalized_at: '2026-12-22T09:00:00', finalized_by_name: 'Synthetic Admin' }
const SENT = { id: 1, version: 1, scope_summary: 'Rewire two floors.', amount: '125000.50', currency: 'PHP', valid_until: '2099-01-31', published_at: '2026-12-21T09:00:00', source: 'manual' }
const DRAFT = { id: 2, version: 2, scope_summary: 'Rewire two floors; LED fixtures.', amount: '118000.00', currency: 'PHP', valid_until: null, published_at: null, source: 'manual' }
const EXPIRED = { ...DRAFT, id: 3, version: 3, valid_until: '2020-01-31' }
const FINAL_QUOTATION = { ...DRAFT, id: 4, version: 4, scope_summary: 'Final bid.', amount: '41507.16', source: 'bid_finalization' }

let approved, summary
const button = (name, area = screen) => area.queryByRole('button', { name })
const version = number => screen.getByText(`Version ${number}`).closest('li')
const posts = () => workflowRequest.mock.calls.filter(([, options]) => options?.method)
function show({ bids = { approved_bom: null, finalizations: [], current_finalization_id: null }, quotations = [], decisions = [], role = 'ADMIN', stage = 'client_approved' } = {}) {
  const onChanged = vi.fn()
  return { ...render(<CostsTab project={PROJECT} stage={stage} role={role} costs={{ bids: role === 'ADMIN' ? bids : null, quotations, decisions }} onChanged={onChanged}/>), onChanged }
}
beforeEach(() => {
  approved = { estimate: null, decision: null }; summary = RATES
  workflowRequest.mockImplementation(async (path, options) => options?.method ? {} : path.endsWith('approved-bom') ? approved : summary)
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

// The server computes the bid (T3.4, S22 to S24). The page sends only the floor area.
describe('the final bid', () => {
  it('saves with the floor area alone, and works nothing out itself', async () => {
    const { onChanged } = show({ bids: { approved_bom: BOM, finalizations: [], current_finalization_id: null } })
    expect(await screen.findByText(`${money(450.5)} per m²`)).toBeTruthy()
    expect(screen.getByText('VED works out the total when you save.')).toBeTruthy()
    expect(screen.queryByText('Total')).toBeNull()
    fireEvent.click(button('Save the final bid'))
    expect(screen.getByRole('alert').textContent).toBe('Enter the floor area in square meters.')
    expect(posts()).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('Floor area in m²'), { target: { value: '80.5' } })
    fireEvent.click(button('Save the final bid'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(posts()).toEqual([['/projects/7/bid-finalizations', { method: 'POST', body: { floor_area_square_meters: '80.5' } }]])
  })

  it('shows every amount of the saved bid, as the server gave it', async () => {
    show({ bids: { approved_bom: BOM, finalizations: [FINAL], current_finalization_id: 1 }, quotations: [FINAL_QUOTATION] })
    const bid = within(screen.getByRole('region', { name: 'Final bid' }))
    for (const [label, amount] of [['Materials', 600], ['Extra charges, 5%', 30], [`Labor, ${money(450.5)} per m² for 80.5 m²`, 36265.25], ['Markup, 12.5%', 4611.91], ['Total', 41507.16]]) expect(bid.getByText(label).nextSibling.textContent).toBe(money(amount))
    expect(bid.getByText(/^Saved .* by Synthetic Admin, as version 4\.$/)).toBeTruthy()
    expect(button('Save again as a new version')).toBeTruthy()
  })

  it.each([
    [{ approved_bom: null }, /Send the material list to Carla first/],
    [{ approved_bom: { ...BOM, incomplete: true } }, /no price or no measured length/],
    [{ approved_bom: { ...BOM, currency: null } }, /more than one currency/],
  ])('can’t be saved without a complete, approved material list: %o', async (bids, reason) => {
    show({ bids: { finalizations: [], current_finalization_id: null, ...bids } })
    expect(within(screen.getByRole('region', { name: 'Final bid' })).getByText(reason)).toBeTruthy()
    expect(screen.queryByLabelText('Floor area in m²')).toBeNull()
  })

  it('names the settings that are still missing', async () => {
    summary = { ...RATES, markup_percent: null }
    show({ bids: { approved_bom: BOM, finalizations: [], current_finalization_id: null } })
    expect((await screen.findByRole('link', { name: 'Settings' })).getAttribute('href')).toBe('#/app/settings?section=defaults')
    expect(screen.getByText('Not set')).toBeTruthy()
  })

  it('keeps an old bid in the list when a newer plan was approved, but no longer counts it', async () => {
    show({ bids: { approved_bom: { ...BOM, publication_id: 10 }, finalizations: [FINAL], current_finalization_id: null }, quotations: [FINAL_QUOTATION] })
    expect(screen.getByText(/the last final bid no longer counts/)).toBeTruthy()
    expect(within(screen.getByText('Earlier final bids').closest('details')).getByText(money(41507.16))).toBeTruthy()
    expect(within(version(4)).getByText('Replaced')).toBeTruthy()
    expect(button(/^Publish/)).toBeNull()
  })

  it('shows a Designer the amounts without the rates, and no form', async () => {
    summary = { ...FINAL }
    show({ role: 'DESIGNER' })
    expect(await screen.findByText('Markup')).toBeTruthy()
    expect(screen.queryByText(/12\.5%|450\.50/)).toBeNull()
    expect(screen.queryByLabelText('Floor area in m²')).toBeNull()
  })
})

// Versioned quotations that the Admin writes and publishes (T3.3, S13).
describe('the quotations', () => {
  it('saves a new version', async () => {
    const { onChanged } = show()
    expect(screen.getByText('No quotations yet.')).toBeTruthy()
    fireEvent.click(button('Write a quotation'))
    fireEvent.click(await screen.findByRole('button', { name: 'Save the quotation' }))
    expect(screen.getByText('Describe what the price covers.')).toBeTruthy()
    expect(screen.getByText('Enter an amount.')).toBeTruthy()
    expect(posts()).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('What the price covers'), { target: { value: '  Rewire two floors; LED fixtures. ' } })
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '118000' } })
    fireEvent.click(button('Save the quotation'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(posts()).toEqual([['/projects/7/quotations', { method: 'POST', body: { scope_summary: 'Rewire two floors; LED fixtures.', amount: '118000', currency: 'PHP', valid_until: null } }]])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('publishes only a version that is neither sent nor expired', async () => {
    const { onChanged } = show({ quotations: [EXPIRED, DRAFT, SENT] })
    expect(within(version(1)).getByText(/^Sent /)).toBeTruthy()
    expect(within(version(3)).getByText('Expired')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^Publish/ })).toHaveLength(1)
    fireEvent.click(button('Publish version 2'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(posts()).toEqual([['/projects/7/quotations/2/publish', { method: 'POST' }]])
  })

  it('starts a new version from an old one', async () => {
    show({ quotations: [SENT] })
    fireEvent.click(button('Write a new one from this, version 1'))
    expect((await screen.findByLabelText('What the price covers')).value).toBe('Rewire two floors.')
    expect(screen.getByLabelText('Amount').value).toBe('125000.50')
  })

  it('shows what the client decided', () => {
    show({ quotations: [DRAFT, SENT], decisions: [{ id: 1, subject_type: 'quotation', subject_id: 1, decision: 'rejected', decided_at: '2026-12-22T09:00:00' }, { id: 2, subject_type: 'quotation', subject_id: 2, decision: 'approved', agreed_price: true, decided_at: '2026-12-22T09:00:00' }] })
    expect(within(version(1)).getByText(/^Rejected /)).toBeTruthy()
    expect(within(version(2)).getByText(/^Agreed /)).toBeTruthy()
  })

  it('can only be read by a Designer', () => {
    show({ role: 'DESIGNER', quotations: [SENT] })
    expect(screen.getByText(/Rewire two floors\./)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows why something could not be saved, and what could not be loaded', async () => {
    workflowRequest.mockImplementation(async (path, options) => { if (options?.method) throw new Error('This version was already published.'); return null })
    const { onChanged } = show({ quotations: [DRAFT] })
    fireEvent.click(button('Publish version 2'))
    expect(await screen.findByText('This version was already published.')).toBeTruthy()
    expect(onChanged).not.toHaveBeenCalled()
    expect(await screen.findByText('The material list could not be loaded.')).toBeTruthy()
    cleanup(); show({ bids: null, quotations: null })
    expect(screen.getByText('The final bid could not be loaded.')).toBeTruthy()
    expect(screen.getByText('The quotations could not be loaded.')).toBeTruthy()
  })
})

describe('the material list', () => {
  const ESTIMATE = { items: [{}, {}], incomplete: false, total: '600.00', currency: 'PHP' }

  it('shows the total beside the budget, and sends new prices only after a yes', async () => {
    approved = { estimate: ESTIMATE, decision: { decision: 'approved' } }
    const { onChanged } = show({ bids: { approved_bom: BOM, finalizations: [], current_finalization_id: null } })
    expect(await screen.findByText(/2 items, all with a price\. This is the list Carla approved\./)).toBeTruthy()
    expect(screen.getByText(`, for a budget of ${money(900)}`)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open the material list' }).getAttribute('href')).toBe('#/app/projects/7/estimates')
    fireEvent.click(button('Send today’s prices'))
    expect(await screen.findByText(/Carla decides again and a saved final bid no longer counts/)).toBeTruthy()
    expect(posts()).toHaveLength(0)
    fireEvent.click(button('Send the prices'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(posts()).toEqual([['/projects/7/approved-bom', { method: 'POST' }]])
  })

  it('sends a list that the client never got', async () => {
    const { onChanged } = show()
    fireEvent.click(await screen.findByRole('button', { name: 'Send it to Carla' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(posts()).toEqual([['/projects/7/approved-bom', { method: 'POST' }]])
  })
})
