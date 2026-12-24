/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { deleteProject, ProjectApiError, updateProject } from '../../api/projects.js'
import { AssignmentDialog, DeleteProjectDialog, EditProjectDialog, MoveStageDialog } from './ProjectDialogs.jsx'

vi.mock('../../api/projects.js', async () => ({ ...await vi.importActual('../../api/projects.js'), updateProject: vi.fn(), deleteProject: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const REVISION = 'a'.repeat(64)
const PROJECT = { id: 22, name: 'Synthetic intake', client_id: 5, client_name: 'Carla', owner_id: 6, designer_name: 'Dan', preferred_designer_id: 8, location: 'Synthetic site', contact_number: '000123',
  allocated_budget: '1000.00', service_category: 'renovation', service_scopes: ['electrical'], preferred_start_date: null, blueprint_availability: 'later', details_revision: REVISION }
const person = (id, role, label, more) => ({ id, role, label, username: `user${id}`, disabled: false, ...more })
const ACCOUNTS = [person(5, 'CLIENT', 'Carla'), person(9, 'CLIENT', 'Cito'), person(6, 'DESIGNER', 'Dan'), person(8, 'DESIGNER', 'Dina'), person(10, 'DESIGNER', 'Gone', { disabled: true }), person(11, 'DESIGNER', 'No sign-in', { username: null })]
const press = name => fireEvent.click(screen.getByRole('button', { name }))
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const writes = () => workflowRequest.mock.calls.filter(([, options]) => options?.method)
function open(Dialog, props) {
  const given = { project: PROJECT, returnTo: 'none', onSaved: vi.fn(), onReload: vi.fn(), onChanged: vi.fn(), onClose: vi.fn(), ...props }
  render(<Dialog {...given}/>)
  return given
}
beforeEach(() => workflowRequest.mockImplementation(async path => path === '/admin/accounts' ? ACCOUNTS : {}))
afterEach(() => { cleanup(); vi.resetAllMocks(); window.location.hash = '' })

describe('editing the project details', () => {
  it('saves the exact phone number and the choices, for the version that was opened', async () => {
    const saved = { ...PROJECT, details_revision: 'b'.repeat(64) }
    updateProject.mockResolvedValue(saved)
    const { onSaved, onClose } = open(EditProjectDialog)
    expect(screen.getByLabelText('Phone number').value).toBe('000123')
    type('Phone number', '+63 (02) 0012')
    expect(screen.getByLabelText('Renovation').checked).toBe(true)
    fireEvent.click(screen.getByLabelText('Maintenance / repair'))
    expect(screen.getByLabelText('Renovation').checked).toBe(false) // One kind of work only.
    fireEvent.click(screen.getByLabelText('Data'))
    type(/^Start/, '2099-01-05')
    press('Save details')
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSaved).toHaveBeenCalledWith(saved)
    const [id, payload] = updateProject.mock.calls[0]
    expect(id).toBe(22)
    expect(payload).toMatchObject({ contact_number: '+63 (02) 0012', service_category: 'maintenance_repair', service_scopes: ['electrical', 'data'], preferred_start_date: '2099-01-05', blueprint_availability: 'later', expected_details_revision: REVISION })
    // The instructions have their own form, so saving the details must not touch them.
    expect(payload).not.toHaveProperty('designer_instructions')
  })

  it('keeps what was typed when someone else changed the details, and reloads only on closing', async () => {
    updateProject.mockRejectedValue(new ProjectApiError('private internals', 409))
    const { onReload, onClose, onSaved } = open(EditProjectDialog)
    type('Project name', 'Unsaved edit')
    press('Save details')
    expect(await screen.findByText(/Someone else changed these details/)).toBeTruthy()
    expect(screen.getByLabelText('Project name').value).toBe('Unsaved edit')
    expect(screen.queryByText('private internals')).toBeNull()
    expect(onReload).not.toHaveBeenCalled()
    press('Cancel')
    expect(onReload).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('sends an unclear answer again as the very same request', async () => {
    updateProject.mockRejectedValueOnce(new ProjectApiError('unknown', 503)).mockResolvedValue(PROJECT)
    const { onSaved } = open(EditProjectDialog)
    press('Save details')
    expect(await screen.findByText(/may be saved already/)).toBeTruthy()
    expect(screen.getByLabelText('Project name').disabled).toBe(true)
    press('Try the same again')
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updateProject.mock.calls[1][1]).toEqual(updateProject.mock.calls[0][1])
  })
})

describe('changing who is on the project', () => {
  it('offers only people who can sign in, and marks the one the client asked for', async () => {
    const { onChanged, onClose } = open(AssignmentDialog, { what: 'designer' })
    expect((await screen.findByLabelText('Dan')).checked).toBe(true)
    expect(screen.queryByLabelText('Gone')).toBeNull()
    expect(screen.queryByLabelText('No sign-in')).toBeNull()
    expect(screen.getByRole('button', { name: 'Save the designer' }).disabled).toBe(true) // Nothing changed yet.
    fireEvent.click(screen.getByLabelText('Dina (asked for)'))
    press('Save the designer')
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onChanged).toHaveBeenCalled()
    expect(writes()).toEqual([['/projects/22/assignment', { method: 'PUT', body: { client_id: 5, designer_id: 8, expected_details_revision: REVISION } }]])
  })

  it('changes the client and keeps the designer', async () => {
    const { onClose } = open(AssignmentDialog, { what: 'client' })
    fireEvent.change(await screen.findByLabelText('Client'), { target: { value: '9' } })
    press('Save the client')
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(writes()[0][1].body).toMatchObject({ client_id: 9, designer_id: 6 })
  })

  it('stays open and says why when the server refuses', async () => {
    workflowRequest.mockImplementation(async (path, options) => { if (options?.method) throw new Error('This designer has no access.'); return ACCOUNTS })
    const { onClose } = open(AssignmentDialog, { what: 'designer' })
    fireEvent.click(await screen.findByLabelText('Dina (asked for)'))
    press('Save the designer')
    expect(await screen.findByText('This designer has no access.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('moving the project by hand', () => {
  const WORKFLOW = { stage: 'for_design', label: 'For design', history: [], allowed_next: [{ stage: 'for_review', label: 'For review' }] }

  it('offers the stages the server allows, and needs a reason', async () => {
    const { onChanged, onClose } = open(MoveStageDialog, { projectId: 22, workflow: WORKFLOW })
    expect([...screen.getByLabelText('Stage').options].map(option => option.textContent)).toEqual(['Choose a stage', 'For review'])
    press('Move the project')
    expect(screen.getByText('Choose a stage.')).toBeTruthy()
    expect(screen.getByText('Write why you move it.')).toBeTruthy()
    type('Stage', 'for_review'); type('Why', ' Wrong button. ')
    press('Move the project')
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onChanged).toHaveBeenCalled()
    expect(writes()).toEqual([['/projects/22/workflow', { method: 'POST', body: { stage: 'for_review', note: 'Wrong button.' } }]])
  })

  it('says when there is nowhere to go', () => {
    open(MoveStageDialog, { projectId: 22, workflow: { ...WORKFLOW, allowed_next: [] } })
    expect(screen.getByText(/can’t be moved by hand/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Move the project' }).disabled).toBe(true)
  })
})

describe('deleting the project', () => {
  it('names the project, says what is kept, and goes to the list after a yes', async () => {
    deleteProject.mockResolvedValue()
    open(DeleteProjectDialog)
    expect(screen.getByRole('alertdialog', { name: 'Delete Synthetic intake?' })).toBeTruthy()
    expect(screen.getByText(/original files and the history are kept/)).toBeTruthy()
    expect(deleteProject).not.toHaveBeenCalled()
    press('Delete project'); await act(async () => {})
    expect(deleteProject).toHaveBeenCalledWith(22)
    expect(window.location.hash).toBe('#/app/projects')
  })

  it('stays when it fails, without private details', async () => {
    deleteProject.mockRejectedValue(new Error('private trace'))
    open(DeleteProjectDialog)
    press('Delete project')
    expect(await screen.findByText('The project could not be deleted. Try again.')).toBeTruthy()
    expect(screen.queryByText('private trace')).toBeNull()
    expect(window.location.hash).toBe('')
  })
})
