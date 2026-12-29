import { useId, useMemo } from 'react'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { cn } from '../../../lib/utils.js'
import { acceptRoutes, isGuess, isHomerun, isPlaceAssumed, withSuggestedEnds } from '../homerunRoutes.js'
import { wiringCheck } from '../wiringCheck.js'
import { WireDeviceConnections } from '../WireDeviceConnections.jsx'
import { withWiringMethod } from '../wireDrawing.js'
import { WireHeightEditor } from '../WireHeightEditor.jsx'
import { WireJunctionEditor } from '../WireJunctionEditor.jsx'
import { wirePlanMeasure } from '../wireLength.js'
import { CardMore, CardTitle, Facts, Note, NumberField, PointFields, Question, SmallButton } from './CardParts.jsx'
import { OtherFloorWay } from './OtherFloor.jsx'
import { PlaceOptions } from './EditorToolBar.jsx'
import { deviceTitles } from './planTodo.js'

const ORIGIN = wire => wire.origin === 'generated' ? 'Suggested by the software' : wire.path_origin === 'manual' ? 'Drawn by hand' : 'Read from the drawing'

/** The one thing about a wire that waits for an answer, or null. */
function wireQuestion({ row, placed, estimated, panel, assumed }) {
  if (!placed && !assumed) return { title: 'Where does this wire run?', text: 'Choose the ceiling or the floor below. Its length and price depend on it.' }
  if (row.broken) return { title: 'This wire leads to a device that is gone', text: 'Choose another device for its end, or remove the wire.', repair: true }
  if (row.open.length) return { title: row.open.length > 1 ? 'Both ends of this wire are loose' : `The ${row.open[0] === 0 ? 'start' : 'end'} of this wire is loose`, text: 'Drag the loose end onto a device or another wire, or choose the device below.', repair: true }
  if (panel) return { title: `Does this wire go to ${panel}?`, text: 'Our guess: its way is the shortest. Accept it, or choose another panel on the card of the homerun.', accept: true, guess: true }
  if (row.proposal || row.wire.assignment_state === 'unresolved') return { title: 'Is this route right?', text: assumed ? 'The software suggested it. The drawing does not say where it runs, so it counts in the ceiling, as an estimate. You can choose the place below.' : estimated ? 'The software suggested it, and the material list already counts it.' : 'The software suggested it. Accept it, or move its corners first.', accept: true }
  return null
}

export function WireCard({ editor }) {
  const { canEdit, draft, state, studioBOM, saveState, presentations, selected, selectedEntity: wire, measurementFocus, measurementTargets, measurements, focusWireHeight, focusWiring, repairEndpoint, repairPlacement, updateSelected, editWireNetwork, moveWirePoint, openProduct, useConnectionDefaults } = editor
  const id = useId(), titles = useMemo(() => deviceTitles({ draft, presentations }), [draft, presentations])
  const context = state.record.routing_context, measure = wirePlanMeasure(wire, context?.pixels_per_meter), scaled = context?.pixels_per_meter > 0
  const placed = Boolean(wire.installation_method && wire.installation_method !== 'unknown'), estimated = Boolean(studioBOM?.planning?.material_selection?.assumeConnections)
  const homerun = isHomerun(draft.symbols.find(symbol => symbol.id === wire.source_device_id), presentations), assumed = isPlaceAssumed(wire) && (homerun || wire.place_assumed)
  const question = canEdit && wireQuestion({ row: wiringCheck([wire], [], draft.symbols, presentations)[0] || { open: [], wire }, placed, estimated, assumed, panel: isGuess(wire) && titles[wire.target_id] }), busy = saveState.status === 'saving'
  const unclear = (state.record.candidate.payload.observed_routes?.connections || []).filter(contact => contact.from_ref === `segment:${wire.id}` && contact.ambiguity === 'ambiguous')
  const targets = measurementFocus.targets || measurementTargets
  return <>
    <CardTitle note={ORIGIN(wire)}>{measure && scaled ? `Wire, ${measure.length.toFixed(1)} m long` : 'Wire'}</CardTitle>
    {question && <Question title={question.title} actions={(question.accept || question.repair && !estimated) && <>
      {question.accept && <SmallButton variant="secondary" onClick={() => question.guess || homerun ? editWireNetwork(current => acceptRoutes(current, [wire.id], presentations)) : updateSelected({ ...withSuggestedEnds(wire, draft.symbols, presentations), disposition: 'accepted', assignment_state: null })}>Accept this wire</SmallButton>}
      {!estimated && !question.guess && studioBOM?.planning && <SmallButton data-connection-defaults disabled={saveState.status === 'assuming'} onClick={useConnectionDefaults}>Count it as an estimate</SmallButton>}
    </>}>{question.text}</Question>}
    {homerun && wire.target_kind === 'other_floor' && <OtherFloorWay editor={editor} mark={draft.symbols.find(symbol => symbol.id === wire.source_device_id)}/>}
    {unclear.length > 0 && <Note role="note">The drawing does not show clearly which device this wire touches. Choose it below instead of guessing.</Note>}
    <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      <WireDeviceConnections wire={wire} draft={draft} presentations={presentations} titles={titles} disabled={busy} focusEndpoint={focusWiring && !repairPlacement ? repairEndpoint : null}
        onConnect={(index, snap) => moveWirePoint(wire.id, index, snap.point, snap)}
        onDetach={index => updateSelected({ ...wire, auto_connect_disabled_endpoints: [...new Set([...(wire.auto_connect_disabled_endpoints || []), index])], device_attachments: (wire.device_attachments || []).filter(contact => contact.point_index !== index) })}/>
      <FormField id={`${id}-place`} label="Runs along">{field => <NativeSelect {...field} data-wire-placement autoFocus={repairPlacement} className={cn(repairPlacement && 'border-2 border-[#c94e28]')} value={assumed ? 'unknown' : wire.installation_method || 'unknown'} onChange={event => updateSelected(withWiringMethod(wire, event.target.value))}><PlaceOptions unknown={assumed ? 'In the ceiling, estimated' : undefined}/></NativeSelect>}</FormField>
      {canEdit && <div className="flex flex-wrap gap-2"><SmallButton onClick={() => openProduct(selected)}>Brand and product</SmallButton><SmallButton variant="destructive" onClick={() => updateSelected({ ...wire, disposition: 'rejected' })}>Remove</SmallButton></div>}
      <div>
        <CardMore title="Separate wires and circuit">
          <NumberField id={`${id}-count`} label="Separate wires on this route" hint="Three wires on a 10 m route need 30 m of wire. Count a cable with several cores once." min={1} max={1000} step="1" whole value={wire.conductor_count} onChange={value => updateSelected({ ...wire, conductor_count: value })}/>
          <FormField id={`${id}-circuit`} label="Circuit">{field => <Input {...field} maxLength={80} value={wire.circuit_id ?? ''} onChange={event => updateSelected({ ...wire, circuit_id: event.target.value || null })}/>}</FormField>
        </CardMore>
        <CardMore title="Height" open={focusWireHeight}>
          <WireHeightEditor key={`${wire.id}:${targets.join(',')}`} draft={draft} wire={wire} groupIds={targets} defaultHeight={measurements.values?.floor_to_ceiling_height_meters ?? context?.ceiling_height_meters} focus={focusWireHeight} onApply={next => editWireNetwork(() => next)}/>
          <NumberField id={`${id}-level`} label="Height in the building, m" hint="Only for a wire that goes to another floor. It counts from the project’s own zero level." min={-1000} max={10000} step="0.1" value={wire.elevation_meters} onChange={value => updateSelected({ ...wire, elevation_meters: value })}/>
        </CardMore>
        <CardMore title="Corners">
          <WireJunctionEditor key={wire.id} wire={wire} disabled={busy} onEdit={editWireNetwork}/>
          {wire.points.map((point, index) => <PointFields key={index} id={`${id}-point-${index}`} label={index === 0 ? 'Start' : index === wire.points.length - 1 ? 'End' : `Corner ${index}`} value={point} onChange={next => moveWirePoint(wire.id, index, next)}/>)}
        </CardMore>
      </div>
    </fieldset>
    {!scaled && <Facts items={[['Length', 'Set the scale of the plan first']]}/>}
  </>
}
