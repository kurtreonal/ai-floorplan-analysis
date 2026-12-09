import { useEffect, useId, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { workflowRequest } from '../../api/clientWorkflow.js'

export function RecipientPicker({ value, onChange, disabled }) {
  const id = useId(), input = useRef(null)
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
      if (people.length) setActive(index => index < 0 ? (event.key === 'ArrowDown' ? 0 : people.length - 1) : (index + (event.key === 'ArrowDown' ? 1 : -1) + people.length) % people.length)
    }
    if (event.key === 'Enter' && open) { event.preventDefault(); if (active >= 0 && people[active]) choose(people[active]) }
  }
  return <div className="recipient-picker">
    <label htmlFor={id}>To</label>
    {value ? <div className="recipient-chip"><span><strong>{value.name}</strong><small>{value.email} · {value.role.toLowerCase()}</small></span><button type="button" disabled={disabled} aria-label="Change recipient" onClick={() => { onChange(null); setLoading(true); setOpen(true); requestAnimationFrame(() => input.current?.focus()) }}><X size={16}/></button></div>
      : <div className="recipient-search"><Search size={16} aria-hidden="true"/><input ref={input} id={id} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={id + '-options'} aria-activedescendant={open && active >= 0 ? id + '-option-' + active : undefined} autoComplete="off" maxLength={120} placeholder="Search users by name or email" value={query} disabled={disabled} onFocus={() => { setOpen(true); setLoading(true); setError('') }} onBlur={() => setOpen(false)} onChange={event => { setQuery(event.target.value); setPeople([]); setActive(-1); setOpen(true); setLoading(true); setError('') }} onKeyDown={keys}/></div>}
    {!value && open && <div className="recipient-results">
      <ul id={id + '-options'} role="listbox" aria-label="Available VED recipients" aria-busy={loading}>{people.map((person, index) => <li key={person.id} role="presentation"><button type="button" role="option" tabIndex={-1} id={id + '-option-' + index} aria-selected={index === active} onPointerDown={event => event.preventDefault()} onClick={() => choose(person)}><span><strong>{person.name}</strong><small>{person.email}</small></span><small>{person.role.toLowerCase()}</small></button></li>)}</ul>
      {loading && <p role="status">Finding recipients…</p>}{error && <p role="alert">{error}</p>}{!loading && !error && !people.length && <p>No matching users. Try a name or email address.</p>}
    </div>}
    <small>Choose one available Admin, Designer or Client.</small>
  </div>
}
