// One approved layout for the Client's drawing and 3D view. Both come from the same saved geometry.
import { drawingBounds } from '../detection-review/detectionCanvasGeometry.js'
import { deviceFamily } from '../detection-review/devicePresentation.js'
import { buildPlanScene, sizesEstimated } from '../detection-review/draftRoomScene.js'
import { buildCanonicalScene } from '../viewer-3d/canonicalScene.js'

/** A letter for a kind of device without a picture: "S" for a switch, or the next letter that is still free. */
function letterFor(name, taken) {
  const letter = [...name.toUpperCase(), ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(character => /\p{L}/u.test(character) && !taken.has(character)) || '•'
  taken.add(letter)
  return letter
}

export const layoutName = layout => `${layout.floor_name || `Floor ${layout.floor_id}`}, version ${layout.version}`

/** How each device of a saved draft is drawn, and how many there are of each kind. */
export function devicesOf(draft, artwork) {
  const presentations = {}, devices = new Map(), taken = new Set()
  for (const symbol of draft.symbols) {
    const name = symbol.class_name || 'Device', artworkSrc = artwork?.[symbol.symbol_legend_id] || artwork?.[`class:${symbol.class_id}`]
    const device = devices.get(name) || { name, artwork: artworkSrc, mark: artworkSrc ? undefined : letterFor(name, taken), count: 0 }
    devices.set(name, { ...device, count: device.count + (symbol.disposition === 'rejected' ? 0 : 1) })
    presentations[symbol.id] = { name, label: name, family: deviceFamily(symbol.class_name), artworkSrc, mark: device.mark }
  }
  return { presentations, devices: [...devices.values()].filter(device => device.count) }
}

/** Where wires leave for another floor, and the name of that floor. */
export const leavingOf = layout => (layout.passages || []).map(({ x, y, floor_name: name }) => { const floor = name || 'another floor'; return { x, y, floor, text: `To ${floor}` } })

/** `draft` is null for an older layout, which has only a 3D view; `scene` is null when neither can be shown. */
export function planOf(layout, artwork) {
  try {
    if (!layout.draft) return { draft: null, presentations: {}, devices: [], scene: buildCanonicalScene(layout.geometry, layout.extension) }
    const draft = { ...layout.draft, wirings: [...layout.draft.observed_wiring, ...layout.draft.generated_wiring.map(wire => ({ ...wire, origin: 'generated' }))] }
    const { presentations, devices } = devicesOf(draft, artwork)
    const { width, height } = drawingBounds(draft, layout.width, layout.height)
    return { draft, passages: leavingOf(layout), shape: width / height, presentations, devices, estimated: sizesEstimated(layout.sizes), scene: buildPlanScene(draft, layout.width, layout.height, presentations, layout.sizes) }
  } catch {
    // A malformed old layout must not open another version instead.
    return { draft: null, presentations: {}, devices: [], scene: null }
  }
}
