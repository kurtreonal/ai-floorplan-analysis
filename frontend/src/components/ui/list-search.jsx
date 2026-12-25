// The top and the end of a long list: its search with other filters beside it, and "Show more".
import { Button } from './button.jsx'
import { FormField } from './form-field.jsx'
import { Input } from './input.jsx'

/** `count` says how many lines there are. `end` stands at the far side, for example a download. */
export function ListSearch({ id, label = 'Search', placeholder, value, onChange, count, end, children }) {
  return <div className="mb-2 flex flex-wrap items-end gap-x-4.5 gap-y-3">
    <FormField id={id} label={label} className="w-full max-w-95 phone:max-w-none">{props => <Input type="search" autoComplete="off" placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} {...props}/>}</FormField>
    {children}
    <p role="status" className="m-0 flex-1 pb-2.5 whitespace-nowrap text-muted-foreground phone:pb-0">{count}</p>
    {end}
  </div>
}

/** Shows the next lines. `left` is how many are still hidden. */
export function ShowMore({ left, step, onMore }) {
  return left > 0 && <Button variant="ghost" className="mt-2 px-1.5 underline underline-offset-3" onClick={onMore}>Show {Math.min(left, step)} more</Button>
}
