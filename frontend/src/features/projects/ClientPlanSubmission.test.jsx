/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { ClientPlanSubmission } from './ClientPlanSubmission.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const file = name => new File(['synthetic'], name, { type: 'image/png' })
const project = allowed => ({ id: 5, name: 'Synthetic project', allowed_layout_types: allowed })
function renderFor(allowed) {
  workflowRequest.mockImplementation(path => Promise.resolve(path === '/client/designers' || path.endsWith('/files') ? [] : { plans: [] }))
  render(<ClientPlanSubmission project={project(allowed)} />)
}

// T2.4 (panel item S17): "All" sends three separate files, saved together or not at all.
it('sends lighting, power and data files together when "All layouts" is chosen', async () => {
  renderFor(['lighting', 'power', 'data'])
  fireEvent.click(await screen.findByLabelText(/All layouts: separate lighting, power and data files/))
  for (const label of ['Lighting', 'Power', 'Data']) fireEvent.change(screen.getByLabelText(`${label} file 1`), { target: { files: [file(`${label}.png`)] } })
  fireEvent.submit(screen.getByRole('button', { name: /send|submit/i }).closest('form'))
  await waitFor(() => expect(workflowRequest).toHaveBeenCalledWith('/client/projects/5/floor-plans/all', expect.objectContaining({ method: 'POST' })))
  const body = workflowRequest.mock.calls.find(([path]) => path.endsWith('/all'))[1].body
  expect(['lighting_file', 'power_file', 'data_file'].map(key => body.get(key)?.name)).toEqual(['Lighting.png', 'Power.png', 'Data.png'])
  expect(body.get('file')).toBeNull()
})

it('asks for all three files before sending anything', async () => {
  renderFor(['lighting', 'power', 'data'])
  fireEvent.click(await screen.findByLabelText(/All layouts/))
  fireEvent.change(screen.getByLabelText('Lighting file 1'), { target: { files: [file('Lighting.png')] } })
  fireEvent.submit(screen.getByRole('button', { name: /send|submit/i }).closest('form'))
  expect((await screen.findByRole('alert')).textContent).toBe('"All layouts" needs a lighting, a power and a data file.')
  expect(workflowRequest.mock.calls.some(([path]) => path.includes('/floor-plans'))).toBe(false)
})

it('offers "All layouts" only when the project allows all three layout types', async () => {
  renderFor(['lighting', 'power'])
  await screen.findByLabelText('Floor-plan file 1')
  expect(screen.queryByLabelText(/All layouts/)).toBeNull()
})

// T2.4b (panel item S16): the notice lists what can be added and the extra-charge percentage.
it('shows the allowed layout types and the extra-charge percentage from settings', async () => {
  workflowRequest.mockImplementation(path => Promise.resolve(path === '/client/upload-rules' ? { extra_charge_percent: '7.50' } : []))
  render(<ClientPlanSubmission project={project(['lighting', 'power'])} />)
  const notice = await screen.findByRole('region', { name: 'Floor-plan upload rules' })
  await waitFor(() => expect(notice.textContent).toContain('Extra charge: 7.5% of the material estimate is added to the bid.'))
  expect(notice.textContent).toContain('Layout types for this project: Lighting layout, Power layout.')
  expect(notice.textContent).not.toContain('All layouts')
  expect(notice.textContent).not.toMatch(/labor|markup/i)
})

it('says when no extra charge is set, and keeps the form usable if the rules fail to load', async () => {
  workflowRequest.mockImplementation(path => Promise.resolve(path === '/client/upload-rules' ? { extra_charge_percent: null } : []))
  render(<ClientPlanSubmission project={project(['lighting', 'power', 'data'])} />)
  expect((await screen.findByRole('region', { name: 'Floor-plan upload rules' })).textContent).toContain('No extra charge is set.')
  cleanup()
  workflowRequest.mockImplementation(path => path === '/client/upload-rules' ? Promise.reject(new Error('offline')) : Promise.resolve([]))
  render(<ClientPlanSubmission project={project(['lighting', 'power', 'data'])} />)
  await waitFor(() => expect(screen.getByRole('region', { name: 'Floor-plan upload rules' }).textContent).toContain('Extra charges could not be loaded right now.'))
  expect(screen.getByLabelText('Floor-plan file 1')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})
