// The parts of the card on the right of the plan editor.
import { useState } from 'react'
import { Button } from '../../../components/ui/button.jsx'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Icon } from '../../../components/ui/icon.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { cn } from '../../../lib/utils.js'
import { floating, PlainClose } from './pills.jsx'

/** The box on the right. On a phone it is a sheet at the bottom.
 *  Up to 1100px the text of the bottom bar lies under it, so there it ends above that bar. */
export const cardClass = `${floating} absolute top-19.5 right-3.5 z-5 max-h-[calc(100cqh-100px)] w-75 animate-in flex-col rounded-xl shadow-[0_8px_30px_rgb(24_39_54/.13)] duration-200 ease-settle fade-in-0 @max-[1050px]/ed:top-31 @max-[1101px]/ed:max-h-[calc(100cqh-166px)] @max-[1050px]/ed:max-h-[calc(100cqh-212px)] @max-[900px]/ed:inset-x-2 @max-[900px]/ed:top-auto @max-[900px]/ed:bottom-2 @max-[900px]/ed:z-7 @max-[900px]/ed:max-h-[calc(45cqh-14px)] @max-[900px]/ed:w-auto`
export function EditorCard({ label, header, wide = false, closeLabel = 'Close', onClose, children }) {
  return <aside aria-label={label} data-editor-card className={cn(cardClass, 'flex', wide && 'w-92')}>
    {header}
    <div className="flex min-h-0 flex-col gap-3.5 overflow-auto px-4.5 pt-4 pb-4.5">{children}</div>
    <PlainClose label={closeLabel} onClick={onClose} className="absolute top-2 right-2 z-1"/>
  </aside>
}
export function CardTitle({ children, note }) {
  return <div className="pr-9"><h2 className="m-0 text-lg leading-6 font-semibold wrap-anywhere">{children}</h2>{note && <p className="m-0 text-[15px] text-muted-foreground">{note}</p>}</div>
}
export function Pair({ children }) { return <div className="grid grid-cols-2 items-start gap-3">{children}</div> }
/** What is needed less often. `id` finds it again when a link leads to a field in it. */
export function CardMore({ title = 'More', open, children }) {
  return <details open={open || undefined} className="group/more border-t border-border">
    <summary className="flex min-h-11.5 cursor-pointer list-none items-center justify-between font-semibold focus-visible:outline-3 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">{title}<Icon name="down" className="transition-transform duration-150 group-open/more:rotate-180"/></summary>
    <div className="flex flex-col gap-3.5 pb-3.5">{children}</div>
  </details>
}
/** Labels beside their values. Empty values are left out. */
export function Facts({ items }) {
  const shown = items.filter(([, value]) => value != null && value !== '')
  return shown.length > 0 && <dl className="m-0 grid grid-cols-[98px_minmax(0,1fr)] text-[15px]">{shown.map(([label, value]) => <div key={label} className="col-span-2 grid grid-cols-subgrid border-b border-border py-1.75"><dt className="text-muted-foreground">{label}</dt><dd className="m-0 wrap-anywhere">{value}</dd></div>)}</dl>
}
/** Something that waits for an answer. */
export function Question({ title, children, actions }) {
  return <section className="flex flex-col gap-2.5 rounded-lg border border-[#efcdbd] bg-[#fff6f1] p-3.5">
    <h3 className="m-0 text-base font-semibold">{title}</h3>{children && <p className="m-0 text-[15px]">{children}</p>}
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </section>
}
export function Note({ children, ...props }) { return <p className="m-0 text-[15px] text-muted-foreground" {...props}>{children}</p> }
export function SmallButton({ className, variant = 'outline', ...props }) { return <Button variant={variant} size="sm" className={cn('text-[15px]', className)} {...props}/> }

/** A number that counts as soon as it is allowed. Anything else stays in the box with the reason under it. */
export function NumberField({ id, label, value, min = 0, max, step = 'any', whole = false, empty = true, hint, disabled, className, onChange, ...props }) {
  const [text, setText] = useState(null)
  const allowed = typed => typed === '' ? empty : Number.isFinite(Number(typed)) && Number(typed) >= min && Number(typed) <= max && (!whole || Number.isInteger(Number(typed)))
  function type(typed) {
    setText(typed)
    if (allowed(typed)) onChange(typed === '' ? null : Number(typed))
  }
  const wrong = text !== null && !allowed(text)
  return <FormField id={id} label={label} hint={hint} className={className} error={wrong ? `Enter a ${whole ? 'whole ' : ''}number from ${min} to ${max.toLocaleString()}.` : undefined}>
    {field => <Input {...field} {...props} type="number" inputMode="decimal" min={min} max={max} step={step} disabled={disabled} value={text ?? value ?? ''} onChange={event => type(event.target.value)} onBlur={() => setText(null)}/>}
  </FormField>
}

/** Where a point lies on the drawing, for someone who can't drag it. */
export function PointFields({ id, label, value, disabled, onChange }) {
  return <fieldset disabled={disabled} className="m-0 min-w-0 border-0 p-0"><legend className="mb-1.5 p-0 text-[15px] font-semibold">{label}</legend><Pair>
    {['x', 'y'].map(axis => <label key={axis} className="flex items-center gap-2 text-[15px]">{axis.toUpperCase()}<Input type="number" step="any" id={`${id}-${axis}`} aria-label={`${label}, ${axis.toUpperCase()}`} value={Math.round(value[axis] * 1e4) / 1e4} onChange={event => {
      const next = Number(event.target.value)
      if (event.target.value !== '' && Number.isFinite(next)) onChange({ ...value, [axis]: next })
    }}/></label>)}
  </Pair></fieldset>
}
