/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { listProjects } from '../../api/projects.js'
import { PeoplePage } from './PeoplePage.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../api/projects.js', () => ({ listProjects: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const PENDING = { id: 7, name: 'New Client', email: 'new@example.test', status: 'pending', source: 'google', last_seen_at: '2026-12-17T09:00:00', created_at: '2026-12-17T09:00:00' }
const FORM = { ...PENDING, source: 'form', phone_number: '0917 555 0142', location: 'Imus, Cavite' }
const person = (id, label, more) => ({ id, label, first_name: label.split(' ')[0], last_name: label.split(' ')[1], email: `${id}@example.test`, phone_number: '0917 555 0101', location: 'Imus', username: `user.${id}`, role: 'CLIENT', assigned_projects: 0, google_linked: false, account_revision: 1, ...more })
const button = name => screen.getByRole('button', { name })

/** Answers like the server: the lists, then whatever `more` gives for a method and path. */
function serve({ accounts = [], requests = [], more = {} }) {
  const lists = { accounts, requests }
  listProjects.mockResolvedValue([])
  workflowRequest.mockImplementation(async (path, options = {}) => {
    const answer = more[`${options.method || 'GET'} ${path}`]
    if (answer) return typeof answer === 'function' ? answer(lists) : answer
    return path === '/admin/accounts' ? lists.accounts : path === '/admin/signup-requests' ? lists.requests : {}
  })
}
const calls = method => workflowRequest.mock.calls.filter(([, options]) => options?.method === method)

describe('new accounts (T2.1, U3)', () => {
  it('opens on the new accounts, activates one and tells the menu', async () => {
    serve({ requests: [PENDING], more: { 'POST /admin/signup-requests/7/activate': lists => { lists.requests = []; return { status: 'activated', user_id: 40 } } } })
    const changed = vi.fn(); window.addEventListener('ved:accounts-changed', changed)
    render(<PeoplePage/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Activate New Client' }))
    expect(await screen.findByText('No new accounts')).toBeTruthy()
    expect(calls('POST')).toEqual([['/admin/signup-requests/7/activate', { method: 'POST' }]])
    expect(changed).toHaveBeenCalled()
    window.removeEventListener('ved:accounts-changed', changed)
  })

  it('shows the details of a registration and says whether the person was emailed', async () => {
    serve({ requests: [FORM, { ...FORM, id: 8, name: 'Second Client', email: 'second@example.test' }], more: {
      'POST /admin/signup-requests/7/activate': lists => { lists.requests = lists.requests.slice(1); return { status: 'activated', emailed: true } },
      'POST /admin/signup-requests/8/activate': lists => { lists.requests = []; return { status: 'activated', emailed: false } } } })
    render(<PeoplePage tab="new"/>)
    const first = (await screen.findByRole('heading', { name: 'New Client' })).closest('li')
    for (const text of ['new@example.test', '0917 555 0142', 'Imus, Cavite', 'Confirmed', /^Registered /]) expect(within(first).getByText(text)).toBeTruthy()
    fireEvent.click(button('Activate New Client'))
    const said = await screen.findByText('The account of New Client is open. VED emailed new@example.test.')
    await waitFor(() => expect(document.activeElement.contains(said) && document.activeElement !== document.body).toBe(true)) // The button is gone.
    fireEvent.click(button('Activate Second Client'))
    expect(await screen.findByText('The account of Second Client is open, but no email was sent. Tell them that they can sign in.')).toBeTruthy()
  })

  it('asks before it rejects someone', async () => {
    serve({ requests: [PENDING], more: { 'POST /admin/signup-requests/7/reject': lists => { lists.requests = []; return { status: 'rejected' } } } })
    render(<PeoplePage tab="new"/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Reject New Client' }))
    expect(calls('POST')).toEqual([])
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reject the account' }))
    expect(await screen.findByText('New Client was rejected and cannot sign in.')).toBeTruthy()
    expect(calls('POST')).toEqual([['/admin/signup-requests/7/reject', { method: 'POST' }]])
  })
})

describe('the people', () => {
  const accounts = [person(1, 'Carla Client', { assigned_projects: 2 }), person(2, 'Bea Client', { username: null }), person(3, 'Dan Designer', { role: 'DESIGNER' }), person(4, 'Ana Admin', { role: 'ADMIN' })]

  it('lists clients and designers apart, by name, and finds someone by email', async () => {
    serve({ accounts })
    const { unmount } = render(<PeoplePage tab="clients"/>)
    expect((await screen.findAllByRole('rowheader')).map(row => row.textContent)).toEqual(['Bea Client2@example.test', 'Carla Client1@example.test'])
    expect(screen.getByText('Not set up yet')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: '1@example' } })
    expect(screen.getByText('1 of 2 clients')).toBeTruthy()
    unmount(); render(<PeoplePage tab="designers"/>)
    expect((await screen.findAllByRole('rowheader')).map(row => row.textContent)).toEqual(['Dan Designer3@example.test'])
    expect(screen.getByText(/Ana Admin is the VED admin/)).toBeTruthy()
  })

  it('creates an account only from a complete form', async () => {
    serve({ accounts, more: { 'POST /admin/accounts': person(9, 'Kira Katigbak') } })
    render(<PeoplePage tab="clients"/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Create an account' }))
    const form = within(await screen.findByRole('dialog'))
    fireEvent.click(form.getByRole('button', { name: 'Create account' }))
    expect(await form.findByText('Enter the first name.')).toBeTruthy()
    expect(calls('POST')).toEqual([])
    const type = (label, value) => fireEvent.change(form.getByLabelText(label), { target: { value } })
    type(/^First name/, 'Kira'); type(/^Last name/, 'Katigbak'); type(/^Phone number/, '0917 555 0999'); type(/^Location/, 'Taal'); type(/^Username/, 'kira.k')
    type(/^(First p|P)assword/, 'long enough 1')
    fireEvent.click(form.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(calls('POST')).toHaveLength(1))
    expect(calls('POST')[0][1].body).toMatchObject({ role: 'CLIENT', first_name: 'Kira', last_name: 'Katigbak', phone_number: '0917 555 0999', location: 'Taal', username: 'kira.k', email: null })
    expect(await screen.findByText(/The account of Kira Katigbak is ready/)).toBeTruthy()
  })

  it('keeps a blocked person in the list and lets them in again', async () => {
    const blocked = person(5, 'Abe Blocked', { disabled: true, revision: 4 })
    serve({ accounts: [...accounts, blocked], more: { 'PUT /admin/accounts/5': lists => { const back = { ...blocked, disabled: false, revision: 5 }; lists.accounts = [...accounts, back]; return back } } })
    render(<PeoplePage tab="clients"/>)
    const names = async () => (await screen.findAllByRole('rowheader')).map(row => row.textContent)
    expect(await names()).toEqual(['Bea Client2@example.test', 'Carla Client1@example.test', 'Abe Blocked Blocked5@example.test']) // Last, whatever the name.
    fireEvent.click(button('Open Abe Blocked'))
    const panel = within(await screen.findByRole('dialog'))
    expect(panel.getByText(/Abe is blocked and can’t sign in/)).toBeTruthy()
    expect(panel.queryByRole('button', { name: 'Write a message' })).toBeNull() // They could not read it.
    fireEvent.click(panel.getByRole('button', { name: 'Let Abe sign in again' }))
    expect(await screen.findByText('Abe Blocked can sign in again.')).toBeTruthy()
    expect(calls('PUT')).toHaveLength(1)
    expect(calls('PUT')[0][1].body).toMatchObject({ disabled: false, expected_revision: 4, username: 'user.5', role: 'CLIENT' })
    expect(await names()).toContain('Abe Blocked5@example.test')
  })

  it('does not unblock someone by editing something else', async () => {
    const blocked = person(5, 'Abe Blocked', { disabled: true, revision: 4 })
    serve({ accounts: [blocked], more: { 'PUT /admin/accounts/5': { ...blocked, revision: 5 } } })
    render(<PeoplePage tab="clients"/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Open Abe Blocked' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const form = within(await screen.findByRole('dialog', { name: 'Edit Abe Blocked' }))
    fireEvent.change(form.getByLabelText(/^Location/), { target: { value: 'Taal' } })
    fireEvent.click(form.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Saved Abe Blocked. Their sign-in is still blocked.')).toBeTruthy()
    expect(calls('PUT')[0][1].body).toMatchObject({ disabled: true, location: 'Taal' })
  })

  it('says what is missing instead of unblocking a person with an incomplete account', async () => {
    serve({ accounts: [person(5, 'Abe Blocked', { disabled: true, location: null })] })
    render(<PeoplePage tab="clients"/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Open Abe Blocked' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Let Abe sign in again' }))
    expect(await screen.findByText(/Some details of Abe are missing/)).toBeTruthy()
    expect(calls('PUT')).toEqual([])
  })

  it('offers to load again after a problem', async () => {
    workflowRequest.mockRejectedValue(new Error('down')); listProjects.mockResolvedValue([])
    render(<PeoplePage/>)
    expect(await screen.findByText('The people did not load')).toBeTruthy()
    serve({ accounts })
    fireEvent.click(button('Try again'))
    expect(await screen.findByRole('rowheader', { name: /Carla Client/ })).toBeTruthy()
  })
})
