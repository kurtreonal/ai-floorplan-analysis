import { onDay } from '../../projects/projectSteps.js'

/** The lists of the editor: what the server calls each kind, and its name on screen. */
export const LISTS = [['symbol', 'Devices'], ['wiring', 'Wires'], ['wall', 'Walls'], ['opening', 'Doors and windows'], ['room', 'Rooms'], ['furniture', 'Furniture']]
/** Where a wire can run, as the server knows it and as the editor says it. */
export const PLACES = [['concealed_in_ceiling', 'The ceiling'], ['concealed_under_floor', 'Under the floor']]

/** The person who answers a sent plan. Their name is known once they have decided. */
export const adminOf = submission => submission?.decided_by_name || 'the Admin'
export const sentText = ({ revision_number: version, decided_at: date }) => `Version ${version}${date ? `, sent ${onDay(date)}` : ''}`

/** The line at the top of the editor: what waits for the designer, or who the plan waits for. */
export function whatNow({ submission, unsaved, toCheck, suggested = 0, devices, instructions, canEdit }) {
  const { status } = submission || {}
  if (canEdit && !unsaved && status === 'submitted') return { waiting: true, text: `Waiting for ${adminOf(submission)}`, link: sentText(submission), about: 'sent' }
  if (canEdit && !unsaved && status === 'approved') return { waiting: true, text: `Approved by ${adminOf(submission)}`, link: `Version ${submission.revision_number}`, about: 'sent' }
  const link = canEdit && status === 'returned' && submission.message ? { link: submission.decided_by_name ? `${submission.decided_by_name}’s note` : 'The Admin’s note', about: 'note' }
    : instructions ? { link: 'What to do', about: 'instructions' } : {}
  if (toCheck) return { count: toCheck, text: toCheck === 1 ? 'device to check' : 'devices to check', ...link }
  if (suggested && canEdit) return { count: suggested, text: suggested === 1 ? 'suggested device to answer' : 'suggested devices to answer', ...link }
  if (canEdit && unsaved && ['submitted', 'approved'].includes(status)) return { text: 'You changed the plan after you sent it', ...link }
  return { text: devices ? 'Every device has an answer' : 'There are no devices on this plan yet', ...link }
}

/** What the designer still has to say about the size of the plan, or null when nothing is left to say. */
export function scaleTask(context = {}) {
  if (context.multiple_scale_views) return { label: 'Choose the plan to measure', action: 'view' }
  if (!(context.pixels_per_meter > 0)) return { label: 'Set the scale', action: 'scale' }
  if (context.estimated) return { label: 'Check the scale', action: 'scale' }
  return context.height_basis === 'assumed' ? { label: 'Check the heights', action: 'heights' } : null
}
