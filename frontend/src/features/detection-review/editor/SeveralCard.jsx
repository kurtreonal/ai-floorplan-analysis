import { useId, useState } from 'react'
import { Button } from '../../../components/ui/button.jsx'
import { FieldError } from '../../../components/ui/field.jsx'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { listed } from '../../projects/projectSteps.js'
import { count } from '../../admin/catalogWords.js'
import { detachDevice } from '../deviceConnections.js'
import { CardTitle, Note, Pair, SmallButton } from './CardParts.jsx'
import { placeable } from './deviceChoices.js'
import { PLACES } from './editorWords.js'
import { editSeveral } from './severalEdits.js'

const KEEP = 'No change'

/** Changes everything that is chosen at once. */
export function SeveralCard({ editor }) {
  const { canEdit, draft, state, availableLegendIds, saveState, batchItems: items, pushDraft, openBatchProduct, setSelected } = editor
  const id = useId(), [values, setValues] = useState({}), [error, setError] = useState(''), [message, setMessage] = useState('')
  const scale = state.record.routing_context?.pixels_per_meter, rows = kind => draft[`${kind}s`].filter(row => items.some(item => item.kind === kind && item.id === row.id))
  const devices = rows('symbol'), walls = rows('wall'), wires = rows('wiring'), set = (name, value) => { setValues(current => ({ ...current, [name]: value })); setMessage('') }
  const legends = placeable(state.legends, availableLegendIds)
  const pending = values.legend && devices.some(row => String(row.symbol_legend_id) !== values.legend)
  const field = (name, label, options = {}) => <FormField id={`${id}-${name}`} label={label}>{props => <Input {...props} type="number" inputMode="decimal" step="any" min="0" placeholder={KEEP} {...options} value={values[name] ?? ''} onChange={event => set(name, event.target.value)}/>}</FormField>
  const select = (name, label, options) => <FormField id={`${id}-${name}`} label={label}>{props => <NativeSelect {...props} value={values[name] || ''} onChange={event => set(name, event.target.value)}><option value="">{KEEP}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</NativeSelect>}</FormField>
  function apply(event) {
    event.preventDefault(); setError(''); setMessage('')
    try {
      const next = editSeveral({ draft, items, values, legends, pixelsPerMeter: scale })
      if (next === draft) { setMessage('Fill in what should change first.'); return }
      pushDraft(next); setValues({}); setMessage('Changed.')
    } catch (problem) { setError(problem.message) }
  }
  function remove() {
    const gone = kind => new Set(rows(kind).map(row => row.id)), symbols = gone('symbol'), lines = gone('wiring')
    const free = [...symbols].reduce((current, symbol) => detachDevice(current, symbol), draft)
    pushDraft({ ...free, symbols: free.symbols.map(row => symbols.has(row.id) ? { ...row, disposition: 'rejected' } : row), wirings: free.wirings.map(row => lines.has(row.id) ? { ...row, disposition: 'rejected' } : row) })
    setSelected(null)
  }
  return <>
    <CardTitle note="Changes count for all of them.">{listed([devices.length && count(devices.length, 'device', 'devices'), walls.length && count(walls.length, 'wall', 'walls'), wires.length && count(wires.length, 'wire', 'wires')].filter(Boolean))}</CardTitle>
    {canEdit && <form onSubmit={apply}><fieldset disabled={saveState.status === 'saving'} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      {devices.length > 0 && <>
        {select('legend', 'Type', legends.map(legend => [String(legend.id), legend.displayName]))}
        {field('deviceHeight', 'Height above the floor, m', { max: 100 })}
        <SmallButton className="self-start" disabled={Boolean(pending)} onClick={() => openBatchProduct(devices, 'symbol')}>Brand and product</SmallButton>
      </>}
      {walls.length > 0 && <Pair>{field('wallHeight', 'Wall height, m', { min: .001, max: 1000 })}{field('thickness', scale > 0 ? 'Thickness, m' : 'Thickness, pixels', { min: .001, max: 1000 })}</Pair>}
      {wires.length > 0 && <>
        {select('method', 'Runs along', PLACES)}
        <Pair>{field('wireHeight', 'Height, m', { max: 10000 })}{field('depth', 'Below the floor, m', { max: 1000 })}</Pair>
        <Pair>{field('conductors', 'Separate wires', { min: 1, max: 1000, step: 1 })}<FormField id={`${id}-circuit`} label="Circuit">{props => <Input {...props} maxLength={80} placeholder={KEEP} value={values.circuit || ''} onChange={event => set('circuit', event.target.value)}/>}</FormField></Pair>
        <SmallButton className="self-start" onClick={() => openBatchProduct(wires, 'wiring')}>Brand and product of the wires</SmallButton>
      </>}
      <FieldError>{error}</FieldError>{message && <Note role="status">{message}</Note>}
      <Button type="submit" variant="secondary" className="self-start">Change all of them</Button>
    </fieldset></form>}
    <div className="flex flex-wrap gap-2 border-t border-border pt-3.5"><SmallButton onClick={() => setSelected(null)}>Clear</SmallButton>{canEdit && devices.length + wires.length > 0 && <SmallButton variant="destructive" onClick={remove}>Remove {walls.length ? 'the devices and wires' : 'them'}</SmallButton>}</div>
  </>
}
