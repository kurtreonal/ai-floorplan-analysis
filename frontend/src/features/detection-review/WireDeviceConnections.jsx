import { useId } from 'react'
import { FormField } from '../../components/ui/form-field.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { cn } from '../../lib/utils.js'
import { orderNamed } from '../../utils/listOrder.js'
import { SmallButton } from './editor/CardParts.jsx'
import { findWireDeviceSnap } from './deviceConnections.js'
import { goesThrough } from './homerunRoutes.js'

/** What a wire starts and ends at. The same rules hold as for dragging an end onto a device. */
export function WireDeviceConnections({ wire, draft, presentations, titles, onConnect, onDetach, disabled, focusEndpoint = null }) {
  const id = useId()
  return [0, wire.points.length - 1].map((index, end) => {
    const attachment = (wire.device_attachments || []).find(contact => contact.point_index === index), joined = (wire.junction_attachments || []).some(contact => contact.point_index === index)
    const choices = orderNamed(draft.symbols.flatMap(symbol => {
      const snap = findWireDeviceSnap(symbol.center, wire.id, index, draft, presentations, 0, null, symbol.id)
      return snap?.symbolId === symbol.id ? [{ symbol, snap }] : []
    }), ({ symbol }) => titles[symbol.id] || symbol.id)
    const attention = focusEndpoint === index, intended = choices.find(({ symbol }) => symbol.id === (end ? wire.target_kind === 'device' ? wire.target_id : null : wire.source_device_id))
    return <div key={end} className="flex flex-col items-start gap-2">
      <FormField id={`${id}-${end}`} label={end ? 'Ends at' : 'Starts at'} className="w-full">{field => <NativeSelect {...field} data-wire-connection={index} autoFocus={attention} disabled={disabled} className={cn(attention && 'border-2 border-[#c94e28]')} value={attachment?.symbol_id || (joined ? '__wire__' : '')} onChange={event => { const choice = choices.find(({ symbol }) => symbol.id === event.target.value); if (choice) onConnect(index, choice.snap) }}>
        <option value="" disabled>{end && goesThrough(wire, draft.symbols) ? 'Another floor' : 'Nothing yet'}</option>
        {joined && !attachment && <option value="__wire__" disabled>Another wire</option>}
        {attachment && !choices.some(({ symbol }) => symbol.id === attachment.symbol_id) && <option value={attachment.symbol_id} disabled>{titles[attachment.symbol_id] || 'A device that is gone'}</option>}
        {choices.map(({ symbol }) => <option key={symbol.id} value={symbol.id}>{titles[symbol.id]}</option>)}
      </NativeSelect>}</FormField>
      {attention && !attachment && !joined && intended && <SmallButton variant="secondary" disabled={disabled} onClick={() => onConnect(index, intended.snap)}>Connect it to {titles[intended.symbol.id]}</SmallButton>}
      {attachment && <SmallButton disabled={disabled} onClick={() => onDetach(index)}>Take it off this device</SmallButton>}
    </div>
  })
}
