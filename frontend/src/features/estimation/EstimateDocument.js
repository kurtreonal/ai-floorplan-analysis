import { createElement as h } from 'react'
import { Document, Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer'
import { displayUnit } from '../../utils/displayUnits.js'
import { bidLines } from './bidLines.js'

const styles = StyleSheet.create({
  page: { paddingTop: 30, paddingBottom: 62, paddingHorizontal: 34, fontFamily: 'Helvetica', fontSize: 9, color: '#173448' },
  header: { borderBottomWidth: 2, borderBottomColor: '#ed6943', paddingBottom: 12, marginBottom: 20, flexDirection: 'row', justifyContent: 'space-between' },
  details: { width: '76%' },
  title: { fontFamily: 'Helvetica-Bold', fontSize: 15, marginBottom: 9 },
  field: { fontSize: 9, lineHeight: 1.3, marginBottom: 5 },
  label: { fontFamily: 'Helvetica-Bold' },
  logo: { width: 88, height: 70, objectFit: 'contain' },
  status: { fontSize: 9, marginBottom: 7, color: '#496477' },
  tableHead: { flexDirection: 'row', backgroundColor: '#173448', color: '#ffffff', paddingVertical: 8 },
  row: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: .5, borderBottomColor: '#d6e0e7' },
  cell: { paddingHorizontal: 5, fontSize: 8 },
  product: { fontFamily: 'Helvetica-Bold', marginBottom: 3 },
  muted: { color: '#536b7d', fontSize: 7, marginTop: 2 },
  total: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#eef4f7', padding: 10, marginTop: 8, fontFamily: 'Helvetica-Bold', fontSize: 11 },
  note: { fontSize: 8, lineHeight: 1.5, marginTop: 10, color: '#536b7d' },
  bidRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, paddingHorizontal: 10, borderBottomWidth: .5, borderBottomColor: '#d6e0e7' },
  decisions: { marginTop: 10, padding: 10, borderWidth: .5, borderColor: '#cbd8e0' },
  decision: { fontSize: 9, lineHeight: 1.4 },
  footer: { position: 'absolute', bottom: 25, left: 34, right: 34, borderTopWidth: .5, borderTopColor: '#cbd8e0', paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: '#536b7d' },
})
const widths = ['8%', '42%', '12%', '9%', '14%', '15%']
const number = value => value == null ? 'Not measured' : new Intl.NumberFormat('en-PH', { maximumFractionDigits: 4 }).format(Number(value))
const money = (value, currency) => value == null ? 'Not priced' : `${currency || ''} ${new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value))}`.trim()
const short = (value, max = 200) => String(value || 'Not provided').slice(0, max)
const cell = (content, index, key) => h(View, { key, style: [styles.cell, { width: widths[index], textAlign: index >= 2 ? 'right' : 'left' }] }, typeof content === 'string' ? h(Text, null, content) : content)

// Shared React-PDF document: browser pdf(...).toBlob() and Node renderToFile/Stream.
export function EstimateDocument({ report, logo }) {
  const project = report.project
  const bid = bidLines(report.bid)
  const field = (label, value) => h(Text, { key: label, style: styles.field }, h(Text, { style: styles.label }, `${label}: `), String(value || 'Not provided'))
  return h(Document, { title: report.subject, author: 'VED Electrical Services', subject: report.subject },
    h(Page, { size: 'A4', style: styles.page, wrap: true },
      h(View, { fixed: true, wrap: false, style: styles.header },
        h(View, { style: styles.details }, h(Text, { style: styles.title }, 'VED Electrical Services'),
          field('Project', project.name), field('Location', project.location), field('Owner', project.client_name || project.owner_name), field('Subject', report.subject)),
        h(Image, { src: logo, style: styles.logo })),
      h(View, { fixed: true, style: styles.footer }, h(Text, null, 'Planning and estimation · VED Electrical Services'), h(Text, { render: ({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}` })),
      h(Text, { style: styles.status }, `${report.status} | Exported ${new Date(report.createdAt).toLocaleDateString('en-PH')}`),
      h(View, { fixed: true, style: styles.tableHead }, ...['No.', 'Material / brand', 'Quantity', 'Unit', 'Unit price', 'Amount'].map((title, index) => cell(title, index, title))),
      ...report.rows.map((row, index) => h(View, { key: index, wrap: false, style: styles.row },
        cell(String(index + 1), 0, 'no'),
        cell(h(View, null, h(Text, { style: styles.product }, short(row.name, 230)), row.brand && h(Text, null, row.brand.slice(0, 100)), h(Text, { style: styles.muted }, `${row.category}${row.code && !/-[0-9a-f]{16,64}$/i.test(row.code) ? ` · ${row.code.slice(0, 90)}` : ''}`)), 1, 'product'),
        cell(number(row.quantity), 2, 'quantity'), cell(displayUnit(row.unit), 3, 'unit'), cell(money(row.price, row.currency), 4, 'price'), cell(money(row.amount, row.currency), 5, 'amount'))),
      !report.rows.length && h(Text, { style: styles.note }, 'No materials in this version.'),
      h(View, { wrap: false }, ...Object.entries(report.totals).map(([currency, total]) => h(View, { key: currency, style: styles.total }, h(Text, null, report.incomplete ? 'Priced subtotal' : 'Total estimate'), h(Text, null, money(total, currency)))),
        !Object.keys(report.totals).length && h(Text, { style: styles.note }, 'No priced total available.'),
        // T3.4b: the finalized bid's labor and markup, or the Admin's non-binding preview.
        bid?.binding && h(View, { key: 'bid' }, ...bid.lines.map(([label, amount]) => h(View, { key: label, style: styles.bidRow }, h(Text, null, label), h(Text, null, money(amount, bid.currency)))),
          h(View, { style: styles.total }, h(Text, null, 'Final bid total'), h(Text, null, money(bid.total, bid.currency)))),
        bid && !bid.binding && h(Text, { style: styles.note }, bid.note),
        report.decisions?.length > 0 && h(View, { key: 'decisions', style: styles.decisions }, h(Text, { style: styles.product }, 'Client decisions'),
          ...report.decisions.map(line => h(Text, { key: line, style: styles.decision }, line))),
        h(Text, { style: styles.note }, report.basis),
        report.incomplete && h(Text, { style: styles.note }, 'Partial estimate: some materials still need prices or measurements.'),
        report.wireCount && h(Text, { style: styles.note }, report.wireCount),
        h(Text, { style: styles.note }, 'For planning and cost estimation. This document does not represent professional electrical approval.'))))
}
