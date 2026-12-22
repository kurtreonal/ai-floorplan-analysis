import { expect, it } from 'vitest'
import { bidLines } from './bidLines.js'
import { pdfReportData } from './pdfReportData.js'

const AMOUNTS = { kind: 'finalized', binding: true, currency: 'PHP', material_total: '600.00', extra_charge_amount: '30.00',
  labor_amount: '36265.25', markup_amount: '4611.91', grand_total: '41507.16' }
const FULL = { ...AMOUNTS, extra_charge_percent: '5.00', labor_rate: '450.50', floor_area_square_meters: '80.50', markup_percent: '12.50' }

// T3.4b: labor and markup lines; rates only in the Admin's copy.
it('labels lines with rates only when the summary carries them', () => {
  expect(bidLines(null)).toBeNull()
  expect(bidLines(AMOUNTS)).toEqual({ binding: true, currency: 'PHP', total: '41507.16', lines: [
    ['Extra charges', '30.00'], ['Labor', '36265.25'], ['Markup', '4611.91']] })
  expect(bidLines(FULL).lines.map(([label]) => label)).toEqual([
    'Extra charges (5.00% of materials)', 'Labor (80.50 m² × PHP 450.50)', 'Markup (12.50%)'])
})

it('marks the preview as not binding and names unset rates', () => {
  const preview = bidLines({ kind: 'preview', binding: false, labor_rate_per_square_meter: '450.50', extra_charge_percent: '5.00', markup_percent: null })
  expect(preview.binding).toBe(false)
  expect(preview.note).toBe('Labor and markup preview, not binding: labor 450.50 per m², extra charges 5.00% of materials, markup not set. Labor is added when the Admin finalizes the bid with the floor area.')
})

it('says when the last final bid no longer matches the approved BOM', () => {
  const rates = { kind: 'preview', binding: false, labor_rate_per_square_meter: '450.50', extra_charge_percent: '5.00', markup_percent: '12.50' }
  expect(bidLines({ ...rates, outdated: true }).note).toMatch(/^The last final bid used an earlier approved BOM, so it no longer applies\. Labor and markup preview, not binding/)
  expect(bidLines(rates).note).toMatch(/^Labor and markup preview/)
})

it('carries the bid into the PDF report data', () => {
  const estimate = { kind: 'approved_bom', currency: 'PHP', total: '600.00', items: [] }
  expect(pdfReportData({ estimate, project: { name: 'P' }, subject: 'S', bid: AMOUNTS }).bid).toBe(AMOUNTS)
  expect(pdfReportData({ estimate, project: { name: 'P' }, subject: 'S' }).bid).toBeNull()
})
