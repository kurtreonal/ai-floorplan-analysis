/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { readNote } from '../../lib/leftNote.js'
import { ClientRequestPage } from './ClientRequestPage.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
beforeEach(() => { window.scrollTo = vi.fn(); window.location.hash = '#/app/projects/new' })
afterEach(() => { cleanup(); vi.resetAllMocks() })

const TERMS = { version: 1, body: 'First text.\n1. Send it.\n2. Wait.' }
function open({ terms = () => TERMS, create = () => ({ id: 9 }), rules = () => ({ extra_charge_percent: '7.50' }), upload = () => ({}) } = {}) {
  workflowRequest.mockImplementation(async (path, options) => path === '/client/process-terms' ? terms() : path === '/client/upload-rules' ? rules() : path === '/client/designers' ? [{ id: 4, name: 'Synthetic Designer' }]
    : path === '/client/projects' ? create(options) : upload(path, options))
  render(<ClientRequestPage/>)
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = name => fireEvent.click(screen.getByRole('button', { name }))
const agree = async (version = 1) => { fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(`version ${version}`) })); press('Continue to your project') }
function fill(scopes = ['Electrical']) {
  type('Project name', 'Corner shop'); type('Location', 'Makati City'); type('Contact number', '0917 555 0101'); type('Budget in pesos', '₱90,000')
  fireEvent.click(screen.getByLabelText('Renovation')); scopes.forEach(scope => fireEvent.click(screen.getByLabelText(scope)))
}
const later = () => fireEvent.click(screen.getByLabelText('Yes, I will send it later'))
const sent = () => workflowRequest.mock.calls.filter(([path]) => path === '/client/projects').map(([, options]) => options.body)
const file = name => new File(['synthetic'], name, { type: 'image/png' })

// T2.2 (panel items S7, S12): process and terms first, then the request.
it('opens the form only after the Client agrees, and sends the agreed version', async () => {
  open()
  expect(await screen.findByText('First text.')).toBeTruthy()
  expect(screen.getAllByRole('listitem').map(item => item.textContent)).toContain('Send it.')
  press('Continue to your project')
  expect(screen.getByText('Tick this box to continue.')).toBeTruthy()
  expect(screen.queryByLabelText('Project name')).toBeNull()
  await agree(); fill(); later()
  fireEvent.change(screen.getByLabelText(/^Preferred designer/), { target: { value: '4' } })
  press('Send the request')
  await waitFor(() => expect(window.location.hash).toBe('#/app/projects/9'))
  expect(sent()).toEqual([expect.objectContaining({ name: 'Corner shop', allocated_budget: '90000', terms_version: 1, preferred_designer_id: 4 })])
  expect(readNote()).toBe('Your request was sent to VED.')
})

it('shows the new text when it changed meanwhile, and keeps what was typed', async () => {
  let terms = TERMS, tries = 0
  open({ terms: () => terms, create: () => { if (tries++) return { id: 9 }; terms = { version: 2, body: 'Second text.' }; throw Object.assign(new Error('VED updated its process and terms.'), { status: 409, code: 'TERMS_NOT_AGREED' }) } })
  await agree(); fill(); later(); press('Send the request')
  expect(await screen.findByText('Second text.')).toBeTruthy()
  expect(screen.getByRole('checkbox', { name: /version 2/ }).checked).toBe(false)
  await agree(2)
  expect(screen.getByLabelText('Location').value).toBe('Makati City')
  press('Send the request')
  await waitFor(() => expect(sent().map(body => body.terms_version)).toEqual([1, 2]))
  expect(new Set(sent().map(body => body.request_id)).size).toBe(1)
})

it('explains the process without a box to tick while no text is saved, and can load again', async () => {
  let load = () => { throw new Error('offline') }
  open({ terms: () => load() })
  load = () => ({ version: null, body: null })
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('VED assigns a designer and may visit the site.')).toBeTruthy()
  expect(screen.queryByRole('checkbox')).toBeNull()
  press('Continue to your project')
  expect(await screen.findByLabelText('Project name')).toBeTruthy()
})

// T2.4b (panel item S16): the extra charge from Settings, never labor or markup.
it('shows the extra charge, and works without it', async () => {
  open()
  expect(await screen.findByText('VED adds 7.5% of the material cost to the final bid.')).toBeTruthy()
  expect(document.body.textContent).not.toMatch(/labor|markup/i)
  cleanup(); open({ rules: () => ({ extra_charge_percent: null }) })
  expect(await screen.findByText('VED has not set an extra charge.')).toBeTruthy()
  cleanup(); open({ rules: () => { throw new Error('offline') } })
  await agree()
  expect(screen.getByLabelText('Project name')).toBeTruthy()
})

// T2.4 (panel item S17): three separate files, saved together or not at all.
it('sends lighting, power and data files together when they are apart', async () => {
  open(); await agree(); fill(['Electrical', 'Data'])
  fireEvent.click(screen.getByLabelText('Yes, I can send it now')); fireEvent.click(screen.getByLabelText('Lighting, power and data are in separate files'))
  const pick = name => fireEvent.change(screen.getByLabelText(`${name} file for Floor plan 1`), { target: { files: [file(`${name}.png`)] } })
  pick('Lighting'); press('Send the request')
  expect(screen.getByText('Choose the lighting, power and data files.')).toBeTruthy()
  expect(sent()).toEqual([])
  pick('Power'); pick('Data'); press('Send the request')
  await waitFor(() => expect(workflowRequest).toHaveBeenCalledWith('/client/projects/9/floor-plans/all', expect.objectContaining({ method: 'POST' })))
  const { body } = workflowRequest.mock.calls.find(([path]) => path.endsWith('/all'))[1]
  expect(['lighting_file', 'power_file', 'data_file'].map(key => body.get(key)?.name)).toEqual(['Lighting.png', 'Power.png', 'Data.png'])
  expect(body.get('file')).toBeNull()
})

it('offers separate files only when all three layouts are possible, and says what is wrong with a file', async () => {
  open(); await agree(); fill()
  fireEvent.click(screen.getByLabelText('Yes, I can send it now'))
  expect(screen.queryByLabelText('Lighting, power and data are in separate files')).toBeNull()
  fireEvent.change(screen.getByLabelText('File for Floor plan 1'), { target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } })
  press('Send the request')
  expect(screen.getByText('notes.txt: Choose a PDF, JPG or PNG file.')).toBeTruthy()
})

it('sends only the rest after a file fails', async () => {
  let fail = true
  open({ upload: path => { if (path.endsWith('/floor-plans') && fail) { fail = false; throw new Error('Choose a clearer scan.') } return {} } })
  await agree(); fill(['Data'])
  fireEvent.click(screen.getByLabelText('Yes, I can send it now'))
  fireEvent.change(screen.getByLabelText('File for Floor plan 1'), { target: { files: [file('data.png')] } })
  press('Send the request')
  expect(await screen.findByText(/VED has your request, but not everything arrived\. Choose a clearer scan\./)).toBeTruthy()
  press('Send the rest')
  await waitFor(() => expect(window.location.hash).toBe('#/app/projects/9'))
  expect(sent()).toHaveLength(1)
  expect(workflowRequest.mock.calls.filter(([path]) => path.endsWith('/floor-plans'))).toHaveLength(2)
})

it('sends the size of the place as a message when there is no plan', async () => {
  open(); await agree(); fill()
  fireEvent.click(screen.getByLabelText('No, there is no plan')); press('Send the request')
  expect(document.activeElement).toBe(screen.getByLabelText('Size of the place'))
  type('Size of the place', '10 m by 8 m'); press('Send the request')
  await waitFor(() => expect(workflowRequest).toHaveBeenCalledWith('/projects/9/messages', { method: 'POST', body: { body: 'Size of the place: 10 m by 8 m', request_id: expect.any(String) } }))
})

it('blocks past days for the start date', async () => {
  open(); await agree()
  const today = new Date(), day = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map(part => String(part).padStart(2, '0')).join('-')
  expect(screen.getByLabelText(/^Preferred start date/).min).toBe(day)
})
