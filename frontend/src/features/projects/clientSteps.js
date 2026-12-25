// Where a project is for its Client (U8): the five steps in "you" words, what needs an answer now,
// and one line about it for the list. The server owns the stages and says what can be decided.
import { getProjectHref } from '../../routes/projectRoutes.js'
import { dayInText, isRequest, listed, money, NOTHING, onDay, quoted, STEP_OF, STEPS } from './projectSteps.js'

/** The totals of a price list, one per currency. The server adds them up. */
export const totalsText = totals => listed(Object.entries(totals || {}).map(([currency, total]) => money(total, currency)))
export const quotationTitle = quotation => quotation.final_bid ? 'Final bid' : `Quotation ${quotation.version}`

/** What waits for the Client's answer: returned | plan | bid | quotation, or null. The plan comes first,
 *  because the final bid is built on it. */
export function waitingFor(project) {
  if (project.workflow_stage === 'returned_to_client') return 'returned'
  if (project.plan_can_decide) return 'plan'
  if (project.latest_quotation?.can_decide) return project.latest_quotation.final_bid ? 'bid' : 'quotation'
  return null
}

const rejected = quotation => quotation?.decision?.decision === 'rejected'
const approved = quotation => quotation?.decision?.decision === 'approved'
const bidOf = project => project.latest_quotation?.final_bid ? project.latest_quotation : null

function stepOf(project, waiting) {
  if (isRequest(project)) return 0
  if (waiting === 'plan') return 2
  if (waiting === 'bid') return 3
  // After a rejected plan the designer changes it; after a rejected bid VED makes a new one.
  if (project.workflow_stage === 'client_rejected') return rejected(bidOf(project)) ? 3 : 1
  return STEP_OF[project.workflow_stage] ?? 1
}

const wait = (title, text = NOTHING, lead = 'Waiting for VED') => ({ kind: 'wait', lead, title, text })
const next = (title, text, lead = 'Next step') => ({ kind: 'next', lead, title, text })

/** Who returned the request, when and why. A long note reads better as text than as a title. */
function returnedNote(project) {
  const who = `${project.returned_by_name ? `${project.returned_by_name} from VED` : 'VED'} returned your request`
  const note = project.return_note?.trim() || ''
  return { lead: project.returned_at ? `${who} ${onDay(project.returned_at)}` : who, note, short: note.length > 0 && note.length <= 120 }
}

function card(project, waiting, { planSentAt, startDate, sentAgain }) {
  const { workflow_stage: stage, latest_quotation: quotation } = project, bid = bidOf(project)
  const designer = project.assigned_designer_name
  if (waiting === 'returned') {
    const { lead, note, short } = returnedNote(project)
    return next(short ? quoted(note) : 'Correct your request', `${note && !short ? `${quoted(note)} ` : ''}Correct the request below, then send it again.`, lead)
  }
  if (waiting === 'plan') return next('Decide on the plan and its cost', `${planSentAt ? `VED sent both ${onDay(planSentAt)}. ` : ''}Look at the plan, check the cost, then approve or reject.`)
  if (waiting) return next(`Decide on the ${waiting === 'bid' ? 'final bid' : 'quotation'}`, `VED sent it ${onDay(quotation.published_at)}. Check the amount${waiting === 'bid' ? 's' : ''}, then approve or reject.`)
  if (isRequest(project)) {
    if (rejected(quotation)) return wait('VED has your reason', `${NOTHING} If VED sends a new quotation, it comes here for your answer.`)
    if (stage !== 'submitted') return wait('VED assigns a designer next', `${NOTHING} The designer may visit the site before drawing the plan.`)
    return sentAgain ? wait('VED is checking your request again', `${NOTHING} If something else is missing, it comes back here with a note.`)
      : wait('Your request is with VED', 'VED checks the details. If something is missing, the request comes back to you with a note.')
  }
  if (stage === 'client_rejected') return rejected(bid) ? wait('VED has your reason', `${NOTHING} If VED sends a new bid, it comes here for your answer.`)
    : wait('VED has your reason', `${NOTHING} The new plan comes here for your answer.`)
  if (stage === 'for_approval') return wait('VED is preparing the cost of the plan', `${NOTHING} You can already look at the plan. Its cost comes here for your answer.`)
  if (stage === 'client_approved' || (stage === 'bid_finalized' && !approved(bid))) return wait('VED is preparing the final bid', `${NOTHING} The bid comes here for your answer.`)
  if (stage === 'bid_finalized') return wait('VED can start the work', `${NOTHING}${startDate ? ` The start date you asked for is ${dayInText(`${startDate}T00:00:00`)}.` : ''}`)
  if (stage === 'in_progress') return wait('VED is working on your project', NOTHING, 'The work has started')
  if (stage === 'completed') return wait('This project is finished', 'You can still look at the plan, the prices and the messages.', 'Finished')
  return wait(stage === 'for_review' ? 'VED is checking the plan' : `${designer || 'VED'} draws the plan`, `${NOTHING} The plan and its cost come here for your answer.`)
}

function notes(project, waiting, at, { planSentAt, startedAt, finishedAt }) {
  const { workflow_stage: stage, latest_quotation: quotation } = project, bid = bidOf(project)
  const again = !isRequest(project) && stage === 'client_rejected'
  const checking = ['submitted', 'returned_to_client'].includes(stage)
  const done = [`Started ${dayInText(project.created_at)}`, planSentAt ? `Finished ${dayInText(planSentAt)}` : 'The plan is ready', 'You approved the plan', 'You approved it', finishedAt ? `Finished ${dayInText(finishedAt)}` : 'Finished']
  const current = [
    waiting ? 'Waiting for you' : checking ? 'VED is checking it' : rejected(quotation) ? 'With VED' : 'VED assigns a designer next',
    again ? 'VED is changing the plan' : stage === 'for_review' ? 'VED is checking the plan' : `${project.assigned_designer_name || 'VED'} draws the plan`,
    waiting === 'plan' ? 'Waiting for you' : 'VED is preparing the cost',
    waiting === 'bid' ? 'Waiting for you' : approved(bid) ? 'You approved it' : rejected(bid) ? 'With VED' : 'VED is preparing it',
    startedAt ? `Started ${dayInText(startedAt)}` : 'VED is working on it',
  ]
  const later = ['', checking ? 'After VED checks it' : 'After a designer is assigned', again ? 'After the new plan' : 'After the plan is ready', 'After you approve',
    at === 3 ? approved(bid) ? 'VED starts it next' : 'After you approve' : 'After the final bid']
  return STEPS.map((label, index) => ({ label, state: index < at ? 'done' : index === at ? 'now' : 'later', note: (index < at ? done : index === at ? current : later)[index] }))
}

/** `project` is a row of /client/projects; `events` its history, newest first, when the page has it. */
export function clientView(project, { events, startDate } = {}) {
  const waiting = waitingFor(project), at = stepOf(project, waiting)
  const latest = (...kinds) => events?.find(event => kinds.includes(event.kind))?.at
  const known = { planSentAt: latest('plan_sent', 'plan_updated'), startedAt: latest('work_started'), finishedAt: latest('work_completed'), sentAgain: Boolean(latest('request_sent_again')), startDate }
  return { waiting, at, steps: notes(project, waiting, at, known), next: card(project, waiting, known) }
}

/** One project on the Client's list: what to do, one line of facts, and its button. */
export function clientRow(project) {
  const view = clientView(project), { waiting } = view, quotation = project.latest_quotation
  const budget = project.allocated_budget == null ? '' : ` and your budget is ${money(project.allocated_budget)}`
  const row = { ...view, id: project.id, name: project.name, href: getProjectHref(project.id), visit: project.next_site_visit, open: project.workflow_stage !== 'completed' }
  if (waiting === 'returned') {
    const { lead, note, short } = returnedNote(project)
    return { ...row, what: short ? note : 'Correct your request', facts: `${lead}.`, action: 'Fix the request' }
  }
  if (waiting === 'plan') {
    const { totals, incomplete } = project.approved_bom || {}, cost = totalsText(totals)
    return { ...row, what: 'Look at the plan and its cost, then decide', facts: cost ? `The materials cost ${cost}${incomplete ? ' so far' : ''}${budget}.` : 'Some materials have no price yet.', action: 'See plan and cost' }
  }
  if (waiting) return { ...row, what: `Check the ${waiting === 'bid' ? 'final bid' : 'quotation'}, then decide`, facts: `VED sent it ${onDay(quotation.published_at)}. The ${waiting === 'bid' ? 'total' : 'price'} is ${money(quotation.amount, quotation.currency)}${budget}.`, action: `See the ${waiting === 'bid' ? 'final bid' : 'quotation'}` }
  const { assigned_designer_name: designer, requested_designer_name: asked } = project
  const facts = [designer ? !view.next.title.includes(designer) && `Designer: ${designer}.` : asked && `You asked for ${asked}.`, quotation?.agreed_price && `The agreed price is ${money(quotation.amount, quotation.currency)}.`]
  return { ...row, what: view.next.title, facts: facts.filter(Boolean).join(' '), action: 'Open project' }
}
