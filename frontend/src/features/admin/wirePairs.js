import { orderList } from '../../utils/listOrder.js'

const LENGTHS = ['meter', 'roll', 'length']
const isWire = item => LENGTHS.includes(item.unit) && (/wire|cable/i.test(item.name) || /(?:COPPER|FIBER)\s*(?:-\s*)?CABLES?/i.test(item.category))
  && !/connector|gland|tie|tray|manager|clip|lug|patchcord|patch cord|panel/i.test(item.name)
const isConduit = item => LENGTHS.includes(item.unit) && /conduit/i.test(item.category) && /pipe|tube|tubing|conduit/i.test(item.name)

const SOLD = { meter: 'Sold per meter', roll: 'Sold per roll', length: 'Sold per length' }
/** A product as a choice in a list: its code and how it is sold, under the category it belongs to. */
const choice = item => ({ id: item.id, label: item.name, group: item.category || 'Other', description: [item.code, SOLD[item.unit]].filter(Boolean).join(', '), unit: item.unit })
// Pipe sizes as numbers, so that 1/2" comes before 1", and 1-1/4" before 1-1/2".
const bySize = name => name.replace(/(?:(\d+)[- ])?(\d+)\/(\d+)|(\d+)(?=")/g, (_, whole, top, bottom, inches) => (inches ? Number(inches) : Number(whole || 0) + top / bottom).toFixed(3))
const choices = items => orderList(items.map(choice), item => item.group, item => bySize(item.label))

/** The products of the catalog that can be in a pair, and every active product by its id. */
export function pairProducts(materials) {
  const active = materials.filter(item => item.is_active)
  return { wires: choices(active.filter(isWire)), conduits: choices(active.filter(isConduit)), byId: new Map(active.map(item => [item.id, item])) }
}

/** Every conduit a Designer may pick for a wire: the standard one, the one under the floor, and the others. */
export const allowedConduits = pair => [...new Set([pair.conduit_material_id, pair.under_floor_conduit_material_id, ...(pair.conduit_options || [])].filter(Boolean))]

/** Pairs with a product that left the catalog. The server refuses every change until they are corrected. */
export const brokenPairs = (pairs, byId) => pairs.filter(pair => ![pair.wire_material_id, ...allowedConduits(pair)].every(id => byId.has(id)))

/** The sizes the conduits come in, small to big: [{ inches: 0.75, label: '3/4"' }]. */
export function conduitSizes(conduits, pair) {
  const sizes = new Map((pair?.conduit_fill || []).map(limit => [limit.nominal_inches, `${limit.nominal_inches}"`]))
  for (const { label } of conduits) {
    const found = [...label.matchAll(/(?<![\d/])(?:(\d+)[- ])?(\d+)\/(\d+)"|(?<![\d/.])(\d+(?:\.\d+)?)"/g)]
    if (found.length !== 1) continue
    const [name, whole, top, bottom, inches] = found[0]
    sizes.set(inches ? Number(inches) : Number(whole || 0) + top / bottom, name)
  }
  return [...sizes].map(([inches, label]) => ({ inches, label })).sort((one, other) => one.inches - other.inches)
}

const text = value => value == null ? '' : String(value)
/** What the form shows for a pair, or for a new one. */
export function pairForm(pair) {
  const floor = pair?.under_floor_conduit_material_id
  const other = Boolean(floor) && floor !== pair.conduit_material_id
  return {
    wire: pair?.wire_material_id ?? '', wireLength: text(pair?.wire_meters_per_unit),
    conduit: pair?.conduit_material_id ?? '', conduitLength: text(pair?.conduit_meters_per_unit),
    floor: other ? 'other' : 'same', floorConduit: other ? floor : '', floorLength: other ? text(pair.under_floor_meters_per_unit) : '',
    fill: Object.fromEntries((pair?.conduit_fill || []).map(limit => [limit.nominal_inches, text(limit.max_wires)])),
    options: pair?.conduit_options || [], count: text(pair?.conductor_count), basis: pair?.specification || '', guess: pair?.assumed ?? true,
  }
}

const number = value => { const clean = value.replace(/[,\s]/g, ''); return clean === '' ? null : Number(clean) }
const badLength = value => { const length = number(value); return length !== null && !(length > 0 && length <= 100000) }
const wholeWires = value => { const wires = number(value); return Number.isInteger(wires) && wires >= 1 && wires <= 1000 }
/** The filled-in sizes, small to big, as [inches, what was typed]. */
const filled = form => Object.entries(form.fill).filter(([, value]) => value.trim()).map(([inches, value]) => [Number(inches), value]).sort((one, other) => one[0] - other[0])
/** What is wrong with each field; an empty object when all is well. */
export function pairErrors(form) {
  const count = number(form.count), errors = {}
  if (!form.wire) errors.wire = 'Choose a wire.'
  if (!form.conduit) errors.conduit = 'Choose a conduit.'
  if (badLength(form.wireLength)) errors.wireLength = 'Enter meters, for example 150.'
  if (badLength(form.conduitLength)) errors.conduitLength = 'Enter meters, for example 3.'
  if (form.floor === 'other' && !form.floorConduit) errors.floorConduit = 'Choose a conduit.'
  if (form.floor === 'other' && badLength(form.floorLength)) errors.floorLength = 'Enter meters, for example 3.'
  if (count !== null && !(Number.isInteger(count) && count >= 1 && count <= 1000)) errors.count = 'Enter a whole number from 1 to 1000.'
  const sizes = filled(form), wrong = sizes.find(([, value]) => !wholeWires(value)), less = sizes.find(([, value], index) => index && number(value) < number(sizes[index - 1][1]))
  if (wrong) Object.assign(errors, { fill: 'Enter whole numbers from 1 to 1000, or leave a size empty.', fillSize: wrong[0] })
  else if (less) Object.assign(errors, { fill: 'A bigger conduit cannot hold fewer wires than a smaller one.', fillSize: less[0] })
  if (!form.basis.trim()) errors.basis = 'Say what this pair is based on.'
  return errors
}

/** The pair as the server keeps it. */
export function pairFromForm(form) {
  const other = form.floor === 'other', floor = other ? Number(form.floorConduit) : null
  const pair = {
    wire_material_id: Number(form.wire), conduit_material_id: Number(form.conduit), specification: form.basis.trim(),
    wire_meters_per_unit: number(form.wireLength), conduit_meters_per_unit: number(form.conduitLength), conductor_count: number(form.count), conduit_fill: filled(form).map(([inches, value]) => ({ nominal_inches: inches, max_wires: number(value) })), assumed: form.guess,
    under_floor_conduit_material_id: floor, under_floor_meters_per_unit: other ? number(form.floorLength) : null,
  }
  return { ...pair, conduit_options: allowedConduits({ ...pair, conduit_options: form.options }) }
}
