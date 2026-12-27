import { useId } from 'react'
import { FormField } from '../../../components/ui/form-field.jsx'
import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { openingCenter, openingHeights, openingStart, openingWall, openingWidth, placeOpening, turnDoor, USUAL_SIZES } from '../../../geometry/openings.js'
import { formatWallMeasure } from '../wallMeasurements.js'
import { isSuggestion } from '../openingSuggestions.js'
import { CardTitle, Note, NumberField, Pair, Question, SmallButton } from './CardParts.jsx'

const round = value => Math.round(value * 1000) / 1000

/** A door or window: what it is, how wide and high, where on its wall, and which way it opens. */
export function OpeningCard({ editor }) { return isSuggestion(editor.selectedEntity) ? <SuggestedOpening editor={editor}/> : <PlacedOpening editor={editor}/> }

/** One the scan found: a person says what it is before it counts. */
function SuggestedOpening({ editor }) {
  const { canEdit, state, preferences, selectedEntity: opening, acceptSuggestions, removeOpening } = editor, name = opening.kind === 'door' ? 'Door' : 'Window'
  const answer = (kind, label) => <SmallButton key={kind} variant={opening.unsure || kind === opening.kind ? 'default' : 'outline'} onClick={() => acceptSuggestions([opening.id], kind)}>{label}</SmallButton>
  const door = answer('door', 'Door'), window = answer('window', 'Window')
  return <>
    <CardTitle note={`${formatWallMeasure(openingWidth(opening), state.record.routing_context?.pixels_per_meter, preferences.units === 'imperial' ? 'ft' : 'm')} wide`}>{opening.unsure ? 'Door or window' : name}</CardTitle>
    <Question title={opening.unsure ? 'Door or window?' : `Is this a ${name.toLowerCase()}?`} actions={canEdit && <>{opening.kind === 'door' ? [door, window] : [window, door]}<SmallButton variant="ghost" onClick={() => removeOpening(opening.id)}>Neither</SmallButton></>}>The scan found it on the drawing. It counts after you confirm it.</Question>
  </>
}

function PlacedOpening({ editor }) {
  const { canEdit, draft, state, preferences, selectedEntity: opening, updateOpening, removeOpening, setSaveState } = editor, id = useId()
  const context = state.record.routing_context, scale = context?.pixels_per_meter, scaled = scale > 0, sizes = context?.opening_defaults || USUAL_SIZES
  const door = opening.kind === 'door', name = door ? 'Door' : 'Window', wall = openingWall(opening, draft.walls), width = openingWidth(opening), { sill, top } = openingHeights(opening, sizes)
  const shown = pixels => scaled ? round(pixels / scale) : Math.round(pixels), unit = scaled ? 'm' : 'pixels'
  const others = draft.openings || [], wide = wall ? Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y) : 0
  const assumed = opening.top_height_meters == null || !door && opening.sill_height_meters == null
  function place(center, size) {
    const next = placeOpening(center, size, { walls: draft.walls, openings: others, exceptId: opening.id, wallId: wall.id })
    if (next?.points) updateOpening({ ...opening, points: next.points })
    else setSaveState({ status: 'error', message: next?.problem || 'It does not fit there.' })
  }
  function start(value) {
    const at = (value * (scaled ? scale : 1) + width / 2) / wide
    place({ x: wall.start.x + (wall.end.x - wall.start.x) * at, y: wall.start.y + (wall.end.y - wall.start.y) * at }, width)
  }
  // What was measured on a door says nothing about a window.
  function kind(next) { updateOpening({ ...opening, kind: next, swing: undefined, sill_height_meters: undefined, top_height_meters: undefined }) }
  const height = (key, value) => updateOpening({ ...opening, [key]: value ?? undefined })
  return <>
    <CardTitle note={`${formatWallMeasure(width, scale, preferences.units === 'imperial' ? 'ft' : 'm')} wide`}>{name}</CardTitle>
    <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      <FormField id={`${id}-kind`} label="What it is">{field => <NativeSelect {...field} value={opening.kind} onChange={event => kind(event.target.value)}><option value="door">Door</option><option value="window">Window</option></NativeSelect>}</FormField>
      {wall ? <Pair>
        <NumberField id={`${id}-width`} label={`Width, ${unit}`} min={scaled ? .1 : 1} max={shown(wide)} empty={false} value={shown(width)} onChange={value => place(openingCenter(opening), value * (scaled ? scale : 1))}/>
        <NumberField id={`${id}-start`} label={`From the wall’s start, ${unit}`} min={0} max={shown(wide - width)} empty={false} value={shown(openingStart(opening, wall))} onChange={start}/>
      </Pair> : <Note>It is not on a wall any more. Drag it to a wall, or remove it.</Note>}
      <Pair>
        {!door && <NumberField id={`${id}-sill`} label="Bottom, m" min={0} max={round(top - .05)} value={opening.sill_height_meters} placeholder={String(sill)} onChange={value => height('sill_height_meters', value)}/>}
        <NumberField id={`${id}-top`} label={door ? 'Height, m' : 'Top, m'} min={round(sill + .05)} max={100} value={opening.top_height_meters} placeholder={String(top)} onChange={value => height('top_height_meters', value)}/>
      </Pair>
      {assumed && <Note>{door ? `The height, ${top} m, is an estimate from the usual sizes.` : `The usual heights are used where you entered none: from ${sill} m to ${top} m above the floor. They are estimates.`}</Note>}
      {canEdit && <div className="flex flex-wrap gap-2">
        {door && <><SmallButton onClick={() => updateOpening(turnDoor(opening, 'side'))}>Open to the other side</SmallButton><SmallButton onClick={() => updateOpening(turnDoor(opening, 'hinges'))}>Hinges at the other end</SmallButton></>}
        <SmallButton variant="destructive" onClick={() => removeOpening(opening.id)}>Remove</SmallButton>
      </div>}
    </fieldset>
  </>
}
