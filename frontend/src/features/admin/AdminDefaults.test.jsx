/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applicationDefaults } from '../../api/applicationDefaults.js'
import { AdminDefaults } from './AdminDefaults.jsx'

vi.mock('../../api/applicationDefaults.js', () => ({ applicationDefaults: vi.fn() }))
vi.mock('../../api/materialPrices.js', () => ({ adminMaterialCatalog: vi.fn(async () => []) }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const RECORD = {
  revision: 4, writable: true,
  settings: { paper_size: 'A1', scale_denominator: 100, ceiling_height_meters: 3, outlet_center_height_meters: 0.3,
    switch_center_height_meters: 1.2, display_units: 'metric', planning_conductor_count: 3, editor_snapping: true,
    show_blueprint: true, show_walls: true, show_symbols: true, show_wiring: true,
    labor_rate_per_square_meter: '450.50', extra_charge_percent: null, markup_percent: null },
}

describe('bid rates in shared defaults (T1.4)', () => {
  it('shows saved rates, leaves unset ones empty and sends empty fields as not set', async () => {
    applicationDefaults.mockResolvedValueOnce(RECORD).mockResolvedValueOnce({ ...RECORD, revision: 5 })
    render(<AdminDefaults />)
    const labor = await screen.findByLabelText(/Labor rate/)
    expect(labor.value).toBe('450.50')
    expect(screen.getByLabelText(/Extra charges/).value).toBe('')
    fireEvent.change(screen.getByLabelText(/Markup/), { target: { value: '12.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save new-plan defaults' }))
    await waitFor(() => expect(applicationDefaults).toHaveBeenCalledTimes(2))
    expect(applicationDefaults.mock.calls[1][0]).toMatchObject({
      expected_revision: 4, labor_rate_per_square_meter: '450.50', extra_charge_percent: null, markup_percent: '12.5',
    })
  })
})

describe('site-visit publication gate (T3.2b)', () => {
  it('shows the saved gate setting and sends it when changed', async () => {
    const record = { ...RECORD, settings: { ...RECORD.settings, require_site_visit_before_publication: true } }
    applicationDefaults.mockResolvedValueOnce(record).mockResolvedValueOnce({ ...record, revision: 5 })
    render(<AdminDefaults />)
    const gate = await screen.findByLabelText(/Require a completed site visit/)
    expect(gate.checked).toBe(true)
    fireEvent.click(gate)
    fireEvent.click(screen.getByRole('button', { name: 'Save new-plan defaults' }))
    await waitFor(() => expect(applicationDefaults).toHaveBeenCalledTimes(2))
    expect(applicationDefaults.mock.calls[1][0]).toMatchObject({ require_site_visit_before_publication: false, show_wiring: true })
  })
})
