import { useId, useMemo, useRef, useState } from 'react'
import { Check, Search, Square, X } from 'lucide-react'
import { useLegendArtwork } from './legendArtwork.js'
import { groupLegendChoices, legendSearchText } from '../../api/legendChoices.js'
import { isWiringLegend } from '../../api/symbolLegends.js'
import { Button } from '../../components/ui/button.jsx'
import { deviceFamily } from './devicePresentation.js'
import './deviceLibrary.css'

function category(item) {
  const family = deviceFamily(item.displayName)
  if (family === 'annotation') return 'Circuit markers'
  if (/\b(data|voice|telephone|network|fiber|cctv)\b/i.test(item.displayName)) return 'Data & communication'
  if (['troffer', 'linear-light', 'round-light'].includes(family)) return 'Lighting'
  if (family === 'switch') return 'Switches'
  if (family === 'outlet') return 'Outlets'
  if (family === 'panel') return 'Panels'
  if (['detector', 'alarm', 'pull-station'].includes(family)) return 'Safety devices'
  return 'Other devices'
}

function DeviceArtwork({ item }) {
  const { image, status } = useLegendArtwork(item.id)
  return <span className="device-library-artwork" aria-hidden="true">
    {image ? <img src={image.src} alt="" decoding="async"/> : <small>{status === 'loading' ? 'Loading image…' : 'Source image unavailable'}</small>}
  </span>
}

export function DeviceLibrary({ legends, symbols, value, active, onChange, onCancel, disabled = false, view = '2d' }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All devices')
  const searchId = useId(), filterId = useId()
  const search = useRef(null), grid = useRef(null)
  const choices = useMemo(() => groupLegendChoices(legends, { selectedId: Number(value) || null })
    .filter(item => item.is_active !== false && !isWiringLegend(item)), [legends, value])
  const categories = ['All devices', ...new Set(choices.map(category))]
  const selectedFilter = categories.includes(filter) ? filter : 'All devices'
  const words = legendSearchText(query).split(' ').filter(Boolean)
  const matches = choices.filter(item => {
    const text = legendSearchText([item.displayName, category(item), item.category, item.type, item.specification, item.class_id,
      ...item.aliases.flatMap(alias => [alias.name, alias.catalog_code, alias.code,
        ...(Array.isArray(alias.aliases) ? alias.aliases.filter(entry => typeof entry === 'string') : [])])].filter(Boolean).join(' '))
    return (selectedFilter === 'All devices' || category(item) === selectedFilter) && words.every(word => text.includes(word))
  })
  const chosen = choices.find(item => String(item.id) === String(value))
  const counts = new Map()
  for (const symbol of symbols || []) if (symbol.disposition !== 'rejected') counts.set(symbol.symbol_legend_id, (counts.get(symbol.symbol_legend_id) || 0) + 1)
  const chosenCount = chosen?.aliases.reduce((total, alias) => total + (counts.get(alias.id) || 0), 0) || 0
  function keyboard(event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel?.() }
    // The canvas uses Space for panning; preserve native keyboard clicks here.
    if ([' ', 'Enter'].includes(event.key) && event.target.closest('button')) event.stopPropagation()
  }
  return <section className="device-library" aria-label="Available device library" onKeyDown={keyboard}>
    <p className="device-library-intro">Choose a device, then click the plan.</p>
    <label className="sr-only" htmlFor={searchId}>Search available devices</label>
    <div className="device-library-search"><Search size={15} aria-hidden="true"/>
      <input id={searchId} ref={search} type="search" placeholder="Search devices…" value={query} autoComplete="off"
        onChange={event => setQuery(event.target.value)} onKeyDown={event => {
          if (event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); grid.current?.querySelector('button:not(:disabled)')?.focus() }
        }}/>
      {query && <button type="button" aria-label="Clear device search" onClick={() => { setQuery(''); search.current?.focus() }}><X size={14} aria-hidden="true"/></button>}
    </div>
    <label className="device-library-filter" htmlFor={filterId}>Category<select id={filterId} value={selectedFilter} onChange={event => setFilter(event.target.value)}>
      {categories.map(name => <option key={name}>{name}</option>)}
    </select></label>
    <p className="device-library-result-count" role="status">{matches.length} of {choices.length} available devices</p>
    <div ref={grid} className="device-library-grid" role="group" aria-label="Devices to place">
      {matches.map(item => {
        const selected = active && String(item.id) === String(value)
        const count = item.aliases.reduce((total, alias) => total + (counts.get(alias.id) || 0), 0)
        return <button key={item.id} type="button" className="device-library-card" aria-pressed={selected}
          disabled={disabled} aria-label={`Place ${item.displayName}`} title={[item.displayName, item.specification].filter(Boolean).join(' · ')}
          onClick={() => onChange(String(item.id))}>
          <DeviceArtwork key={item.id} item={item}/>
          {selected && <span className="device-library-selected"><Check size={12} aria-hidden="true"/></span>}
          <span className="device-library-card-name">{item.displayName}</span>
          <span className="device-library-card-category">{category(item)}</span>
          <span className="device-library-card-count">{count ? `${count} placed` : 'Click to place'}</span>
        </button>
      })}
    </div>
    {!matches.length && <div className="device-library-empty"><Search size={24} aria-hidden="true"/>
      <strong>{choices.length ? 'No matching devices' : 'No devices available'}</strong>
      <p>{choices.length ? 'Try another name or category.' : 'Check the plan’s layout types and approved legends.'}</p>
      {(query || selectedFilter !== 'All devices') && <Button type="button" variant="outline" onClick={() => { setQuery(''); setFilter('All devices'); search.current?.focus() }}>Clear filters</Button>}
    </div>}
    <div className="device-library-placement" data-active={Boolean(active && chosen)}>
      {active && chosen ? <><span className="device-library-placement-label"><span/>Placing device</span><strong>{chosen.displayName}</strong>
        <p role="status">{chosenCount} placed. Click to add copies. Escape stops placement.</p>
        {deviceFamily(chosen.displayName) === 'annotation' && <p>Circuit markers identify where a route continues to a panel or cabinet. They are not a priced device.</p>}
        <Button type="button" variant="outline" onClick={onCancel}><Square size={13} aria-hidden="true"/>Stop placing</Button></>
        : <p>{disabled ? 'Finish the current drawing or save before placing a device.' : view === '3d' ? 'Selecting a device opens Edit 2D. Placed devices also appear in 3D.' : 'Symbols follow this plan’s layout types. Click a card to start placing.'}</p>}
    </div>
  </section>
}
