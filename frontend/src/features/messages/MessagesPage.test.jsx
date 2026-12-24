/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { messageDay } from './messageDate.js'
import { MessagesPage } from './MessagesPage.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const row = (kind, id, title, extra = {}) => ({ kind, id, title, preview: `About ${title}`, updated_at: '2026-12-22T09:00:00', unread: 0, last_sender_name: 'Test Client', last_mine: false, ...extra })
const thread = (extra = {}) => ({
  id: 12, sender_id: 4, sender_name: 'Test Client', sender_email: 'client@example.com', source: 'client', subject: 'My account', recipient_id: null, recipient_name: 'VED Admin', can_reply: true,
  messages: [{ id: 12, sender_id: 4, sender_name: 'Test Client', message: 'Please change my number.', created_at: '2026-12-22T09:00:00' }], ...extra,
})
const ADMIN = { id: 1, role: 'ADMIN' }, CLIENT = { id: 4, role: 'CLIENT' }
const calls = (path, method) => workflowRequest.mock.calls.filter(([url, options]) => url === path && options?.method === method).map(([, options]) => options.body)

let server
beforeEach(() => {
  window.location.hash = '#/app/messages'
  server = { lists: { '/conversations': { items: [row('project', 7, 'Test House', { unread: 1 }), row('contact', 12, 'My account', { last_mine: true })], unread: 1, next_before: null } }, thread: thread(), sent: () => ({ id: 30, message: 'Sent' }) }
  workflowRequest.mockImplementation(async (path, options) => {
    if (path.startsWith('/conversations')) { if (!server.lists[path]) throw new Error('Messages are unavailable.'); return server.lists[path] }
    if (path === '/contact/12/read') return server.thread
    if (path === '/contact/12/reply') { server.thread = { ...server.thread, messages: [...server.thread.messages, { id: 13, sender_id: 1, sender_name: 'Test Admin', message: options.body.message, created_at: '2026-12-22T10:00:00' }] }; return server.thread }
    if (path.startsWith('/contact/recipients')) return [{ id: 9, name: 'Test Designer', email: 'designer@example.com', role: 'DESIGNER' }]
    if (path === '/contact') return server.sent(options.body)
    if (path === '/projects/7/messages') return { project_name: 'Test House', participants: { client: 'Test Client', designer: 'Test Designer' }, writable: true, items: [], next_before: null }
    throw new Error(`Unexpected ${path}`)
  })
})
afterEach(() => { cleanup(); vi.resetAllMocks() })
const list = () => screen.getByRole('region', { name: 'Conversations' })

it('lists every conversation and opens none by itself', async () => {
  render(<MessagesPage user={ADMIN}/>)
  const links = await within(list()).findAllByRole('link')
  expect(links.map(link => link.getAttribute('href'))).toEqual(['#/app/messages?open=project-7', '#/app/messages?open=contact-12'])
  expect(links[0].textContent).toContain('Test Client: About Test House')
  expect(links[0].textContent).toContain('New')
  expect(links[1].textContent).toContain('You: About My account')
  expect(links[1].textContent).not.toContain('New')
  expect(screen.getByText('Choose a conversation to read it.')).toBeTruthy()
  // Reading happens only when a conversation is opened.
  expect(workflowRequest.mock.calls.every(([path]) => path === '/conversations')).toBe(true)
})

it('shows only projects or only VED office, and older ones on request', async () => {
  server.lists['/conversations?kind=project'] = { items: [row('project', 7, 'Test House')], unread: 0, next_before: 'cursor' }
  server.lists['/conversations?kind=project&before=cursor'] = { items: [row('project', 3, 'Old House')], unread: 0, next_before: null }
  render(<MessagesPage user={ADMIN}/>)
  await within(list()).findAllByRole('link')
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Projects' }), { button: 0 })
  await waitFor(() => expect(within(list()).getAllByRole('link')).toHaveLength(1))
  fireEvent.click(screen.getByRole('button', { name: 'Show older conversations' }))
  await waitFor(() => expect(within(list()).getAllByRole('link').map(link => link.querySelector('span span').textContent)).toEqual(['Test House', 'Old House']))
  expect(screen.queryByRole('button', { name: 'Show older conversations' })).toBeNull()
})

it('says so when nothing can be loaded, and tries again', async () => {
  const kept = server.lists; server.lists = {}
  render(<MessagesPage user={ADMIN}/>)
  expect((await screen.findByRole('alert')).textContent).toBe('Messages are unavailable.')
  server.lists = kept
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await within(list()).findAllByRole('link')).toHaveLength(2)
})

it('opens a project conversation with a link to the project, for a Client too', async () => {
  const view = render(<MessagesPage user={ADMIN} conversation={{ kind: 'project', id: 7 }}/>)
  expect((await screen.findByRole('heading', { name: 'Test House' })).ownerDocument.activeElement.textContent).toBe('Test House')
  expect(screen.getByText('Project with Test Client (client) and Test Designer (designer)')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Open the project' }).getAttribute('href')).toBe('#/app/projects/7')
  view.unmount()
  render(<MessagesPage user={CLIENT} conversation={{ kind: 'project', id: 7 }}/>)
  await screen.findByRole('heading', { name: 'Test House' })
  expect(screen.getByRole('link', { name: 'Open the project' }).getAttribute('href')).toBe('#/app/projects/7')
})

it('answers a person in the same conversation', async () => {
  render(<MessagesPage user={ADMIN} conversation={{ kind: 'contact', id: 12 }}/>)
  expect(await screen.findByText('With Test Client (client)')).toBeTruthy()
  const box = screen.getByLabelText('Your reply')
  fireEvent.change(box, { target: { value: 'Too short' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(screen.getByRole('alert').textContent).toBe('Write at least 10 characters.')
  fireEvent.change(box, { target: { value: 'Your number is changed.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(screen.getAllByRole('article').at(-1).textContent).toContain('Your number is changed.'))
  expect(screen.getAllByRole('article').at(-1).textContent).toContain('You')
  expect(calls('/contact/12/reply', 'POST')).toEqual([{ message: 'Your number is changed.' }])
})

it('sends a website visitor an email instead, as they have no account', async () => {
  server.thread = thread({ sender_id: null, sender_name: 'A Visitor', sender_email: 'a visitor@example.com', source: 'landing', can_reply: false })
  render(<MessagesPage user={ADMIN} conversation={{ kind: 'contact', id: 12 }}/>)
  expect(await screen.findByText('A Visitor has no account to read messages in. Answer by email.')).toBeTruthy()
  expect(screen.queryByLabelText('Your reply')).toBeNull()
  expect(screen.getByRole('link', { name: 'Write an email' }).getAttribute('href')).toBe('mailto:a%20visitor%40example.com?subject=Re%3A%20My%20account')
})

it('lets an Admin choose a person and write to them', async () => {
  render(<MessagesPage user={ADMIN}/>)
  fireEvent.click(screen.getByRole('button', { name: 'New message' }))
  const dialog = await screen.findByRole('dialog', { name: 'New message' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send message' }))
  expect(within(dialog).getAllByRole('alert').map(alert => alert.textContent)).toEqual(['Choose a person.', 'Enter a subject.', 'Write at least 10 characters.'])
  expect(calls('/contact', 'POST')).toEqual([])
  const who = within(dialog).getByRole('combobox', { name: 'To' })
  expect(document.activeElement).toBe(who)
  fireEvent.change(who, { target: { value: 'test' } })
  await within(dialog).findByRole('option', { name: /Test Designer/ })
  fireEvent.keyDown(who, { key: 'ArrowDown' }); fireEvent.keyDown(who, { key: 'Enter' })
  fireEvent.change(within(dialog).getByLabelText('Subject'), { target: { value: 'Site visit' } })
  fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: 'Can you go on Friday?' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send message' }))
  await waitFor(() => expect(window.location.hash).toBe('#/app/messages?open=contact-30'))
  expect(calls('/contact', 'POST')).toEqual([{ subject: 'Site visit', message: 'Can you go on Friday?', website: '', recipient_id: 9 }])
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('Your message was sent.')).toBeTruthy()
})

it('lets a Client ask VED and keeps the text when sending fails', async () => {
  server.sent = () => { throw new Error('Connection lost.') }
  window.location.hash = '#/app/messages?new'
  render(<MessagesPage user={CLIENT} compose/>)
  const dialog = await screen.findByRole('dialog', { name: 'Ask VED' })
  expect(within(dialog).queryByRole('combobox')).toBeNull()
  fireEvent.change(within(dialog).getByLabelText('Subject'), { target: { value: 'My details' } })
  fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: 'My number is wrong.' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send message' }))
  expect((await within(dialog).findByRole('alert')).textContent).toBe('Connection lost.')
  expect(within(dialog).getByLabelText('Message').value).toBe('My number is wrong.')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  // Going back or refreshing must not open the form again.
  expect(window.location.hash).toBe('#/app/messages')
})

it('writes dates people use', () => {
  const now = new Date(2026, 11, 24, 15, 0)
  expect(messageDay('2026-12-24T09:00:00', now)).toBe('Today')
  expect(messageDay('2026-12-22T23:30:00', now)).toBe(new Date(2026, 11, 22).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }))
  expect(messageDay('2025-12-22T09:00:00', now)).toContain('2025')
  expect(messageDay(null, now)).toBe('No date')
})
