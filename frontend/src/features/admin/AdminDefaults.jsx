import { useRef, useState } from 'react'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Combobox } from '../../components/ui/combobox.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { useSend } from '../../lib/useSend.js'
import { materialOptions } from './materialOptions.js'
import { defaultsInWords, EMT_FITTINGS, FIRST_VIEW, HEIGHTS, numberError, OPENINGS, SCALE, upsideDown, WIRES, wiresFor } from './planDefaults.js'
import { SettingsHeading } from './SettingsHeading.jsx'
import { useSharedSettings } from './useSharedSettings.js'

const GRID = 'grid grid-cols-2 items-start gap-x-5 gap-y-4.5 phone:grid-cols-1'
const NumberField = ({ field, form, put, tried, wrong, className }) => <FormField label={field.label} hint={field.hint} className={className} error={tried ? numberError(form[field.key], field) || wrong : ''}>
  {props => <Input inputMode={field.whole ? 'numeric' : 'decimal'} autoComplete="off" value={form[field.key]} onChange={event => put({ [field.key]: event.target.value })} {...props}/>}</FormField>
const Tick = ({ checked, onChange, hint, children }) => <label className="flex min-h-11 w-fit cursor-pointer items-start gap-3 py-1"><Checkbox checked={checked} onChange={event => onChange(event.target.checked)}/><span>{children}{hint && <span className="block text-[15px] text-muted-foreground">{hint}</span>}</span></label>
const numbers = fields => [settings => Object.fromEntries(fields.map(({ key }) => [key, String(settings[key] ?? '')])), form => Object.fromEntries(fields.map(({ key }) => [key, Number(form[key])])), form => fields.some(field => numberError(form[field.key], field))]
const picked = keys => settings => Object.fromEntries(keys.map(key => [key, settings[key]]))
const [heightsOf, heightsBody, heightsWrong] = numbers(HEIGHTS), [openingsOf, openingsBody, openingsWrong] = numbers(OPENINGS), [scaleOf, scaleBody, scaleWrong] = numbers([SCALE])

/** Each group is one sentence until someone changes it: { id, title, start: settings => form, body: form => fields, wrong, Fields }. */
const GROUPS = [
  { id: 'heights', title: 'Heights and wires', start: heightsOf, body: heightsBody, wrong: heightsWrong, Fields: props => <div className={GRID}>{HEIGHTS.map(field => <NumberField key={field.key} field={field} {...props}/>)}</div> },
  { id: 'openings', title: 'Doors and windows', start: openingsOf, body: openingsBody, wrong: form => openingsWrong(form) || upsideDown(form), Fields: props => <div className={GRID}>{OPENINGS.map(field => <NumberField key={field.key} field={field} wrong={field.key === 'window_top_height_meters' && upsideDown(props.form) ? 'The top must be above the bottom.' : ''} {...props}/>)}</div> },
  { id: 'wires', title: 'Standard wires and fittings', start: settings => ({ ...picked(WIRES.map(([key]) => key))(settings), emt_fitting_style: settings.emt_fitting_style || 'set_screw' }), body: form => form, Fields: ({ form, put, materials }) => <div className="flex max-w-155 flex-col gap-4.5">{WIRES.map(([key, label]) => {
    const options = materialOptions(wiresFor(key, materials)), kept = form[key] != null && !options.some(option => option.id === form[key])
    return <div key={key} className="flex items-end gap-2.5"><FormField label={label} className="min-w-0 flex-1">{props => <Combobox options={kept ? [{ id: form[key], label: materials?.find(item => item.id === form[key])?.name || 'The product you have now' }, ...options] : options} value={form[key]} onChange={id => put({ [key]: id })} placeholder="No standard" {...props}/>}</FormField>
      {form[key] != null && <Button variant="ghost" className="px-2 underline underline-offset-3" aria-label={`Use no standard for ${label.toLowerCase()}`} onClick={() => put({ [key]: null })}>Clear</Button>}</div>
  })}<ChoiceGroup legend="EMT couplings and connectors" hint="Counted for homeruns in EMT conduit. A plan you already have changes only when it is saved again." inline options={EMT_FITTINGS} value={form.emt_fitting_style} onChange={emt_fitting_style => put({ emt_fitting_style })}/></div> },
  { id: 'paper', title: 'Paper and scale', start: settings => ({ ...picked(['paper_size', 'display_units'])(settings), ...scaleOf(settings) }), body: form => ({ paper_size: form.paper_size, display_units: form.display_units, ...scaleBody(form) }), wrong: scaleWrong, Fields: ({ form, put, tried }) => <div className={GRID}>
    <FormField label="Paper size">{props => <NativeSelect value={form.paper_size} onChange={event => put({ paper_size: event.target.value })} {...props}>{['A1', 'A2', 'A3', 'A4', 'A5'].map(size => <option key={size}>{size}</option>)}</NativeSelect>}</FormField>
    <NumberField field={SCALE} form={form} put={put} tried={tried}/>
    <ChoiceGroup legend="Show lengths in" inline options={[['metric', 'Meters'], ['imperial', 'Feet']]} value={form.display_units} onChange={display_units => put({ display_units })}/>
  </div> },
  { id: 'view', title: 'What designers see first', start: picked(FIRST_VIEW.map(([key]) => key)), body: form => form, Fields: ({ form, put }) => <div><p className="mt-0 mb-2 text-muted-foreground">What a designer chose for themself comes first.</p>{FIRST_VIEW.map(([key, label, hint]) => <Tick key={key} checked={Boolean(form[key])} onChange={on => put({ [key]: on })} hint={hint}>{label}</Tick>)}</div> },
  { id: 'visit', title: 'Site visit', start: settings => ({ require_site_visit_before_publication: Boolean(settings.require_site_visit_before_publication) }), body: form => form, Fields: ({ form, put }) => <Tick checked={form.require_site_visit_before_publication} onChange={on => put({ require_site_visit_before_publication: on })} hint="This counts for every project, also the ones you have now.">A site visit must be completed first</Tick> },
]

function Group({ group: { title, start, body, wrong, Fields }, words, data, open, lit, onOpen, onClose, onSave }) {
  const [form, setForm] = useState(() => start(data.settings)), [tried, setTried] = useState(false)
  const button = useRef(null)
  const { busy, error, setError, run } = useSend()
  const close = () => { onClose(); setTimeout(() => button.current?.focus()) }
  async function save(event) {
    event.preventDefault(); setTried(true)
    if (busy) return
    if (wrong?.(form)) { const element = event.currentTarget; setTimeout(() => element.querySelector('[aria-invalid="true"]')?.focus()); return }
    if (await run(() => onSave(body(form)))) close()
  }
  return <li className="border-t border-border py-4.5 last:border-b">
    <div className={lit ? 'animate-lit' : undefined}><div className="flex items-start justify-between gap-5"><h3 className="m-0 text-[19px] leading-tight font-semibold">{title}</h3>{!open && <Button ref={button} variant="ghost" className="-my-2 px-2 underline underline-offset-3" aria-label={`Change ${title.toLowerCase()}`} disabled={!data.writable} onClick={() => { setForm(start(data.settings)); setTried(false); setError(''); onOpen() }}>Change</Button>}</div>
      {!open && <p className="mt-1 mb-0 leading-normal wrap-anywhere">{words}</p>}</div>
    {open && <form noValidate className="mt-4 flex animate-in flex-col gap-5 duration-200 fade-in-0" ref={element => { if (element && !element.dataset.ready) { element.dataset.ready = 'yes'; element.querySelector('input,select')?.focus() } }} onSubmit={save}>
      <Fields form={form} put={change => setForm(current => ({ ...current, ...change }))} tried={tried} materials={data.materials}/>
      <FieldError>{error}</FieldError>
      <div className="flex flex-wrap gap-2.5"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button><Button variant="outline" disabled={busy} onClick={close}>Cancel</Button></div>
    </form>}
  </li>
}

/** What a new floor plan starts with. Every group saves only its own values. */
export function AdminDefaults() {
  const { data, state, retry, save } = useSharedSettings()
  const [open, setOpen] = useState(null), [lit, setLit] = useState(null)
  const words = data && defaultsInWords(data.settings, data.materials)
  return <section aria-labelledby="settings-title">
    <SettingsHeading title="Shared defaults" intro="New floor plans start with these values. Plans you already have do not change."/>
    {state === 'loading' ? <Loading label="Loading the shared defaults…" rows={5}/> : state === 'error' ? <Empty role="alert"><EmptyTitle>The shared defaults did not load</EmptyTitle><EmptyDescription>VED could not get them.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty> : <>
      {!data.writable && <Alert variant="warning" className="mb-5">These values can’t be changed now, because the database is not set up for them.</Alert>}
      <p role="status" className="sr-only">{lit && `${GROUPS.find(group => group.id === lit).title}: saved.`}</p>
      <ul className="m-0 list-none p-0">{GROUPS.map(group => <Group key={group.id} group={group} words={words[group.id]} data={data} open={open === group.id} lit={lit === group.id} onOpen={() => { setLit(null); setOpen(group.id) }} onClose={() => setOpen(null)} onSave={async fields => { await save(fields); setLit(group.id) }}/>)}</ul>
    </>}
  </section>
}
