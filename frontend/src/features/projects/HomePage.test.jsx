/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { adminMaterialCatalog } from '../../api/materialPrices.js'
import { listProjects } from '../../api/projects.js'
import { AdminHome, DesignerHome } from './HomePage.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../api/materialPrices.js', () => ({ adminMaterialCatalog: vi.fn() }))
vi.mock('../../api/projects.js', () => ({ listProjects: vi.fn() }))

const project = (id, name, workflow_stage, more) => ({ id, name, client_name: 'Carla', designer_name: 'Dan', intake_status: 'assigned', workflow_stage, created_at: '2026-12-01T09:00:00', updated_at: '2026-12-02T09:00:00', service_scopes: [], ...more })
const REQUEST = project(1, 'Corner bakery', 'submitted', { intake_status: 'pending_admin', owner_id: 1, designer_name: 'Reviewing Admin' })
const CHAT = { kind: 'project', id: 3, title: 'Garden studio', preview: 'When do you start?', unread: 1, last_mine: false, last_sender_name: 'Carla', designer_name: 'Dan' }
let answers
beforeEach(() => {
  answers = { '/admin/draft-submissions': [], '/conversations': { items: [] }, '/admin/signup-requests': [], '/admin/process-terms': { versions: [] }, '/admin/accounts': [], '/notifications': { items: [], instructions: [], unread: { system: 1, comments: 0 }, latest: {} } }
  workflowRequest.mockImplementation(async path => { if (!(path in answers) || answers[path] instanceof Error) throw answers[path] || new Error(`Unexpected ${path}`); return answers[path] })
  adminMaterialCatalog.mockResolvedValue([])
})
afterEach(() => { cleanup(); vi.resetAllMocks() })
const heading = () => screen.findByRole('heading', { level: 1 }).then(item => item.textContent)

describe('the Admin’s home', () => {
  it('starts with the most urgent task and lists the rest', async () => {
    listProjects.mockResolvedValue([project(2, 'Beach house', 'for_review'), REQUEST, project(4, 'Print shop', 'for_approval')])
    answers['/conversations'].items = [CHAT]
    render(<AdminHome/>)
    expect(screen.getByRole('status').textContent).toBe('Loading your home page…')
    expect(await heading()).toBe('3 things need you')
    expect(screen.getByRole('link', { name: 'Check the request' }).getAttribute('href')).toBe('#/app/projects/1')
    const more = within(screen.getByRole('list', { name: 'More tasks' })).getAllByRole('link')
    expect(more.map(link => [link.textContent, link.getAttribute('href')])).toEqual([['Review the plan', '#/app/admin/reviews'], ['Read the message', '#/app/messages?open=project-3']])
    // Two buttons can say the same, so each one is described by its task.
    expect(document.getElementById(more[0].getAttribute('aria-describedby')).textContent).toBe('Review the plan for Beach house')
    expect(screen.getByRole('link', { name: 'New project' }).getAttribute('href')).toBe('#/app/projects/new')
  })

  it('shows what waits for someone else, and never the reviewing Admin as a designer', async () => {
    listProjects.mockResolvedValue([project(4, 'Print shop', 'for_approval'), { ...REQUEST, workflow_stage: 'returned_to_client' }, project(5, 'Old house', 'completed')])
    render(<AdminHome/>)
    expect(await screen.findByText('Nothing needs you now')).toBeTruthy()
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows.map(row => within(row).getByRole('link').textContent)).toEqual(['Corner bakery', 'Print shop'])
    expect(within(rows[0]).getByText('Not assigned')).toBeTruthy()
    expect(screen.queryByText('Reviewing Admin')).toBeNull()
    expect(within(rows[1]).getByText('Approval')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'See all 3 projects' }).getAttribute('href')).toBe('#/app/projects')
  })

  it('shows seven tasks, then the others on request with the focus on the first of them', async () => {
    listProjects.mockResolvedValue(Array.from({ length: 10 }, (_, index) => ({ ...REQUEST, id: index + 1, name: `House ${index + 1}` })))
    render(<AdminHome/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Show 2 more' }))
    const links = within(screen.getByRole('list', { name: 'More tasks' })).getAllByRole('link')
    expect(links).toHaveLength(9)
    await waitFor(() => expect(document.activeElement).toBe(links[7]))
    expect(screen.queryByRole('button', { name: /more/ })).toBeNull()
  })

  it('helps to set up VED before the first project', async () => {
    listProjects.mockResolvedValue([])
    render(<AdminHome/>)
    expect(await heading()).toBe('Set up VED')
    expect(screen.getByRole('link', { name: 'Add prices' }).getAttribute('href')).toBe('#/app/admin/prices')
    expect(screen.getByRole('link', { name: 'Write the text' }).getAttribute('href')).toBe('#/app/settings?section=process-terms')
    expect(screen.getByText('No projects yet')).toBeTruthy()
  })

  it('does not ask for the setup once there is a project', async () => {
    listProjects.mockResolvedValue([project(4, 'Print shop', 'for_approval')])
    render(<AdminHome/>)
    await screen.findByText('Nothing needs you now')
    expect(adminMaterialCatalog).not.toHaveBeenCalled()
  })

  it('says what it could not check instead of saying that nothing waits', async () => {
    listProjects.mockResolvedValue([REQUEST])
    answers['/conversations'] = new Error('internal detail')
    render(<AdminHome/>)
    expect((await screen.findByText(/VED could not check/)).textContent).toContain('the messages')
    expect(screen.queryByText('internal detail')).toBeNull()
    answers['/conversations'] = { items: [CHAT] }
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Answer Carla about Garden studio')).toBeTruthy()
    expect(screen.queryByText(/VED could not check/)).toBeNull()
  })

  it('offers another try when the projects do not load', async () => {
    listProjects.mockRejectedValueOnce(new Error('internal detail')).mockResolvedValue([REQUEST])
    render(<AdminHome/>)
    expect((await screen.findByRole('alert')).textContent).toContain('This page did not load')
    expect(screen.queryByText('internal detail')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Check the request' })).toBeTruthy()
  })
})

describe('the Designer’s home', () => {
  it('lists the open projects without a task, and no finished ones', async () => {
    listProjects.mockResolvedValue([project(4, 'Print shop', 'for_approval'), project(5, 'Old house', 'completed')])
    render(<DesignerHome/>)
    expect(await heading()).toBe('My work')
    expect(screen.getByText('The client is deciding on the plan')).toBeTruthy()
    expect(screen.queryByText('Old house')).toBeNull()
    expect(screen.getByRole('link', { name: 'See all 2 projects' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'New project' })).toBeNull()
    expect(workflowRequest.mock.calls.some(([path]) => path.startsWith('/admin'))).toBe(false)
  })

  it('has the updates from VED beside the title', async () => {
    listProjects.mockResolvedValue([])
    render(<DesignerHome/>)
    expect(await screen.findByText('They appear here when VED gives you one.')).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: 'Updates, 1 waiting' }))
    expect(within(await screen.findByRole('dialog', { name: 'Updates' })).getAllByRole('tab').map(tab => tab.textContent.trim())).toEqual(['Changes, 1 waiting1', 'Comments'])
  })
})
