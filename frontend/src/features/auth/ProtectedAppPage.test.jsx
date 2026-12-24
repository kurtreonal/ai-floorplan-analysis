/* @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProtectedAppPage } from './ProtectedAppPage.jsx'

const viewerState = vi.hoisted(() => ({ shouldThrow: false }))

// The shell opens once shared defaults resolve; their content is not under test here.
vi.mock('../../api/applicationDefaults.js', () => ({ applicationDefaults: vi.fn(() => Promise.resolve({ settings: {} })) }))
vi.mock('../projects/ProjectDashboardPage.jsx', () => ({ ProjectDashboardPage: () => <p>dashboard</p> }))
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
    expect((await screen.findByText(/Loading the 3D viewer/)).getAttribute('role')).toBe('status')
    expect(screen.getByRole('banner')).toBeTruthy()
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
    expect(screen.getByRole('banner')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).not.toContain('renderer internals')

    view.unmount()
    viewerState.shouldThrow = false
    render(<ProtectedAppPage route="/app" session={session} />)
    expect(await screen.findByText('dashboard')).toBeTruthy()
  })
})
