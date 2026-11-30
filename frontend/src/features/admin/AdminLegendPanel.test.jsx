/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { importTrainedLegends, importApprovedPdfLegends, listAdminLegends, listLegendReferenceImages, saveAdminLegend, setLegendAvailability } from '../../api/adminLegends.js'
import { AdminLegendPanel } from './AdminLegendPanel.jsx'
vi.mock('../../api/adminLegends.js', () => ({listAdminLegends:vi.fn(), saveAdminLegend:vi.fn(), importTrainedLegends:vi.fn(), importApprovedPdfLegends:vi.fn(),
  uploadLegendArtwork:vi.fn(), listLegendReferenceImages:vi.fn(), saveLegendReferenceImage:vi.fn(), setLegendAvailability:vi.fn()}))
beforeEach(() => { listLegendReferenceImages.mockResolvedValue([]) })
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('shows one catalog meaning with recoverable source aliases, without deleting or saving on load', async () => {
  listAdminLegends.mockResolvedValue([
    { id: 1, class_id: 0, name: 'Panelboard [sheet-10:L04]', is_active: true },
    { id: 2, class_id: 1, name: 'Panelboard [sheet-13:L04]', is_active: true },
  ])
  render(<AdminLegendPanel />)
  await screen.findByText('Panelboard')
  expect(screen.getByText('1 device and wiring entries in the combined library.')).toBeTruthy()
  expect(screen.getAllByText('Deactivate')).toHaveLength(1)
  expect(screen.queryByText(/sheet-1[03]/)).toBeNull()
  expect(saveAdminLegend).not.toHaveBeenCalled()
  expect(setLegendAvailability).not.toHaveBeenCalled()
})

it('imports all approved PDF definitions independently of trained weights, only on admin action', async () => {
  listAdminLegends.mockResolvedValue([])
  importApprovedPdfLegends.mockResolvedValue(Array.from({ length: 40 }, (_, i) => ({ id: i + 1 })))
  render(<AdminLegendPanel />)
  await waitFor(() => expect(screen.getByText('Import approved drawing legends').disabled).toBe(false))
  expect(importApprovedPdfLegends).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Import approved drawing legends'))
  await screen.findByText(/Drawing library combined\. Existing entries and images kept/)
  expect(importApprovedPdfLegends).toHaveBeenCalledTimes(1)
  expect(importTrainedLegends).not.toHaveBeenCalled()
  expect(saveAdminLegend).not.toHaveBeenCalled()
})

it('imports only on explicit action and reloads without approving detections', async () => {
  listAdminLegends.mockResolvedValue([])
  importTrainedLegends.mockResolvedValue(Array.from({ length: 56 }, (_, i) => ({ id: i + 1 })))
  render(<AdminLegendPanel />)
  await waitFor(() => expect(screen.getByText('Import trained legends').disabled).toBe(false))
  expect(importTrainedLegends).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Import trained legends'))
  await screen.findByText(/Trained library combined\. Existing entries and images kept/)
  expect(importTrainedLegends).toHaveBeenCalledTimes(1)
  expect(listAdminLegends).toHaveBeenCalledTimes(2)
  expect(saveAdminLegend).not.toHaveBeenCalled()
})

it('loads the catalog once on mount and saves an explicit legend only on submit', async () => {
  listAdminLegends.mockResolvedValue([])
  saveAdminLegend.mockResolvedValue({id:1,class_id:0,name:'Test outlet',is_active:true})
  render(<AdminLegendPanel />)
  expect(listAdminLegends).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(screen.getByText('Add legend').disabled).toBe(false))
  fireEvent.click(screen.getByText('Add legend'))
  await waitFor(() => expect(screen.getByLabelText('Legend name').disabled).toBe(false))
  expect(saveAdminLegend).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Legend name'), {target:{value:'Test outlet'}})
  fireEvent.click(screen.getByText('Add active legend'))
  await screen.findByText('Test outlet saved.')
  expect(saveAdminLegend).toHaveBeenCalledTimes(1)
  expect(saveAdminLegend).toHaveBeenCalledWith({class_id:0,name:'Test outlet',is_active:true}, undefined)
})

it('reports a failed availability change without retrying it', async () => {
  listAdminLegends.mockResolvedValue([{id:2,class_id:1,name:'Test switch',is_active:true}])
  setLegendAvailability.mockRejectedValue(new Error('Connection interrupted'))
  render(<AdminLegendPanel />)
  fireEvent.click(await screen.findByText('Deactivate'))
  expect((await screen.findByRole('alert')).textContent).toBe('Connection interrupted')
  expect(setLegendAvailability).toHaveBeenCalledTimes(1)
  expect(setLegendAvailability).toHaveBeenCalledWith([2], false)
  expect(saveAdminLegend).not.toHaveBeenCalled()
})
