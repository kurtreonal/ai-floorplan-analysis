import { expect, it } from 'vitest'
import { EstimateDocument } from './EstimateDocument.js'
import { pdfReportData } from './pdfReportData.js'

const APPROVED = { decision: 'approved', reason: null, decided_at: '2026-12-22T19:36:00' }
const REJECTED = { decision: 'rejected', reason: 'Above our ₱30,000 limit.', decided_at: '2026-12-22T19:40:00' }
const BID = { kind: 'finalized', binding: true, currency: 'PHP', extra_charge_amount: '45.00', labor_amount: '1.00', markup_amount: '1.00', grand_total: '41294.40', decision: null }
const estimate = { kind: 'approved_bom', currency: 'PHP', total: '600.00', items: [] }
const text = input => {
  const words = []
  const walk = node => { if (Array.isArray(node)) node.forEach(walk); else if (typeof node === 'string') words.push(node); else if (node?.props) walk(node.props.children) }
  walk(EstimateDocument({ report: pdfReportData({ estimate, project: { name: 'P' }, subject: 'S', ...input }), logo: '' }))
  return words.join('\n')
}

// T4.2 (panel item S12): the PDF shows what the Client decided.
it('prints the decision on the plan and on the final bid', () => {
  const both = text({ decision: APPROVED, bid: { ...BID, decision: REJECTED } })
  expect(both).toMatch(/Client decisions\nPlan and costs: approved by the Client on December 22, 2026.*7:36/)
  expect(both).toMatch(/Final bid: rejected by the Client on December 22, 2026.* Reason: Above our PHP 30,000 limit\./)
  expect(text({ decision: null, bid: BID })).toMatch(/Plan and costs: waiting for the Client's decision\.\nFinal bid: waiting for the Client's decision\./)
})

it('says nothing about a decision on documents the Client never decides on', () => {
  expect(text({})).not.toContain('Client decisions')
  expect(text({ bid: { kind: 'preview', binding: false } })).not.toContain('Client decisions')
})

it('warns that the wire count of a shared conduit is an estimate, in a draft and in an approved list', () => {
  const said = 'Estimated wire count: An electrician must check how many wires may go in one conduit.'
  const draft = estimated => text({ estimate: undefined, planning: { items: [], homerun_conduits: [{ shared: true, estimated }] } })
  expect(draft(true)).toContain(said)
  expect(draft(false)).not.toContain('wire count')
  expect(text({ estimate: { ...estimate, conduit_fill_estimated: true } })).toContain(said)
  expect(text({})).not.toContain('wire count')
})
