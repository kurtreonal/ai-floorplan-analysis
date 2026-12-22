/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { AdminProcessTerms } from './AdminProcessTerms.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const version = (number, body) => ({ version: number, body, created_at: '2026-12-22T09:00:00', created_by_name: 'Test Admin' })
const box = () => screen.getByLabelText(/^Text for Clients/)

// T2.2 (owner answer Q10): the Admin edits the text; each save is a new version.
it('starts from the draft, warns that nothing is saved, then saves version 1', async () => {
  workflowRequest.mockResolvedValueOnce({ writable: true, draft: 'Draft steps.', versions: [] })
    .mockResolvedValueOnce({ writable: true, draft: 'Draft steps.', versions: [version(1, 'Our steps.')] })
  render(<AdminProcessTerms />)
  expect((await screen.findByRole('note')).textContent).toMatch(/No text is saved yet.*for VED to review/)
  expect(box().value).toBe('Draft steps.')
  fireEvent.change(box(), { target: { value: 'Our steps.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save as version 1' }))
  expect((await screen.findByRole('status')).textContent).toBe('Version 1 saved. New project requests must agree to it.')
  expect(workflowRequest).toHaveBeenLastCalledWith('/admin/process-terms', { method: 'POST', body: { body: 'Our steps.', expected_version: 0 } })
  expect(screen.queryByRole('note')).toBeNull()
  expect(screen.getByRole('button', { name: 'Save as version 2' }).disabled).toBe(true)  // unchanged
})

it('keeps the typed text when another Admin saved first, and lists earlier versions', async () => {
  workflowRequest.mockResolvedValueOnce({ writable: true, draft: '', versions: [version(2, 'Second text.'), version(1, 'First text.')] })
    .mockRejectedValueOnce(new Error('Another Admin saved a newer version. Reload before saving yours.'))
  render(<AdminProcessTerms />)
  expect(await screen.findByText('First text.')).toBeTruthy()
  expect(screen.getByText('Earlier versions (1)')).toBeTruthy()
  fireEvent.change(box(), { target: { value: 'Mine.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save as version 3' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/Another Admin saved/)
  expect(box().value).toBe('Mine.')
})
