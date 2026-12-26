// The way from a homerun mark to its panel is not on the drawing: the software suggests it. Until a designer
// accepts it, its end is only meant for the panel. It is not a connection, and nothing here says it is one.
import { updateWireNetwork } from './wireJunctions.js'

export const isHomerun = (symbol, presentations = {}) => Boolean(symbol) && /home.?run/i.test(symbol.class_name || presentations[symbol.id]?.name || '')
/** Marks and panels of power circuits. The same words decide on the server (homerun_proposals.py). */
const nameOf = (symbol, presentations) => symbol.class_name || presentations[symbol.id]?.name || ''
const live = item => item && item.disposition !== 'rejected' && !item.suppression_reason
const near = (one, other) => Math.hypot(one.x - other.x, one.y - other.y) <= .5

export const powerPanels = (symbols, presentations = {}) => symbols.filter(symbol => live(symbol) && /\bpanel\s*board\b/i.test(nameOf(symbol, presentations))
  && !/home.?run|fire|alarm|security|data|cctv/i.test(nameOf(symbol, presentations)))

/** Homerun marks of power circuits that no suggested route leaves and no wire reaches. */
export function marksWithoutRoute({ symbols, wirings }, presentations = {}) {
  const reached = new Set(wirings.filter(live).flatMap(wire => [...(wire.origin === 'generated' ? [wire.source_device_id] : []), ...(wire.device_attachments || []).map(contact => contact.symbol_id)]))
  return symbols.filter(symbol => live(symbol) && isHomerun(symbol, presentations) && !/cctv|security|datacom|telephone|monitor/i.test(nameOf(symbol, presentations)) && !reached.has(symbol.id))
}

/** Those on a plan with several panels that still have no chosen panel. The software does not guess. */
export function marksWithoutPanel({ symbols, wirings }, presentations = {}) {
  const panels = new Set(powerPanels(symbols, presentations).map(panel => panel.id))
  return panels.size < 2 ? [] : marksWithoutRoute({ symbols, wirings }, presentations).filter(symbol => !panels.has(symbol.homerun_panel_id))
}

export function choosePanel(draft, ids, panelId) {
  const chosen = new Set(ids)
  return { ...draft, symbols: draft.symbols.map(symbol => chosen.has(symbol.id) ? { ...symbol, homerun_panel_id: panelId || null } : symbol) }
}

/** The free ends of a suggested homerun route that lie on the mark or the panel they are meant for. */
export function suggestedEnds(wire, symbols, presentations) {
  if (!live(wire) || wire.algorithm !== 'astar' || wire.assignment_state !== 'unresolved' || wire.target_kind !== 'device') return []
  const find = id => symbols.find(symbol => symbol.id === id && live(symbol)), mark = find(wire.source_device_id)
  if (!isHomerun(mark, presentations)) return []
  const taken = new Set([...(wire.device_attachments || []), ...(wire.junction_attachments || [])].map(contact => contact.point_index).concat(wire.auto_connect_disabled_endpoints || []))
  return [[0, mark], [wire.points.length - 1, find(wire.target_id)]]
    .filter(([index, symbol]) => symbol && !taken.has(index) && near(wire.points[index], symbol.center)).map(([index, symbol]) => ({ index, symbol }))
}

/** The same route, connected to what it was meant for. Only for when a designer accepts it. */
export function withSuggestedEnds(wire, symbols, presentations) {
  const ends = suggestedEnds(wire, symbols, presentations)
  if (!ends.length) return wire
  const middle = new Map(ends.map(({ index, symbol }) => [index, symbol.center]))
  return { ...wire, points: wire.points.map((point, index) => middle.has(index) ? { ...middle.get(index) } : point),
    // No shared terminal: a panel holds many circuits, and one terminal would make all its homeruns one circuit.
    device_attachments: [...(wire.device_attachments || []), ...ends.map(({ index, symbol }) => ({ symbol_id: symbol.id, point_index: index }))] }
}

export function acceptRoutes(draft, ids, presentations) {
  return ids.reduce((next, id) => {
    const wire = next.wirings.find(item => item.id === id)
    return live(wire) ? updateWireNetwork(next, { ...withSuggestedEnds(wire, next.symbols, presentations), disposition: 'accepted', assignment_state: null }) : next
  }, draft)
}
