/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { QuotationsPanel } from './QuotationsPanel.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const PUBLISHED = { id: 1, version: 1, scope_summary: 'Rewire two floors.', amount: '125000.50', currency: 'PHP', valid_until: '2099-01-31', published_at: '2026-12-21T09:00:00', source: 'manual' }
const DRAFT = { id: 2, version: 2, scope_summary: 'Rewire two floors; LED fixtures.', amount: '118000.00', currency: 'PHP', valid_until: null, published_at: null, source: 'manual' }
const EXPIRED = { ...DRAFT, id: 3, version: 3, valid_until: '2020-01-31' }

// T3.3 (panel item S13): versioned quotations the Admin writes and publishes.
it('saves a new version from the form and reloads the list', async () => {
  workflowRequest.mockResolvedValueOnce([]).mockResolvedValueOnce(DRAFT).mockResolvedValueOnce([DRAFT])
  const onChanged = vi.fn()
  render(<QuotationsPanel projectId={7} canEdit onChanged={onChanged} />)
  expect(await screen.findByText('No quotations yet.')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Quoted scope'), { target: { value: '  Rewire two floors; LED fixtures. ' } })
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '118000' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save as new version' }))
  await waitFor(() => expect(onChanged).toHaveBeenCalled())
  expect(workflowRequest).toHaveBeenCalledWith('/projects/7/quotations', { method: 'POST', body: { scope_summary: 'Rewire two floors; LED fixtures.', amount: '118000', currency: 'PHP', valid_until: null } })
  expect(await screen.findByText('Not published')).toBeTruthy()
})

it('publishes an unpublished, unexpired version and starts a new version from an old one', async () => {
  workflowRequest.mockResolvedValueOnce([EXPIRED, DRAFT, PUBLISHED]).mockResolvedValueOnce({ ...DRAFT, published_at: '2026-12-21T10:00:00' }).mockResolvedValueOnce([EXPIRED, { ...DRAFT, published_at: '2026-12-21T10:00:00' }, PUBLISHED])
  render(<QuotationsPanel projectId={7} canEdit />)
  const item = version => screen.getByText(new RegExp(`^Version ${version} `)).closest('li')
  await screen.findByText(/^Version 2 /)
  expect(within(item(1)).queryByRole('button', { name: 'Publish' })).toBeNull()  // already published
  expect(within(item(3)).queryByRole('button', { name: 'Publish' })).toBeNull()  // expired
  fireEvent.click(within(item(1)).getByRole('button', { name: 'Start new version from this' }))
  expect(screen.getByLabelText('Quoted scope').value).toBe('Rewire two floors.')
  expect(screen.getByLabelText('Amount').value).toBe('125000.50')
  fireEvent.click(within(item(2)).getByRole('button', { name: 'Publish' }))
  await waitFor(() => expect(workflowRequest).toHaveBeenCalledWith('/projects/7/quotations/2/publish', { method: 'POST' }))
  await waitFor(() => expect(within(item(2)).getByText('Published to the Client')).toBeTruthy())
})

it('is read-only for the assigned Designer', async () => {
  workflowRequest.mockResolvedValueOnce([PUBLISHED])
  render(<QuotationsPanel projectId={7} canEdit={false} />)
  expect(await screen.findByText('Rewire two floors.')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.queryByLabelText('Quoted scope')).toBeNull()
})
