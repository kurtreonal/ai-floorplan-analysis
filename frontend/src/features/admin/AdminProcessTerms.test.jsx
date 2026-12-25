/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { AdminProcessTerms } from './AdminProcessTerms.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const version = (number, body) => ({ version: number, body, created_at: '2026-12-22T09:00:00', created_by_name: 'Test Admin' })
const terms = (versions, draft = '') => ({ writable: true, draft, versions })
const box = () => screen.getByLabelText('Text for clients')
const button = name => screen.getByRole('button', { name })

// T2.2 (owner answer Q10): the Admin edits the text; each save is a new version.
it('starts from the draft, warns that nothing is saved, then saves version 1', async () => {
  const saved = terms([version(1, 'Our steps.')], 'Draft steps.')
  workflowRequest.mockResolvedValueOnce(terms([], 'Draft steps.')).mockResolvedValue(saved)
  render(<AdminProcessTerms/>)
  expect((await screen.findByText(/No text is saved yet/)).parentElement.textContent).toMatch(/for VED to check\. It has no legal terms/)
  fireEvent.click(button('Check and save the text'))
  expect(box().value).toBe('Draft steps.')
  fireEvent.change(box(), { target: { value: 'Our steps.' } })
  fireEvent.click(button('Save as version 1'))
  expect(await screen.findByText('Version 1 is saved. New project requests must agree to it.')).toBeTruthy()
  expect(workflowRequest).toHaveBeenCalledWith('/admin/process-terms', { method: 'POST', body: { body: 'Our steps.', expected_version: 0 } })
  expect(screen.queryByText(/No text is saved yet/)).toBeNull()
  fireEvent.click(button('Change the text'))
  expect(button('Save as version 2').disabled).toBe(true) // Nothing changed yet.
})

it('keeps the typed text and shows the newer one when someone else saved first', async () => {
  workflowRequest.mockResolvedValueOnce(terms([version(1, 'First text.')]))
    .mockRejectedValueOnce(Object.assign(new Error('Newer version.'), { status: 409 }))
    .mockResolvedValueOnce(terms([version(2, 'Second text.'), version(1, 'First text.')]))
  render(<AdminProcessTerms/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Change the text' }))
  fireEvent.change(box(), { target: { value: 'Mine.' } })
  fireEvent.click(button('Save as version 2'))
  expect(await screen.findByText(/Someone else saved a newer version/)).toBeTruthy()
  expect(box().value).toBe('Mine.')
  expect(button('Save as version 3').disabled).toBe(false)
  fireEvent.click(button('Read version 2'))
  expect(screen.getByText('Second text.')).toBeTruthy()
})

it('keeps the earlier versions to read', async () => {
  workflowRequest.mockResolvedValueOnce(terms([version(2, 'Second text.'), version(1, 'First text.')]))
  render(<AdminProcessTerms/>)
  expect(await screen.findByText('Second text.')).toBeTruthy()
  expect(screen.queryByText('First text.')).toBeNull()
  fireEvent.click(button('Read version 1'))
  expect(screen.getByText('First text.')).toBeTruthy()
})
