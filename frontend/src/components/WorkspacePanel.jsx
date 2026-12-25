import { useState } from 'react'
import { Button } from './ui/button.jsx'
import { Icon } from './ui/icon.jsx'

export function WorkspacePanel({ title, className = '', labelledBy, children, open: controlledOpen, onOpenChange, defaultOpen = false }) {
  const [localOpen, setLocalOpen] = useState(defaultOpen)
  const open = controlledOpen ?? localOpen
  return <aside className={`studio-collapsible-panel ${className}`} data-collapsed={!open}>
    <Button className="studio-panel-toggle" variant="outline" size="icon" title={`${open ? 'Close' : 'Open'} ${title}`} aria-expanded={open} aria-label={`${open ? 'Close' : 'Reopen'} ${title}`} onClick={() => { setLocalOpen(!open); onOpenChange?.(!open) }}>
      <Icon name={open ? 'close' : 'menu'}/>
    </Button>
    <div hidden={!open} role={labelledBy ? 'region' : undefined} aria-labelledby={labelledBy}>{children}</div>
  </aside>
}
