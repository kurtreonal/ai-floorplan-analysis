// One field to search a long list and choose from it. The keyboard stays in the field: arrows move
// through the list, Enter chooses, Escape closes it (the ARIA "combobox with a list" pattern).
import { useEffect, useId, useRef, useState } from 'react'
import { matches } from '../../lib/matches.js'
import { cn } from '../../lib/utils.js'
import { Icon } from './icon.jsx'
import { Input } from './input.jsx'

/** `options`: [{ id, label, description, group }], each group together. `value` is the id of the choice, or ''. `match` replaces the usual search. */
export function Combobox({ id, options, value, onChange, placeholder = 'Type to search', match = matches, className, ...props }) {
  const listId = useId(), list = useRef(null), field = useRef(null)
  const [open, setOpen] = useState(false), [typed, setTyped] = useState(null), [at, setAt] = useState(0)
  const chosen = options.find(option => String(option.id) === String(value))
  const found = typed ? options.filter(option => match(option, typed)) : options
  const active = open ? found[Math.min(at, found.length - 1)] : null
  const optionId = option => `${listId}-${option.id}`

  useEffect(() => { if (open) list.current?.scrollIntoView?.({ block: 'nearest' }) }, [open])
  useEffect(() => { if (active) document.getElementById(`${listId}-${active.id}`)?.scrollIntoView?.({ block: 'nearest' }) }, [active, listId])

  function show() { if (props.disabled) return; setAt(Math.max(0, options.indexOf(chosen))); setOpen(true) }
  function close() { setOpen(false); setTyped(null) }
  function pick(option) { onChange(option.id); close() }
  function onKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) return show()
      setAt(current => (Math.min(current, found.length - 1) + (event.key === 'ArrowDown' ? 1 : -1) + found.length) % (found.length || 1))
    } else if (event.key === 'Enter' && open) { event.preventDefault(); if (active) pick(active) }
    else if (event.key === 'Escape' && open) close()
  }

  return <div className={cn('relative min-w-0', className)}>
    <Input ref={field} id={id} type="text" role="combobox" autoComplete="off" spellCheck="false" aria-expanded={open} aria-controls={open ? listId : undefined} aria-autocomplete="list" aria-activedescendant={active ? optionId(active) : undefined}
      placeholder={placeholder} value={typed ?? chosen?.label ?? ''} className="truncate pr-11"
      onFocus={event => event.target.select()} onClick={() => { if (!open) show() }} onChange={event => { setTyped(event.target.value); setAt(0); setOpen(true) }} onKeyDown={onKeyDown} onBlur={close} {...props}/>
    <Icon name="down" className={cn('pointer-events-none absolute top-3 right-3 text-muted-foreground transition-transform duration-150', open && 'rotate-180')}/>
    {open && <ul ref={list} id={listId} role="listbox" aria-label="Choices" className="absolute inset-x-0 top-full z-10 m-0 mt-1.5 max-h-80 animate-in list-none overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover p-1.5 shadow-[0_14px_34px_rgb(21_21_21/.22)] duration-150 fade-in-0 slide-in-from-top-1"
      // Choosing with the mouse must not take the keyboard out of the field.
      onMouseDown={event => event.preventDefault()}>
      {!found.length && <li role="presentation" className="px-3 py-3 text-muted-foreground">Nothing matches “{typed}”. Try a shorter word.</li>}
      {found.map((option, index) => {
        const title = option.group !== found[index - 1]?.group ? option.group : null
        return [title && <li key={`g-${title}-${index}`} role="presentation" className="px-3 pt-3 pb-1 text-sm font-semibold text-muted-foreground">{title}</li>,
          <li key={option.id} id={optionId(option)} role="option" aria-selected={option === chosen} onMouseMove={() => setAt(index)} onClick={() => pick(option)} className={cn('flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 py-2', option === active && 'bg-accent')}>
            <span className="min-w-0 flex-1 wrap-anywhere">{option.label}{option.description && <span className="block text-[15px] text-muted-foreground">{option.description}</span>}</span>{option === chosen && <Icon name="check"/>}
          </li>]
      })}
    </ul>}
  </div>
}
