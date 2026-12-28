// The values a new floor plan starts with, in the groups of the Settings page.
import { displayUnit } from '../../utils/displayUnits.js'

export const FIRST_VIEW = [['editor_snapping', 'Snap to guides', 'Points and devices jump to the nearest line.'], ['show_blueprint', 'Uploaded floor plan'], ['show_walls', 'Walls'], ['show_symbols', 'Devices'], ['show_wiring', 'Wiring']]
export const WIRES = [['lighting_wire_material_id', 'Lighting'], ['power_wire_material_id', 'Power'], ['data_wire_material_id', 'Data']]
const number = (key, label, min, max, hint, whole = false) => ({ key, label, min, max, hint, whole })
export const HEIGHTS = [number('ceiling_height_meters', 'Ceiling height, in meters', 0.01, 100, 'Walls and wires in the ceiling start with it.'), number('planning_conductor_count', 'Wires in a power or light route', 1, 1000, 'When the plan does not say how many. The wires inside a data cable do not count.', true),
  number('outlet_center_height_meters', 'Outlet height, in meters', 0, 100, 'From the finished floor to its center.'), number('switch_center_height_meters', 'Switch height, in meters', 0, 100, 'From the finished floor to its center.'),
  number('panel_center_height_meters', 'Panel height, in meters', 0, 100, 'From the finished floor to its center. Used as an estimate until the designer types the height.')]
/** EMT couplings and panel connectors come in two kinds. The list of materials counts this one. */
export const EMT_FITTINGS = [['set_screw', 'Set-screw'], ['compression', 'Compression']]
export const OPENINGS = [number('door_width_meters', 'Door width, in meters', 0.1, 20), number('door_height_meters', 'Door height, in meters', 0.1, 100),
  number('window_width_meters', 'Window width, in meters', 0.1, 20), number('window_sill_height_meters', 'Bottom of a window, in meters', 0, 100, 'From the finished floor.'), number('window_top_height_meters', 'Top of a window, in meters', 0.1, 100, 'From the finished floor.')]
export const SCALE = number('scale_denominator', 'Scale, 1 to…', 1, 100000, 'For 1:100, enter 100.')

/** The wires and cables that fit a layout: data cables for data, the others for lighting and power. */
export const wiresFor = (key, materials) => (materials || []).filter(item => item.is_active && ['meter', 'length', 'roll'].includes(item.unit) && /wire|cable/i.test(item.name) && !/patchcord|patch cord|connector|lug|tray/i.test(item.name)
  && /cat ?[5678]|utp|fiber|fibre|coax|communications?|telephone|signal/i.test(item.name) === (key === 'data_wire_material_id'))

export function numberError(typed, { min, max, whole }) {
  const value = Number(typed)
  return typed.trim() && value >= min && value <= max && (!whole || Number.isInteger(value)) ? '' : `Enter a ${whole ? 'whole ' : ''}number from ${min} to ${max.toLocaleString('en-PH')}.`
}

/** A window whose top is not above its bottom. */
export const upsideDown = form => Number(form.window_top_height_meters) <= Number(form.window_sill_height_meters)

/** One sentence for each group. `materials` is null when the catalog did not load. */
export function defaultsInWords(settings, materials) {
  const wire = key => settings[key] == null ? 'no standard' : materials ? materials.find(item => item.id === settings[key])?.name || 'a product that left the catalog' : 'a product'
  const height = key => `${settings[key]} ${displayUnit('meter')}`
  const seen = FIRST_VIEW.filter(([key]) => settings[key]).map(([, label], index) => index ? label.toLowerCase() : label)
  return {
    heights: `Ceiling ${height('ceiling_height_meters')}, outlets ${height('outlet_center_height_meters')}, switches ${height('switch_center_height_meters')}, panels ${height('panel_center_height_meters')}. ${settings.planning_conductor_count} wires in a power or light route.`,
    openings: `Doors ${height('door_width_meters')} wide and ${height('door_height_meters')} high, windows ${height('window_width_meters')} wide, from ${height('window_sill_height_meters')} to ${height('window_top_height_meters')} above the floor.`,
    wires: WIRES.map(([key, label]) => `${label}: ${wire(key)}.`).join(' ') + ` EMT fittings: ${(EMT_FITTINGS.find(([key]) => key === settings.emt_fitting_style) || EMT_FITTINGS[0])[1].toLowerCase()}.`,
    paper: `${settings.paper_size} at 1:${settings.scale_denominator}, shown in ${settings.display_units === 'imperial' ? 'feet' : 'meters'}.`,
    view: seen.length ? `${seen.join(', ')}.` : 'Nothing is switched on.',
    visit: settings.require_site_visit_before_publication ? 'A site visit must be completed before a plan is published to the client.' : 'A plan can be published before a site visit.',
  }
}
