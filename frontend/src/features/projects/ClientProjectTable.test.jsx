/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ClientProjectTable } from './ClientProjectTable.jsx'

afterEach(cleanup)

const base = { location: 'Quezon City', created_at: '2026-12-20T00:00:00Z', allocated_budget: '90000', approved_bom: null, approved: false }
const rows = [
  { ...base, id: 1, name: 'Asked, pending', intake_status: 'pending_admin', workflow_stage: 'submitted', requested_designer_name: 'Synthetic Designer A', assigned_designer_name: null },
  { ...base, id: 2, name: 'Asked, changed', intake_status: 'assigned', workflow_stage: 'for_design', requested_designer_name: 'Synthetic Designer A', assigned_designer_name: 'Synthetic Designer B' },
  { ...base, id: 3, name: 'Asked, confirmed', intake_status: 'assigned', workflow_stage: 'for_design', requested_designer_name: 'Synthetic Designer B', assigned_designer_name: 'Synthetic Designer B' },
  { ...base, id: 4, name: 'No preference', intake_status: 'pending_admin', workflow_stage: 'submitted', requested_designer_name: null, assigned_designer_name: null },
]

// T2.3 (panel item S9): the Client sees their request, then the Admin's final choice.
it('shows the requested Designer until the Admin decides, then the assigned one', () => {
  render(<ClientProjectTable projects={rows} onOpen={() => {}} onSubmit={() => {}} />)
  const designer = name => screen.getByRole('rowheader', { name: new RegExp(name) }).closest('tr').querySelector('.client-designer').textContent
  expect(designer('Asked, pending')).toBe('Requested: Synthetic Designer A · awaiting Admin')
  expect(designer('Asked, changed')).toBe('Designer: Synthetic Designer B · you asked for Synthetic Designer A')
  expect(designer('Asked, confirmed')).toBe('Designer: Synthetic Designer B')
  expect(designer('No preference')).toBe('Designer: VED will assign one')
})

// T3.1 (panel item S19): a returned request shows the Admin's note to the Client.
it('shows the Admin note on a returned request only', () => {
  const returned = { ...base, id: 5, name: 'Returned request', intake_status: 'pending_admin', workflow_stage: 'returned_to_client', return_note: 'Please upload the ground-floor plan.' }
  render(<ClientProjectTable projects={[returned, rows[0]]} onOpen={() => {}} onSubmit={() => {}} />)
  const row = name => screen.getByRole('rowheader', { name: new RegExp(name) }).closest('tr')
  expect(row('Returned request').querySelector('.client-return-note').textContent).toBe('Returned by Admin: Please upload the ground-floor plan.')
  expect(row('Asked, pending').querySelector('.client-return-note')).toBeNull()
})

// T3.1b: only a returned request offers "Edit request".
it('offers Edit request on a returned request only', () => {
  const returned = { ...base, id: 6, name: 'Returned again', intake_status: 'pending_admin', workflow_stage: 'returned_to_client', return_note: 'Add the start date.' }
  const onEdit = vi.fn()
  render(<ClientProjectTable projects={[returned, rows[0]]} onOpen={() => {}} onSubmit={() => {}} onEdit={onEdit} />)
  const row = name => screen.getByRole('rowheader', { name: new RegExp(name) }).closest('tr')
  expect(row('Asked, pending').textContent).not.toContain('Edit request')
  fireEvent.click(within(row('Returned again')).getByRole('button', { name: 'Edit request' }))
  expect(onEdit).toHaveBeenCalledWith(returned)
})

// T3.2: the Client sees the next scheduled site visit.
it('shows the next site visit when one is scheduled', () => {
  const visiting = { ...base, id: 7, name: 'Visit booked', intake_status: 'pending_admin', workflow_stage: 'site_visit_scheduled', next_site_visit: { scheduled_start: '2099-01-06T13:00:00', scheduled_end: '2099-01-06T14:00:00' } }
  render(<ClientProjectTable projects={[visiting, rows[0]]} onOpen={() => {}} onSubmit={() => {}} />)
  const row = name => screen.getByRole('rowheader', { name: new RegExp(name) }).closest('tr')
  expect(row('Visit booked').querySelector('.client-site-visit').textContent).toBe(`Site visit: ${new Date('2099-01-06T13:00:00').toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`)
  expect(row('Asked, pending').querySelector('.client-site-visit')).toBeNull()
})

// T3.3: the Client sees the newest published quotation.
it('shows the latest published quotation when there is one', () => {
  const quoted = { ...base, id: 8, name: 'Quoted job', intake_status: 'pending_admin', workflow_stage: 'for_quotation', latest_quotation: { version: 2, amount: '118000.00', currency: 'PHP', valid_until: '2099-01-31', scope_summary: 'Rewire.' } }
  render(<ClientProjectTable projects={[quoted, rows[0]]} onOpen={() => {}} onSubmit={() => {}} />)
  const row = name => screen.getByRole('rowheader', { name: new RegExp(name) }).closest('tr')
  const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'PHP' }).format(118000)
  const until = new Date('2099-01-31T00:00:00').toLocaleDateString([], { dateStyle: 'medium' })
  expect(row('Quoted job').querySelector('.client-quotation').textContent).toBe(`Quotation v2: ${money} · valid until ${until}`)
  expect(row('Asked, pending').querySelector('.client-quotation')).toBeNull()
})
