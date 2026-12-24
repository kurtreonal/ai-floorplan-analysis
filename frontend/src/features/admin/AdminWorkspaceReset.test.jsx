/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { AdminWorkspaceReset } from './AdminWorkspaceReset.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const NOW = '2026-12-24T10:00:00Z', designer = (id, label) => ({ id, label, email: `${id}@example.test` })
const IDLE = { phase: 'idle', server_time: NOW, fingerprint: 'f1', suggested_admin_id: 1, counts: { projects: 6, accounts: 9, admins: 2 }, administrators: [{ id: 1, label: 'Ana Admin' }], designers: [designer(3, 'Dan Designer'), designer(4, 'Dee Designer')] }
const PENDING = { id: 12, phase: 'pending', server_time: NOW, due_at: '2026-12-24T10:05:00Z' }
let answers
beforeEach(() => {
  answers = { 'GET /admin/workspace-reset': IDLE, 'POST /admin/workspace-reset': PENDING, 'POST /admin/workspace-reset/12/cancel': { phase: 'cancelled', server_time: NOW } }
  workflowRequest.mockImplementation(async (path, options = {}) => { const answer = answers[`${options.method || 'GET'} ${path}`]; if (answer instanceof Error) throw answer; return answer })
})
const posts = () => workflowRequest.mock.calls.filter(([, options]) => options?.method === 'POST')
const ask = async () => { fireEvent.click(await screen.findByRole('button', { name: 'Reset the workspace' })); return within(await screen.findByRole('alertdialog')) }

it('says in numbers what a reset does, and starts nothing by itself', async () => {
  render(<AdminWorkspaceReset/>)
  expect((await screen.findByText('Moved out of the lists')).nextSibling.textContent).toBe('All 6 projects')
  expect(screen.getByText('Accounts that are deleted').nextSibling.textContent).toBe('5 clients, 1 designer and 1 other admin')
  expect(posts()).toEqual([])
})

it('starts the five minutes only with a designer and the exact words, and can be cancelled', async () => {
  render(<AdminWorkspaceReset/>)
  const question = await ask(), start = question.getByRole('button', { name: 'Start the five minutes' })
  expect(start.disabled).toBe(true)
  const words = question.getByLabelText('Type RESET WORKSPACE ACCESS')
  fireEvent.change(words, { target: { value: 'RESET WORKSPACE ACCESS' } })
  expect(start.disabled).toBe(true) // Two designers, and none is chosen yet.
  fireEvent.change(question.getByLabelText('Designer who stays'), { target: { value: '4' } })
  fireEvent.change(words, { target: { value: 'reset workspace access' } })
  expect(start.disabled).toBe(true)
  fireEvent.change(words, { target: { value: 'RESET WORKSPACE ACCESS' } })
  fireEvent.click(start)
  expect(await screen.findByRole('heading', { name: /The reset starts in [45]:\d\d/ })).toBeTruthy()
  expect(posts()[0]).toEqual(['/admin/workspace-reset', { method: 'POST', body: { confirmation: 'RESET WORKSPACE ACCESS', expected_fingerprint: 'f1', request_id: expect.any(String), keep_admin_id: 1, keep_designer_id: 4 } }])
  fireEvent.click(screen.getByRole('button', { name: 'Cancel the reset' }))
  expect(await screen.findByText('The reset was cancelled. Nothing changed.')).toBeTruthy()
})

it('shows a refusal in the question and keeps what was typed', async () => {
  answers['POST /admin/workspace-reset'] = new Error('Something changed since. Look again.')
  answers['GET /admin/workspace-reset'] = { ...IDLE, designers: [designer(3, 'Dan Designer')] }
  render(<AdminWorkspaceReset/>)
  const question = await ask()
  expect(question.getByLabelText('Designer who stays').value).toBe('3') // The only one is chosen already.
  fireEvent.change(question.getByLabelText('Type RESET WORKSPACE ACCESS'), { target: { value: 'RESET WORKSPACE ACCESS' } })
  fireEvent.click(question.getByRole('button', { name: 'Start the five minutes' }))
  expect(await question.findByText('Something changed since. Look again.')).toBeTruthy()
  await waitFor(() => expect(question.getByLabelText('Type RESET WORKSPACE ACCESS').value).toBe('RESET WORKSPACE ACCESS'))
})
