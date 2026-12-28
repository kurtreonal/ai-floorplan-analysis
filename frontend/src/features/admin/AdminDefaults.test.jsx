/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applicationDefaults } from '../../api/applicationDefaults.js'
import { AdminBidRates } from './AdminBidRates.jsx'
import { AdminDefaults } from './AdminDefaults.jsx'
import { exampleBid, readRate } from './bidRates.js'

vi.mock('../../api/applicationDefaults.js', () => ({ applicationDefaults: vi.fn() }))
vi.mock('../../api/materialPrices.js', () => ({ adminMaterialCatalog: vi.fn(async () => []) }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const RECORD = {
  revision: 4, writable: true,
  settings: { paper_size: 'A1', scale_denominator: 100, ceiling_height_meters: 3, outlet_center_height_meters: 0.3,
    switch_center_height_meters: 1.2, panel_center_height_meters: 1.8, door_width_meters: 0.9, door_height_meters: 2.1, window_width_meters: 1.2, window_sill_height_meters: 0.9, window_top_height_meters: 2.1, display_units: 'metric', planning_conductor_count: 3, editor_snapping: true,
    show_blueprint: true, show_walls: true, show_symbols: true, show_wiring: true, require_site_visit_before_publication: true,
    labor_rate_per_square_meter: '450.50', extra_charge_percent: null, markup_percent: null },
}
const button = name => screen.getByRole('button', { name })
const sent = () => applicationDefaults.mock.calls.map(([body]) => body).filter(Boolean)
const conflict = () => Object.assign(new Error('Newer.'), { status: 409 })

describe('bid rates (T1.4)', () => {
  it('shows saved rates, leaves unset ones empty and sends empty fields as not set', async () => {
    applicationDefaults.mockResolvedValue(RECORD)
    render(<AdminBidRates/>)
    expect((await screen.findByLabelText(/^Labor for each/)).value).toBe('450.50')
    expect(screen.getByLabelText(/^Extra charges/).value).toBe('')
    expect(screen.getByText('You cannot save a final bid while a rate is empty.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/^Markup/), { target: { value: '12.5' } })
    fireEvent.click(button('Save rates'))
    expect(await screen.findByText('The rates are saved. New final bids use them.')).toBeTruthy()
    expect(sent()).toEqual([{ expected_revision: 4, labor_rate_per_square_meter: '450.50', extra_charge_percent: null, markup_percent: '12.5' }])
  })

  it('refuses what is not a rate', async () => {
    applicationDefaults.mockResolvedValue(RECORD)
    render(<AdminBidRates/>)
    fireEvent.change(await screen.findByLabelText(/^Extra charges/), { target: { value: '101' } })
    fireEvent.click(button('Save rates'))
    expect(await screen.findByText('Enter a number from 0 to 100, with up to 2 decimals.')).toBeTruthy()
    expect(sent()).toEqual([])
    expect([readRate('1,250.50', 9999), readRate(' ', 9), readRate('-1', 9), readRate('1.234', 9), readRate('0', 9)]).toEqual(['1250.50', null, undefined, undefined, '0'])
  })

  it('keeps the typed rates when someone else saved first', async () => {
    applicationDefaults.mockResolvedValueOnce(RECORD).mockRejectedValueOnce(conflict()).mockResolvedValue({ ...RECORD, revision: 5 })
    render(<AdminBidRates/>)
    fireEvent.change(await screen.findByLabelText(/^Markup/), { target: { value: '9' } })
    fireEvent.click(button('Save rates'))
    expect(await screen.findByText(/Someone else changed the settings/)).toBeTruthy()
    expect(screen.getByLabelText(/^Markup/).value).toBe('9')
    fireEvent.click(button('Save rates'))
    await waitFor(() => expect(sent()).toHaveLength(2))
    expect(sent()[1]).toMatchObject({ expected_revision: 5, markup_percent: '9' })
  })

  it('works out the example like a real final bid', () => {
    // 100,000 of materials, 5 percent extra, 450 x 100 m2 of labor, 12 percent markup on all three.
    expect(exampleBid({ labor_rate_per_square_meter: '450', extra_charge_percent: '5', markup_percent: '12' }))
      .toEqual({ materials: 100000, charges: 5000, work: 45000, added: 18000, total: 168000 })
  })
})

describe('shared defaults', () => {
  it('saves one group at a time and sends only its own values', async () => {
    applicationDefaults.mockResolvedValue(RECORD)
    render(<AdminDefaults/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Change heights and wires' }))
    fireEvent.change(screen.getByLabelText(/^Outlet height/), { target: { value: 'low' } })
    fireEvent.click(button('Save'))
    expect((await screen.findAllByText('Enter a number from 0 to 100.')).length).toBeGreaterThan(0)
    expect(sent()).toEqual([])
    fireEvent.change(screen.getByLabelText(/^Outlet height/), { target: { value: '0.4' } })
    fireEvent.change(screen.getByLabelText(/^Panel height/), { target: { value: '1.6' } })
    fireEvent.click(button('Save'))
    await waitFor(() => expect(sent()).toEqual([{ expected_revision: 4, ceiling_height_meters: 3, planning_conductor_count: 3, outlet_center_height_meters: 0.4, switch_center_height_meters: 1.2, panel_center_height_meters: 1.6 }]))
    await waitFor(() => expect(document.activeElement).toBe(button('Change heights and wires')))
  })

  it('keeps the usual sizes of doors and windows, with the top of a window above its bottom', async () => {
    applicationDefaults.mockResolvedValue(RECORD)
    render(<AdminDefaults/>)
    expect(await screen.findByText(/^Doors 0\.9 \S+ wide and 2\.1 \S+ high, windows 1\.2/)).toBeTruthy()
    fireEvent.click(button('Change doors and windows'))
    fireEvent.change(screen.getByLabelText(/^Top of a window/), { target: { value: '0.8' } })
    fireEvent.click(button('Save'))
    expect(await screen.findByText('The top must be above the bottom.')).toBeTruthy()
    expect(sent()).toEqual([])
    fireEvent.change(screen.getByLabelText(/^Top of a window/), { target: { value: '2' } })
    fireEvent.click(button('Save'))
    await waitFor(() => expect(sent()).toEqual([{ expected_revision: 4, door_width_meters: 0.9, door_height_meters: 2.1, window_width_meters: 1.2, window_sill_height_meters: 0.9, window_top_height_meters: 2 }]))
  })

  it('counts set-screw EMT fittings until an Admin chooses compression', async () => {
    applicationDefaults.mockResolvedValue(RECORD)
    render(<AdminDefaults/>)
    expect(await screen.findByText(/EMT fittings: set-screw\./)).toBeTruthy()
    fireEvent.click(button('Change standard wires and fittings'))
    expect(screen.getByLabelText('Set-screw').checked).toBe(true)
    fireEvent.click(screen.getByLabelText('Compression')); fireEvent.click(button('Save'))
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect(sent()[0]).toMatchObject({ expected_revision: 4, emt_fitting_style: 'compression' })
  })

  it('shows the saved site-visit rule and sends it when changed (T3.2b)', async () => {
    applicationDefaults.mockResolvedValue(RECORD)
    render(<AdminDefaults/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Change site visit' }))
    const gate = screen.getByLabelText(/A site visit must be completed first/)
    expect(gate.checked).toBe(true)
    fireEvent.click(gate); fireEvent.click(button('Save'))
    await waitFor(() => expect(sent()).toEqual([{ expected_revision: 4, require_site_visit_before_publication: false }]))
  })

  it('changes nothing after Cancel', async () => {
    applicationDefaults.mockResolvedValue(RECORD)
    render(<AdminDefaults/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Change paper and scale' }))
    fireEvent.change(screen.getByLabelText('Paper size'), { target: { value: 'A3' } })
    fireEvent.click(button('Cancel'))
    expect(sent()).toEqual([])
    expect(screen.getByText(/^A1 at 1:100/)).toBeTruthy()
  })
})
