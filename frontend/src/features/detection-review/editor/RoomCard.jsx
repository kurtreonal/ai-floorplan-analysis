import { useId } from 'react'
import { Button } from '../../../components/ui/button.jsx'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { cn } from '../../../lib/utils.js'
import { FLOOR_CHOICES, floorFor, floorSwatch, withFloor } from '../../viewer-3d/floorLook.js'
import { roomMeasurementLabels, roomMeasurements } from '../roomMeasurements.js'
import { CardMore, CardTitle, Facts, Note, PointFields, SmallButton } from './CardParts.jsx'

/** How the floor of the room looks in 3D. Only a look: it is on no list and costs nothing. */
function FloorChoice({ editor }) {
  const { draft, selectedEntity: room, updateSelected, pushDraft } = editor, name = useId(), chosen = room.floor_finish || '', usual = floorFor(room.name)
  const others = draft.rooms.filter(item => item.disposition !== 'rejected' && item.id !== room.id), differ = others.some(item => (item.floor_finish || '') !== chosen)
  return <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
    <legend className="mb-1.5 p-0 text-[15px] font-semibold">Floor</legend>
    <div className="grid grid-cols-2 gap-1.5">{[['', 'Automatic'], ...FLOOR_CHOICES].map(([finish, label]) => <label key={finish} className={cn('flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border p-1.5 text-[15px] leading-tight has-checked:border-foreground has-checked:font-semibold has-checked:inset-ring-1 has-checked:inset-ring-foreground has-focus-visible:outline-3 has-focus-visible:outline-ring', !finish && 'col-span-2')}>
      <input type="radio" name={name} value={finish} checked={chosen === finish} onChange={() => updateSelected(withFloor(room, finish))} className="sr-only"/>
      <img src={floorSwatch(finish || usual) || undefined} alt="" className="h-7.5 w-10 shrink-0 rounded-sm"/>
      <span>{label}{!finish && <span className="block text-sm font-normal text-muted-foreground">{usual === 'wood' ? 'Wood' : 'Tiles'}, by the room’s name</span>}</span>
    </label>)}</div>
    {differ && <SmallButton className="self-start" onClick={() => pushDraft({ ...draft, rooms: draft.rooms.map(item => item.disposition === 'rejected' ? item : withFloor(item, chosen)) }, { autoConnect: false })}>Use for all rooms</SmallButton>}
    <Note>Only how it looks in 3D. It is not in the materials, the cost or the report.</Note>
  </fieldset>
}

export function RoomCard({ editor, onLookInside }) {
  const { canEdit, state, preferences, selectedEntity: room, updateSelected } = editor, id = useId()
  const measure = roomMeasurements(room.boundary, state.record.routing_context?.pixels_per_meter), labels = roomMeasurementLabels(measure, preferences.units === 'imperial' ? 'ft' : 'm')
  return <>
    <CardTitle note={!measure ? 'The outline of this room crosses itself' : measure.scaled ? `${labels.dimensions}, ${labels.area}` : 'Set the scale to see its size'}>{room.name || 'Room without a name'}</CardTitle>
    <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      <FormField id={`${id}-name`} label="Name">{field => <Input {...field} maxLength={255} value={room.name || ''} onChange={event => updateSelected({ ...room, name: event.target.value || null })}/>}</FormField>
      <FloorChoice editor={editor}/>
    </fieldset>
    <Button variant="secondary" className="self-start" onClick={() => onLookInside(room)}>Look inside</Button>
    <CardMore>
      {measure?.scaled && <Facts items={[[measure.rectangular ? 'Size' : 'At its widest', labels.dimensions], ['Area', labels.area], ['Around it', labels.perimeter]]}/>}
      {room.boundary.map((point, index) => <PointFields key={index} id={`${id}-corner-${index}`} label={`Corner ${index + 1}`} value={point} disabled={!canEdit} onChange={next => updateSelected({ ...room, boundary: room.boundary.map((item, other) => other === index ? next : item) })}/>)}
      {canEdit && <SmallButton variant="destructive" className="self-start" onClick={() => updateSelected({ ...room, disposition: 'rejected' })}>Remove this room</SmallButton>}
    </CardMore>
  </>
}
