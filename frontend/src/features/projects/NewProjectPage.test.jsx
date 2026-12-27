/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { createProject, ProjectApiError } from '../../api/projects.js'
import { NewProjectPage } from './NewProjectPage.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../api/projects.js', async () => ({ ...await vi.importActual('../../api/projects.js'), createProject: vi.fn() }))

const person = (id, role, label, more) => ({ id, role, label, username: `user${id}`, disabled: false, ...more })
const ACCOUNTS = [person(5, 'CLIENT', 'Carla', { phone_number: '0917 555 0101' }), person(7, 'CLIENT', 'Cito', { phone_number: '0917 555 0202' }), person(8, 'CLIENT', 'Gone', { disabled: true }), person(6, 'DESIGNER', 'Dan'), person(9, 'DESIGNER', 'Dan')]
beforeEach(() => { workflowRequest.mockResolvedValue(ACCOUNTS); window.location.hash = '#/app/projects/new' })
afterEach(() => { cleanup(); vi.resetAllMocks(); window.location.hash = '' })

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Create project' }))
async function fill() {
  render(<NewProjectPage/>)
  await screen.findByRole('option', { name: 'Carla' })
  type('Client account', '5'); type('Project name', '  Beach house '); type('Location', ' Pasig '); type('Budget in pesos', '₱85,000'); type('Assign to', '6')
  for (const choice of ['Renovation', 'Electrical', 'The client sends it later']) fireEvent.click(screen.getByLabelText(choice))
}

it('says what is missing beside each field and goes to the first one', async () => {
  render(<NewProjectPage/>)
  await screen.findByRole('option', { name: 'Carla' })
  expect(screen.queryByText('Choose a client.')).toBeNull()
  submit()
  expect(screen.getByText('Correct 9 fields above to create the project.')).toBeTruthy()
  const client = screen.getByLabelText('Client account')
  await waitFor(() => expect(document.activeElement).toBe(client))
  expect(client.getAttribute('aria-invalid')).toBe('true')
  for (const text of ['Choose a client.', 'Enter a phone number with at least 7 digits.', 'Enter a project name.', 'Enter the location.', 'Enter an amount in numbers, for example 85000.', 'Choose at least one.', 'Choose a designer.']) expect(screen.getByText(text)).toBeTruthy()
  expect(createProject).not.toHaveBeenCalled()
})

it('goes to a choice when that is the only thing missing', async () => {
  await fill()
  fireEvent.click(screen.getByLabelText('Electrical'))
  submit()
  expect(screen.getByText('Correct 1 field above to create the project.')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByLabelText('Electrical'))
})

it('sends the exact details and opens the new project', async () => {
  createProject.mockResolvedValue({ id: 31 })
  await fill()
  type('Preferred start date (optional)', '2099-01-05'); type('Instructions for the designer (optional)', 'Ring the bell.')
  submit()
  await waitFor(() => expect(window.location.hash).toBe('#/app/projects/31'))
  expect(createProject).toHaveBeenCalledWith(expect.objectContaining({
    client_id: 5, designer_id: 6, name: 'Beach house', location: 'Pasig', contact_number: '0917 555 0101', allocated_budget: '85000', service_category: 'renovation', service_scopes: ['electrical'],
    blueprint_availability: 'later', preferred_start_date: '2099-01-05', designer_instructions: 'Ring the bell.',
  }), { signal: expect.any(AbortSignal) })
})

it('fills in the client’s number but keeps one you typed', async () => {
  render(<NewProjectPage/>)
  await screen.findByRole('option', { name: 'Carla' })
  const phone = screen.getByLabelText('Contact number')
  type('Client account', '5'); expect(phone.value).toBe('0917 555 0101')
  type('Client account', '7'); expect(phone.value).toBe('0917 555 0202')
  type('Contact number', '02 8123 4567'); type('Client account', '5'); expect(phone.value).toBe('02 8123 4567')
})

it('offers only accounts that are on, and tells two people with one name apart', async () => {
  render(<NewProjectPage/>)
  expect(await screen.findByRole('option', { name: 'Dan (user6)' })).toBeTruthy()
  expect(screen.getByRole('option', { name: 'Dan (user9)' })).toBeTruthy()
  expect(screen.queryByRole('option', { name: 'Gone' })).toBeNull()
})

it('says at once that a date is in the past', async () => {
  await fill()
  type('Preferred start date (optional)', '2020-01-05')
  expect(screen.getByText('Choose today or a later date.')).toBeTruthy()
  submit()
  expect(createProject).not.toHaveBeenCalled()
})

it('sends once, however often you click', async () => {
  let done
  createProject.mockReturnValue(new Promise(resolve => { done = resolve }))
  await fill()
  submit()
  const button = screen.getByRole('button', { name: 'Creating…' })
  expect(button.disabled).toBe(true)
  fireEvent.click(button); fireEvent.submit(button.closest('form'))
  expect(createProject).toHaveBeenCalledTimes(1)
  await act(async () => done({ id: 31 }))
})

it.each([[503, 'VED can’t save projects right now.'], [422, 'VED did not accept these details.'], [403, 'Your account can’t create projects.'], [0, 'the project may exist already']])('keeps what you typed after error %s', async (status, text) => {
  createProject.mockRejectedValue(new ProjectApiError('database internals', status))
  await fill()
  submit()
  expect((await screen.findByRole('alert')).textContent).toContain(text)
  expect(screen.getByLabelText('Project name').value).toBe('  Beach house ')
  expect(screen.queryByText('database internals')).toBeNull()
  expect(screen.getByRole('button', { name: 'Create project' }).disabled).toBe(false)
})
