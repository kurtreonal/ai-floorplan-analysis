// The words the project page uses for a project's own choices.
import { messageDay } from '../messages/messageDate.js'
import { SERVICE_CATEGORIES, SERVICE_SCOPES } from './projectIntake.js'
import { money } from './projectSteps.js'

const AVAILABILITY_WORDS = { available_now: 'The client has one', later: 'The client sends it later', unavailable: 'None, so the designer draws it' }

export const workText = project => SERVICE_CATEGORIES.find(([key]) => key === project.service_category)?.[1] || project.service_type_other || null

/** "Electrical, data and CCTV" */
export function includesText(project) {
  const names = SERVICE_SCOPES.filter(([key]) => project.service_scopes?.includes(key)).map(([, label], index) => index && label !== 'CCTV' ? label.toLowerCase() : label)
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** What happened when a project reached a stage, for the history. */
const STAGE_EVENTS = {
  submitted: 'Request sent', for_validation: 'Request accepted', returned_to_client: 'Request returned to the client', site_visit_scheduled: 'Site visit booked', for_quotation: 'Quotation stage',
  for_design: 'Plan with the designer', for_review: 'Plan sent for review', for_approval: 'Plan sent to the client', client_approved: 'Client approved', client_rejected: 'Client rejected',
  bid_finalized: 'Final bid set', in_progress: 'Work started', completed: 'Project finished',
}

/** The facts of the project, in the order people ask for them. */
export function projectFacts(project) {
  return [
    ['Budget', project.allocated_budget == null ? 'Not set' : money(project.allocated_budget)],
    ['Start', project.preferred_start_date ? messageDay(`${project.preferred_start_date}T00:00:00`) : null],
    ['Floor plan', AVAILABILITY_WORDS[project.blueprint_availability]],
  ]
}

const verb = decision => decision.subject_type === 'process_terms' ? 'agreed to' : decision.decision === 'approved' ? 'approved' : 'rejected'
const subject = decision => decision.subject_type === 'process_terms' ? `version ${decision.subject_version} of the terms` : decision.subject_type === 'publication' ? 'the plan and its materials'
  : `${decision.final_bid ? 'the final bid' : 'the quotation'}, version ${decision.subject_version}`

/** Every stage and every decision of the client in one list, newest first. */
export function projectEvents(history, decisions, client) {
  const answers = (decisions || []).map(decision => ({ id: `decision-${decision.id}`, at: decision.decided_at, title: `${client} ${verb(decision)} ${subject(decision)}`, person: decision.decided_by_name, note: decision.reason, decision }))
  // The client's answer also moves the project. It shows once, as the answer.
  const same = event => ['client_approved', 'client_rejected'].includes(event.stage) && answers.some(({ at, decision }) => decision.subject_type !== 'process_terms' && Math.abs(new Date(at) - new Date(event.created_at)) < 10000)
  const stages = (history || []).filter(event => !same(event)).map((event, index) => ({ id: `stage-${index}`, at: event.created_at, title: STAGE_EVENTS[event.stage] || event.label, person: event.actor_name, note: event.note }))
  // Within the same second: the terms, then what the project did, then what the client answered.
  const order = event => event.decision?.subject_type === 'process_terms' ? 0 : event.decision ? 2 : 1
  return [...stages, ...answers].map((event, index) => ({ ...event, index: order(event) * 10000 + index })).sort((one, other) => new Date(other.at) - new Date(one.at) || other.index - one.index)
}

/** What the Client told VED, for the Client. `request` comes from /client/projects/{id}/request. `named` also
 *  has the name and the place, for a page where they can be changed. */
export function requestDetails(request, named = false) {
  return [
    ...(named ? [['Name', request.name], ['Location', request.location]] : []),
    ['Contact', request.contact_number], ['Work', [workText(request), includesText(request).replace(/^(Electrical|Data)/, word => workText(request) ? word.toLowerCase() : word)].filter(Boolean).join(', ')],
    ['Budget', request.allocated_budget == null ? 'Not set' : money(request.allocated_budget)],
    ['Start', request.preferred_start_date ? messageDay(`${request.preferred_start_date}T00:00:00`) : 'No date'],
    !named && ['Floor plan', { available_now: 'You have one', later: 'You send it later', unavailable: 'No plan' }[request.blueprint_availability]],
  ].filter(Boolean)
}

/** One line of the Client's own history, from /client/projects/{id}/timeline. */
export function clientEvent(event) {
  const who = event.mine === false ? 'Someone from your side' : 'You'
  const offer = event.final_bid ? 'the final bid' : `quotation ${event.version}`, price = event.amount && money(event.amount, event.currency)
  const said = event.decision === 'approved' ? 'approved' : 'rejected'
  const [title, text] = {
    request_sent: () => [`${who} sent the request`], request_sent_again: () => [`${who} sent the request again`],
    request_returned: () => [`${event.by_name} from VED returned the request`, event.note],
    terms_agreed: () => [`${who} agreed to the process and terms, version ${event.version}`],
    design_started: () => ['A designer started on the plan'], visit_completed: () => ['Site visit completed'],
    plan_sent: () => ['VED sent the plan and its cost'], plan_updated: () => ['VED sent a new plan or cost'],
    quotation_sent: () => [`VED sent ${offer}`, price],
    plan_decided: () => [`${who} ${said} the plan and its cost`, event.note],
    quotation_decided: () => [`${who} ${said} ${offer}`, [price, event.note].filter(Boolean).join('. ')],
    work_started: () => ['VED started the work'], work_completed: () => ['VED finished the work'],
  }[event.kind]?.() || []
  return title ? { title, text } : null
}
