// Which 3D model stands for a device. No prices, and no guessing of a product from its name.
import { deviceFamily } from '../detection-review/devicePresentation.js'
import brandAssets from './deviceVisualAssets.json'

const FAMILIES = { simplex_outlet: 'outlet', duplex_outlet: 'outlet', ups_outlet: 'outlet', special_purpose_outlet: 'outlet', data_simplex: 'outlet', data_duplex: 'outlet',
  switch_1gang: 'switch', switch_2gang: 'switch', switch_3gang: 'switch', switch_3way: 'switch' }
const ONE = { outlet: 'outlet-1', switch: 'switch-1' }
const TYPES = { duplex_outlet: 'outlet-2', ups_outlet: 'outlet-2', data_simplex: 'data-1', data_duplex: 'data-2', switch_2gang: 'switch-2', switch_3gang: 'switch-3' }

/** The unbranded model for a device, from its family and the words of its legend name. */
function genericModel(family, name) {
  const has = words => words.test(name)
  if (family === 'outlet') {
    const two = has(/duplex|double|twin|ups/i) && !has(/single/i) ? 2 : 1
    return `${has(/data|telephone|voice|rj.?45|connection port/i) ? 'data' : 'outlet'}-${two}`
  }
  if (family === 'switch') return has(/three gang|3.?gang/i) ? 'switch-3' : has(/two gang|2.?gang/i) ? 'switch-2' : 'switch-1'
  if (family === 'linear-light') return has(/\b1\s*[x×]\s*\d|single/i) ? 'linear-1' : 'linear-2'
  if (family === 'detector') return has(/heat/i) ? 'heat-detector' : 'smoke-detector'
  if (family === 'alarm') return has(/bell/i) ? 'fire-bell' : 'horn-strobe'
  return { troffer: 'troffer', 'round-light': 'downlight', panel: 'panel', 'pull-station': 'pull-station' }[family]
}

export function studioAsset(symbol, product) {
  const identity = product?.product_identity
  // Only the exact saved catalog code selects a branded model. Everything else
  // gets the unbranded one and never borrows another brand.
  if (identity?.code && brandAssets[identity.code]) return brandAssets[identity.code]
  const name = symbol?.presentation?.label || symbol?.classification?.name || ''
  const family = FAMILIES[identity?.device_type]
  const key = family ? TYPES[identity.device_type] || ONE[family] : genericModel(symbol?.presentation?.family || deviceFamily(name), name)
  return key ? { key, url: `/studio-devices/brands-v4/generic-${key}.glb`, status: 'Representative model', revision: 4 } : null
}

export function studioProductRows(bom) {
  const rows = {}
  for (const row of bom?.planning?.items || []) {
    if (row.kind !== 'device') continue
    for (const id of row.symbol_ids || []) rows[id] = row
  }
  return rows
}
