/* @vitest-environment jsdom */
import { StrictMode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { listProjects } from '../../api/projects.js'
import { leaveNote } from '../../lib/leftNote.js'
import { ProjectsPage } from './ProjectsPage.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../api/projects.js', () => ({ listProjects: vi.fn() }))

const project = (id, name, workflow_stage, more) => ({ id, name, client_id: 5, client_name: 'Carla', designer_name: 'Dan', location: 'Pasig', intake_status: 'assigned', workflow_stage, created_at: '2026-12-01T09:00:00', updated_at: '2026-12-02T09:00:00', service_scopes: [], ...more })
const PROJECTS = [project(3, 'Workshop', 'in_progress', { client_id: 6, client_name: 'Cito', location: 'Taguig' }), project(1, 'Beach house', 'for_review'), project(2, 'Attic', 'for_approval')]
beforeEach(() => { listProjects.mockResolvedValue(PROJECTS); workflowRequest.mockResolvedValue([]) })
afterEach(() => { cleanup(); vi.resetAllMocks() })

const names = () => within(screen.getByRole('table')).getAllByRole('link').map(link => link.textContent)
const search = text => fireEvent.change(screen.getByLabelText('Search'), { target: { value: text } })
const openTab = name => fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 })

it('lists the projects by name, with their client, stage and address', async () => {
  const before = JSON.stringify(PROJECTS)
  render(<ProjectsPage role="ADMIN"/>)
  const row = (await screen.findByRole('link', { name: 'Beach house' })).closest('tr')
  expect(names()).toEqual(['Attic', 'Beach house', 'Workshop'])
  expect(within(row).getByRole('link').getAttribute('href')).toBe('#/app/projects/1')
  for (const text of ['Design', 'You', 'Review the plan', 'Dan']) expect(within(row).getByText(text)).toBeTruthy()
  expect(JSON.stringify(PROJECTS)).toBe(before)
})

it('filters by who has to act, with the number in each tab', async () => {
  render(<ProjectsPage role="ADMIN"/>)
  await screen.findByRole('table')
  expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['All3', 'Waiting for you1', 'Waiting for a designer0', 'Waiting for a client1', 'Work started1'])
  openTab(/Waiting for a client/)
  await waitFor(() => expect(names()).toEqual(['Attic']))
  openTab(/Waiting for a designer/)
  expect(await screen.findByText('No project is here now.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show all projects' }))
  await waitFor(() => expect(names()).toHaveLength(3))
})

it('searches the name, client and location, and says how many it found', async () => {
  render(<ProjectsPage role="ADMIN"/>)
  await screen.findByRole('table')
  search('taguig')
  expect(names()).toEqual(['Workshop'])
  expect(screen.getByRole('status').textContent).toBe('1 project found')
  search('carla')
  expect(screen.getByRole('status').textContent).toBe('2 projects found')
  search('nothing like this')
  expect(screen.getByText('No project matches')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show all projects' }))
  await waitFor(() => expect(names()).toHaveLength(3))
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Search')))
})

it.each([['id:6', 'Cito', ['Workshop']], ['name:Carla', 'Carla', ['Attic', 'Beach house']], ['id:99', '', ['Attic', 'Beach house', 'Workshop']]])('opens an old client link %s as a search', async (clientFilter, value, found) => {
  render(<ProjectsPage role="ADMIN" clientFilter={clientFilter}/>)
  await screen.findByRole('table')
  expect(screen.getByLabelText('Search').value).toBe(value)
  expect(names()).toEqual(found)
})

it('gives a Designer their own tabs and no way to create a project', async () => {
  render(<ProjectsPage role="DESIGNER"/>)
  await screen.findByRole('table')
  expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['All3', 'Waiting for you1', 'Waiting for others1', 'Work started1'])
  expect(screen.queryByRole('link', { name: 'New project' })).toBeNull()
  expect(screen.queryByRole('columnheader', { name: 'Designer' })).toBeNull()
})

it('says that the list is empty', async () => {
  listProjects.mockResolvedValue([])
  render(<ProjectsPage role="DESIGNER"/>)
  expect(await screen.findByText('No projects yet')).toBeTruthy()
})

it('hides internal errors and tries again', async () => {
  listProjects.mockReset(); listProjects.mockRejectedValueOnce(new Error('internal detail')).mockResolvedValue(PROJECTS)
  render(<ProjectsPage role="ADMIN"/>)
  expect((await screen.findByRole('alert')).textContent).not.toContain('internal detail')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('table')).toBeTruthy()
})

it('says once that a project was deleted', async () => {
  leaveNote('Attic was deleted.')
  const page = render(<StrictMode><ProjectsPage role="ADMIN"/></StrictMode>)
  expect(screen.getByText('Attic was deleted.')).toBeTruthy()
  await screen.findByRole('table')
  page.unmount()
  render(<ProjectsPage role="ADMIN"/>)
  await screen.findByRole('table')
  expect(screen.queryByText('Attic was deleted.')).toBeNull()
})
