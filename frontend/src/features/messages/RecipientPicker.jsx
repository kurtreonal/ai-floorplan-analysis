import { useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { Field, FieldError, FieldLabel } from '../../components/ui/field.jsx'
import { Input } from '../../components/ui/input.jsx'

const ROLES = { ADMIN: 'VED admin', DESIGNER: 'Designer', CLIENT: 'Client' }

/** Finds one person by name or email while typing. */
export function RecipientPicker({ id, value, onChange, error: missing, disabled }) {
  const input = useRef(null)
  const [query, setQuery] = useState(''), [open, setOpen] = useState(false)
  const [people, setPeople] = useState([]), [active, setActive] = useState(-1)
  const [loading, setLoading] = useState(false), [error, setError] = useState('')
  useEffect(() => {
    if (value || !open) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true); setError('')
      try {
        const data = await workflowRequest('/contact/recipients?q=' + encodeURIComponent(query), { signal: controller.signal })
        if (!controller.signal.aborted) { setPeople(data); setActive(-1) }
      } catch (failure) { if (!controller.signal.aborted) setError(failure.message) }
      finally { if (!controller.signal.aborted) setLoading(false) }
    }, 200)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, value, open])
  function choose(person) { onChange(person); setOpen(false); setQuery(''); setPeople([]) }
  function keys(event) {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false) }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); setOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      if (people.length) setActive(index => index < 0 ? (step > 0 ? 0 : people.length - 1) : (index + step + people.length) % people.length)
    }
    if (event.key === 'Enter' && open) { event.preventDefault(); if (people[active]) choose(people[active]) }
  }
  if (value) return <Field>
    <span className="text-[15px] leading-snug font-semibold">To</span>
    <div className="flex items-center justify-between gap-3 rounded-md bg-muted py-1.5 pr-1.5 pl-3">
      <span className="min-w-0"><span className="block font-semibold wrap-anywhere">{value.name}</span><span className="block text-[15px] wrap-anywhere text-muted-foreground">{ROLES[value.role]}, {value.email}</span></span>
      <Button variant="ghost" disabled={disabled} className="underline underline-offset-3" onClick={() => { onChange(null); setOpen(true); requestAnimationFrame(() => input.current?.focus()) }}>Change<span className="sr-only"> the person</span></Button>
    </div>
  </Field>
  return <Field className="relative">
    <FieldLabel htmlFor={id}>To</FieldLabel>
    <Input ref={input} id={id} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={id + '-options'} aria-activedescendant={open && active >= 0 ? id + '-option-' + active : undefined} aria-invalid={Boolean(missing) || undefined} aria-describedby={missing ? id + '-error' : undefined}
      autoComplete="off" maxLength={120} placeholder="Name or email" value={query} disabled={disabled} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onChange={event => { setQuery(event.target.value); setPeople([]); setActive(-1); setOpen(true) }} onKeyDown={keys}/>
    {open && <div className="absolute top-full right-0 left-0 z-10 mt-1 max-h-60 overflow-y-auto rounded-lg border border-border bg-popover p-1.5 shadow-[0_12px_32px_rgb(21_21_21/.18)] animate-in fade-in-0 duration-150">
      <ul id={id + '-options'} role="listbox" aria-label="People" aria-busy={loading} className="m-0 list-none p-0">{people.map((person, index) => <li key={person.id} id={id + '-option-' + index} role="option" aria-selected={index === active} className="cursor-pointer rounded-md px-3 py-2 hover:bg-accent aria-selected:bg-accent" onPointerDown={event => event.preventDefault()} onClick={() => choose(person)}>
        <span className="block font-semibold wrap-anywhere">{person.name}</span><span className="block text-[15px] wrap-anywhere text-muted-foreground">{ROLES[person.role]}, {person.email}</span></li>)}</ul>
      {!people.length && <p role={error ? 'alert' : 'status'} className="m-0 px-3 py-2">{error || (loading ? 'Looking for people…' : 'Nobody matches. Try another name or email.')}</p>}
    </div>}
    <FieldError id={id + '-error'}>{missing}</FieldError>
  </Field>
}
