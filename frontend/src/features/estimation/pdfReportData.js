import { WIRE_COUNT_CHECK } from '../admin/catalogWords.js'
import { decisionLine } from '../projects/clientDecision.js'

const clean = value => String(value ?? '').replace(/\s*\[(?:pdf-[^\]]+|sheet[- :][^\]]+|u:[^\]]+)\]/gi, '').trim()
const layouts = { lighting: 'Lighting layout', power: 'Power layout', data: 'Data layout' }

// All quantities, captured prices, line totals and grand totals come from the API.
// This adapter formats records; it never recalculates estimate amounts.
export function pdfReportData({ planning, estimate, project, subject, bid = null, decision }) {
  const snapshot = Boolean(estimate)
  const raw = snapshot ? estimate.items : planning.display_groups?.flatMap(group => group.components) ?? planning.items
  const rows = raw.map(row => ({
    category: layouts[row.layout_category] || row.category || (row.material_kind === 'wire' ? 'Wire / cable' : row.material_kind === 'conduit' ? 'Conduit' : row.material_kind === 'fitting' ? 'Conduit fittings' : 'Devices'),
    name: clean(row.client_product_name || row.material_name || row.name),
    brand: clean(row.client_product_brand || row.brand || row.product_identity?.brand),
    code: clean(row.client_product_code || row.material_code || row.item_number),
    quantity: row.unit === 'source pixel' ? null : row.quantity,
    unit: row.unit === 'source pixel' ? '' : row.unit,
    price: row.captured_unit_price ?? row.unit_price,
    currency: row.currency || estimate?.currency,
    amount: row.line_total ?? row.cost,
  }))
  const totals = snapshot ? estimate.totals || (estimate.currency && estimate.total != null ? { [estimate.currency]: estimate.total } : {}) : planning.priced_subtotals || {}
  const incomplete = snapshot ? Boolean(estimate.incomplete) : Boolean(planning.cost_summary?.incomplete || planning.unpriced_items || planning.missing_inputs?.length)
  // What the Client decided on this BOM and on the final bid shown with it (T4.2).
  const decisions = [decisionLine('Plan and costs', decision), bid?.binding ? decisionLine('Final bid', bid.decision) : null].filter(Boolean)
  const guessed = snapshot ? estimate.conduit_fill_estimated : planning.homerun_conduits?.some(entry => entry.estimated)
  return { project, subject, rows, totals, incomplete, bid, decisions,
    wireCount: guessed ? `Estimated wire count: ${WIRE_COUNT_CHECK}` : null,
    status: snapshot ? estimate.kind === 'approved_bom' ? 'Admin-published BOM' : `Saved estimate${estimate.version_number || estimate.version ? ` · Version ${estimate.version_number || estimate.version}` : ''}` : 'Draft bill of materials',
    createdAt: new Date().toISOString(),
    basis: snapshot ? 'Captured quantities and prices from the selected published or saved version.' : 'Calculated quantities and current prices from the displayed BOM.',
  }
}
