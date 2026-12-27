import { useEffect, useState } from 'react'
import { fetchPlacementHints } from '../../../api/planInterpretation.js'
import { Badge } from '../../../components/ui/badge.jsx'

/** What VED's placement rules say about a placed device. It asks nothing and stops nothing: without rules it is not there. */
export function PlacementHint({ floorPlanId, legendId, room }) {
  const [rules, setRules] = useState([])
  useEffect(() => {
    const controller = new AbortController()
    fetchPlacementHints(floorPlanId, { symbol_legend_id: legendId, room_name: room }, { signal: controller.signal }).then(setRules, () => {})
    return () => controller.abort()
  }, [floorPlanId, legendId, room])
  return rules.length > 0 && <section aria-label="VED’s placement rules" className="flex flex-col gap-2 rounded-lg bg-muted p-3.5 text-[15px]">
    <h3 className="m-0 text-base font-semibold">{rules.length === 1 ? 'VED’s rule for this' : 'VED’s rules for this'}</h3>
    {rules.map(rule => <p key={rule.id} className="m-0 wrap-anywhere">{rule.description}<span className="block text-muted-foreground">{rule.source}</span>{rule.status === 'reference' && <Badge variant="warning" className="mt-1">Reference, not confirmed yet</Badge>}</p>)}
  </section>
}
