/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { importTrainedLegends, importApprovedPdfLegends, listAdminLegends, listLegendReferenceImages, saveAdminLegend, saveLegendReferenceImage, setLegendAvailability, uploadLegendArtwork } from '../../api/adminLegends.js'
import { AdminLegendPanel } from './AdminLegendPanel.jsx'
vi.mock('../../api/adminLegends.js', () => ({ listAdminLegends: vi.fn(), saveAdminLegend: vi.fn(), importTrainedLegends: vi.fn(), importApprovedPdfLegends: vi.fn(),
  uploadLegendArtwork: vi.fn(), listLegendReferenceImages: vi.fn(), saveLegendReferenceImage: vi.fn(), setLegendAvailability: vi.fn() }))
vi.mock('../detection-review/legendArtwork.js', () => ({ useLegendArtwork: () => ({ image: null, status: 'missing' }) }))
beforeEach(() => { listLegendReferenceImages.mockResolvedValue([]) })
afterEach(() => { cleanup(); vi.resetAllMocks() })

const legend = (id, name, more) => ({ id, class_id: id - 1, name, is_active: true, ...more })
const button = name => screen.getByRole('button', { name })
async function choose(item) {
  fireEvent.pointerDown(await screen.findByRole('button', { name: 'Import' }), { button: 0 })
  fireEvent.click(await screen.findByRole('menuitem', { name: item }))
}

it('shows one device for its copies from several drawings, and saves nothing on load', async () => {
  listAdminLegends.mockResolvedValue([legend(1, 'Panelboard [sheet-10:L04]'), legend(2, 'Panelboard [sheet-13:L04]')])
  render(<AdminLegendPanel/>)
  expect(await screen.findByRole('rowheader', { name: 'Panelboard' })).toBeTruthy()
  expect(screen.getByText('1 symbol')).toBeTruthy()
  expect(screen.getAllByRole('button', { name: 'Turn off Panelboard' })).toHaveLength(1)
  expect(screen.queryByText(/sheet-1[03]/)).toBeNull()
  expect(saveAdminLegend).not.toHaveBeenCalled()
  expect(setLegendAvailability).not.toHaveBeenCalled()
})

it('imports only when asked, from one source, and loads the list again', async () => {
  listAdminLegends.mockResolvedValue([])
  importApprovedPdfLegends.mockResolvedValue([legend(1, 'One')]); importTrainedLegends.mockResolvedValue([legend(1, 'One')])
  render(<AdminLegendPanel/>)
  expect(await screen.findByText('No symbols yet')).toBeTruthy()
  expect(importApprovedPdfLegends).not.toHaveBeenCalled()
  await choose('From approved drawings')
  expect(await screen.findByText(/from the approved drawings are in the list\. Symbols you already had did not change/)).toBeTruthy()
  expect(importApprovedPdfLegends).toHaveBeenCalledTimes(1)
  expect(importTrainedLegends).not.toHaveBeenCalled()
  expect(listAdminLegends).toHaveBeenCalledTimes(2)
  await choose('From the trained software')
  expect(await screen.findByText(/from the trained software are in the list/)).toBeTruthy()
  expect(importTrainedLegends).toHaveBeenCalledTimes(1)
  expect(saveAdminLegend).not.toHaveBeenCalled()
})

it('adds a symbol only when it is saved, with the next free number', async () => {
  listAdminLegends.mockResolvedValue([legend(3, 'Panelboard')])
  saveAdminLegend.mockResolvedValue(legend(4, 'Test outlet'))
  render(<AdminLegendPanel/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Add a symbol' }))
  fireEvent.click(button('Save symbol'))
  expect(await screen.findByText('Enter the name of the device.')).toBeTruthy()
  expect(saveAdminLegend).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Name of the device'), { target: { value: 'Test outlet' } })
  fireEvent.click(button('Save symbol'))
  expect(await screen.findByText('Saved Test outlet.')).toBeTruthy()
  expect(saveAdminLegend).toHaveBeenCalledTimes(1)
  expect(saveAdminLegend).toHaveBeenCalledWith({ class_id: 3, name: 'Test outlet', is_active: true }, undefined)
})

it('keeps the source of a symbol when it is renamed, and gives every copy the picture', async () => {
  const rows = [legend(1, 'Panelboard [sheet-10:L04]'), legend(2, 'Panelboard [sheet-13:L04]')]
  listAdminLegends.mockResolvedValue(rows); saveAdminLegend.mockResolvedValue(rows[0]); uploadLegendArtwork.mockResolvedValue({})
  render(<AdminLegendPanel/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Panelboard' }))
  fireEvent.click(screen.getByLabelText('Upload a picture'))
  const file = new File(['x'], 'panel.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText('Picture of the symbol'), { target: { files: [new File(['x'], 'panel.pdf', { type: 'application/pdf' })] } })
  expect(screen.getByText(/panel\.pdf: Choose a PNG, JPG or WebP picture\./)).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Picture of the symbol'), { target: { files: [file] } })
  fireEvent.click(button('Save symbol'))
  await waitFor(() => expect(uploadLegendArtwork).toHaveBeenCalledWith(1, file, [1, 2]))
  expect(saveAdminLegend).toHaveBeenCalledWith({ class_id: 0, name: 'Panelboard [sheet-10:L04]', is_active: true }, 1)
  expect(saveLegendReferenceImage).not.toHaveBeenCalled()
})

it('turns every copy of a device off, and says so', async () => {
  const rows = [legend(1, 'Panelboard [sheet-10:L04]'), legend(2, 'Panelboard [sheet-13:L04]'), legend(3, 'Test switch')]
  listAdminLegends.mockResolvedValueOnce(rows).mockResolvedValue(rows.map(row => ({ ...row, is_active: row.id === 3 })))
  setLegendAvailability.mockResolvedValue([])
  render(<AdminLegendPanel/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Turn off Panelboard' }))
  expect(await screen.findByText('Panelboard is turned off. Designers no longer see it.')).toBeTruthy()
  expect(setLegendAvailability).toHaveBeenCalledWith([1, 2], false)
  expect(screen.queryByRole('rowheader', { name: 'Panelboard' })).toBeNull()
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Search')))
  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'inactive' } })
  expect(within(screen.getByRole('table')).getByRole('button', { name: 'Turn on Panelboard' })).toBeTruthy()
})

it('reports a change that failed, and does not try it again by itself', async () => {
  listAdminLegends.mockResolvedValue([legend(2, 'Test switch')])
  setLegendAvailability.mockRejectedValue(new Error('Connection interrupted'))
  render(<AdminLegendPanel/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Turn off Test switch' }))
  expect(await screen.findByText('Connection interrupted')).toBeTruthy()
  expect(setLegendAvailability).toHaveBeenCalledTimes(1)
  expect(saveAdminLegend).not.toHaveBeenCalled()
})
