import { useId, useState } from 'react'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { resizeWall, wallLength } from '../wallDrawing.js'
import { formatWallMeasure, wallMeasurements } from '../wallMeasurements.js'
import { CardMore, CardTitle, Note, NumberField, Pair, PointFields, SmallButton } from './CardParts.jsx'

const UNITS = { m: ['Meters', 1], cm: ['Centimeters', .01], mm: ['Millimeters', .001], ft: ['Feet', .3048] }

/** Gives a wall an exact length. Its start stays where it is; walls joined to its end follow. */
export function WallLengthForm({ wall, pixelsPerMeter, onUpdate, onError }) {
  const id = useId(), [length, setLength] = useState(''), [unit, setUnit] = useState('m'), scaled = pixelsPerMeter > 0
  return <form className="flex flex-col gap-3" onSubmit={event => {
    event.preventDefault()
    try { onUpdate(resizeWall(wall, Number(length) * (scaled ? pixelsPerMeter * UNITS[unit][1] : 1))); setLength('') } catch (problem) { onError?.(problem.message) }
  }}>
    <Pair>
      <FormField id={`${id}-length`} label="Exact length">{field => <Input {...field} type="number" inputMode="decimal" min="0.001" step="any" required value={length} onChange={event => setLength(event.target.value)}/>}</FormField>
      <FormField id={`${id}-unit`} label="In">{field => <NativeSelect {...field} disabled={!scaled} value={scaled ? unit : 'px'} onChange={event => setUnit(event.target.value)}>{scaled ? Object.entries(UNITS).map(([key, [name]]) => <option key={key} value={key}>{name}</option>) : <option value="px">Pixels of the drawing</option>}</NativeSelect>}</FormField>
    </Pair>
    <SmallButton type="submit" className="self-start">Set the length</SmallButton>
    {!scaled && <Note>The plan has no scale yet, so lengths count pixels of the drawing.</Note>}
  </form>
}

export function WallCard({ editor }) {
  const { canEdit, draft, state, preferences, selectedEntity: wall, handleUpdateWall, handleDeleteWall, setSaveState } = editor, id = useId()
  const context = state.record.routing_context, scale = context?.pixels_per_meter, scaled = scale > 0, ceiling = context?.ceiling_height_meters
  const mounted = draft.symbols.filter(symbol => symbol.disposition !== 'rejected' && symbol.mounting_wall_id === wall.id).length
  // The drawing shows the free length between the walls beside it. That is less than the wall itself.
  const measure = length => formatWallMeasure(length, scale, preferences.units === 'imperial' ? 'ft' : 'm')
  const inside = measure(wallMeasurements(draft.walls, item => scaled && item.thickness_meters ? item.thickness_meters * scale : item.estimated_thickness_pixels ?? 12).get(wall.id)?.length ?? wallLength(wall))
  return <>
    <CardTitle note={`${measure(wallLength(wall))} long${inside === measure(wallLength(wall)) ? '' : `, ${inside} on the inside of the room`}`}>Wall</CardTitle>
    <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      <Pair>
        <NumberField id={`${id}-height`} label="Height, m" min={0.001} max={1000} value={wall.height_meters} placeholder={ceiling > 0 ? String(ceiling) : undefined} onChange={value => handleUpdateWall({ ...wall, height_meters: value })}/>
        <NumberField id={`${id}-thickness`} label={scaled ? 'Thickness, m' : 'Thickness, pixels'} min={0.001} max={1000} empty={false} value={scaled ? Math.round((wall.thickness_meters ?? (wall.estimated_thickness_pixels ?? 12) / scale) * 1e4) / 1e4 : wall.estimated_thickness_pixels ?? 12} onChange={value => handleUpdateWall({ ...wall, ...(scaled ? { thickness_meters: value, estimated_thickness_pixels: value * scale } : { estimated_thickness_pixels: value }) })}/>
      </Pair>
      {ceiling > 0 && wall.height_meters == null && <Note>This wall goes up to the ceiling, {ceiling} m. Enter a height only if it is lower.</Note>}
      {canEdit && <div className="flex flex-wrap gap-2"><SmallButton variant="destructive" onClick={() => handleDeleteWall(wall.id)}>Remove</SmallButton>{mounted > 0 && <SmallButton onClick={() => handleDeleteWall(wall.id, true)}>Remove it, keep its devices</SmallButton>}</div>}
      <CardMore>
        <WallLengthForm key={wall.id} wall={wall} pixelsPerMeter={scale} onUpdate={handleUpdateWall} onError={message => setSaveState({ status: 'error', message })}/>
        <PointFields id={`${id}-start`} label="Start" value={wall.start} onChange={start => handleUpdateWall({ ...wall, start })}/>
        <PointFields id={`${id}-end`} label="End" value={wall.end} onChange={end => handleUpdateWall({ ...wall, end })}/>
      </CardMore>
    </fieldset>
  </>
}
