// The words and numbers of the Reviews pages. The server decides what may be approved.
import { workflowRequest } from '../../api/clientWorkflow.js'
import { refreshMenuCounts } from '../../components/useMenuCounts.js'
import { money, onDay, projectView, quoted } from '../projects/projectSteps.js'
import { count } from './catalogWords.js'

/** Below this score the page says that the software was unsure. It only picks what is pointed out:
 *  every device stays on the plan, and the detector itself drops scores below 0.50. */
export const UNSURE_BELOW = 0.7

export const planVersion = row => `${row.floor_plan_name || `Plan ${row.floor_plan_id}`}, version ${row.revision_number}`
export const clientOf = row => row.client_name || 'the client'
export const designerOf = row => row.designer_name || 'the designer'
export const starting = text => text[0].toUpperCase() + text.slice(1)

/** The plans that wait, the longest first, and the approved ones, the newest first. */
export function splitReviews(rows) {
  const of = (status, sign) => rows.filter(row => row.status === status).sort((one, other) => sign * (new Date(one.decided_at) - new Date(other.decided_at)))
  return { waiting: of('submitted', 1), approved: of('approved', -1) }
}

/** Approves a plan or gives it back. Answers how the plan stands now. */
export async function sendDecision(row, approve, note) {
  const message = note.trim()
  // The server refuses when somebody else decided, or the designer sent it again, since this page loaded.
  const saved = await workflowRequest(`/admin/draft-submissions/${row.review_id}`, { method: 'POST', body: { approve, note: message, ...row.action_id && { expected_action_id: row.action_id } } })
  refreshMenuCounts()
  return { ...row, status: approve ? 'approved' : 'returned', message, action_id: null, decided_at: saved?.decided_at || new Date().toISOString() }
}

/** The name of the room around a point, or null. */
function roomAt({ x, y }, rooms) {
  const inside = ({ boundary }) => boundary.reduce((within, point, index) => {
    const before = boundary.at(index - 1)
    return (point.y > y) !== (before.y > y) && x < (before.x - point.x) * (y - point.y) / (before.y - point.y) + point.x ? !within : within
  }, false)
  return rooms.find(room => room.disposition !== 'rejected' && room.name && inside(room))?.name || null
}

const CHECKED = { accepted: 'confirmed it', corrected: 'changed it' }
/** The devices with a low score, the lowest first, numbered as on the drawing. */
export function unsureDevices({ draft, scores = {}, presentations, designer }) {
  return draft.symbols.filter(symbol => symbol.disposition !== 'rejected' && scores[symbol.id] < UNSURE_BELOW).sort((one, other) => scores[one.id] - scores[other.id])
    .map((symbol, index) => {
      const room = roomAt(symbol.center, draft.rooms)
      return { id: symbol.id, number: index + 1, name: `${presentations[symbol.id].name}${room ? ` in ${room}` : ''}`, text: `Score ${scores[symbol.id].toFixed(2)}. ${starting(designer)} ${CHECKED[symbol.disposition] || 'left it as the software drew it'}.` }
    })
}

/** Who put the devices on the plan: "The software found 16 devices and Dan Reyes added 2." */
export function deviceOrigin({ draft, scores = {}, designer }) {
  const shown = draft.symbols.filter(symbol => symbol.disposition !== 'rejected'), found = shown.filter(symbol => symbol.id in scores).length, added = shown.length - found
  if (!shown.length) return 'There are no devices on this plan.'
  if (!found) return `${starting(designer)} placed every device by hand.`
  return `The software found ${count(found, 'device', 'devices')}${added ? ` and ${designer} added ${added}` : ''}.`
}

/** What the material list adds up to, for the text around it. Null while it is not known. */
export function materialSums(bom) {
  if (!bom?.items) return null
  const totals = Object.entries(bom.totals || {})
  return { lines: bom.items.length, unpriced: bom.items.filter(item => item.unit_price == null).length, unmeasured: bom.unmeasured_count || 0, incomplete: Boolean(bom.incomplete),
    amount: totals.length ? totals.map(([currency, total]) => money(total, currency)).join(' and ') : null }
}

/** What the Admin is asked once more before a plan goes to the Client. `kept`: the other approved plans of the project. */
export function sendingText(row, sums, kept) {
  const gaps = sums && [sums.unpriced && `${count(sums.unpriced, 'item has', 'items have')} no price yet`, sums.unmeasured && `${count(sums.unmeasured, 'part is', 'parts are')} not fully measured`].filter(Boolean).join(', and ')
  const cost = !sums ? '' : ` ${sums.amount ? `The ${sums.incomplete ? 'subtotal' : 'total'} is ${sums.amount}` : 'Nothing has a price yet'}${gaps ? `, and ${gaps}` : ''}.`
  return `${starting(clientOf(row))} can then approve or reject the plan and its cost.${cost}${kept ? ` The cost of ${count(kept, 'other approved plan', 'other approved plans')} of this project is added to it.` : ''}`
}

/** The progress of the project, and the card under it. `marks`: the devices with a low score. */
export function reviewView({ row, project, workflow, marks }) {
  const client = clientOf(row), designer = designerOf(row)
  const view = project && projectView({ project, workflow, role: 'ADMIN', plans: null })
  if (row.status === 'submitted') return { steps: view?.steps, next: { kind: 'next', lead: 'Next step', title: `Approve this plan or return it to ${designer}`,
    text: `Look at the drawing, ${marks ? `the ${count(marks, 'marked device', 'marked devices')}` : 'the devices'} and the cost.${row.note ? ` ${starting(designer)} wrote: ${quoted(row.note)}` : ''}` } }
  if (row.status === 'returned') return { steps: view?.steps, next: { kind: 'wait', lead: `Waiting for ${designer}`, title: 'The plan is back with the designer', text: `${starting(designer)} can read your comment now. The next version comes back here.` } }
  if (!view || view.stage === 'for_approval') return { steps: view?.steps, next: { kind: 'wait', lead: `Waiting for ${client}`, title: 'The plan is with the client', text: `You have nothing to do now. It comes back to your Home when ${client} answers.` } }
  return { steps: view.steps, next: { kind: 'wait', lead: `Approved ${onDay(row.decided_at)}`, title: 'This plan is approved', text: `The project is at “${view.steps[Math.min(view.at, view.steps.length - 1)].label}” now.` } }
}
