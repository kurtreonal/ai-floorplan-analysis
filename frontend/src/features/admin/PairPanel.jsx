import { useMemo, useRef, useState } from 'react'
import { Button } from '../../components/ui/button.jsx'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { Combobox } from '../../components/ui/combobox.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { PanelPart, SidePanel } from '../../components/ui/side-panel.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { matches } from '../../lib/matches.js'
import { useSend } from '../../lib/useSend.js'
import { WIRE_COUNT_CHECK } from './catalogWords.js'
import { conduitSizes, pairErrors, pairForm, pairFromForm } from './wirePairs.js'

const UNIT = { roll: 'roll', length: 'length' }

/** A product, and below it how long one roll or length is. A product sold per meter needs no length. */
function Product({ label, options, value, onChange, error, length, onLength, lengthError, name }) {
  const unit = UNIT[options.find(option => String(option.id) === String(value))?.unit]
  return <div className="flex flex-col gap-4">
    <FormField label={label} error={error}>{props => <Combobox options={options} value={value} onChange={onChange} placeholder="Search name, brand or code" data-field={name} {...props}/>}</FormField>
    {unit && <FormField label={`Meters in one ${unit}`} optional error={lengthError} className="max-w-60">{props => <Input inputMode="decimal" autoComplete="off" value={length} data-field={`${name}Length`} onChange={event => onLength(event.target.value)} {...props}/>}</FormField>}
  </div>
}

/** The conduits a Designer may pick instead of the standard one. The buttons act on what the search shows. */
function OtherConduits({ conduits, always, value, onChange }) {
  const [typed, setTyped] = useState('')
  const found = conduits.filter(option => matches(option, typed))
  const on = option => always.includes(option.id) || value.includes(option.id)
  const chosen = conduits.filter(on).length, left = found.filter(option => !on(option)), clear = found.filter(option => value.includes(option.id) && !always.includes(option.id))
  const set = (options, add) => { const ids = options.map(option => option.id); onChange(add ? [...value, ...ids] : value.filter(id => !ids.includes(id))) }
  return <div>
    <Input type="search" aria-label="Search the conduits" autoComplete="off" placeholder={`Search ${conduits.length} conduits, for example EMT 3/4`} value={typed} onChange={event => setTyped(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }}/>
    <div className="my-1.5 flex flex-wrap items-center gap-x-2 gap-y-0">
      <p role="status" className="m-0 flex-1 font-semibold">{chosen} of {conduits.length} allowed</p>
      <Button variant="ghost" className="px-2.5 underline underline-offset-3" disabled={!left.length} onClick={() => set(left, true)}>{typed.trim() ? `Allow these ${found.length}` : 'Allow all'}</Button>
      <Button variant="ghost" className="px-2.5 underline underline-offset-3" disabled={!clear.length} onClick={() => set(clear, false)}>{typed.trim() ? 'Clear these' : 'Clear all'}</Button>
    </div>
    <div className="max-h-90 overflow-y-auto overscroll-contain rounded-lg border border-border px-3 py-1.5">
      {!found.length && <p className="m-0 py-3 text-muted-foreground">Nothing matches “{typed}”. Try a shorter word.</p>}
      {found.map((option, index) => <div key={option.id}>
        {option.group !== found[index - 1]?.group && <p className="m-0 pt-3 pb-1 text-sm font-semibold text-muted-foreground">{option.group}</p>}
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1.5 py-1.5 hover:bg-accent has-disabled:cursor-default has-disabled:hover:bg-transparent">
          <Checkbox checked={on(option)} disabled={always.includes(option.id)} onChange={event => set([option], event.target.checked)}/>
          <span className="min-w-0 wrap-anywhere">{option.label}<span className="block text-[15px] text-muted-foreground">{option.description}{always.includes(option.id) && '. Always allowed'}</span></span>
        </label>
      </div>)}
    </div>
  </div>
}

/** Adds the conduits of a wire, or changes them. `pair` is empty for a new one; `wires` are then the wires without a pair. */
export function PairPanel({ pair, wires, conduits, wireName, returnTo, onSave, onClose }) {
  const start = useMemo(() => pairForm(pair), [pair])
  const [form, setForm] = useState(start), [tried, setTried] = useState(false)
  const fields = useRef(null), sizes = useMemo(() => conduitSizes(conduits, pair), [conduits, pair])
  const { busy, error, run } = useSend()
  const put = change => setForm(current => ({ ...current, ...change }))
  const wrong = pairErrors(form), shown = tried ? wrong : {}
  const always = [form.conduit, form.floor === 'other' && form.floorConduit].filter(Boolean).map(Number)

  async function save() {
    setTried(true)
    const [first] = ['wire', 'wireLength', 'conduit', 'conduitLength', 'floorConduit', 'floorConduitLength', 'count', 'fill', 'basis'].filter(name => wrong[name === 'floorConduitLength' ? 'floorLength' : name])
    if (first) { fields.current?.querySelector(`[data-field="${first}"]`)?.focus(); return }
    if (await run(() => onSave(pairFromForm(form)))) onClose()
  }

  return <SidePanel title={pair ? 'Edit the pair' : 'Add a pair'} description={pair ? wireName : 'Choose a wire, then the conduit it runs in.'} submit="Save pair" busy={busy} returnTo={returnTo} dirty={JSON.stringify(form) !== JSON.stringify(start)} onSubmit={save} onClose={onClose}
    error={tried && Object.keys(wrong).length ? 'Correct the marked fields to save.' : error}>
    <div ref={fields} className="contents">
      {!pair ? <PanelPart title="Wire"><Product name="wire" label="Wire or cable" options={wires} value={form.wire} onChange={wire => put({ wire, wireLength: '' })} error={shown.wire} length={form.wireLength} onLength={wireLength => put({ wireLength })} lengthError={shown.wireLength}/></PanelPart>
        : UNIT[wires.find(option => option.id === pair.wire_material_id)?.unit] && <PanelPart title="Wire"><FormField label={`Meters in one ${UNIT[wires.find(option => option.id === pair.wire_material_id).unit]}`} optional error={shown.wireLength} className="max-w-60">{props => <Input inputMode="decimal" autoComplete="off" data-field="wireLength" value={form.wireLength} onChange={event => put({ wireLength: event.target.value })} {...props}/>}</FormField></PanelPart>}
      <PanelPart title="Conduit">
        <Product name="conduit" label="Standard conduit" options={conduits} value={form.conduit} onChange={conduit => put({ conduit, conduitLength: '' })} error={shown.conduit} length={form.conduitLength} onLength={conduitLength => put({ conduitLength })} lengthError={shown.conduitLength}/>
        <ChoiceGroup legend="Under the floor" name="pair-floor" inline options={[['same', 'The same conduit'], ['other', 'A different conduit']]} value={form.floor} onChange={floor => put({ floor })}/>
        {form.floor === 'other' && <div className="animate-in duration-200 fade-in-0 slide-in-from-top-1"><Product name="floorConduit" label="Conduit under the floor" options={conduits} value={form.floorConduit} onChange={floorConduit => put({ floorConduit, floorLength: '' })} error={shown.floorConduit} length={form.floorLength} onLength={floorLength => put({ floorLength })} lengthError={shown.floorLength}/></div>}
      </PanelPart>
      <PanelPart title="Other conduits designers can pick" intro="A designer sees only the conduits you allow for this wire."><OtherConduits conduits={conduits} always={always} value={form.options} onChange={options => put({ options })}/></PanelPart>
      <PanelPart title="In a route">
        <FormField label="Number of wires" optional hint="Empty means the number on the plan. For a data cable, leave it empty." error={shown.count}>{props => <Input inputMode="numeric" autoComplete="off" className="max-w-40" data-field="count" value={form.count} onChange={event => put({ count: event.target.value })} {...props}/>}</FormField>
      </PanelPart>
      <PanelPart title="Homeruns in one conduit" intro="The most wires of this product that fit in each size. Homeruns on the same path share a conduit when they fit. Leave a size empty if VED has not checked it.">
        <div role="group" aria-label="The most wires in each size" className="grid grid-cols-3 gap-x-3 gap-y-3.5">
          {sizes.map(({ inches, label }) => <FormField key={inches} label={label}>{props => <Input inputMode="numeric" autoComplete="off" data-field={shown.fillSize === inches ? 'fill' : undefined} value={form.fill[inches] || ''} onChange={event => put({ fill: { ...form.fill, [inches]: event.target.value } })} {...props} aria-invalid={shown.fillSize === inches || undefined}/>}</FormField>)}
        </div>
        <FieldError>{shown.fill}</FieldError>
        {form.guess && Object.values(form.fill).some(Boolean) && <p className="m-0 text-[15px]"><strong className="font-semibold">These counts are estimates.</strong> {WIRE_COUNT_CHECK} Then clear “This is a planning guess” below.</p>}
        <p className="m-0 text-[15px] text-muted-foreground">An electrician must confirm how much current wires in one conduit may carry. VED’s app does not check that.</p>
      </PanelPart>
      <PanelPart title="Notes">
        <FormField label="Based on" hint="The product and how it is installed." error={shown.basis}>{props => <Textarea rows={3} maxLength={500} data-field="basis" value={form.basis} onChange={event => put({ basis: event.target.value })} {...props}/>}</FormField>
        <label className="flex min-h-11 w-fit cursor-pointer items-start gap-3 py-1"><Checkbox checked={form.guess} onChange={event => put({ guess: event.target.checked })}/><span>This is a planning guess<span className="block text-[15px] text-muted-foreground">Costs that use it are marked as estimated. Clear this when VED has checked the pair.</span></span></label>
      </PanelPart>
    </div>
  </SidePanel>
}
