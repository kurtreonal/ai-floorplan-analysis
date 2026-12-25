// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../api/clientWorkflow.js'
import { NotificationCenter } from './NotificationCenter.jsx'

vi.mock('../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const AT = '2026-03-02T09:15:00'
const change = { id: 5, kind: 'system', unread: true, created_at: AT, title: 'Price changed', context: 'Test House', body: 'Outlet set has a new price.', sender_name: 'Ana Cruz' }
const comment = id => ({ id, kind: 'comments', unread: false, created_at: AT, title: `Comment ${id}`, context: 'Test House', body: 'Move the panel.', sender_name: 'Ana Cruz' })
let feed, reports
const feedOf = (unread, extra = {}) => ({ items: [{ ...change, unread }, ...(extra.comments || [])], instructions: extra.instructions || [], unread: { system: unread ? 1 : 0, comments: 0 }, latest: { system: 5, comments: 0 } })
const sent = path => workflowRequest.mock.calls.filter(([url]) => url === path)
const openPanel = async name => { render(<NotificationCenter updates/>); fireEvent.click(await screen.findByRole('button', { name })) }

beforeEach(() => {
  feed = feedOf(true)
  reports = { 5: { kind: 'system', title: 'Price changed', context: 'Test House', author: 'Ana Cruz', created_at: AT, effect: 'New estimates use it.', changes: [{ id: 1, title: 'Outlet set', description: 'It went up.', current_price: { amount: '165', currency: 'PHP', unit: 'piece' } }] } }
  workflowRequest.mockReset()
  workflowRequest.mockImplementation(async path => {
    if (path === '/notifications/read') { feed = feedOf(false); return feed }
    if (path === '/notifications') return feed
    const report = reports[path.split('/').at(-1)]
    if (!report) throw new Error('This update is no longer here.')
    return report
  })
})
afterEach(cleanup)

it('opens the whole text of an update, marks it as read and goes back to the list', async () => {
  await openPanel('Updates, 1 waiting')
  fireEvent.click(await screen.findByRole('button', { name: /^New: ?Price changed.*Test House.*Ana Cruz/ }))
  const report = await screen.findByRole('dialog', { name: 'Price changed' })
  expect(await within(report).findByText('New estimates use it.')).toBeTruthy()
  expect(within(report).getByText(/^Price now: ₱165\.00 for one pcs?$/)).toBeTruthy()
  expect(sent('/notifications/read')).toEqual([['/notifications/read', { method: 'POST', body: { kind: 'system', through_id: 5 } }]])
  fireEvent.click(within(report).getByRole('button', { name: 'Back to updates' }))
  expect(await screen.findByRole('button', { name: /^Price changed/ })).toBeTruthy()
  expect(screen.queryByText('1 new')).toBeNull()
})

it('marks everything as read at once', async () => {
  await openPanel('Updates, 1 waiting')
  expect(await screen.findByText('1 new')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Mark all as read' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Mark all as read' }).disabled).toBe(true))
  expect(screen.getByText('Nothing new')).toBeTruthy()
})

it('shows the instructions, then fifty comments and the older ones on request', async () => {
  feed = feedOf(false, { comments: Array.from({ length: 52 }, (_, index) => comment(index + 10)), instructions: [{ id: 'i1', project_name: 'Test House', body: 'Use LED lights.', href: '#/app/projects/7' }] })
  await openPanel('Updates')
  fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Comments' }), { button: 0 })
  expect(screen.getAllByRole('button', { name: /^Comment \d+/ })).toHaveLength(50)
  fireEvent.click(screen.getByRole('button', { name: 'Show 2 older ones' }))
  expect(screen.getAllByRole('button', { name: /^Comment \d+/ })).toHaveLength(52)
  fireEvent.click(screen.getByRole('button', { name: /^Test House.*Use LED lights/ }))
  const report = await screen.findByRole('dialog', { name: 'Instructions from the Admin' })
  expect(within(report).getByText('Use LED lights.')).toBeTruthy()
  expect(within(report).getByRole('link', { name: 'Open the project' }).getAttribute('href')).toBe('#/app/projects/7')
})

it('says when the list or one update can’t be loaded', async () => {
  workflowRequest.mockRejectedValueOnce(new Error('VED can’t be reached.')).mockRejectedValueOnce(new Error('VED can’t be reached.'))
  await openPanel('Updates')
  expect((await screen.findByRole('alert')).textContent).toBe('VED can’t be reached.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  reports = {}
  fireEvent.click(await screen.findByRole('button', { name: /^New: ?Price changed/ }))
  expect((await screen.findByRole('alert')).textContent).toBe('This update is no longer here.')
})
