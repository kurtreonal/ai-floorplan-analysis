// The way from a homerun mark to its panel is not on the drawing: the software suggests it. Until a designer
// accepts it, its end is only meant for the panel. It is not a connection, and nothing here says it is one.
import { withWiringMethod } from './wireDrawing.js'
import { updateWireNetwork } from './wireJunctions.js'

export const isHomerun = (symbol, presentations = {}) => Boolean(symbol) && /home.?run/i.test(symbol.class_name || presentations[symbol.id]?.name || '')
/** Marks and panels of power circuits. The same words decide on the server (homerun_proposals.py). */
const nameOf = (symbol, presentations) => symbol.class_name || presentations[symbol.id]?.name || ''
const live = item => item && item.disposition !== 'rejected' && !item.suppression_reason
/** A route goes to a panel of this plan, or to the place where the wires go through to the floor with the panel. */
const TO_A_PANEL = ['device', 'other_floor']
const near = (one, other) => Math.hypot(one.x - other.x, one.y - other.y) <= .5

export const isPowerPanelName = name => /\bpanel\s*board\b/i.test(name) && !/home.?run|fire|alarm|security|data|cctv/i.test(name)
export const powerPanels = (symbols, presentations = {}) => symbols.filter(symbol => live(symbol) && isPowerPanelName(nameOf(symbol, presentations)))

export const powerMarks = (symbols, presentations) => symbols.filter(symbol => live(symbol) && isHomerun(symbol, presentations) && !/cctv|security|datacom|telephone|monitor/i.test(nameOf(symbol, presentations)))

/** Homerun marks of power circuits that no suggested route leaves and no wire reaches. */
export function marksWithoutRoute({ symbols, wirings }, presentations = {}) {
  const reached = new Set(wirings.filter(live).flatMap(wire => [...(wire.origin === 'generated' ? [wire.source_device_id] : []), ...(wire.device_attachments || []).map(contact => contact.symbol_id)]))
  return powerMarks(symbols, presentations).filter(symbol => !reached.has(symbol.id))
}

/** Those on a plan with several panels that have no chosen panel, and for which the software could not suggest one. */
export function marksWithoutPanel({ symbols, wirings }, presentations = {}) {
  const panels = new Set(powerPanels(symbols, presentations).map(panel => panel.id))
  return panels.size < 2 ? [] : marksWithoutRoute({ symbols, wirings }, presentations).filter(symbol => !panels.has(symbol.homerun_panel_id) && !symbol.homerun_other_floor)
}

/** The mark of a homerun whose wire ends where it goes through to another floor. That end is not a loose one. */
export function goesThrough(wire, symbols) {
  if (wire?.target_kind !== 'other_floor') return null
  const mark = symbols?.find(symbol => symbol.id === wire.source_device_id && live(symbol)), place = mark?.homerun_other_floor?.center
  return place && near(wire.points.at(-1), place) ? mark : null
}

/** A route to a panel that the software picked because its way is the shortest. A designer still has to confirm the panel. */
export const isGuess = wire => Boolean(live(wire) && wire.panel_guess && wire.assignment_state === 'unresolved')

/** A panel on another floor, and where the wires go through on both plans. A route that ends at another place goes, so that a new one can be drawn. */
export function chooseOtherFloor(draft, ids, place) {
  const chosen = new Set(ids), stays = wire => wire.target_kind === 'other_floor' && near(wire.points.at(-1), place.center)
  return { ...draft, symbols: draft.symbols.map(symbol => chosen.has(symbol.id) ? { ...symbol, homerun_panel_id: null, homerun_other_floor: place } : symbol),
    // The software redraws its own untouched suggestions. An accepted way to a panel of this plan is not asked about here.
    wirings: draft.wirings.filter(wire => !(live(wire) && wire.origin === 'generated' && TO_A_PANEL.includes(wire.target_kind) && chosen.has(wire.source_device_id) && !stays(wire) && !isUntouched(wire))) }
}

/** The designer's answer. A changed route that ends at another panel goes, so that a new one can be drawn. */
export function choosePanel(draft, ids, panelId) {
  const chosen = new Set(ids), open = wire => live(wire) && wire.origin === 'generated' && TO_A_PANEL.includes(wire.target_kind) && wire.assignment_state === 'unresolved' && chosen.has(wire.source_device_id)
  return { ...draft, symbols: draft.symbols.map(symbol => chosen.has(symbol.id) ? { ...symbol, homerun_panel_id: panelId || null, ...(symbol.homerun_other_floor && { homerun_other_floor: null }) } : symbol),
    wirings: !panelId ? draft.wirings : draft.wirings.filter(wire => !(open(wire) && wire.target_id !== panelId && !isUntouched(wire))).map(wire => open(wire) && wire.target_id === panelId && wire.panel_guess ? { ...wire, panel_guess: false } : wire) }
}

/** "Yes, that is the panel", for one mark or for many. The routes still wait to be accepted. */
export function confirmPanels(draft, ids) {
  const asked = new Set(ids)
  return draft.wirings.filter(wire => isGuess(wire) && asked.has(wire.source_device_id)).reduce((next, wire) => choosePanel(next, [wire.source_device_id], wire.target_id), draft)
}

/** Why a homerun has no route, from what the server says about it. Null when it says nothing. */
export function whyNoRoute(notes, id) {
  const said = (notes || []).filter(note => note.startsWith(`${id}: `)).map(note => note.slice(id.length + 2))
  return [['closed', /^no permitted/], ['panel', /^select a plan containing/], ['late', /no time left/], ['arrows', /^choose the intended homerun terminal/], ['name', /^written panel identity/]]
    .find(([, words]) => said.some(note => words.test(note)))?.[0] || null
}

/** The free ends of a suggested homerun route that lie on the mark or the panel they are meant for. */
export function suggestedEnds(wire, symbols, presentations) {
  if (!live(wire) || wire.algorithm !== 'astar' || wire.assignment_state !== 'unresolved' || !TO_A_PANEL.includes(wire.target_kind)) return []
  const find = id => symbols.find(symbol => symbol.id === id && live(symbol)), mark = find(wire.source_device_id)
  if (!isHomerun(mark, presentations)) return []
  const taken = new Set([...(wire.device_attachments || []), ...(wire.junction_attachments || [])].map(contact => contact.point_index).concat(wire.auto_connect_disabled_endpoints || []))
  return [[0, mark], [wire.points.length - 1, wire.target_kind === 'device' && find(wire.target_id)]]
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

/** The drawing does not say where this wire runs. VED counts such a way to a panel in the ceiling, as an estimate. */
export const isPlaceAssumed = wire => Boolean(wire?.place_assumed || isSuggestedWay(wire) && !hasPlace(wire))
const hasPlace = wire => Boolean(wire.installation_method && wire.installation_method !== 'unknown')
const isSuggestedWay = wire => Boolean(wire) && live(wire) && wire.origin === 'generated' && TO_A_PANEL.includes(wire.target_kind) && wire.assignment_state === 'unresolved'

export function acceptRoutes(draft, ids, presentations) {
  return ids.reduce((next, id) => {
    const wire = next.wirings.find(item => item.id === id)
    if (!live(wire)) return next
    // Whoever accepts a route also accepts the panel it goes to.
    const answered = isGuess(wire) ? confirmPanels(next, [wire.source_device_id]) : next
    const placed = hasPlace(wire) ? wire : { ...withWiringMethod(wire, 'concealed_in_ceiling'), place_assumed: true }
    return updateWireNetwork(answered, { ...withSuggestedEnds(placed, answered.symbols, presentations), panel_guess: false, disposition: 'accepted', assignment_state: null })
  }, draft)
}

/** Homeruns share a conduit where VED's table says that their wires fit. The designer can keep one apart, or let it share again. */
export const keepApart = (draft, id, apart) => ({ ...draft, wirings: draft.wirings.map(wire => wire.id === id ? { ...wire, conduit_separate: apart } : wire) })

/** A wire of the software that nobody changed or answered yet. Its start on a mark is its own. */
export const isUntouched = wire => Boolean(live(wire)) && wire.origin === 'generated' && wire.algorithm === 'astar' && wire.disposition === 'unresolved' && !wire.auto_connect_disabled_endpoints?.length
  && (wire.device_attachments || []).every(contact => contact.point_index === 0 && contact.symbol_id === wire.source_device_id && contact.terminal_id === 'design-anchor')
/** The same for a way to a panel, which the software may still redraw or take away. Older suggestions, such as a wire from a device to a line on the drawing, stay. */
export const isSuggestedRoute = wire => isUntouched(wire) && TO_A_PANEL.includes(wire.target_kind) && wire.assignment_state === 'unresolved'

/** Without the suggestions that start or end at a device that is taken off the plan. */
export const withoutSuggestions = (draft, id) => ({ ...draft, wirings: draft.wirings.filter(wire => !(isSuggestedRoute(wire) && (wire.source_device_id === id || wire.target_id === id))) })

/** Everything the suggested routes depend on, as text, or null without a homerun mark. The routes are out of date once it changes. */
export function routeKey(draft, presentations) {
  const marks = powerMarks(draft.symbols, presentations), homes = new Set(marks.map(symbol => symbol.id))
  if (!marks.length) return null
  return JSON.stringify([
    [...marks, ...powerPanels(draft.symbols, presentations)].map(symbol => [symbol.id, symbol.center, symbol.homerun_panel_id || null, symbol.homerun_other_floor?.center || null, symbol.panel_name || null, nameOf(symbol, presentations)]),
    draft.walls.filter(live).map(wall => [wall.start, wall.end, wall.estimated_thickness_pixels]),
    draft.rooms.filter(live).map(room => room.boundary),
    draft.wirings.filter(wire => !isSuggestedRoute(wire) && (wire.origin !== 'generated' || homes.has(wire.source_device_id)))
      .map(wire => [wire.id, wire.disposition, wire.suppression_reason || null, wire.points, wire.installation_method, wire.device_attachments, wire.junction_attachments, wire.auto_connect_disabled_endpoints]),
  ])
}

/** The plan with the server's suggestions in it. The same plan when they are already there. */
export function withRoutes(draft, { routes, dropped = [], joined = [] }) {
  const fresh = new Map(routes.map(route => [route.id, { ...route, origin: 'generated' }])), gone = new Set(dropped), joins = new Map(joined.map(join => [join.wire_id, join.junction_attachments]))
  const told = wire => JSON.stringify([wire.points, wire.target_kind, wire.target_id, wire.installation_method, wire.line_style, Boolean(wire.panel_guess)])
  const wirings = draft.wirings.filter(wire => !(gone.has(wire.id) && isSuggestedRoute(wire))).map(wire => {
    const route = fresh.get(wire.id)
    fresh.delete(wire.id)
    if (route) return isSuggestedRoute(wire) && told(wire) !== told(route) ? route : wire
    return joins.has(wire.id) ? { ...wire, junction_attachments: joins.get(wire.id) } : wire
  })
  const next = [...wirings, ...fresh.values()]
  return next.length === draft.wirings.length && next.every((wire, index) => wire === draft.wirings[index]) ? draft : { ...draft, wirings: next }
}
