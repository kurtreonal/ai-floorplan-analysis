import { useId, useState } from 'react'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { count } from '../admin/catalogWords.js'
import { Note, SmallButton } from './editor/CardParts.jsx'
import { applyWireHeights, heightTargetIds } from './wireJunctions.js'

/** Sets how high wires run: this one, those of one material, or all. Joined pieces always go together. */
export function WireHeightEditor({ draft, wire, groupIds = [], defaultHeight, onApply, focus }) {
  const id = useId(), group = groupIds.includes(wire.id) ? groupIds : [], floor = wire.installation_method === 'concealed_under_floor'
  const [scope, setScope] = useState(group.length > 1 ? 'group' : 'selected')
  const [height, setHeight] = useState(wire.height_above_floor_meters >= 0 && !floor ? wire.height_above_floor_meters ?? defaultHeight ?? '' : defaultHeight ?? '')
  const [depth, setDepth] = useState(floor ? Math.abs(wire.height_above_floor_meters ?? 0) : 0)
  const [onlyMissing, setOnlyMissing] = useState(true), [message, setMessage] = useState(''), [error, setError] = useState('')
  const active = draft.wirings.filter(item => item.disposition !== 'rejected' && !item.suppression_reason)
  const along = method => active.filter(item => item.installation_method === method).map(item => item.id)
  const seeds = { group, all: [...along('concealed_in_ceiling'), ...along('concealed_under_floor')], placement: along(wire.installation_method) }[scope] || [wire.id]
  let targets
  try { targets = heightTargetIds(draft, seeds) } catch { return <Note role="alert">Two joined wires disagree about where they run. Set their ends and corners first.</Note> }
  const rows = active.filter(item => targets.has(item.id)), below = rows.some(item => item.installation_method === 'concealed_under_floor'), above = rows.some(item => item.installation_method !== 'concealed_under_floor')
  function apply() {
    setError(''); setMessage('')
    try {
      const next = applyWireHeights(draft, seeds, { height, depth, onlyMissing }), changed = next.wirings.filter((item, index) => item !== draft.wirings[index]).length
      if (!changed) { setMessage('These wires already have a height. Clear the check mark to replace it.'); return }
      onApply(next); setMessage(`${count(changed, 'wire', 'wires')} changed.`)
    } catch (problem) { setError(problem.message) }
  }
  return <section aria-label="Height of the wire" className="flex flex-col gap-3">
    <FormField id={`${id}-scope`} label="Set the height of">{field => <NativeSelect {...field} value={scope} onChange={event => { setScope(event.target.value); setMessage('') }}>
      <option value="selected">This wire</option>{group.length > 1 && <option value="group">The {group.length} wires of this material</option>}<option value="placement">Every wire in the same place</option><option value="all">Every wire on the plan</option>
    </NativeSelect>}</FormField>
    {above && <FormField id={`${id}-height`} label="Height above the floor, m">{field => <Input {...field} data-wire-height autoFocus={focus} type="number" min="-1000" max="10000" step="0.01" value={height} onChange={event => setHeight(event.target.value)}/>}</FormField>}
    {below && <FormField id={`${id}-depth`} label="Depth below the floor, m" hint="0 is the floor itself.">{field => <Input {...field} data-wire-height={!above || undefined} autoFocus={focus && !above} type="number" min="0" max="1000" step="0.01" value={depth} onChange={event => setDepth(event.target.value)}/>}</FormField>}
    <label className="flex cursor-pointer items-center gap-2.5 text-[15px]"><Checkbox checked={onlyMissing} onChange={event => setOnlyMissing(event.target.checked)}/>Only where no height is set yet</label>
    <SmallButton className="self-start" disabled={!rows.length} onClick={apply}>Set {count(rows.length, 'wire', 'wires')}</SmallButton>
    {message && <Note role="status">{message}</Note>}{error && <Note role="alert">{error}</Note>}
  </section>
}
