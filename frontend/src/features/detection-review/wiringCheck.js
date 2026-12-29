// Diagnostic comparison only; no quantity, connectivity or approval mutations.
import { goesThrough, suggestedEnds } from './homerunRoutes.js'

export function wiringCheck(wires,segments=[],symbols,presentations) {
  const source=new Map(segments.map(s=>[s.id,s]))
  const devices=symbols ? new Set(symbols.filter(s=>s.disposition!=='rejected').map(s=>s.id)):null
  return wires.filter(w=>w.disposition!=='rejected' && !w.suppression_reason).map(w=>{
    const contacts=w.device_attachments || []
    const occupied=new Set([...contacts.filter(a=>!devices || devices.has(a.symbol_id)),...(w.junction_attachments || [])].map(a=>a.point_index))
    // The panel end of a suggested homerun waits for a yes. It is not a loose end.
    const meant=new Set(symbols ? suggestedEnds(w,symbols,presentations).map(end=>end.index) : [])
    if(goesThrough(w,symbols))meant.add(w.points.length-1)
    const open=[0,w.points.length-1].filter(i=>!occupied.has(i) && !meant.has(i))
    const original=source.get(w.id)
    return {wire:w,open,broken:Boolean(devices && contacts.some(a=>!devices.has(a.symbol_id))),changed:Boolean(original && JSON.stringify(original.points)!==JSON.stringify(w.points)),
      proposal:w.origin==='generated' && !['accepted','corrected','added'].includes(w.disposition)}
  })
}
