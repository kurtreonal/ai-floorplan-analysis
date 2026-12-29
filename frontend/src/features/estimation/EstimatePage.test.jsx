/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EstimatePage } from './EstimatePage.jsx'
import { listProjectPrices } from '../../api/projectPricing.js'
import { workflowRequest } from '../../api/clientWorkflow.js'

vi.mock('../../api/clientWorkflow.js', async () => ({ ...await vi.importActual('../../api/clientWorkflow.js'), workflowRequest: vi.fn() }))
vi.mock('../../api/projectPricing.js', async () => ({ ...await vi.importActual('../../api/projectPricing.js'),
  listProjectPrices: vi.fn(), fetchProjectPrice: vi.fn() }))
const designer = { user: { role: 'DESIGNER' } }
beforeEach(() => { listProjectPrices.mockResolvedValue([]); workflowRequest.mockResolvedValue({ published_at: null, estimate: null }) })
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('shows what the Client sees and the working list, and loads both again', async () => {
  render(<EstimatePage projectId={15} session={designer} />)
  expect(await screen.findByText(/^Nothing yet\. After an Admin approves a plan/)).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Materials and cost' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Material list' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
  await waitFor(() => expect(workflowRequest).toHaveBeenCalledTimes(2))
})

it('shows the approved BOM the Client sees, with its captured total', async () => {
  workflowRequest.mockResolvedValue({ published_at: '2026-12-18T02:00:00Z', estimate: { kind: 'approved_bom', items: [{ category: 'Device', name: 'Duplex outlet', quantity: '4', unit: 'piece', unit_price: '150.00', currency: 'PHP', cost: '600.00' }], totals: { PHP: '600.00' }, currency: 'PHP', total: '600.00', incomplete: true, estimated: false } })
  render(<EstimatePage projectId={15} session={designer} />)
  expect(await screen.findByRole('heading', { name: 'What the Client sees' })).toBeTruthy()
  expect(workflowRequest).toHaveBeenCalledWith('/projects/15/approved-bom', expect.anything())
  expect(screen.getByText('Duplex outlet')).toBeTruthy()
  expect(screen.getByText('Priced so far')).toBeTruthy()
  expect(screen.getByText(/^The list from the plan that was approved on /)).toBeTruthy()
})

it('keeps the rest of the page when the approved BOM cannot load', async () => {
  workflowRequest.mockRejectedValue(Object.assign(new Error('x'), { status: 503 }))
  render(<EstimatePage projectId={15} session={designer} />)
  expect(await screen.findByText(/What the Client sees could not be loaded/)).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Material list' })).toBeTruthy()
})

it('adds no approved-BOM message for a project that cannot be opened', async () => {
  workflowRequest.mockRejectedValue(Object.assign(new Error('x'), { status: 404 }))
  render(<EstimatePage projectId={15} session={designer} />)
  await waitFor(() => expect(screen.queryByText(/Loading what the Client sees/)).toBeNull())
  expect(screen.queryByText(/What the Client sees could not be loaded/)).toBeNull()
  expect(screen.queryByRole('heading', { name: 'What the Client sees' })).toBeNull()
})
