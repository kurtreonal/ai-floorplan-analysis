// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { messageTime } from '../features/messages/messageDate.js'
import { ProjectAge } from '../features/projects/ProjectAge.jsx'
import { AdminActivity } from '../features/admin/AdminActivity.jsx'
import { AdminDashboard } from '../features/admin/AdminDashboard.jsx'
import { NotificationCenter } from '../components/NotificationCenter.jsx'
import { workflowRequest } from '../api/clientWorkflow.js'

vi.mock('../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../features/admin/useAdminOverview.js', () => ({ useAdminOverview: () => ({ resources: {}, loading: false, updatedAt: null, refresh() {} }) }))
afterEach(() => { cleanup(); vi.useRealTimers() })

// The API sends database times as local time without a zone. Reading them as UTC showed them
// eight hours late in the Philippines. These checks can only fail where the zone is not UTC.
const STORED = '2026-12-22T18:30:00', LOCAL = new Date(2026, 11, 22, 18, 30)

it('shows a stored message time unchanged', () => {
  expect(messageTime(STORED, LOCAL)).toBe(`Today, ${LOCAL.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`)
})

it('still converts a time that names its zone', () => {
  const zoned = new Date(Date.UTC(2026, 11, 22, 10, 30))
  expect(messageTime('2026-12-22T10:30:00Z', zoned)).toBe(`Today, ${zoned.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`)
})

it('counts project age from the stored local time', () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 23, 19, 0))
  render(<ProjectAge createdAt={STORED}/>)
  expect(screen.getByText('1 day ago').title).toBe(`Created ${LOCAL.toLocaleString()}`)
})

it('shows a notification time unchanged', async () => {
  workflowRequest.mockResolvedValue({ items: [{ id: 1, kind: 'system', unread: true, created_at: STORED, title: 'Project details updated', body: 'Test' }], instructions: [], unread: { system: 1, comments: 0 }, latest: { system: 1, comments: 0 } })
  render(<NotificationCenter/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }))
  expect(await screen.findByText(LOCAL.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))).toBeTruthy()
})

it('shows the time of a change in the activity log unchanged', async () => {
  workflowRequest.mockResolvedValue([{ id: 1, action: 'PRICE_UPDATED', target_type: 'material', target_id: 4, summary: 'Test', actor_name: 'Test Admin', created_at: STORED }])
  render(<AdminActivity/>)
  expect(await screen.findByText(LOCAL.toLocaleString())).toBeTruthy()
})

it('keeps an evening update on its own day in the Admin dashboard', () => {
  render(<AdminDashboard loadState="ready" onRefreshProjects={vi.fn()} onProjectCreated={vi.fn()} projects={[{ id: 1, name: 'Evening project', client_name: 'Test Client', status: 'draft', created_at: STORED, updated_at: STORED }]}/>)
  expect(screen.getAllByText(LOCAL.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), { exact: false }).length).toBeGreaterThan(0)
})
