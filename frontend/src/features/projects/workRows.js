// Every project as one line: its step, who it waits for and what that person has to do. The home
// pages and the project lists share it (U7). The rules themselves are in projectSteps.js.
import { workflowRequest } from '../../api/clientWorkflow.js'
import { listProjects } from '../../api/projects.js'
import { getProjectHref, getReviewHref, getReviewsHref } from '../../routes/projectRoutes.js'
import { compareLabels } from '../../utils/listOrder.js'
import { isRequest, onDay, projectView, quoted, stageOf, STEPS } from './projectSteps.js'
import { includesText, workText } from './projectWords.js'
import { loadCosts, loadWorkflow } from './useProjectPage.js'
import { loadPlans } from './useProjectPlans.js'

// Your own steps, the most urgent first: [in a list, as a task before the project's name].
const YOURS = {
  request: ['Check the request', 'Check the request for'],
  review: ['Review the plan', 'Review the plan for'],
  redesign: ['Send the plan back', 'Send back the plan for'],
  'new-bid': ['Set a new final bid', 'Set a new final bid for'],
  bid: ['Set the final bid', 'Set the final bid for'],
  list: ['Send the material list', 'Send the material list for'],
  unpriced: ['Complete the material list', 'Complete the material list for'],
  publish: ['Publish the final bid', 'Publish the final bid for'],
  start: ['Start the work', 'Start the work on'],
  assign: ['Assign a designer', 'Assign a designer to'],
  correct: ['Correct the plan', 'Correct the plan for'],
  finish: ['Finish the plan', 'Finish the plan for'],
  read: ['Find the devices', 'Find the devices for'],
  upload: ['Add the floor plan', 'Add the floor plan for'],
  blank: ['Start a blank plan', 'Start a blank plan for'],
  plans: ['Work on the plan', 'Work on the plan for'],
}
const ORDER = Object.keys(YOURS)
// Steps that open the project itself, and what their button says. The other steps bring their own.
const OPENS = { request: ['Check the request'], assign: ['Assign a designer'], redesign: ['Open the project'], start: ['Open the project'], publish: ['Open the final bid', 'costs'] }

// Everyone else's steps: [who, what they do, the same as a sentence].
const OTHERS = {
  returned: ['Client', 'Complete the request', 'The client is completing the request'],
  drawing: ['Designer', 'Draw the plan', 'The designer is drawing the plan'],
  'plan-sent': ['Client', 'Approve or reject the plan', 'The client is deciding on the plan'],
  'bid-sent': ['Client', 'Approve or reject the final bid', 'The client is deciding on the final bid'],
  checking: ['VED', 'Check the plan', 'VED is checking the plan'],
  reading: ['The software', 'Read the plan', 'The software is reading the plan'],
  rejected: ['VED', 'Decide what happens next', 'The client said no. VED decides what happens next'],
  bidding: ['VED', 'Set the final bid', 'VED is setting the final bid'],
  working: ['Nobody', 'The work has started', 'The work has started'],
  finished: ['Nobody', 'Finished', 'Finished'],
}

/** The tabs of a project list, by role. */
export const ROW_TABS = {
  ADMIN: [['all', 'All'], ['you', 'Waiting for you'], ['Designer', 'Waiting for a designer'], ['Client', 'Waiting for a client'], ['work', 'Work started']],
  DESIGNER: [['all', 'All'], ['you', 'Waiting for you'], ['others', 'Waiting for others'], ['work', 'Work started']],
}

/** `details`: the workflow, costs and plans of the project where its step depends on them, and
 *  `sent`, its plans that wait for an Admin. A second plan can wait while the first is with the client. */
export function projectRow(project, role, { workflow = null, costs, plans = null, sent = [] } = {}) {
  const { at, next } = projectView({ project, workflow, role, plans, costs })
  const key = sent.length ? 'review' : next.key, yours = YOURS[key]
  const [who, what, sentence] = yours ? ['You', yours[0]] : OTHERS[key]
  const group = yours ? 'you' : who === 'Nobody' ? 'work' : role === 'ADMIN' ? who : 'others'
  return { id: project.id, name: project.name, client: project.client_name || 'No client yet', designer: isRequest(project) ? null : project.designer_name, project, at, step: STEPS[Math.min(at, STEPS.length - 1)], key, group, who, what, sentence, next, sent }
}

const lowerFirst = text => text.replace(/^[A-Z](?=[a-z])/, letter => letter.toLowerCase())
/** Who and what in one line, for a phone. */
export const waitingLine = row => row.group === 'work' ? row.what : `${row.who}: ${lowerFirst(row.what)}`

function taskText({ key, project, next, sent }) {
  const designer = project.designer_name || 'The designer'
  if (key === 'request') {
    const work = [workText(project), lowerFirst(includesText(project))].filter(Boolean).join(', ')
    return `${project.client_name || 'The client'} sent it ${onDay(project.created_at)}.${work && ` ${work}.`}`
  }
  if (key === 'review' && sent.length > 1) return `${designer} sent ${sent.length} plans.`
  if (key === 'review' && sent.length) return `${designer} sent version ${sent[0].revision_number} ${onDay(sent[0].decided_at)}${sent[0].note ? `: ${quoted(sent[0].note)}` : ''}`
  if (key === 'review') return `${designer} sent it.`
  if (key === 'redesign') return next.text.startsWith('“') ? `${next.title}: ${next.text}` : `${next.title}.`
  return next.text
}

/** Your step in one project as a task: { id, title, name, text, label, href, projectHref }. */
export function projectTask(row) {
  const [label, tab] = OPENS[row.key] || [], projectHref = getProjectHref(row.id)
  const action = row.key === 'review' ? { label: 'Review the plan', href: row.sent.length === 1 ? getReviewHref(row.sent[0].review_id) : getReviewsHref() } : label ? { label, href: getProjectHref(row.id, tab) } : row.next.action
  return { id: `project-${row.id}`, title: YOURS[row.key][1], name: row.name, text: taskText(row), label: action.label, href: action.href, projectHref }
}

/** Your tasks: the most urgent kind first, then the project that waited longest. */
export const projectTasks = rows => rows.filter(row => row.group === 'you')
  .sort((one, other) => ORDER.indexOf(one.key) - ORDER.indexOf(other.key) || new Date(one.project.updated_at) - new Date(other.project.updated_at)).map(projectTask)

const COSTED = ['client_approved', 'bid_finalized', 'client_rejected'], DRAWN = ['site_visit_scheduled', 'for_quotation', 'for_design', 'for_review']

async function loadDetails(project, role, signal) {
  const stage = stageOf(project), { id } = project
  if (isRequest(project)) return {}
  if (role === 'ADMIN') {
    if (!COSTED.includes(stage)) return {}
    const [workflow, costs] = await Promise.all([loadWorkflow(id, signal), loadCosts(id, true, signal)])
    return { workflow, costs }
  }
  const drawn = DRAWN.includes(stage)
  if (!drawn && stage !== 'client_rejected') return {}
  // A project whose plans can't be read still shows, with a link to its plans.
  const [plans, decisions] = await Promise.all([drawn ? loadPlans(id, signal).catch(() => null) : null, workflowRequest(`/projects/${id}/client-decisions`, { signal }).catch(() => null)])
  return { plans, costs: { bids: null, quotations: null, decisions: Array.isArray(decisions) ? decisions : null } }
}

/** All your projects as rows, by name. Only the ones whose step depends on it ask for more. */
export async function loadRows(role, signal) {
  const [projects, submissions] = await Promise.all([listProjects({ signal }), role === 'ADMIN' ? workflowRequest('/admin/draft-submissions', { signal }).catch(() => null) : null])
  const waiting = Array.isArray(submissions) ? submissions.filter(item => item.status === 'submitted') : []
  const rows = await Promise.all(projects.map(async project => projectRow(project, role, { ...await loadDetails(project, role, signal), sent: waiting.filter(item => item.project_id === project.id) })))
  return rows.sort((one, other) => compareLabels(one.name, other.name) || one.id - other.id)
}
