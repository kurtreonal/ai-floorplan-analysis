// What is still open on a plan, for the line at the top of the editor and its lists. Nothing here changes the plan.
import { roomAt, UNSURE_BELOW } from '../deviceScores.js'
import { goesThrough, isGuess, isHomerun, marksWithoutPanel, marksWithoutRoute, powerPanels, suggestedEnds } from '../homerunRoutes.js'
import { wiringCheck } from '../wiringCheck.js'
import { wirePlanMeasure } from '../wireLength.js'

/** Still on the plan: not removed, and not hidden because something else took its place. */
export const live = item => item.disposition !== 'rejected' && !item.suppression_reason

/** The devices someone has to decide on: the least sure first, then those without a type. */
export function devicesToCheck({ draft, scores = {}, presentations }) {
  return draft.symbols.filter(symbol => live(symbol) && presentations[symbol.id]?.family !== 'annotation'
    && (symbol.disposition === 'unresolved' && scores[symbol.id] < UNSURE_BELOW || !presentations[symbol.id]?.mapped))
    .sort((one, other) => (scores[one.id] ?? 1) - (scores[other.id] ?? 1))
}

/** How a device stands, beside its name in the list. */
export const deviceNote = (symbol, scores = {}) => ({ added: 'Placed', accepted: 'Confirmed', corrected: 'Changed' })[symbol.disposition]
  || (symbol.id in scores ? `Score ${scores[symbol.id].toFixed(2)}` : '')

/** What is open in the wiring, for the top of the list. */
export function wiringProblems({ draft, presentations, otherFloors = [] }) {
  const wires = draft.wirings.filter(live), pick = kind => ({ id }) => ({ kind, id }), aimless = marksWithoutPanel(draft, presentations)
  const without = marksWithoutRoute(draft, presentations), lost = powerPanels(draft.symbols, presentations).length ? [] : without.filter(mark => !mark.homerun_other_floor), bare = lost.length > 0
  const floors = otherFloors.filter(part => part.state !== 'ok').map(part => ({ kind: 'symbol', id: part.mark_id }))
  const beyond = floors.length ? [{ key: 'floors', one: 'homerun to another floor needs an answer', many: 'homeruns to another floor need an answer', items: floors }] : []
  const panel = bare ? [{ key: 'nopanel', one: 'homerun has no panel', many: 'homeruns have no panel', items: lost.map(pick('symbol')) }]
    : aimless.length ? [{ key: 'panel', one: 'homerun without a panel', many: 'homeruns without a panel', items: aimless.map(pick('symbol')) }] : []
  if (!wires.length) return [...panel, ...beyond]
  const wired = new Set(wires.flatMap(wire => (wire.device_attachments || []).map(contact => contact.symbol_id)))
  const rows = wiringCheck(draft.wirings, [], draft.symbols, presentations)
  const loose = rows.filter(row => row.broken || row.open.length)
  const guessed = rows.filter(row => !loose.includes(row) && isGuess(row.wire))
  const suggested = rows.filter(row => !loose.includes(row) && !guessed.includes(row) && (row.proposal || row.wire.assignment_state === 'unresolved'))
  return [
    ...panel, ...beyond,
    { key: 'way', one: 'homerun without a route', many: 'homeruns without a route', items: without.filter(mark => !aimless.includes(mark) && !lost.includes(mark)).map(pick('symbol')) },
    // The question about the panel is on the card of the mark. `wire` is the route it is about.
    { key: 'guess', one: 'homerun goes to a panel we guessed', many: 'homeruns go to a panel we guessed', items: guessed.map(({ wire }) => ({ kind: 'symbol', id: wire.source_device_id, wire: wire.id })) },
    { key: 'unwired', one: 'device without a wire', many: 'devices without a wire', items: draft.symbols.filter(symbol => live(symbol) && !wired.has(symbol.id) && !aimless.includes(symbol) && !['annotation', 'panel'].includes(presentations[symbol.id]?.family)).map(pick('symbol')) },
    { key: 'loose', one: 'wire with a loose end', many: 'wires with a loose end', items: loose.map(row => pick('wiring')(row.wire)) },
    { key: 'suggested', one: 'suggested wire to accept', many: 'suggested wires to accept', items: suggested.map(row => pick('wiring')(row.wire)) },
  ].filter(problem => problem.items.length)
}

/** The wires from the homeruns to their panel that the material list leaves out: `waiting` for a designer's yes
 *  (`ready` are those that can be accepted now, `guessed` those whose panel is only our guess, `meters` is their length on the plan), and the marks without a wire,
 *  `aimless` when their panel still has to be chosen. */
export function uncountedHomeruns({ draft, presentations, scale }) {
  const symbols = new Map(draft.symbols.map(symbol => [symbol.id, symbol]))
  const waiting = draft.wirings.filter(wire => live(wire) && wire.origin === 'generated' && isHomerun(symbols.get(wire.source_device_id), presentations) && (wire.assignment_state === 'unresolved' || wire.disposition === 'unresolved'))
  return {
    waiting, guessed: waiting.filter(isGuess), ready: waiting.filter(wire => !isGuess(wire)),
    meters: scale > 0 ? waiting.reduce((sum, wire) => sum + (wirePlanMeasure(wire, scale)?.length || 0), 0) : null,
    without: marksWithoutRoute(draft, presentations), aimless: marksWithoutPanel(draft, presentations), panels: powerPanels(draft.symbols, presentations).length,
  }
}

/** The way from a device to its panel along the wires, or null when no wire gets there.
 *  `length` is in pixels of the drawing; `steps` are the pieces of wire it uses, in order;
 *  `start` and `end` are the two devices. `beyond` is the homerun mark whose panel is on another floor: its way here ends where the wires go through. `suggested` means that a designer has not accepted all of it. */
export function routeToPanel({ draft, presentations, id }) {
  const links = new Map()
  const link = (from, to, length = 0, step = null) => {
    for (const [one, other] of [[from, to], [to, from]]) links.set(one, [...links.get(one) || [], { to: other, length, step }])
  }
  const beyond = new Set(), suggestions = new Set(), marks = new Set(draft.symbols.filter(symbol => live(symbol) && isHomerun(symbol, presentations)).map(symbol => symbol.id))
  for (const wire of draft.wirings.filter(live)) {
    const at = index => `${wire.id}:${index}`
    wire.points.forEach((point, index) => {
      const last = wire.points[index - 1]
      if (last) link(at(index - 1), at(index), Math.hypot(point.x - last.x, point.y - last.y), { wire: wire.id, segment: index - 1, points: [last, point] })
    })
    wire.vertex_ids?.forEach((vertex, index) => { if (vertex) link(at(index), `vertex ${vertex}`) })
    for (const contact of wire.junction_attachments || []) link(at(contact.point_index), `join ${contact.junction_id}`)
    for (const contact of wire.device_attachments || []) link(at(contact.point_index), `device ${contact.symbol_id}`)
    for (const { index, symbol } of suggestedEnds(wire, draft.symbols, presentations)) link(at(index), `device ${symbol.id}`)
    const through = goesThrough(wire, draft.symbols)
    if (through) { link(at(wire.points.length - 1), `beyond ${through.id}`); beyond.add(`beyond ${through.id}`) }
    // The route of a mark starts at the tip of its arrow, beside the mark.
    if (wire.origin === 'generated' && marks.has(wire.source_device_id)) link(at(0), `device ${wire.source_device_id}`)
    if (wire.origin === 'generated' && (wire.assignment_state === 'unresolved' || wire.disposition === 'unresolved')) suggestions.add(wire.id)
  }
  const ends = family => new Set(draft.symbols.filter(symbol => live(symbol) && symbol.id !== id && presentations[symbol.id]?.family === family).map(symbol => `device ${symbol.id}`))
  // A home-run mark stands in for a panel that is not on this drawing.
  const panels = ends('panel'), notes = panels.size ? [] : [...ends('annotation')].filter(node => !beyond.has(node.replace('device', 'beyond'))), goals = new Set([...panels, ...notes, ...beyond])
  const best = new Map([[`device ${id}`, { length: 0 }]]), open = new Set(best.keys()), done = new Set()
  while (open.size) {
    let here = null
    for (const node of open) if (here === null || best.get(node).length < best.get(here).length) here = node
    open.delete(here); done.add(here)
    if (goals.has(here)) {
      const steps = []
      for (let node = here; best.get(node).from; node = best.get(node).from) if (best.get(node).step) steps.unshift(best.get(node).step)
      return { length: best.get(here).length, steps, start: id, end: here.slice(7), ...(beyond.has(here) && { end: null, beyond: here.slice(7) }), suggested: steps.some(step => suggestions.has(step.wire)) }
    }
    for (const { to, length, step } of links.get(here) || []) {
      const total = best.get(here).length + length
      if (!done.has(to) && !(best.get(to)?.length <= total)) { best.set(to, { length: total, from: here, step }); open.add(to) }
    }
  }
  return null
}

/** The name and room of every device. A number tells those of one kind apart: "Duplex outlet 3". A panel can have a name of its own. */
export function namedDevices({ draft, presentations }) {
  const seen = {}
  return Object.fromEntries(draft.symbols.filter(live).map(symbol => {
    const { name } = presentations[symbol.id], number = seen[name] = (seen[name] || 0) + 1
    return [symbol.id, { name: symbol.panel_name?.trim() || `${name} ${number}`, room: roomAt(symbol.center, draft.rooms) }]
  }))
}
/** The same in one line: "Duplex outlet 3 in Kitchen". */
export const deviceTitles = plan => Object.fromEntries(Object.entries(namedDevices(plan)).map(([id, { name, room }]) => [id, room ? `${name} in ${room}` : name]))

/** Where a wire runs, as short as it can be: "Duplex outlet 1 to 2, Kitchen". Takes one or two of the names above. */
export function betweenDevices([one, other]) {
  const at = ({ name, room }) => room ? `${name} in ${room}` : name
  if (!one || !other) return one ? at(one) : ''
  if (one.room !== other.room) return `${at(one)} to ${at(other)}`
  const split = ({ name }) => { const cut = name.lastIndexOf(' '); return [name.slice(0, cut), name.slice(cut + 1)] }, [type, number] = split(other)
  return `${one.name} to ${split(one)[0] === type ? number : other.name}${one.room ? `, ${one.room}` : ''}`
}

/** The panel of a homerun that goes to another floor, by the name it has there. */
export const otherFloorName = part => part?.panel_name ? `${part.panel_name} on ${part.floor_name}` : 'A panel on another floor'

/** Where homeruns go through to other floors, for the drawing. One mark for all that share a place. */
export function passagesOf(draft, presentations, parts = []) {
  const found = new Map()
  for (const symbol of draft.symbols) {
    const place = live(symbol) && isHomerun(symbol, presentations) && symbol.homerun_other_floor?.center
    if (place) found.set(`${place.x}:${place.y}`, { ...place, text: `To ${parts.find(part => part.mark_id === symbol.id)?.floor_name || 'another floor'}` })
  }
  return [...found.values()]
}
