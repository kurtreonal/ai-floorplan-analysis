/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProtectedAppPage } from './ProtectedAppPage.jsx'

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
vi.mock('../detection-review/PlanEditorPage.jsx', () => ({
  PlanEditorPage: ({session}) => <p>workspace role {session?.user?.role}</p>,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('the plan editor', () => {
  it('passes the authenticated role to the workspace for BOM pricing controls', async () => {
    const session = { status:'authenticated',user:{display_name:'Designer',role:'DESIGNER'},
      signOut:vi.fn(),retry:vi.fn(),error:null,isSigningOut:false }
    render(<ProtectedAppPage route="/app/projects/15/floors/2/floor-plans/81/interpretation/103" session={session} />)
    expect(await screen.findByText('workspace role DESIGNER')).toBeTruthy()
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
