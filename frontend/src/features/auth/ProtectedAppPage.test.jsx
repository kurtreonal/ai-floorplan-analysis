/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProtectedAppPage } from './ProtectedAppPage.jsx'

const viewerState = vi.hoisted(() => ({ shouldThrow: false }))

// The shell opens once shared defaults resolve; their content is not under test here.
vi.mock('../../api/applicationDefaults.js', () => ({ applicationDefaults: vi.fn(() => Promise.resolve({ settings: {} })) }))
vi.mock('../projects/ClientPortal.jsx', () => ({ ClientPortal: ({ route }) => <p>client {[route.view, route.projectId, route.tab].filter(Boolean).join(' ')}</p> }))
vi.mock('../admin/AdminWorkspace.jsx', () => ({ AdminWorkspace: ({ view }) => <p>admin {view}</p> }))
vi.mock('../admin/AdminSettings.jsx', () => ({ AdminSettings: ({ section }) => <p>settings {section}</p> }))
vi.mock('../admin/AdminSymbolLabelling.jsx', () => ({ AdminSymbolLabelling: () => <p>labelling</p> }))
vi.mock('../settings/AccountPage.jsx', () => ({ AccountPage: ({ user }) => <p>account {user.role}</p> }))
vi.mock('../messages/MessagesPage.jsx', () => ({ MessagesPage: ({ user, conversation }) => <p>messages {user.role} {conversation?.kind} {conversation?.id}</p> }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn(() => new Promise(() => {})) }))
vi.mock('../projects/HomePage.jsx', () => ({ AdminHome: () => <p>admin home</p>, DesignerHome: () => <p>my work</p> }))
vi.mock('../projects/ProjectsPage.jsx', () => ({ ProjectsPage: ({ role, clientFilter }) => <p>project list {role} {clientFilter}</p> }))
vi.mock('../projects/NewProjectPage.jsx', () => ({ NewProjectPage: () => <p>new project</p> }))
vi.mock('../projects/ProjectDetailPage.jsx', () => ({ ProjectDetailPage: () => <p>project</p> }))
vi.mock('../detection-review/DemoInterpretationPage.jsx', () => ({
  DemoInterpretationPage: ({session}) => <p>workspace role {session?.user?.role}</p>,
}))
vi.mock('../detection-review/DetectionReviewPage.jsx', () => ({
  DetectionReviewPage: ({ projectId, floorPlanId, processingJobId }) => (
    <p>review {projectId}/{floorPlanId}/{processingJobId}</p>
  ),
}))
vi.mock('../editor-2d/LayoutEditorPage.jsx', () => ({
  LayoutEditorPage: ({ projectId, projectFloorId }) => <p>layout {projectId}/{projectFloorId}</p>,
}))
vi.mock('../viewer-3d/Viewer3DPage.jsx', () => ({
  default: ({ projectId, projectFloorId }) => {
    if (viewerState.shouldThrow) throw new Error('renderer internals')
    return <p>viewer {projectId}/{projectFloorId}</p>
  },
}))

afterEach(() => {
  cleanup()
  viewerState.shouldThrow = false
  vi.restoreAllMocks()
})

describe('protected app detection route', () => {
  it('passes the authenticated role to the workspace for BOM pricing controls', async () => {
    const session = { status:'authenticated',user:{display_name:'Designer',role:'DESIGNER'},
      signOut:vi.fn(),retry:vi.fn(),error:null,isSigningOut:false }
    render(<ProtectedAppPage route="/app/projects/15/floors/2/floor-plans/81/interpretation/103" session={session} />)
    expect(await screen.findByText('workspace role DESIGNER')).toBeTruthy()
  })
  it('renders the detection review view with parsed identifiers', async () => {
    const session = {
      status: 'authenticated', user: { display_name: 'Designer', role: 'DESIGNER' },
      signOut: vi.fn(), retry: vi.fn(), error: null, isSigningOut: false,
    }
    render(
      <ProtectedAppPage
        route="/app/projects/15/floor-plans/81/detections/103"
        session={session}
      />,
    )
    expect(await screen.findByText('review 15/81/103')).toBeTruthy()
  })

  it('renders the current layout view with parsed identifiers', async () => {
    const session = {
      status: 'authenticated', user: { display_name: 'Designer', role: 'DESIGNER' },
      signOut: vi.fn(), retry: vi.fn(), error: null, isSigningOut: false,
    }
    render(<ProtectedAppPage route="/app/projects/15/floors/2/layout" session={session} />)
    expect(await screen.findByText('layout 15/2')).toBeTruthy()
  })

  it('lazy-loads the 3D viewer inside the authenticated shell', async () => {
    const session = {
      status: 'authenticated', user: { display_name: 'Designer', role: 'DESIGNER' },
      signOut: vi.fn(), retry: vi.fn(), error: null, isSigningOut: false,
    }
    render(<ProtectedAppPage route="/app/projects/15/floors/2/viewer-3d" session={session} />)
    expect((await screen.findByText(/Loading the 3D viewer/)).closest('[role="status"]')).toBeTruthy()
    expect(screen.getByRole('navigation', { name: 'Designer menu' })).toBeTruthy()
    expect(await screen.findByText('viewer 15/2')).toBeTruthy()
  })

  it('contains viewer failure and leaves the protected shell and other routes usable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    viewerState.shouldThrow = true
    const session = {
      status: 'authenticated', user: { display_name: 'Designer', role: 'DESIGNER' },
      signOut: vi.fn(), retry: vi.fn(), error: null, isSigningOut: false,
    }
    const view = render(
      <ProtectedAppPage route="/app/projects/15/floors/2/viewer-3d" session={session} />,
    )
    expect(await screen.findByRole('heading', { name: '3D viewer unavailable' })).toBeTruthy()
    expect(screen.getByRole('navigation', { name: 'Designer menu' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).not.toContain('renderer internals')

    view.unmount()
    viewerState.shouldThrow = false
    render(<ProtectedAppPage route="/app" session={session} />)
    expect(await screen.findByText('my work')).toBeTruthy()
  })
})

describe('what each role can open', () => {
  const open = async (role, route, text) => {
    const session = { status: 'authenticated', user: { id: 3, display_name: 'Test Person', role }, signOut: vi.fn(), retry: vi.fn(), error: null, isSigningOut: false }
    render(<ProtectedAppPage route={route} session={session} />)
    expect(await screen.findByText(text)).toBeTruthy()
  }
  it.each([
    ['ADMIN', '/app', 'admin home'], ['DESIGNER', '/app', 'my work'], ['ADMIN', '/app/projects', 'project list ADMIN'], ['DESIGNER', '/app/clients', 'project list DESIGNER'],
    ['ADMIN', '/app/clients/id%3A5/projects', 'project list ADMIN id:5'], ['ADMIN', '/app/projects/new', 'new project'], ['DESIGNER', '/app/projects/new', 'Only an admin can open this page.'],
    ['ADMIN', '/app/admin/reviews', 'admin reviews'], ['ADMIN', '/app/settings?section=users', 'admin users'], ['ADMIN', '/app/admin/prices', 'admin prices'],
    ['ADMIN', '/app/settings?section=defaults', 'settings defaults'], ['ADMIN', '/app/admin/labelling', 'settings labelling'], ['ADMIN', '/app/admin/activity', 'settings activity'],
    ['ADMIN', '/app/settings', 'account ADMIN'], ['ADMIN', '/app/messages?open=project-7', 'messages ADMIN project 7'],
    ['DESIGNER', '/app/admin/labelling', 'labelling'], ['DESIGNER', '/app/admin/prices', 'Only an admin can open this page.'], ['DESIGNER', '/app/settings?section=defaults', 'account DESIGNER'],
    ['CLIENT', '/app', 'client dashboard'], ['CLIENT', '/app/admin/users', 'client administration'], ['CLIENT', '/app/projects/15', 'client project 15 overview'], ['CLIENT', '/app/projects/15/visits', 'client project 15 visits'], ['CLIENT', '/app/projects/new', 'client new-project'],
    ['CLIENT', '/app/settings?section=workspace-data', 'account CLIENT'], ['CLIENT', '/app/account', 'account CLIENT'], ['CLIENT', '/app/messages?open=contact-12', 'messages CLIENT contact 12'],
  ])('shows a %s at %s: %s', open)

  it('jumps past the menu from the keyboard', async () => {
    window.location.hash = '#/app/account'
    await open('CLIENT', '/app/account', 'account CLIENT')
    fireEvent.click(screen.getByRole('link', { name: 'Skip to content' }))
    expect(document.activeElement).toBe(screen.getByRole('main'))
    expect(window.location.hash).toBe('#/app/account')
  })
})
