/* @vitest-environment jsdom */
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ScalePanel } from './ScalePanel.jsx'
vi.mock('./SourceViewsPanel.jsx', () => ({ SourceViewsPanel: () => <button data-select-plan-area>Mark the plan</button> }))
afterEach(cleanup)

const usual = { measurement_method: 'auto', height_mode: 'automatic', scale_denominator: 100, source_paper_size: 'A3', floor_to_ceiling_height_meters: 3, outlet_center_height_meters: .3, switch_center_height_meters: 1.2, service_height_above_floor_meters: null, fixture_connection_height_meters: null, fixture_center_height_meters: null, display_paper_size: 'ORIGINAL' }
const live = { disposition: 'accepted' }
function panel({ section = 'scale', values, metric, context, draft, ...more } = {}) {
  const calls = { onSave: vi.fn(), onSaveDisplay: vi.fn(), onAutomatic: vi.fn(), onUseRuler: vi.fn(), onOpenChange: vi.fn() }
  function Panel() {
    const [open, setOpen] = useState(true), [now, setNow] = useState({ ...usual, ...values }), [dirty, setDirty] = useState(false)
    const model = { values: now, dirty, status: 'idle', record: { settings: usual, effective_measurement: { ceiling_height_meters: 3, measurement_state: 'estimated', estimated: true, ...metric } }, update: change => { setNow(current => ({ ...current, ...change })); setDirty(true) }, onSave: () => calls.onSave(now), onSaveDisplay: () => calls.onSaveDisplay(now), onAutomatic: calls.onAutomatic, ...more.model }
    return <><button id="plan-menu">Plan</button><ScalePanel open={open} section={section} model={model} context={context} draft={draft} canSave onUseRuler={calls.onUseRuler} onOpenChange={next => { calls.onOpenChange(next); setOpen(next) }} {...more}/></>
  }
  render(<Panel/>)
  return calls
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } }), button = name => screen.getByRole('button', { name })

describe('scale and heights', () => {
  it('opens at the thing that is asked for, and gives the keyboard back when it closes', () => {
    const { onOpenChange } = panel({ section: 'heights' })
    expect(document.activeElement).toBe(screen.getByLabelText('Ceiling'))
    fireEvent.keyDown(document.activeElement, { key: 'Escape' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(document.activeElement.id).toBe('plan-menu')
    expect(document.querySelector('[data-height]')).toBeTruthy() // It stays there while it is closed, so running work goes on.
  })
  it('says that a scale is only a guess, and offers a measured distance first', () => {
    const { onUseRuler, onAutomatic } = panel({ metric: { assumed_paper_size: 'A3', scale_denominator: 100 } })
    expect(screen.getByText('A guess: A3 paper at 1:100')).toBeTruthy()
    expect(screen.getByText(/The scale is a guess/)).toBeTruthy()
    fireEvent.click(button('Measure a known distance'))
    fireEvent.click(button('Use the usual settings'))
    expect([onUseRuler, onAutomatic].every(call => call.mock.calls.length === 1)).toBe(true)
  })
  it('saves only a complete set of settings', () => {
    const { onSave } = panel({ section: 'heights' }), save = () => button('Save these settings')
    expect(save().disabled).toBe(true) // Nothing changed.
    type('Ceiling', '2.8')
    expect(save().disabled).toBe(false)
    type('Where the scale comes from', 'full_sheet')
    expect(save().disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/flat scan of the whole paper/))
    type('Scale of the drawing', '50')
    fireEvent.click(save())
    expect(onSave.mock.calls[0][0]).toMatchObject({ floor_to_ceiling_height_meters: 2.8, measurement_method: 'full_sheet', full_sheet_confirmed: true, scale_denominator: 50, drawing_scale_confirmed: true })
  })
  it('refuses a height that cannot be and says why', () => {
    panel({ section: 'heights' })
    type('Outlets', '120')
    expect(screen.getByText('Enter a number from 0 to 100.')).toBeTruthy()
    expect(button('Save these settings').disabled).toBe(true)
  })
  it('points out heights that do not fit the ceiling, and leaves your own heights alone', () => {
    panel({ draft: { symbols: [{ ...live, mounting_height_meters: 4 }, { disposition: 'rejected', mounting_height_meters: 9 }], wirings: [{ ...live, height_above_floor_meters: 1 }] } })
    expect(screen.getByRole('alert').textContent).toMatch(/do not fit the ceiling/)
    expect(screen.getByText(/leave 2 heights that you set/)).toBeTruthy()
  })
  it('asks which plan to measure when the page has several, before anything else', () => {
    panel({ section: 'view', context: { multiple_scale_views: true } })
    expect(document.activeElement.textContent).toBe('Mark the plan')
    expect(button('Measure a known distance').disabled).toBe(true)
  })
  it('keeps the paper for printing apart from the scale', () => {
    const { onSaveDisplay } = panel({ section: 'layout' })
    expect(screen.getByRole('dialog', { name: 'Paper for printing' })).toBeTruthy()
    expect(screen.queryByLabelText('Ceiling')).toBeNull()
    type('Paper', 'A4')
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }))
    expect(onSaveDisplay.mock.calls[0][0].display_paper_size).toBe('A4')
  })
  it('lets someone who only looks read the settings, not change them', () => {
    panel({ section: 'heights', canSave: false })
    expect(screen.getByLabelText('Ceiling').matches(':disabled')).toBe(true)
    expect(button('Measure a known distance').disabled).toBe(true)
  })
})
