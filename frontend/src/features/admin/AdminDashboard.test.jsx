/* @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AdminDashboard } from './AdminDashboard.jsx'

vi.mock('./useAdminOverview.js', () => ({ useAdminOverview: () => ({ resources: {
  accounts: { status: 'ready', label: 'Accounts', data: [{ id: 1, role: 'ADMIN', label: 'Reviewing Admin' }, { id: 2, role: 'DESIGNER', label: 'Dana Designer' }] },
}, loading: false, updatedAt: null, refresh: vi.fn() }) }))
afterEach(cleanup)

const project = (fields) => ({ client_name: 'Synthetic client', location: null, created_at: '2026-12-18T00:00:00', updated_at: '2026-12-18T00:00:00',
  workflow_stage: 'for_design', allocated_budget: null, ...fields })

describe('admin dashboard recent projects (panel audit A-06)', () => {
  it('shows a pending Client request as awaiting assignment, not as the reviewing Admin', () => {
    render(<AdminDashboard loadState="ready" onRefreshProjects={vi.fn()} onProjectCreated={vi.fn()} projects={[
      project({ id: 11, name: 'Pending request', intake_status: 'pending_admin', owner_id: 1, designer_name: null, workflow_stage: 'submitted' }),
      project({ id: 12, name: 'Assigned project', intake_status: 'assigned', owner_id: 2, designer_name: 'Dana Designer' }),
    ]}/>)
    const table = within(screen.getByRole('table'))
    const pending = table.getByRole('rowheader', { name: /Pending request/ }).closest('tr')
    expect(within(pending).getByText('Awaiting assignment')).toBeTruthy()
    expect(within(pending).queryByText('Reviewing Admin')).toBeNull()
    const assigned = table.getByRole('rowheader', { name: /Assigned project/ }).closest('tr')
    expect(within(assigned).getByText('Dana Designer')).toBeTruthy()
  })
})
