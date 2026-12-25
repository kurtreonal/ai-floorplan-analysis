import { applyWireEdits, applyWireHeights, heightTargetIds } from '../wireJunctions.js'
import { withWiringMethod } from '../wireDrawing.js'

const touched = item => item.disposition === 'added' ? 'added' : 'corrected'

/** The draft with `values` set on every chosen item. A value that is left empty changes nothing.
 *  Joined wires always change together. Throws when a value is not allowed. */
export function editSeveral({ draft, items, values, legends, pixelsPerMeter }) {
  const ids = kind => new Set(items.filter(item => item.kind === kind).map(item => item.id)), devices = ids('symbol'), walls = ids('wall'), wires = ids('wiring')
  const number = (name, min, max) => {
    if (values[name] == null || values[name] === '') return null
    const value = Number(values[name])
    if (!Number.isFinite(value) || value < min || value > max) throw new Error(`Enter a number from ${min} to ${max.toLocaleString()}.`)
    return value
  }
  let next = draft
  const each = (key, chosen, change) => { next = { ...next, [key]: next[key].map(row => chosen.has(row.id) ? { ...row, ...change(row) } : row) } }
  if (devices.size) {
    const height = number('deviceHeight', 0, 100), legend = values.legend && legends.find(row => String(row.id) === values.legend)
    if (values.legend && !legend) throw new Error('Choose a type from the list.')
    if (legend) each('symbols', devices, row => ({ symbol_legend_id: legend.id, custom_unit_price: null, gang_count_confirmed: /gang.*switch/i.test(legend.name), disposition: touched(row) }))
    if (height != null) each('symbols', devices, row => ({ mounting_height_meters: height, mounting_reference: row.mounting_reference || 'device_center', mounting_height_source: 'designer' }))
  }
  if (walls.size) {
    const height = number('wallHeight', .001, 1000), thickness = number('thickness', .001, 1000)
    if (height != null || thickness != null) each('walls', walls, row => ({ ...height != null && { height_meters: height }, ...thickness != null && (pixelsPerMeter > 0 ? { thickness_meters: thickness, estimated_thickness_pixels: thickness * pixelsPerMeter } : { estimated_thickness_pixels: thickness }), disposition: touched(row) }))
  }
  if (wires.size) {
    const targets = heightTargetIds(next, [...wires]), wireCount = number('conductors', 1, 1000)
    if (wireCount != null && !Number.isInteger(wireCount)) throw new Error('The number of separate wires must be a whole number.')
    if (values.method || values.circuit || wireCount != null) next = applyWireEdits(next, next.wirings.map(row => targets.has(row.id) ? { ...(values.method ? withWiringMethod(row, values.method) : row), ...values.circuit && { circuit_id: values.circuit }, ...wireCount != null && { conductor_count: wireCount } } : row))
    const height = number('wireHeight', 0, 10000), depth = number('depth', 0, 1000), chosen = floor => next.wirings.filter(row => targets.has(row.id) && (row.installation_method === 'concealed_under_floor') === floor).map(row => row.id)
    if (values.method === 'concealed_in_ceiling' && height == null && next.wirings.some(row => targets.has(row.id) && row.height_above_floor_meters < 0)) throw new Error('Enter a height above the floor when a wire moves up to the ceiling.')
    const above = chosen(false), below = chosen(true)
    if (height != null && above.length) next = applyWireHeights(next, above, { height, depth: 0, onlyMissing: false })
    if (depth != null && below.length) next = applyWireHeights(next, below, { height: 0, depth, onlyMissing: false })
  }
  return next
}
