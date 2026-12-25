// A device assembly: one complete device made of priced parts.
import { legendDescription } from '../../api/legendChoices.js'

export const DEVICE_TYPES = [['simplex_outlet', 'Simplex outlet'], ['duplex_outlet', 'Duplex outlet'], ['ups_outlet', 'UPS convenience outlet'], ['special_purpose_outlet', 'Special purpose outlet'], ['switch_1gang', '1-gang switch'],
  ['switch_2gang', '2-gang switch'], ['switch_3gang', '3-gang switch'], ['switch_3way', '3-way switch'],
  ['data_simplex', 'Single data outlet'], ['data_duplex', 'Duplex data outlet'], ['cctv', 'CCTV camera'],
  ['light_single', 'Single-tube light'], ['light_twin', 'Twin-tube light'], ['downlight', 'Downlight'], ['troffer', 'Troffer'],
  ['smoke_detector', 'Smoke detector'], ['heat_detector', 'Heat detector'], ['pull_station', 'Pull station'],
  ['horn_strobe', 'Horn / siren with strobe'], ['pull_horn_strobe', 'Pull station with horn / strobe'],
  ['fire_bell', 'Fire alarm bell'], ['bell_pull', 'Bell with pull station'], ['door_chime', 'Door chime'],
  ['push_button', 'Push button'], ['magnetic_contact', 'Magnetic contact'], ['motion_detector', 'Motion detector'],
  ['keypad', 'Keypad'], ['vibration_detector', 'Vibration detector'], ['panelboard', 'Panelboard'],
  ['circuit_breaker', 'Circuit breaker'], ['fire_panel', 'Fire alarm panel'], ['voice_outlet', 'Telephone / voice outlet'],
  ['utility_box', 'Utility box'], ['pull_box', 'Pull box'], ['fan_controller', 'Fan controller'], ['fan_switch', 'Exhaust fan switch'],
  ['hold_up_button', 'Hold-up button switch'], ['service_meter', 'Service meter']]
export const typeName = id => DEVICE_TYPES.find(([type]) => type === id)?.[1] || ''
/** Why the cost of a device on the symbol list is not complete. */
export const GAPS = { missing_product: 'No assembly yet', missing_component_price: 'A part has no price', default_required: 'No standard chosen', incomplete_components: 'Parts are not complete' }

const NEW = { name: '', code: '', brand: '', device_type: '', is_default: false, assumed: false, scope_complete: true, expected_revision: 0, specifications: '', scope: 'Device and mounting parts. Shipping and labor excluded.', source_references: [], components: [{ material_id: '', quantity: '1' }] }

/** The form for an assembly, for a device of the symbol list that has none (`gap`), or for a new one. */
export function assemblyForm(assembly, gap) {
  const from = assembly || { ...NEW, ...gap && { name: legendDescription(gap.name), device_type: gap.device_type, assumed: true } }
  return { ...Object.fromEntries(Object.keys(NEW).map(key => [key, from[key] ?? NEW[key]])), scope_complete: from.scope_complete !== false, links: from.source_references.join('\n'),
    components: from.components.map((part, index) => ({ key: index, material: part.material_id, quantity: String(Number(part.quantity)) })) }
}

export function assemblyErrors(form) {
  const wrong = {}
  if (!form.device_type) wrong.device_type = 'Choose the kind of device.'
  if (!form.name.trim()) wrong.name = 'Enter the name.'
  if (!form.code.trim()) wrong.code = 'Enter the code.'
  else if (!/^[A-Za-z0-9._-]+$/.test(form.code.trim())) wrong.code = 'Use letters, numbers, dots, underscores or hyphens, without spaces.'
  if (!form.brand.trim()) wrong.brand = 'Enter the brand.'
  if (!form.scope.trim()) wrong.scope = 'Say what the price includes.'
  const twice = form.components.map(part => String(part.material)).filter((id, index, all) => id && all.indexOf(id) !== index)
  for (const part of form.components) {
    if (!part.material) wrong[`material-${part.key}`] = 'Choose a part.'
    else if (twice.includes(String(part.material))) wrong[`material-${part.key}`] = 'This part is in the list twice. Keep one and change its quantity.'
    if (!(Number(part.quantity) > 0 && Number(part.quantity) <= 1000)) wrong[`quantity-${part.key}`] = 'Enter a number.'
  }
  return wrong
}

/** The form as the server takes it. */
export const assemblyBody = form => ({
  code: form.code.trim(), name: form.name.trim(), brand: form.brand.trim(), device_type: form.device_type, is_default: form.is_default, assumed: form.assumed, scope_complete: form.scope_complete,
  expected_revision: form.expected_revision, specifications: form.specifications.trim(), scope: form.scope.trim(), source_references: form.links.split('\n').map(line => line.trim()).filter(Boolean),
  components: form.components.map(part => ({ material_id: Number(part.material), quantity: part.quantity.trim() })),
})

/** "Outlet + 2 × Utility box" */
export const partsText = (components, names) => components.map(part => `${Number(part.quantity) === 1 ? '' : `${Number(part.quantity)} × `}${names.get(part.material_id) || 'a part that left the catalog'}`).join(' + ')
