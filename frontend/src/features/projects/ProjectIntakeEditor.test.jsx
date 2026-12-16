/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ProjectApiError, updateProject } from '../../api/projects.js'
import { ProjectIntakeEditor } from './ProjectIntakeEditor.jsx'
import { CreateProjectForm } from './CreateProjectForm.jsx'
import { createProject } from '../../api/projects.js'
vi.mock('../../api/projects.js', async () => ({ ...await vi.importActual('../../api/projects.js'), updateProject: vi.fn(), createProject: vi.fn() }))
// Admin project creation assigns a client and a designer from the managed accounts.
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn(async () => [
  { id: 5, role: 'CLIENT', username: 'client', label: 'Synthetic client', disabled: false },
  { id: 6, role: 'DESIGNER', username: 'designer', label: 'Synthetic designer', disabled: false },
]) }))
// Phone, location, budget and floor-plan availability are required intake fields.
const project = { id: 22, name: 'Synthetic intake', client_name: null, location: 'Synthetic site', contact_number: '000123',
  allocated_budget: '1000.00', service_category: 'renovation', service_scopes: ['electrical'], preferred_start_date: null,
  blueprint_availability: 'later', details_revision: 'a'.repeat(64) }
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('creates without an upload and hands Available now to the existing project flow', async () => {
  createProject.mockResolvedValue({ ...project, blueprint_availability: 'available_now' })
  const created = vi.fn()
  render(<CreateProjectForm onCreated={created} />)
  // Accounts load asynchronously; wait for the options before choosing them.
  await screen.findByRole('option', { name: /· #6$/ })
  fireEvent.change(screen.getByLabelText('Client account'), { target: { value: '5' } })
  fireEvent.change(screen.getByLabelText(/^Assigned designer/), { target: { value: '6' } })
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: project.name } })
  fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '+63 000123' } })
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: project.location } })
  fireEvent.change(screen.getByLabelText(/^Allocated budget \(PHP\)/), { target: { value: '1000' } })
  fireEvent.change(screen.getByLabelText('Floor-plan availability'), { target: { value: 'available_now' } })
  fireEvent.change(screen.getByLabelText('Preferred start date'), { target: { value: '2027-01-05' } })
  fireEvent.click(screen.getByLabelText('New construction'))
  fireEvent.click(screen.getByLabelText('Electrical'))
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }))
  expect((await screen.findByRole('link', { name: 'Continue to floors & upload' })).getAttribute('href')).toBe('#/app/projects/22')
  expect(createProject).toHaveBeenCalledWith(expect.objectContaining({ client_id: 5, designer_id: 6, contact_number: '+63 000123', preferred_start_date: '2027-01-05', blueprint_availability: 'available_now', service_category: 'new_construction', service_scopes: ['electrical'] }), expect.any(Object))
  expect(screen.queryByLabelText(/file/i)).toBeNull()
})

it('edits nullable metadata, date and exact phone string with an expected revision', async () => {
  const saved = { ...project, contact_number: '+63 (02) 0012', service_category: 'maintenance_repair', service_scopes: ['electrical', 'data'], preferred_start_date: '2027-01-05', details_revision: 'b'.repeat(64) }
  updateProject.mockResolvedValue(saved)
  const onSaved = vi.fn()
  render(<ProjectIntakeEditor project={project} onSaved={onSaved} />)
  fireEvent.click(screen.getByText('Edit project details'))
  expect(screen.getByLabelText('Phone number').value).toBe('000123')
  fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: saved.contact_number } })
  expect(screen.getByLabelText('Renovation').checked).toBe(true)
  fireEvent.click(screen.getByLabelText('Maintenance / repair'))
  expect(screen.getByLabelText('Renovation').checked).toBe(false)  // one category only
  fireEvent.click(screen.getByLabelText('Data'))
  expect(screen.queryByLabelText('Other')).toBeNull()
  fireEvent.change(screen.getByLabelText('Preferred start date'), { target: { value: '2027-01-05' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save project details' }))
  await screen.findByText('Project details saved.')
  expect(updateProject).toHaveBeenCalledWith(22, expect.objectContaining({ contact_number: saved.contact_number, service_category: 'maintenance_repair', service_scopes: ['electrical', 'data'], preferred_start_date: '2027-01-05', blueprint_availability: 'later', expected_details_revision: project.details_revision }), expect.any(Object))
  expect(onSaved).toHaveBeenCalledWith(saved)
})

it('keeps inputs on conflict and only reloads when explicitly discarded', async () => {
  updateProject.mockRejectedValue(new ProjectApiError('private internals', 409))
  const onReload = vi.fn()
  render(<ProjectIntakeEditor project={project} onReload={onReload} />)
  fireEvent.click(screen.getByText('Edit project details'))
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Unsaved edit' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save project details' }))
  await screen.findByText(/Project details changed elsewhere/)
  expect(screen.getByLabelText('Project name').value).toBe('Unsaved edit')
  expect(screen.queryByText('private internals')).toBeNull()
  expect(onReload).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Discard edits & reload' }))
  expect(onReload).toHaveBeenCalledOnce()
})

it('locks an uncertain edit and retries the identical payload', async () => {
  updateProject.mockRejectedValueOnce(new ProjectApiError('unknown', 503)).mockResolvedValue(project)
  render(<ProjectIntakeEditor project={project} onSaved={vi.fn()} />)
  fireEvent.click(screen.getByText('Edit project details'))
  fireEvent.click(screen.getByRole('button', { name: 'Save project details' }))
  await screen.findByText(/Save result uncertain/)
  expect(screen.getByLabelText('Project name').disabled).toBe(true)
  const first = updateProject.mock.calls[0][1]
  fireEvent.click(screen.getByRole('button', { name: 'Retry same details' }))
  await screen.findByText('Project details saved.')
  expect(updateProject.mock.calls[1][1]).toEqual(first)
})
