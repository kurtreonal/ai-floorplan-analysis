/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { NotificationCenter } from '../../components/NotificationCenter.jsx'
import { ProjectMessagesButton } from './ProjectMessagesButton.jsx'
import { ProjectMessagesPanel } from './ProjectMessagesPanel.jsx'
import { ProjectMessagesProvider } from './ProjectMessagesProvider.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const NONE = { total: 0, projects: [] }
const message = (id, body, extra = {}) => ({ id, body, created_at: '2026-12-22T09:00:00', mine: false, sender_name: 'Test Client', sender_role: 'CLIENT', ...extra })
const unreadOf = (count, latest) => ({ total: count, projects: count ? [{ project_id: 7, project_name: 'Test House', unread: count, latest }] : [] })
const page = (items, extra = {}) => ({ project_name: 'Test House', participants: { client: 'Test Client', designer: null }, writable: true, items, next_before: null, ...extra })

// A small server: one project, its unread answer, and whatever each test needs for the rest.
let server
beforeEach(() => {
  server = { unread: NONE, conversation: page([]), older: null, send: null }
  workflowRequest.mockImplementation(async (path, options) => {
    if (path === '/notifications/messages') return server.unread
    if (path === '/notifications/messages/read') { server.unread = NONE; return NONE }
    if (path === '/projects/7/messages' && options?.method === 'POST') return server.send(options.body)
    if (path === '/projects/7/messages') return server.conversation
    if (path.startsWith('/projects/7/messages?before=')) return server.older
    if (path === '/notifications') return { items: [], instructions: [], unread: { system: 0, comments: 0 }, latest: {} }
    throw new Error(`Unexpected ${path}`)
  })
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

const show = role => render(<ProjectMessagesProvider><NotificationCenter role={role}/><ProjectMessagesButton project={{ id: 7, name: 'Test House' }}/></ProjectMessagesProvider>)
const conversation = () => render(<ProjectMessagesPanel projectId={7} heading/>)
const calls = (path, method) => workflowRequest.mock.calls.filter(([url, options]) => url === path && options?.method === method).map(([, options]) => options.body)
const bubbles = () => within(screen.getByRole('log')).queryAllByRole('article').map(item => item.querySelector('p').textContent)

it.each(['CLIENT', 'ADMIN'])('gives a %s in the plan editor a bell that opens the conversation and clears its count', async role => {
  server.unread = unreadOf(2, message(5, 'Second'))
  server.conversation = page([message(4, 'First'), message(5, 'Second')])
  show(role)
  fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }))
  expect(screen.queryByRole('tab')).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: /Test Client.*Test House/ }))
  await waitFor(() => expect(bubbles()).toEqual(['First', 'Second']))
  expect(screen.getByText('With Test Client (client) and no designer yet')).toBeTruthy()
  await waitFor(() => expect(calls('/notifications/messages/read', 'POST')).toEqual([{ project_id: 7, through_id: 5 }]))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(await screen.findByRole('button', { name: 'Notifications' })).toBeTruthy()
  // The Designer-only feed is never requested for other roles.
  expect(workflowRequest.mock.calls.some(([path]) => path === '/notifications')).toBe(false)
})

it('adds a Messages tab to the Designer bell and opens it when only messages are new', async () => {
  server.unread = unreadOf(1, message(5, 'Hello'))
  show('DESIGNER')
  fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }))
  expect(screen.getAllByRole('tab').map(tab => tab.textContent.trim())).toEqual(['Changes', 'Comments', 'Messages, 1 waiting1'])
  expect(screen.getByRole('tab', { name: /Messages/ }).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByRole('button', { name: /Test Client.*Test House/ })).toBeTruthy()
})

it('shows the count on the project button, which leads to the conversation', async () => {
  server.unread = unreadOf(3, message(5, 'Hello'))
  show('ADMIN')
  expect((await screen.findByRole('link', { name: 'Messages, 3 waiting' })).getAttribute('href')).toBe('#/app/messages?open=project-7')
})

it('sends once on a double click', async () => {
  let finish
  server.send = body => new Promise(resolve => { finish = () => resolve(message(6, body.body, { mine: true })) })
  conversation()
  const box = await screen.findByLabelText('Your reply')
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(screen.getByRole('alert').textContent).toBe('Write a message first.')
  fireEvent.change(box, { target: { value: '  <b>Hi</b>  ' } })
  const form = box.closest('form')
  fireEvent.submit(form); fireEvent.submit(form)
  expect(calls('/projects/7/messages', 'POST')).toEqual([{ body: '<b>Hi</b>', request_id: expect.any(String) }])
  server.conversation = page([message(6, '<b>Hi</b>', { mine: true })])
  finish()
  await waitFor(() => expect(bubbles()).toEqual(['<b>Hi</b>']))  // plain text, not markup
  expect(screen.getByText('You')).toBeTruthy()
  await waitFor(() => expect(box.value).toBe(''))
})

it('keeps the text after a failed send and retries with the same id until the text changes', async () => {
  server.send = () => Promise.reject(new Error('Connection lost.'))
  conversation()
  const box = await screen.findByLabelText('Your reply')
  for (const text of ['Hi', 'Hi', 'Hi again']) {
    fireEvent.change(box, { target: { value: text } })
    fireEvent.submit(box.closest('form'))
    expect((await screen.findByRole('alert')).textContent).toBe('Connection lost.')
    await waitFor(() => expect(box.readOnly).toBe(false))
    expect(box.value).toBe(text)
  }
  const [first, retry, changed] = calls('/projects/7/messages', 'POST').map(body => body.request_id)
  expect(retry).toBe(first)
  expect(changed).not.toBe(first)
})

it('loads older messages above the newest page', async () => {
  server.conversation = page([message(31, 'New')], { next_before: 31 })
  server.older = page([message(1, 'Old')])
  conversation()
  fireEvent.click(await screen.findByRole('button', { name: 'Show older messages' }))
  await waitFor(() => expect(bubbles()).toEqual(['Old', 'New']))
  expect(screen.queryByRole('button', { name: 'Show older messages' })).toBeNull()
})
