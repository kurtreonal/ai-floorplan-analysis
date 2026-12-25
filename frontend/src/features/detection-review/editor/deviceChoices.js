// Which types of device someone can place, and the few that are one click away.
import { groupLegendChoices } from '../../../api/legendChoices.js'
import { isWiringLegend } from '../../../api/symbolLegends.js'
import { deviceFamily } from '../devicePresentation.js'

/** The types for this plan. The server says which ones belong to its layout. */
export const placeable = (legends, allowed) => groupLegendChoices(legends.filter(legend => allowed.includes(legend.id) && legend.is_active !== false && !isWiringLegend(legend)))

const LIGHTS = ['troffer', 'linear-light', 'round-light']
const basic = name => { const family = deviceFamily(name); return LIGHTS.includes(family) ? 'light' : family }

/** One outlet, switch, light and panel: the types this plan uses most. Then those someone looked up (`picked`). */
export function quickChoices({ choices, draft, picked }) {
  const used = {}
  for (const symbol of draft.symbols) if (symbol.disposition !== 'rejected') used[symbol.symbol_legend_id] = (used[symbol.symbol_legend_id] || 0) + 1
  const uses = item => item.aliases.reduce((sum, alias) => sum + (used[alias.id] || 0), 0)
  const common = ['outlet', 'switch', 'light', 'panel'].flatMap(family => choices.filter(item => basic(item.name) === family).sort((one, other) => uses(other) - uses(one)).slice(0, 1))
  return [...new Set([...common, ...picked.flatMap(id => choices.filter(item => item.aliases.some(alias => String(alias.id) === id)))])]
}
