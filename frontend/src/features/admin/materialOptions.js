import { displayUnit } from '../../utils/displayUnits.js'

export function materialOptions(materials, prices = false) {
  return materials.map(item => ({ id: item.id, label: item.name, group: item.category || 'Materials',
    description: [item.code, item.unit && displayUnit(item.unit), prices && item.unit_price != null ? `${item.currency} ${Number(item.unit_price).toLocaleString('en-PH')}` : null].filter(Boolean).join(' · ') }))
}

