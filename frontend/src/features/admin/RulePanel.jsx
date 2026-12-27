import { useMemo, useRef, useState } from 'react'
import { Combobox } from '../../components/ui/combobox.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { PanelPart, SidePanel } from '../../components/ui/side-panel.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { useSend } from '../../lib/useSend.js'
import { KINDS, PLACES, ruleErrors, ruleForm, ruleFromForm, STATUSES } from './placementRules.js'

const FIELDS = ['device', 'kind', 'count', 'area', 'meters', 'place', 'rooms', 'description', 'source']

/** Adds a placement rule, or changes one. `rule` is empty for a new one. */
export function RulePanel({ rule, devices, returnTo, onSave, onClose }) {
  const start = useMemo(() => ruleForm(rule, devices.byId), [rule, devices])
  const [form, setForm] = useState(start), [tried, setTried] = useState(false)
  const fields = useRef(null)
  const { busy, error, run } = useSend()
  const put = change => setForm(current => ({ ...current, ...change }))
  const wrong = ruleErrors(form), shown = tried ? wrong : {}
  const type = (name, props) => <Input autoComplete="off" data-field={name} value={form[name]} onChange={event => put({ [name]: event.target.value })} {...props}/>
  const amount = (name, label, hint) => <FormField label={label} hint={hint} error={shown[name]} className="max-w-80">{props => type(name, { ...props, inputMode: name === 'count' ? 'numeric' : 'decimal' })}</FormField>

  async function save() {
    setTried(true)
    const first = FIELDS.find(name => wrong[name])
    if (first) { const place = fields.current?.querySelector(`[data-field="${first}"]`); (place?.matches('input,textarea') ? place : place?.querySelector('input'))?.focus(); return }
    if (await run(() => onSave(ruleFromForm(form, rule?.id)))) onClose()
  }

  return <SidePanel title={rule ? 'Edit the rule' : 'Add a rule'} description="Rules only suggest devices. A Designer accepts or removes each one." submit="Save rule" busy={busy} returnTo={returnTo} dirty={JSON.stringify(form) !== JSON.stringify(start)} onSubmit={save} onClose={onClose}
    error={tried && Object.keys(wrong).length ? 'Correct the marked fields to save.' : error}>
    <div ref={fields} className="contents">
      <PanelPart title="What to place">
        <FormField label="Device" error={shown.device} hint={rule && !start.device ? 'The device of this rule is turned off. Choose another one.' : undefined}>{props => <Combobox options={devices.options} value={form.device} onChange={device => put({ device })} placeholder="Search the symbol legends" data-field="device" {...props}/>}</FormField>
        <div data-field="kind"><ChoiceGroup legend="How it is placed" name="rule-kind" options={KINDS} value={form.kind} onChange={kind => put({ kind, meters: '' })} error={shown.kind}/></div>
        {form.kind && <div key={form.kind} className="flex animate-in flex-col gap-4 duration-200 fade-in-0 slide-in-from-top-1">
          {form.kind === 'per_room' && amount('count', 'Devices in each room')}
          {form.kind === 'per_area' && amount('area', 'Square meters for one device', 'The number of devices is rounded up.')}
          {form.kind === 'wall_spacing' && amount('meters', 'Meters between two devices, at most')}
          {form.kind === 'beside_door' && amount('meters', 'Meters from the door')}
          {['per_room', 'per_area'].includes(form.kind) && <div data-field="place"><ChoiceGroup legend="Where in the room" name="rule-place" inline options={PLACES} value={form.place} onChange={place => put({ place })} error={shown.place}/></div>}
        </div>}
      </PanelPart>
      <PanelPart title="Which rooms">
        <ChoiceGroup legend="Rooms" name="rule-where" inline options={[['every', 'Every room'], ['named', 'Only rooms with these names']]} value={form.where} onChange={where => put({ where })}/>
        {form.where === 'named' && <FormField label="Room names" hint="Put a comma between names. “Bedroom” also finds “Bedroom 2” and “Master bedroom”." error={shown.rooms} className="animate-in duration-200 fade-in-0 slide-in-from-top-1">{props => type('rooms', props)}</FormField>}
      </PanelPart>
      <PanelPart title="What the rule is based on">
        <FormField label="The rule in one sentence" hint="Designers read this beside each suggestion." error={shown.description}>{props => <Textarea rows={3} maxLength={500} data-field="description" value={form.description} onChange={event => put({ description: event.target.value })} {...props}/>}</FormField>
        <FormField label="Source" hint="For example the article of the electrical code, or the person at VED who set it." error={shown.source}>{props => type('source', { ...props, maxLength: 200 })}</FormField>
        <ChoiceGroup legend="Can VED rely on it?" name="rule-status" options={STATUSES} value={form.status} onChange={status => put({ status })}/>
      </PanelPart>
    </div>
  </SidePanel>
}
