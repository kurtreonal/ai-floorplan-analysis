// What else needs an answer on the home pages, besides the projects: messages, new accounts and,
// before the first project, setting up VED.
import { workflowRequest } from '../../api/clientWorkflow.js'
import { adminMaterialCatalog } from '../../api/materialPrices.js'
import { getAdminHref, getMessagesHref, getPeopleHref } from '../../routes/projectRoutes.js'
import { listed, onDay, quoted } from './projectSteps.js'
import { loadRows } from './workRows.js'

const MOST = 3 // More of one kind than this become one task.

export const taskCount = tasks => `${tasks.length} ${tasks.length === 1 ? 'thing needs' : 'things need'} you`

export function messageTasks(conversations) {
  const items = conversations.filter(item => item.unread && !item.last_mine)
  const sender = item => item.last_sender_name || item.with_name || item.client_name || 'the sender'
  // In a project the Designer mostly writes to the Client, so an Admin only has to read it.
  const title = item => item.kind === 'contact' ? `Answer ${sender(item)}:` : item.designer_name && item.last_sender_name === item.designer_name ? `Read the message from ${sender(item)} about` : `Answer ${sender(item)} about`
  if (items.length <= MOST) return items.map(item => ({ id: `${item.kind}-message-${item.id}`, title: title(item), name: item.kind === 'contact' ? quoted(item.title) : item.title, text: quoted(item.preview), label: 'Read the message', href: getMessagesHref(item) }))
  const people = [...new Set(items.map(sender))], more = people.length - 3
  return [{ id: 'messages', title: 'Read your new messages', text: `From ${more > 0 ? `${people.slice(0, 3).join(', ')} and ${more} more` : listed(people)}`, label: 'Open Messages', href: getMessagesHref() }]
}

export function accountTasks(requests) {
  const waiting = requests.filter(item => item.status === 'pending')
  if (waiting.length <= MOST) return waiting.map(item => ({ id: `account-${item.source}-${item.id}`, title: 'Activate the account of', name: item.name || item.email, text: `Registered ${onDay(item.created_at)} with ${item.source === 'google' ? 'Google' : 'email'}`, label: 'See the account', href: getPeopleHref('new') }))
  return [{ id: 'accounts', title: `Activate ${waiting.length} new accounts`, text: `The first one registered ${onDay(waiting.map(item => item.created_at).sort()[0])}`, label: 'See the accounts', href: getPeopleHref('new') }]
}

/** What VED needs before its first project. Something that can't be read is not a task. */
export function setupTasks({ materials, terms, accounts }) {
  return [
    materials && !materials.some(item => item.unit_price != null) && { id: 'setup-prices', title: 'Add your material prices', text: 'Estimates and final bids use only the prices you enter.', label: 'Add prices', href: getAdminHref('prices') },
    terms && !terms.versions?.length && { id: 'setup-terms', title: 'Write the process and terms', text: 'Clients agree to this text before they send a request', label: 'Write the text', href: '#/app/settings?section=process-terms' },
    accounts && !accounts.some(item => item.role === 'DESIGNER' && !item.disabled) && { id: 'setup-designers', title: 'Add your designers', text: 'They draw the plans you assign to them', label: 'Create an account', href: getPeopleHref('designers') },
  ].filter(Boolean)
}

const read = (path, signal) => workflowRequest(path, { signal }).catch(() => null)
const loadMessages = async signal => (await read('/conversations', signal))?.items ?? null

/** `missing` names what could not be read, so the page never says "nothing" by mistake. */
export async function loadAdminHome(signal) {
  const [rows, messages, accounts] = await Promise.all([loadRows('ADMIN', signal), loadMessages(signal), read('/admin/signup-requests', signal)])
  const setup = rows.length ? null : await Promise.all([adminMaterialCatalog({ signal }).catch(() => null), read('/admin/process-terms', signal), read('/admin/accounts', signal)])
    .then(([materials, terms, people]) => ({ materials, terms, accounts: people }))
  return { rows, messages: messages || [], accounts: accounts || [], setup, missing: [!messages && 'the messages', !accounts && 'the new accounts'].filter(Boolean) }
}

export async function loadDesignerHome(signal) {
  const [rows, messages] = await Promise.all([loadRows('DESIGNER', signal), loadMessages(signal)])
  return { rows, messages: messages || [], missing: messages ? [] : ['the messages'] }
}
