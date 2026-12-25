// A label, its control, a hint and an error, wired together for screen readers.
import { useId } from 'react'
import { cn } from '../../lib/utils.js'
import { Field, FieldDescription, FieldError, FieldLabel } from './field.jsx'

const Optional = () => <span className="font-normal text-muted-foreground"> (optional)</span>

/** `children` gets the id and the aria attributes: {props => <Input {...props}/>} */
export function FormField({ id: given, label, optional = false, hint, error, className, children }) {
  const own = useId(), id = given || own
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  return <Field className={className}>
    <FieldLabel htmlFor={id}>{label}{optional && <Optional/>}</FieldLabel>
    {children({ id, 'aria-describedby': describedBy, 'aria-invalid': Boolean(error) || undefined })}
    {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
    <FieldError id={`${id}-error`}>{error}</FieldError>
  </Field>
}

/** One choice (`multiple` off) or several, each with its own label. */
export function ChoiceGroup({ legend, name, options, value, onChange, multiple = false, required = false, disabled = false, inline = false, hint, error, className }) {
  const id = useId()
  const chosen = multiple ? value || [] : [value]
  const pick = (key, checked) => onChange(multiple ? options.map(([option]) => option).filter(option => option === key ? checked : chosen.includes(option)) : key)
  return <fieldset disabled={disabled} aria-describedby={error ? `${id}-error` : undefined} className={cn('m-0 min-w-0 border-0 p-0', className)}>
    <legend className="p-0 text-[15px] leading-snug font-semibold text-foreground">{legend}</legend>
    {hint && <p className="mt-1 mb-0 text-[15px] leading-normal text-muted-foreground">{hint}</p>}
    <div className={cn('flex flex-wrap gap-x-6', !inline && 'flex-col')}>{options.map(([key, label], index) => <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 text-base font-normal text-foreground has-disabled:cursor-not-allowed has-disabled:opacity-60">
      <input type={multiple ? 'checkbox' : 'radio'} name={name || id} value={key} checked={chosen.includes(key)} required={required && (multiple ? index === 0 && !chosen.length : true)} onChange={event => pick(key, event.target.checked)} className="size-5.5 shrink-0 cursor-pointer accent-foreground focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring"/><span className="min-w-0">{label}</span>
    </label>)}</div>
    <FieldError id={`${id}-error`}>{error}</FieldError>
  </fieldset>
}
