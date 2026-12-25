import { Icon } from '../../components/ui/icon.jsx'
import { floorLabel } from './requestParts.js'

/** VED names a plan "Pending floor 1 – Power layout": the part after the floor says what it shows. */
function about(plan, floor) {
  const shows = (plan.display_name || plan.name || '').replace(floor.name, '').replace(/^\s*[–—-]\s*/, '')
  return [floorLabel(floor), shows].filter(Boolean).join(', ')
}

/** The floor plans VED has for this request. */
export function SentFiles({ floors }) {
  const files = floors.flatMap(floor => floor.plans.map(plan => ({ id: plan.id, about: about(plan, floor), name: plan.original_filename })))
  if (!files.length) return null
  return <div><p className="m-0 font-semibold">VED has these files</p>
    <ul className="m-0 mt-1 list-none p-0">{files.map(file => <li key={file.id} className="flex items-start gap-2 border-b border-border py-2.5 wrap-anywhere"><Icon name="check" className="mt-0.5 size-5 text-success"/><span className="min-w-0">{file.name}<span className="block text-[15px] text-muted-foreground">{file.about}</span></span></li>)}</ul></div>
}
