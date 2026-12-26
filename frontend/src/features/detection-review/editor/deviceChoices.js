// Which types of device someone can place, and the few that are one click away.
import { groupLegendChoices } from '../../../api/legendChoices.js'
import { isWiringLegend } from '../../../api/symbolLegends.js'
import { deviceFamily } from '../devicePresentation.js'

/** The types for this plan. The server says which ones belong to its layout. */
export const placeable = (legends, allowed) => groupLegendChoices(legends.filter(legend => allowed.includes(legend.id) && legend.is_active !== false && !isWiringLegend(legend)))

/** The types this plan leaves out for now. `layout` is what the plan has to show as well: lighting, power or data. */
export const leftOut = (legends, layouts = {}) => placeable(legends, Object.keys(layouts).map(Number)).map(item => ({ ...item, layout: layouts[item.id] }))

const LIGHTS = ['troffer', 'linear-light', 'round-light']
const basic = name => { const family = deviceFamily(name); return LIGHTS.includes(family) ? 'light' : family }

const FAMILIES = ['outlet', 'switch', 'light', 'panel', 'detector'], MOST_USED = 5
const plain = item => /^duplex/i.test(item.displayName) ? 1 : 0

/** One outlet, switch, light, panel and smoke detector: the types this plan uses most. Then what else is on the plan,
 *  and what someone looked up (`picked`). `others` are the types the plan leaves out for now. */
export function quickChoices({ choices, others = [], draft, picked }) {
  const used = {}
  for (const symbol of draft.symbols) if (symbol.disposition !== 'rejected') used[symbol.symbol_legend_id] = (used[symbol.symbol_legend_id] || 0) + 1
  const uses = item => item.aliases.reduce((sum, alias) => sum + (used[alias.id] || 0), 0)
  const all = [...choices, ...others], byUse = (one, other) => uses(other) - uses(one)
  const common = FAMILIES.flatMap(family => all.filter(item => basic(item.name) === family).sort((one, other) => byUse(one, other) || plain(other) - plain(one)).slice(0, 1))
  const present = all.filter(item => uses(item) && !['annotation', 'unknown'].includes(basic(item.name))).sort(byUse).slice(0, MOST_USED)
  return [...new Set([...common, ...present, ...picked.flatMap(id => choices.filter(item => item.aliases.some(alias => String(alias.id) === id)))])]
}
