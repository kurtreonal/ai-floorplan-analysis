// What a placement rule says, in words and in a form. The server checks the same limits (placement_rule_kinds.py).
// No number here is a default or an example: every one of them is typed by an Admin.
import { groupLegendChoices } from '../../api/legendChoices.js'
import { isWiringLegend } from '../../api/symbolLegends.js'

export const KINDS = [
  ['per_room', 'A number in each room'],
  ['per_area', 'One for every so many square meters'],
  ['wall_spacing', 'Along the walls, at a set distance'],
  ['beside_door', 'Beside each door'],
]
export const PLACES = [['walls', 'Along the walls'], ['ceiling', 'On the ceiling']]
export const STATUSES = [['reference', 'It is a reference. VED still has to confirm it.'], ['confirmed', 'VED confirmed it.']]
export const statusWord = rule => rule.status === 'confirmed' ? 'Confirmed by VED' : 'Reference'

/** The devices a rule can place, and the name of every device by any of its ids. */
export function ruleDevices(legends) {
  const groups = groupLegendChoices(legends.filter(legend => !isWiringLegend(legend)))
  const byId = new Map(groups.flatMap(group => group.aliases.map(alias => [alias.id, { name: group.displayName, active: alias.is_active, choice: group.id }])))
  return { options: groups.filter(group => group.is_active).map(group => ({ id: group.id, label: group.displayName })), byId }
}

const each = place => place === 'walls' ? 'along the walls' : 'on the ceiling'
/** "2 in each room, along the walls" */
export function ruleWords({ kind, parameters: { count, place, square_meters: area, meters } }) {
  if (kind === 'per_room') return `${count} in each room, ${each(place)}`
  if (kind === 'per_area') return `1 for every ${area} m², ${each(place)}`
  if (kind === 'wall_spacing') return `Along the walls, at most ${meters} m apart`
  return meters ? `1 beside each door, ${meters} m from it` : '1 right beside each door'
}
export const roomWords = ({ parameters: { rooms } }) => rooms.length ? `Rooms named ${new Intl.ListFormat('en', { type: 'disjunction' }).format(rooms.map(room => `“${room}”`))}` : 'Every room'

const text = value => value == null ? '' : String(value)
/** What the form shows for a rule, or for a new one. */
export function ruleForm(rule, byId) {
  const values = rule?.parameters || {}
  return {
    device: byId?.get(values.symbol_legend_id)?.active ? byId.get(values.symbol_legend_id).choice : '', kind: rule?.kind || '', place: values.place || '',
    count: text(values.count), area: text(values.square_meters), meters: text(values.meters),
    where: values.rooms?.length ? 'named' : 'every', rooms: (values.rooms || []).join(', '),
    description: rule?.description || '', source: rule?.source || '', status: rule?.status || 'reference',
  }
}

const number = typed => { const clean = typed.replace(/[,\s]/g, ''); return clean === '' ? NaN : Number(clean) }
const between = (value, low, high) => value >= low && value <= high
const names = typed => [...new Set(typed.split(/[,\n]/).map(name => name.trim()).filter(Boolean))]
/** What is wrong with each field; an empty object when all is well. */
export function ruleErrors(form) {
  const errors = {}, count = number(form.count), rooms = names(form.rooms)
  if (!form.device) errors.device = 'Choose a device.'
  if (!form.kind) errors.kind = 'Choose how it is placed.'
  if (form.kind === 'per_room' && !(Number.isInteger(count) && between(count, 1, 50))) errors.count = 'Enter a whole number from 1 to 50.'
  if (form.kind === 'per_area' && !between(number(form.area), .5, 10000)) errors.area = 'Enter square meters, from 0.5 to 10000.'
  if (form.kind === 'wall_spacing' && !between(number(form.meters), .1, 100)) errors.meters = 'Enter meters, from 0.1 to 100.'
  if (form.kind === 'beside_door' && !between(number(form.meters), 0, 10)) errors.meters = 'Enter meters, from 0 to 10.'
  if (['per_room', 'per_area'].includes(form.kind) && !form.place) errors.place = 'Choose where it goes.'
  if (form.where === 'named' && !rooms.length) errors.rooms = 'Enter at least one room name.'
  else if (form.where === 'named' && (rooms.length > 20 || rooms.some(name => name.length > 60))) errors.rooms = 'Enter up to 20 names of up to 60 letters each.'
  if (!form.description.trim()) errors.description = 'Write the rule in one sentence.'
  if (!form.source.trim()) errors.source = 'Say where this rule comes from.'
  return errors
}

const newId = () => `rule-${crypto.randomUUID().slice(0, 13)}`
/** The rule as the server keeps it. A new rule gets an id that no other rule has. */
export function ruleFromForm(form, id = newId()) {
  const parameters = { symbol_legend_id: Number(form.device), rooms: form.where === 'named' ? names(form.rooms) : [] }
  if (form.kind === 'per_room') parameters.count = number(form.count)
  if (form.kind === 'per_area') parameters.square_meters = number(form.area)
  if (['per_room', 'per_area'].includes(form.kind)) parameters.place = form.place
  else parameters.meters = number(form.meters)
  return { id, description: form.description.trim(), source: form.source.trim(), status: form.status, kind: form.kind, parameters }
}
