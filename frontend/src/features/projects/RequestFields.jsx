import { useId } from 'react'
import { Button } from '../../components/ui/button.jsx'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { FLOOR_PLAN_ACCEPT, fileProblem } from './floorPlanFile.js'
import { localToday, SERVICE_CATEGORIES, SERVICE_SCOPES } from './projectIntake.js'
import { floorLabel, isApart, newFloor, PAIR, PLAN_FILES, shownTypes } from './requestParts.js'

const PLAN_CHOICES = [['available_now', 'Yes, I can send it now'], ['later', 'Yes, I will send it later'], ['unavailable', 'No, there is no plan']]

// `form`: { values, put(changes), errors, disabled }. Every part of the request uses the same one.
const input = (form, key, props) => ({ name: key, value: form.values[key], disabled: form.disabled, onChange: event => form.put({ [key]: event.target.value }), ...props })

export function PlaceFields({ form }) {
  return <div className={PAIR}>
    <FormField label="Project name" error={form.errors.name}>{props => <Input maxLength={255} autoComplete="off" {...input(form, 'name', props)}/>}</FormField>
    <FormField label="Location" error={form.errors.location}>{props => <Input maxLength={500} autoComplete="street-address" {...input(form, 'location', props)}/>}</FormField>
    <FormField label="Contact number" error={form.errors.contactNumber}>{props => <Input type="tel" maxLength={64} autoComplete="tel" {...input(form, 'contactNumber', props)}/>}</FormField>
  </div>
}

export function WorkFields({ form }) {
  return <div className={PAIR}>
    <ChoiceGroup legend="Type of work" name="serviceCategory" options={SERVICE_CATEGORIES} value={form.values.serviceCategory} onChange={serviceCategory => form.put({ serviceCategory })} disabled={form.disabled} error={form.errors.serviceCategory}/>
    <ChoiceGroup legend="What is included" name="serviceScopes" hint="You can choose more than one" options={SERVICE_SCOPES} value={form.values.serviceScopes} onChange={serviceScopes => form.put({ serviceScopes })} multiple disabled={form.disabled} error={form.errors.serviceScopes}/>
  </div>
}

/** `designers` only for a new request: VED has the wish already when it comes back. */
export function BudgetFields({ form, designers, savedDate }) {
  const today = localToday()
  return <div className={PAIR}>
    <FormField label="Budget in pesos" error={form.errors.allocatedBudget}>{props => <Input inputMode="decimal" autoComplete="off" {...input(form, 'allocatedBudget', props)}/>}</FormField>
    <FormField label="Preferred start date" optional error={form.errors.preferredStartDate}>{props => <Input type="date" min={savedDate && savedDate < today ? savedDate : today} max="9999-12-31" {...input(form, 'preferredStartDate', props)}/>}</FormField>
    {designers && <FormField label="Preferred designer" optional hint="VED confirms who draws the plan.">{props => <NativeSelect {...input(form, 'designer', props)}><option value="">VED chooses</option>{designers.map(designer => <option key={designer.id} value={designer.id}>{designer.name}</option>)}</NativeSelect>}</FormField>}
  </div>
}

/** Is there a plan, and if there is none, how big is the place. `children` are its files. */
export function PlanFields({ form, sizeNeeded = false, children }) {
  const { blueprintAvailability: plan, serviceCategory, serviceScopes } = form.values
  return <>
    <ChoiceGroup legend="Do you have a floor plan?" name="blueprintAvailability" options={PLAN_CHOICES} value={plan} onChange={blueprintAvailability => form.put({ blueprintAvailability })} inline disabled={form.disabled} error={form.errors.blueprintAvailability}/>
    {serviceCategory === 'maintenance_repair' && <p className="m-0">For maintenance or repair, the plan is optional.</p>}
    {plan === 'later' && <p className="m-0">Add the file from the project page when you have it.</p>}
    {plan === 'unavailable' && <><p className="m-0">VED tells you if the designer can draw one from scratch.</p>
      <FormField label="Size of the place" optional={!sizeNeeded} className="max-w-100" error={form.errors.size} hint="About right is enough. VED gets this as a message with your request.">{props => <Input maxLength={300} placeholder="10 m by 8 m, one floor" autoComplete="off" {...input(form, 'size', props)}/>}</FormField></>}
    {plan === 'available_now' && <div className="flex flex-col gap-3">{serviceScopes.includes('cctv') && <p className="m-0">For CCTV, choose Data.</p>}{children}</div>}
  </>
}

/** A button that opens the file window. The name of the chosen file stands beside it. */
function FilePick({ name, label, file, invalid, describedBy, disabled, onPick }) {
  function pick(event) {
    const chosen = event.target.files?.[0]
    if (chosen) { const problem = fileProblem(chosen); onPick(problem ? null : chosen, problem ? `${chosen.name}: ${problem}` : '') }
    event.target.value = '' // The same file can be chosen again.
  }
  return <span className="relative inline-flex min-h-11 items-center justify-center rounded-md border border-input bg-background px-4.5 font-semibold transition-colors duration-150 hover:bg-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ring has-disabled:opacity-50">
    <span aria-hidden="true">{file ? 'Change the file' : 'Choose a file'}</span>
    <input type="file" name={name} accept={FLOOR_PLAN_ACCEPT} disabled={disabled} aria-label={label} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={pick} className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"/>
  </span>
}

const Chosen = ({ file, none }) => file ? <span className="flex min-w-0 items-center gap-1.75 font-semibold wrap-anywhere text-success"><Icon name="check" className="size-4.5"/>{file.name}</span> : <span className="text-[15px] text-muted-foreground">{none}</span>

function Floor({ row, title, allowed, floors, disabled, error, onChange, onRemove }) {
  const id = useId(), apart = isApart(row, allowed), locked = disabled || row.sent, name = `floor-${row.id}`
  const wrong = row.problem || error, common = { invalid: Boolean(wrong), describedBy: wrong ? `${id}-error` : undefined, disabled: locked }
  return <li className="rounded-lg bg-muted p-4.5">
    <div className="flex min-h-9 items-center justify-between gap-3"><p className="m-0 font-semibold">{title}{row.sent && <span className="ml-3 text-success">Sent</span>}</p>{onRemove && !row.sent && <Button variant="ghost" size="sm" className="text-base underline underline-offset-3" disabled={disabled} aria-label={`Remove ${title}`} onClick={onRemove}>Remove</Button>}</div>
    <div className="mt-2 flex flex-col gap-3">
      {floors.length > 0 && <FormField label="Which floor" className="max-w-75">{props => <NativeSelect value={row.floor} disabled={locked} onChange={event => onChange({ floor: event.target.value })} {...props}><option value="">A new floor</option>{floors.map(floor => <option key={floor.id} value={floor.id}>{floorLabel(floor)}</option>)}</NativeSelect>}</FormField>}
      {apart ? <ul className="m-0 list-none p-0">{PLAN_FILES.map(([type, label], index) => <li key={type} className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t border-border py-2"><span className="min-w-0 flex-[1_1_130px]"><strong className="block font-semibold">{label}</strong><Chosen file={row.files[type]} none="No file yet"/></span>
        <FilePick {...common} name={index ? `${name}-${type}` : name} label={`${label} file for ${title}`} file={row.files[type]} onPick={(file, problem) => onChange({ files: { ...row.files, [type]: file }, problem })}/></li>)}</ul>
        : <><div className="flex flex-wrap items-center gap-x-3.5 gap-y-2"><FilePick {...common} name={name} label={`File for ${title}`} file={row.file} onPick={(file, problem) => onChange({ file, problem })}/><Chosen file={row.file} none="PDF, JPG or PNG"/></div>
          {allowed.length > 1 && <ChoiceGroup legend="What does the file show?" options={PLAN_FILES.filter(([type]) => allowed.includes(type))} value={shownTypes(row, allowed)} onChange={types => onChange({ types })} multiple inline disabled={locked}/>}</>}
      {allowed.length === PLAN_FILES.length && <label className="flex min-h-11 cursor-pointer items-center gap-3"><Checkbox checked={row.apart} disabled={locked} onChange={event => onChange({ apart: event.target.checked, problem: '' })}/>Lighting, power and data are in separate files</label>}
      <FieldError id={`${id}-error`}>{wrong}</FieldError>
    </div>
  </li>
}

/** One block per floor. `floors` are the ones VED has already. */
export function FloorFiles({ rows, setRows, allowed, floors = [], errors, disabled, needed = true }) {
  const change = (id, changes) => setRows(current => current.map(row => row.id === id ? { ...row, ...changes } : row))
  return <>
    {rows.length > 0 && <ul className="m-0 flex list-none flex-col gap-4.5 p-0">{rows.map((row, index) => <Floor key={row.id} row={row} title={`Floor plan ${index + 1}`} allowed={allowed} floors={floors} disabled={disabled} error={errors[`floor-${row.id}`]}
      onChange={changes => change(row.id, changes)} onRemove={needed && rows.length < 2 ? null : () => setRows(current => current.filter(item => item.id !== row.id))}/>)}</ul>}
    <Button variant="outline" className="w-fit" disabled={disabled} onClick={() => setRows(current => [...current, newFloor()])}><Icon name="plus"/>{rows.length ? 'Add another floor' : 'Add a floor plan'}</Button>
  </>
}
