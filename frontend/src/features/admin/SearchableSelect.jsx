import { useId, useRef, useState } from 'react'
import './adminForms.css'

export function SearchableSelect({ label, name, options, value, defaultValue = '', onChange, required = false, disabled = false, placeholder = 'Choose a product', searchPlaceholder = 'Search name, brand or code…', help }) {
  const [query, setQuery] = useState(''), [localValue, setLocalValue] = useState(String(defaultValue))
  const select = useRef(null), id = useId()
  const selected = value == null ? localValue : String(value)
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const visible = options.filter(option => words.every(word => `${option.label} ${option.description || ''} ${option.group || ''}`.toLocaleLowerCase().includes(word)))
  const chosen = options.find(option => String(option.id) === selected)
  const groups = [...new Set(visible.map(option => option.group || 'Available choices'))]
  return <div className="admin-product-field">
    <label htmlFor={id}>{label}{required && <span className="admin-field-required">Required</span>}</label>
    <input type="search" aria-label={`Search ${label.toLowerCase()}`} placeholder={searchPlaceholder} value={query} disabled={disabled} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); select.current?.focus() } }}/>
    <select ref={select} id={id} name={name} value={selected} required={required} disabled={disabled} aria-describedby={`${id}-help`} onChange={event => { setLocalValue(event.target.value); onChange?.(event.target.value) }}>
      <option value="">{placeholder}</option>
      {selected && !chosen && <optgroup label="Saved selection"><option value={selected}>Saved selection — currently unavailable</option></optgroup>}
      {chosen && !visible.includes(chosen) && <optgroup label="Current selection"><option value={chosen.id}>{chosen.label}{chosen.description ? ` · ${chosen.description}` : ''}</option></optgroup>}
      {groups.map(group => <optgroup key={group} label={group}>{visible.filter(option => (option.group || 'Available choices') === group).map(option => <option key={option.id} value={option.id}>{option.label}{option.description ? ` · ${option.description}` : ''}</option>)}</optgroup>)}
    </select>
    <small id={`${id}-help`}>{query ? `${visible.length} matching choices. Your current selection is kept until you choose another.` : help || 'Search above to narrow the choices, then select a product.'}</small>
    {query && !visible.length && <button className="admin-clear-search" type="button" disabled={disabled} onClick={() => setQuery('')}>No matches — clear search</button>}
  </div>
}
