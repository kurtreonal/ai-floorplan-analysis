/* @vitest-environment jsdom */

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createProject,
  fetchProject,
  listProjects,
  ProjectApiError,
} from '../../api/projects.js'
import { CreateProjectForm } from './CreateProjectForm.jsx'
import { ProjectDashboardPage } from './ProjectDashboardPage.jsx'
import { ProjectDetailPage } from './ProjectDetailPage.jsx'


vi.mock('../../api/projects.js', async () => {
  const actual = await vi.importActual('../../api/projects.js')
  return {
    ...actual,
    createProject: vi.fn(),
    fetchProject: vi.fn(),
    listProjects: vi.fn(),
  }
})

// Admin creates projects for a managed client and assigns a designer.
// The project page's panels get an empty list, not the accounts.
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn(async path => !path.startsWith('/admin/') ? [] : [
  { id: 5, role: 'CLIENT', username: 'client', label: 'D4 Test Client', disabled: false },
  { id: 6, role: 'DESIGNER', username: 'designer', label: 'D4 Designer', disabled: false },
]) }))

const DESIGNER_SESSION = {
  user: {
    id: 10,
    display_name: 'D4 Designer',
    email: 'designer@example.test',
    role: 'DESIGNER',
  },
}

const ADMIN_SESSION = {
  user: {
    id: 1,
    display_name: 'D4 Admin',
    email: 'admin@example.test',
    role: 'ADMIN',
  },
}

const PROJECT = {
  id: 129,
  owner_id: 10,
  name: 'D4 Verification Project',
  status: 'needs_review',
  workflow_stage: 'for_review',
  workflow_stage_label: 'For review',
  client_name: 'D4 Test Client',
  location: 'D4 Test Location',
  created_at: '2026-08-24T21:00:00',
  updated_at: '2026-08-24T22:00:00',
}

// Designers reach a client's project list from the client directory.
const CLIENT_PROJECTS = `name:${PROJECT.client_name}`

async function fillRequiredProjectFields() {
  // Accounts load asynchronously; wait for the options before choosing them.
  await screen.findByRole('option', { name: /· #6$/ })
  fireEvent.change(screen.getByLabelText('Client account'), { target: { value: '5' } })
  fireEvent.change(screen.getByLabelText(/^Assigned designer/), { target: { value: '6' } })
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: PROJECT.name } })
  fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '0000000' } })
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: PROJECT.location } })
  fireEvent.change(screen.getByLabelText(/^Allocated budget/), { target: { value: '1000' } })
  fireEvent.change(screen.getByLabelText('Floor-plan availability'), { target: { value: 'later' } })
  fireEvent.click(screen.getByLabelText('Renovation'))
  fireEvent.click(screen.getByLabelText('Electrical'))
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.location.hash = ''
})

describe('project dashboard', () => {
  it('shows an accessible loading state while D2 is pending', () => {
    listProjects.mockReturnValue(new Promise(() => {}))

    render(<ProjectDashboardPage session={DESIGNER_SESSION} />)

    expect(screen.getByRole('status').textContent).toContain('Loading assigned clients')
  })

  it('shows the Designer empty state without a creation interface', async () => {
    listProjects.mockResolvedValue([])

    render(<ProjectDashboardPage session={DESIGNER_SESSION} clientFilter={CLIENT_PROJECTS} />)

    expect(await screen.findByText('No projects yet.')).toBeTruthy()
    expect(screen.getByText(/Admin will assign projects to your account/)).toBeTruthy()
    expect(screen.queryByText('Create a project')).toBeNull()
    expect(screen.queryByLabelText('Project name')).toBeNull()
  })

  it('exposes project creation to Admin users', async () => {
    listProjects.mockResolvedValue([])

    render(<ProjectDashboardPage session={ADMIN_SESSION} initialSection="clients" />)

    expect(await screen.findByText('Create a project')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create project' })).toBeTruthy()
  })

  it('renders D2 metadata and the backend-provided status', async () => {
    listProjects.mockResolvedValue([PROJECT])

    render(<ProjectDashboardPage session={DESIGNER_SESSION} clientFilter={CLIENT_PROJECTS} />)

    expect(await screen.findByRole('heading', { name: PROJECT.name })).toBeTruthy()
    const row = screen.getByRole('heading', { name: PROJECT.name }).closest('tr')
    expect(within(row).getByText(PROJECT.client_name)).toBeTruthy()
    expect(within(row).getByText(PROJECT.location)).toBeTruthy()
    expect(within(row).getByText('For review')).toBeTruthy()
    expect(screen.getByRole('link', { name: `Open ${PROJECT.name}` }).getAttribute('href')).toBe(
      '#/app/projects/129',
    )
  })

  it('shows a safe list error and reloads through Retry', async () => {
    listProjects
      .mockRejectedValueOnce(new ProjectApiError('internal detail', 503))
      .mockResolvedValueOnce([PROJECT])

    render(<ProjectDashboardPage session={DESIGNER_SESSION} clientFilter={CLIENT_PROJECTS} />)

    expect(await screen.findByText('Projects are temporarily unavailable.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: PROJECT.name })).toBeTruthy()
    expect(screen.queryByText('internal detail')).toBeNull()
  })

  it('filters real project metadata and status without changing the records', async () => {
    const second = { ...PROJECT, id: 130, name: 'Alpha workspace', location: 'Another site', status: 'draft', workflow_stage: 'for_design', workflow_stage_label: 'For design', updated_at: '2026-08-25T22:00:00' }
    const records = [PROJECT, second]
    const original = JSON.stringify(records)
    listProjects.mockResolvedValue(records)
    render(<ProjectDashboardPage session={DESIGNER_SESSION} clientFilter={CLIENT_PROJECTS} />)
    await screen.findByRole('heading', { name: PROJECT.name })
    fireEvent.change(screen.getByLabelText('Search projects'), { target: { value: 'Another site' } })
    expect(screen.queryByRole('link', { name: `Open ${PROJECT.name}` })).toBeNull()
    expect(screen.getByRole('link', { name: 'Open Alpha workspace' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Project status'), { target: { value: 'For review' } })
    expect(screen.getByText('No matching projects.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search projects'), { target: { value: '' } })
    expect(screen.getByRole('link', { name: `Open ${PROJECT.name}` })).toBeTruthy()
    expect(JSON.stringify(records)).toBe(original)
  })

  it('sorts only the displayed list by name or last update', async () => {
    const second = { ...PROJECT, id: 130, name: 'Alpha workspace', updated_at: '2026-08-23T22:00:00' }
    listProjects.mockResolvedValue([PROJECT, second])
    render(<ProjectDashboardPage session={DESIGNER_SESSION} clientFilter={CLIENT_PROJECTS} />)
    await screen.findByRole('heading', { name: PROJECT.name })
    expect(screen.getAllByRole('link', { name: /^Open / }).map((link) => link.textContent)).toEqual(['Open project →', 'Open project →'])
    expect(screen.getAllByRole('link', { name: /^Open / })[0].getAttribute('href')).toBe('#/app/projects/130')
    fireEvent.change(screen.getByLabelText('Sort projects'), { target: { value: 'updated' } })
    expect(screen.getAllByRole('link', { name: /^Open / })[0].getAttribute('href')).toBe('#/app/projects/129')
  })

  it('creates a project for a client and opens that client project list', async () => {
    listProjects.mockResolvedValue([])
    createProject.mockResolvedValue(PROJECT)

    render(<ProjectDashboardPage session={ADMIN_SESSION} initialSection="clients" />)
    await fillRequiredProjectFields()
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: `  ${PROJECT.name}  ` } })
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: `  ${PROJECT.location}  ` } })
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }))

    await waitFor(() => expect(window.location.hash).toBe(`#/app/clients/${encodeURIComponent(CLIENT_PROJECTS)}/projects`))
    expect(createProject).toHaveBeenCalledWith(
      expect.objectContaining({ name: PROJECT.name, location: PROJECT.location, client_id: 5, designer_id: 6 }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })
})

describe('project creation form', () => {
  it('shows submission state and prevents duplicate submission', async () => {
    let resolveCreation
    createProject.mockReturnValue(new Promise((resolve) => {
      resolveCreation = resolve
    }))
    const onCreated = vi.fn()

    render(<CreateProjectForm onCreated={onCreated} />)
    await fillRequiredProjectFields()
    const submit = screen.getByRole('button', { name: 'Create project' })
    fireEvent.click(submit)

    const submitting = screen.getByRole('button', { name: 'Creating project…' })
    expect(submitting.disabled).toBe(true)
    fireEvent.click(submitting)
    expect(createProject).toHaveBeenCalledTimes(1)

    await act(async () => resolveCreation(PROJECT))
    expect(onCreated).toHaveBeenCalledWith(PROJECT)
  })

  it('preserves useful input and shows a sanitized creation error', async () => {
    createProject.mockRejectedValue(new ProjectApiError('database internals', 503))

    render(<CreateProjectForm onCreated={vi.fn()} />)
    await fillRequiredProjectFields()
    const nameInput = screen.getByLabelText('Project name')
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }))

    expect(await screen.findByText('Project creation is temporarily unavailable.')).toBeTruthy()
    expect(nameInput.value).toBe(PROJECT.name)
    expect(screen.queryByText('database internals')).toBeNull()
  })
})

describe('project detail', () => {
  it('loads and renders D3 metadata with dashboard navigation', async () => {
    fetchProject.mockResolvedValue(PROJECT)

    render(<ProjectDetailPage projectId={PROJECT.id} />)

    expect(screen.getByRole('status').textContent).toContain('Loading project details')
    expect(await screen.findByRole('heading', { name: PROJECT.name })).toBeTruthy()
    expect(fetchProject).toHaveBeenCalledWith(
      PROJECT.id,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    expect(screen.getAllByText('For review').length).toBeGreaterThan(0)
    expect(screen.getAllByText(PROJECT.client_name).length).toBeGreaterThan(0)
    expect(screen.getByText(PROJECT.location)).toBeTruthy()
    expect(screen.getByRole('link', { name: /Clients & projects/ }).getAttribute('href')).toBe('#/app/clients')
    expect(screen.getByText(/upload a plan or create a drawing from scratch/i)).toBeTruthy()
    expect(screen.queryByText(/AI results/i)).toBeNull()
  })

  it('renders a clean D3 not-found state', async () => {
    fetchProject.mockRejectedValue(new ProjectApiError('private details', 404))

    render(<ProjectDetailPage projectId={999999} />)

    expect(await screen.findByText('The requested project was not found.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to dashboard' }).getAttribute('href')).toBe('#/app')
    expect(screen.queryByText('private details')).toBeNull()
  })

  it('handles an invalid project route without making a request', () => {
    render(<ProjectDetailPage projectId={null} />)

    expect(screen.getByText('The project address is invalid.')).toBeTruthy()
    expect(fetchProject).not.toHaveBeenCalled()
  })
})
