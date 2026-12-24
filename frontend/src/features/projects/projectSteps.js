// Where a project is and whose turn it is, for the project page (U6) and the lists (U7, workRows.js).
// The backend owns the stages; this only puts them into five steps and plain words. It never
// decides what someone may do.
import { getAdminHref, getDemoInterpretationHref, getEstimateHref, getProjectHref } from '../../routes/projectRoutes.js'
import { messageDay } from '../messages/messageDate.js'

export const STEPS = ['Request', 'Design', 'Approval', 'Final bid', 'Work']
export const STEP_OF = { submitted: 0, for_validation: 0, returned_to_client: 0, site_visit_scheduled: 1, for_quotation: 1, for_design: 1, for_review: 1,
  for_approval: 2, client_rejected: 2, client_approved: 3, bid_finalized: 3, in_progress: 4, completed: 5 }
export const NOTHING = 'You have nothing to do now.'

export const money = (amount, currency = 'PHP') => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount))
const yesterday = value => { const day = new Date(); day.setDate(day.getDate() - 1); return new Date(value).toDateString() === day.toDateString() }
export const dayInText = value => { const day = messageDay(value); return day === 'Today' ? 'today' : yesterday(value) ? 'yesterday' : day }
export const onDay = value => { const day = dayInText(value); return ['today', 'yesterday'].includes(day) ? day : `on ${day}` }
export const listed = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
export const quoted = text => `“${text.trim()}”`

export const isRequest = project => project.intake_status === 'pending_admin'
export const stageOf = (project, workflow) => workflow?.stage || project.workflow_stage || (isRequest(project) ? 'submitted' : 'for_design')

/** What the Client turned down last, or null: the plan, or with `finalBid` the final bid. Newest decision first. */
const rejection = (decisions, finalBid = false) => {
  const latest = (decisions || []).find(item => item.final_bid || item.subject_type === 'publication')
  return latest?.decision === 'rejected' && !latest.outdated && Boolean(latest.final_bid) === finalBid ? latest : null
}

/** The current final bid with its quotation and the Client's answer. Null until the costs are loaded. */
export function bidState({ bids, quotations, decisions } = {}) {
  if (!bids) return null
  const bid = (bids.finalizations || []).find(item => item.id === bids.current_finalization_id)
  const quotation = bid && (quotations || []).find(item => item.id === bid.quotation_id)
  const decision = quotation && (decisions || []).find(item => item.subject_type === 'quotation' && item.subject_id === quotation.id)
  const state = !bid ? (!bids.approved_bom ? 'no-list' : bids.approved_bom.incomplete || !bids.approved_bom.currency ? 'unpriced' : 'ready')
    : decision ? decision.decision : quotation?.published_at ? 'sent' : 'saved'
  return { state, bid, quotation, decision, replaced: !bid && (bids.finalizations || []).length > 0 }
}

// `key` names the step, so the lists can call it by a short name of their own.
const next = (key, title, text, action) => ({ key, kind: 'next', lead: 'Next step', title, text, action })
const wait = (key, who, title, text, action) => ({ key, kind: 'wait', lead: who, title, text, action })

function adminRequest({ project, stage, workflow }, client) {
  if (stage === 'returned_to_client') return wait('returned', `Waiting for ${client}`, 'The request is back with the client', `${NOTHING} It comes back to your Home when ${client} sends it again.`)
  if (stage === 'submitted') {
    const missing = (workflow?.checklist || []).filter(item => !item.complete).map(item => item.label.toLowerCase())
    return next('request', `Check the request from ${client}`, missing.length ? `Still missing: ${listed(missing)}. Return the request, or add them yourself in “Edit project details”.`
      : project.blueprint_availability === 'available_now' ? 'Every required detail is here. Look at them and at the floor plan, then accept or return the request.'
        : 'Every required detail is here. Look at them, then accept or return the request.', { label: 'Go to the decision', task: 'decision' })
  }
  const asked = project.preferred_designer_name ? `${client} asked for ${project.preferred_designer_name}.` : `${client} has no preferred designer.`
  const before = stage === 'site_visit_scheduled' ? 'A site visit is booked.' : stage === 'for_quotation' ? 'A quotation was sent.' : 'The request is complete.'
  return next('assign', 'Assign a designer', `${before} ${asked}`, { label: 'Choose a designer', task: 'decision' })
}

function adminBid({ project, stage, history, costs }, client) {
  const now = bidState(costs), toCosts = getProjectHref(project.id, 'costs')
  if (!now) return next('bid', 'Set the final bid', 'See the approved plan’s cost, and add labor, extra charges and markup.', { label: 'Open the costs', href: toCosts, main: true })
  if (now.state === 'no-list') return next('list', 'Send the material list', 'The plan is approved, but its materials and prices are not with the client yet.', { label: 'Open the costs', href: toCosts, main: true })
  if (now.state === 'unpriced') return next('unpriced', 'Complete the material list', 'Some materials have no price or no measured length. Fix them, then approve the plan again.', { label: 'Open the material list', href: getEstimateHref(project.id), main: true })
  if (now.state === 'ready') {
    const approved = history.findLast(event => event.stage === 'client_approved')
    return next('bid', now.replaced ? 'Set the final bid again' : 'Set the final bid', now.replaced ? 'The plan or its prices changed after the last final bid, so that one no longer counts.'
      : approved ? `${client} approved the plan and its materials ${onDay(approved.created_at)}.` : 'The plan and its materials are approved.', { label: 'Set the final bid', task: 'bid', href: toCosts, main: true })
  }
  const price = money(now.bid.grand_total, now.bid.currency)
  if (now.state === 'saved') return next('publish', 'Publish the final bid', `Version ${now.quotation?.version ?? ''} is saved for ${price}. ${client} cannot see it until you publish it.`.replace('  ', ' '), { label: 'Publish the final bid', task: 'publish', main: true })
  if (now.state === 'sent') return wait('bid-sent', `Waiting for ${client}`, 'The final bid is with the client', `${NOTHING} It comes back to your Home when ${client} answers.`)
  if (now.state === 'approved' && stage === 'bid_finalized') return next('start', 'Start the work', `${client} approved the final bid of ${price} ${onDay(now.decision.decided_at)}.`, { label: 'Start the work', task: 'start', main: true })
  return next('new-bid', 'Set a new final bid', `${client} rejected the last one.${now.decision?.reason ? ` ${quoted(now.decision.reason)}` : ''}`, { label: 'Set a new final bid', task: 'bid', href: toCosts, main: true })
}

function admin(view, client, designer) {
  const { project, stage, costs, history } = view
  if (isRequest(project)) return adminRequest(view, client)
  if (stage === 'for_review') return next('review', 'Check the plan', `${designer} sent it. Look at the plan and its materials, then approve it for ${client} or return it with a note.`, { label: 'Open Reviews', href: getAdminHref('reviews'), main: true })
  if (stage === 'for_approval') return wait('plan-sent', `Waiting for ${client}`, 'The plan is with the client', `${NOTHING} It comes back to your Home when ${client} answers.`)
  if (stage === 'client_rejected' && !rejection(costs?.decisions, true)) {
    const answer = rejection(costs?.decisions)
    return next('redesign', `${client} rejected the plan`, answer?.reason ? quoted(answer.reason) : 'Send it back, so the designer can correct it.', { label: 'Send it back to the designer', task: 'redesign', main: true })
  }
  if (['client_approved', 'bid_finalized', 'client_rejected'].includes(stage)) return adminBid(view, client)
  if (stage === 'in_progress') return wait('working', 'The work has started', 'The project is under way', 'Mark it as finished when the job is done.', { label: 'Mark as finished', task: 'finish' })
  if (stage === 'completed') return finished(history)
  return wait('drawing', `Waiting for ${designer}`, `${designer} draws the plan`, `${stage === 'site_visit_scheduled' ? 'A site visit is booked. ' : ''}${NOTHING} The plan comes to your Reviews when it is ready.`)
}

const finished = history => wait('finished', 'Finished', 'This project is finished', `It was completed ${onDay(history.findLast(event => event.stage === 'completed')?.created_at)}.`)

const planName = plan => plan.name || plan.display_name || plan.original_filename
const editor = (project, plan) => plan.latest_job?.status === 'completed' ? getDemoInterpretationHref(project.id, plan.project_floor_id, plan.id, plan.latest_job.job_id) : null

function designerPlans({ project, plans, stage, costs }, client) {
  const toPlans = getProjectHref(project.id, 'plans')
  if (!plans) return next('plans', 'Work on the plan', 'Open the plans of this project.', { label: 'Open the plans', href: toPlans, main: true })
  const open = plan => ({ label: 'Open the plan', href: editor(project, plan) || toPlans, main: true })
  const returned = plans.filter(plan => plan.submission?.status === 'returned')
  if (returned.length) {
    const [plan] = returned, { decided_by_name: by, decided_at: at, message } = plan.submission
    return next('correct', `Correct ${planName(plan)}`, `${by || 'VED'} returned it ${onDay(at)}${message ? `: ${quoted(message)}` : '.'}${returned.length > 1 ? ` ${returned.length - 1} more came back too.` : ''}`, open(plan))
  }
  if (!plans.length) {
    if (project.blueprint_availability === 'unavailable') return next('blank', 'Start a blank plan', `${client} has no floor plan, so you draw it yourself.`, { label: 'Start a blank plan', task: 'blank', href: toPlans, main: true })
    return next('upload', 'Add the floor plan', project.blueprint_availability === 'later' ? `${client} sends it later. Add it when you have it.` : 'Upload the client’s floor plan, so the software can read it.', { label: 'Add the floor plan', task: 'upload', href: toPlans, main: true })
  }
  const answer = stage === 'for_design' && rejection(costs?.decisions)
  if (answer) return next('correct', plans.length > 1 ? 'Correct the plans' : `Correct ${planName(plans[0])}`, `${client} rejected ${plans.length > 1 ? 'them' : 'it'}${answer.reason ? `: ${quoted(answer.reason)}` : '.'}`, plans.length > 1 ? { label: 'Open the plans', href: toPlans, main: true } : open(plans[0]))
  const busy = plans.find(plan => ['queued', 'processing'].includes(plan.latest_job?.status))
  const unread = plans.find(plan => !plan.latest_job || ['failed', 'cancelled'].includes(plan.latest_job.status))
  const unsent = plans.find(plan => plan.latest_job?.status === 'completed' && (plan.submission?.status ?? 'not_submitted') === 'not_submitted')
  if (unsent) return next('finish', `Finish ${planName(unsent)}`, 'Check the devices and the wiring, then send the plan to VED.', open(unsent))
  if (unread) return next('read', 'Find the devices', `${planName(unread)} is uploaded. The software reads it, then you check what it found.`, { label: 'Open the plans', href: toPlans, main: true })
  if (busy) return wait('reading', 'The software is working', `It is reading ${planName(busy)}`, 'You can leave this page. Check what it found when it is done.')
  return wait('checking', 'Waiting for VED', 'VED is checking the plan', `${NOTHING} VED approves the plan or returns it with a note.`)
}

function designerView(view, client) {
  const { stage, costs, history } = view
  if (stage === 'for_approval') return wait('plan-sent', `Waiting for ${client}`, 'The plan is with the client', `${NOTHING} VED approved it, and ${client} decides next.`)
  if (stage === 'client_rejected') {
    const bid = rejection(costs?.decisions, true), answer = bid || rejection(costs?.decisions)
    return wait('rejected', 'Waiting for VED', bid ? `${client} rejected the final bid` : `${client} rejected the plan`, `${answer?.reason ? `${quoted(answer.reason)} ` : ''}VED decides what happens next.`)
  }
  if (stage === 'client_approved' || stage === 'bid_finalized') return wait('bidding', 'Waiting for VED', 'The plan is approved', `${NOTHING} VED sets the final bid with the client.`)
  if (stage === 'in_progress') return wait('working', 'The work has started', 'The project is under way', NOTHING)
  if (stage === 'completed') return finished(history)
  return designerPlans(view, client)
}

function notes({ project, stage, history, plans, costs, at, role }, client, designer) {
  const staff = role === 'ADMIN', last = (...stages) => history.findLast(event => stages.includes(event.stage))
  const sent = last('submitted')
  const bid = bidState(costs)?.state, returned = (plans || []).some(plan => plan.submission?.status === 'returned')
  const done = [
    sent ? `Sent ${dayInText(sent.created_at)}` : `Created ${dayInText(project.created_at)}`,
    last('for_approval') ? `Finished ${dayInText(last('for_approval').created_at)}` : 'Finished',
    `${client} approved the plan`, `${client} approved the bid`,
    last('completed') ? `Finished ${dayInText(last('completed').created_at)}` : 'Finished',
  ]
  const current = [
    stage === 'returned_to_client' ? `Back with ${client}` : stage === 'submitted' ? 'You are checking it' : 'Accepted, needs a designer',
    staff ? (stage === 'for_review' ? 'You are checking the plan' : `${designer} draws the plan`) : returned ? 'A plan was returned' : stage === 'for_review' ? 'VED is checking the plan' : 'You draw the plan',
    stage === 'client_rejected' ? `${client} rejected the plan` : `Waiting for ${client}`,
    !staff ? 'VED sets the price' : stage === 'client_rejected' ? `${client} rejected the bid` : { saved: 'Ready to publish', sent: `Waiting for ${client}`, approved: `${client} approved it`, rejected: `${client} rejected it` }[bid] || 'Next',
    last('in_progress') ? `Started ${dayInText(last('in_progress').created_at)}` : 'Now',
  ]
  const later = ['', 'After a designer is assigned', at === 0 ? 'After the plan is ready' : `${client} decides on the plan`, at < 2 && !staff ? 'VED sets the price' : 'After the plan is approved', 'After the bid is approved']
  return STEPS.map((label, index) => ({ label, state: index < at ? 'done' : index === at ? 'now' : 'later', note: (index < at ? done : index === at ? current : later)[index] }))
}

/** `plans`: the floor plans with their latest_job and submission. `costs`: { bids, quotations, decisions }. */
export function projectView({ project, workflow, role, plans, costs }) {
  const stage = stageOf(project, workflow)
  const history = Array.isArray(workflow?.history) ? workflow.history : []
  const bidRejected = stage === 'client_rejected' && Boolean(rejection(costs?.decisions, true))
  const at = isRequest(project) ? 0 : bidRejected ? 3 : STEP_OF[stage] ?? 1
  const view = { project, workflow, stage, history, plans, costs, at, role }
  const client = project.client_name || 'the client', designer = project.designer_name || 'The designer'
  return { stage, at, steps: notes(view, client, designer), next: role === 'ADMIN' ? admin(view, client, designer) : designerView(view, client) }
}
