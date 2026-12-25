import { useId } from 'react'
import { Button } from '../../../components/ui/button.jsx'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { roomMeasurementLabels, roomMeasurements } from '../roomMeasurements.js'
import { CardMore, CardTitle, Facts, PointFields, SmallButton } from './CardParts.jsx'

export function RoomCard({ editor, onLookInside }) {
  const { canEdit, state, preferences, selectedEntity: room, updateSelected } = editor, id = useId()
  const measure = roomMeasurements(room.boundary, state.record.routing_context?.pixels_per_meter), labels = roomMeasurementLabels(measure, preferences.units === 'imperial' ? 'ft' : 'm')
  return <>
    <CardTitle note={!measure ? 'The outline of this room crosses itself' : measure.scaled ? `${labels.dimensions}, ${labels.area}` : 'Set the scale to see its size'}>{room.name || 'Room without a name'}</CardTitle>
    <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      <FormField id={`${id}-name`} label="Name">{field => <Input {...field} maxLength={255} value={room.name || ''} onChange={event => updateSelected({ ...room, name: event.target.value || null })}/>}</FormField>
    </fieldset>
    <Button variant="secondary" className="self-start" onClick={() => onLookInside(room)}>Look inside</Button>
    <CardMore>
      {measure?.scaled && <Facts items={[[measure.rectangular ? 'Size' : 'At its widest', labels.dimensions], ['Area', labels.area], ['Around it', labels.perimeter]]}/>}
      {room.boundary.map((point, index) => <PointFields key={index} id={`${id}-corner-${index}`} label={`Corner ${index + 1}`} value={point} disabled={!canEdit} onChange={next => updateSelected({ ...room, boundary: room.boundary.map((item, other) => other === index ? next : item) })}/>)}
      {canEdit && <SmallButton variant="destructive" className="self-start" onClick={() => updateSelected({ ...room, disposition: 'rejected' })}>Remove this room</SmallButton>}
    </CardMore>
  </>
}
