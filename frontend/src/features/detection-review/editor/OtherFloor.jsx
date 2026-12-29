// A homerun whose panel is on another floor: which panel, where the wires go through, and how far the floors are apart.
import { useEffect, useId, useState } from 'react'
import { fetchOtherFloors, saveFloorHeight } from '../../../api/planInterpretation.js'
import { fetchReviewImage } from '../../../api/reviewImages.js'
import { Button } from '../../../components/ui/button.jsx'
import { Checkbox } from '../../../components/ui/checkbox.jsx'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '../../../components/ui/dialog.jsx'
import { FormDialog } from '../../../components/ui/form-dialog.jsx'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { Loading } from '../../../components/ui/loading.jsx'
import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { useSend } from '../../../lib/useSend.js'
import { getPlanEditorHref } from '../../../routes/projectRoutes.js'
import { chooseOtherFloor } from '../homerunRoutes.js'
import { Facts, Question, SmallButton } from './CardParts.jsx'
import { PlacePicker } from './PlacePicker.jsx'
import { live } from './planTodo.js'

const samePanel = (one, other) => one && other && one.floor_plan_id === other.floor_plan_id && one.floor_plan_page_id === other.floor_plan_page_id && one.panel_id === other.panel_id

/** The drawing of the other plan. `null` while it loads. */
function usePlanPicture(plan) {
  const [picture, setPicture] = useState(null), key = plan && `${plan.floor_plan_id}:${plan.processing_job_id}`
  useEffect(() => {
    if (!key) return undefined
    const controller = new AbortController(), [plan, job] = key.split(':').map(Number)
    let url = null
    fetchReviewImage(plan, job, { signal: controller.signal }).then(blob => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob); setPicture({ key, url })
    }, () => { if (!controller.signal.aborted) setPicture({ key, failed: true }) })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [key])
  return picture?.key === key ? picture : null
}

/** Which panel, and the same place on both plans. `others` are the homeruns that can get the same answer. */
export function OtherFloorDialog({ editor, mark, others = [], onClose }) {
  const { draft, state, pushDraft } = editor, id = useId(), [answer, setAnswer] = useState(null), [error, setError] = useState(''), [round, setRound] = useState(0)
  const floorPlanId = state.record.floor_plan_id, plane = state.record.candidate.payload.source_plane
  useEffect(() => {
    const controller = new AbortController()
    fetchOtherFloors(floorPlanId, { signal: controller.signal }).then(setAnswer, problem => { if (problem.name !== 'AbortError') setError(problem.message) })
    return () => controller.abort()
  }, [floorPlanId, round])
  // Homeruns often go through at one place, so the answer of another one is where this one starts.
  const known = mark.homerun_other_floor || draft.symbols.find(symbol => live(symbol) && symbol.homerun_other_floor)?.homerun_other_floor || null
  const choices = (answer?.plans || []).flatMap(plan => plan.panels.map(panel => ({ plan, panel, link: { floor_plan_id: plan.floor_plan_id, floor_plan_page_id: plan.floor_plan_page_id, panel_id: panel.id } })))
  const [picked, setPicked] = useState(null), first = choices.findIndex(({ link }) => samePanel(link, known))
  const index = picked ?? (first >= 0 ? first : choices.length === 1 ? 0 : null), choice = choices[index], picture = usePlanPicture(choice?.plan)
  const [here, setHere] = useState(known?.center || null), [there, setThere] = useState(null), [alike, setAlike] = useState(false)
  // A place on another plan says nothing about this one, but it stays right for another panel of the same plan.
  const samePlan = (one, plan) => one?.floor_plan_id === plan?.floor_plan_id && one?.floor_plan_page_id === plan?.floor_plan_page_id
  const place = choice && (samePlan(there, choice.plan) ? there.point : samePlan(known, choice.plan) ? known.other_center : null)
  const setPlace = point => setThere({ floor_plan_id: choice.plan.floor_plan_id, floor_plan_page_id: choice.plan.floor_plan_page_id, point })
  if (!choices.length) return <Dialog open onOpenChange={open => { if (!open) onClose() }}><DialogContent>
    <DialogTitle>A panel on another floor</DialogTitle>
    <DialogDescription role={error ? 'alert' : undefined}>{error || (answer ? 'No other floor of this project has a plan with a power panel yet. Open the plan of that floor, place its panel and save it. Then choose it here.' : 'The plans of the other floors are looked up.')}</DialogDescription>
    {!answer && !error && <Loading label="Looking for panels…" className="my-6"/>}
    <DialogFooter>{error && <Button onClick={() => { setError(''); setRound(round + 1) }}>Try again</Button>}<Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
  </DialogContent></Dialog>
  const marks = [mark, ...(alike ? others : [])]
  return <FormDialog className="max-w-250" title="A panel on another floor" submit="Use this way" blocked={!choice || !here || !place} onClose={onClose}
    description="Choose the panel. Then click where the wires go through the floor, on both plans. It is the same place in the building."
    onSubmit={() => { pushDraft(chooseOtherFloor(draft, marks.map(symbol => symbol.id), { ...choice.link, center: here, other_center: place })); onClose() }}>
    <FormField id={`${id}-panel`} label="Panel">{field => <NativeSelect {...field} value={index ?? ''} onChange={event => setPicked(Number(event.target.value))}>
      {index == null && <option value="" disabled>Not chosen</option>}
      {choices.map(({ plan, panel }, at) => <option key={at} value={at}>{panel.name} on {plan.floor_name}{choices.some(other => other.plan !== plan && other.plan.floor_name === plan.floor_name) ? `, ${plan.plan_name}` : ''}</option>)}
    </NativeSelect>}</FormField>
    <div className="grid grid-cols-2 gap-4 phone:grid-cols-1">
      <PlacePicker title={`${answer.floor_name}, this plan`} image={state.image?.src} width={plane.width_pixels} height={plane.height_pixels} marks={[{ ...mark.center, name: 'Homerun' }]} value={here} onChange={setHere}/>
      {choice && <PlacePicker key={`${choice.plan.floor_plan_id}:${choice.plan.floor_plan_page_id}`} title={choice.plan.floor_name} image={picture?.url} width={choice.plan.width} height={choice.plan.height} marks={[{ ...choice.panel.center, name: choice.panel.name }]} value={place} onChange={setPlace}>
        <SmallButton className="self-start" onClick={() => setPlace(choice.panel.center)}>They come through at the panel</SmallButton>
        {picture?.failed && <p role="alert" className="m-0 text-[15px]">The picture of this plan could not be loaded. Close this and try again.</p>}
      </PlacePicker>}
    </div>
    {others.length > 0 && <label className="flex cursor-pointer items-center gap-2.5"><Checkbox checked={alike} onChange={event => setAlike(event.target.checked)}/>Also for the {others.length === 1 ? 'other homerun' : `${others.length} other homeruns`} not accepted yet</label>}
  </FormDialog>
}

/** How far this floor is above or below the other one. The answer is saved for both floors. */
export function FloorHeightDialog({ editor, part, onClose }) {
  const id = useId(), { busy, error, setError, run } = useSend(), known = part.difference_meters
  const [height, setHeight] = useState(known == null ? '' : String(Math.round(Math.abs(known) * 1000) / 1000)), [side, setSide] = useState(known == null ? '' : known > 0 ? 'above' : 'below')
  async function save() {
    const meters = Number(height)
    if (!(meters >= .1 && meters <= 1000)) return setError('Enter the height in meters, from 0.1 to 1,000.')
    // The order of the floors in the project says nothing about which one is higher, and the length depends on it.
    if (!side) return setError(`Say if this floor is above or below ${part.floor_name}.`)
    if (await run(() => saveFloorHeight(editor.state.record.floor_plan_id, { otherFloorPlanId: part.floor_plan_id, differenceMeters: side === 'above' ? meters : -meters }))) {
      editor.setScaleRevision(revision => revision + 1); onClose()
    }
  }
  return <FormDialog title={`Height between this floor and ${part.floor_name}`} description="Measure from the finished floor of one to the finished floor of the other. VED saves it for both floors." submit="Save the height" busy={busy} error={error} onSubmit={save} onClose={onClose}>
    <FormField id={`${id}-height`} label="Height, m">{field => <Input {...field} type="number" inputMode="decimal" min="0.1" max="1000" step="any" autoComplete="off" value={height} onChange={event => setHeight(event.target.value)}/>}</FormField>
    <FormField id={`${id}-side`} label="This floor is">{field => <NativeSelect {...field} value={side} onChange={event => setSide(event.target.value)}><option value="" disabled>Not chosen</option><option value="above">Above {part.floor_name}</option><option value="below">Below {part.floor_name}</option></NativeSelect>}</FormField>
  </FormDialog>
}

/** What is still missing for a homerun to another floor, or how long its pieces are. */
export function OtherFloorWay({ editor, mark, onChoose }) {
  const { canEdit, state, studioBOM, openScale } = editor, [asking, setAsking] = useState(false)
  const part = studioBOM?.planning?.other_floors?.find(entry => entry.mark_id === mark?.id)
  if (!part) return null
  const floor = part.floor_name, open = state.project?.id && part.processing_job_id ? `${getPlanEditorHref(state.project.id, part.floor_id, part.floor_plan_id, part.processing_job_id)}?measure=` : null
  const change = canEdit && onChoose && <SmallButton variant="secondary" onClick={onChoose}>Choose again</SmallButton>, visit = (action, label) => open && <Button asChild variant="secondary" size="sm" className="text-[15px]"><a href={open + action}>{label}</a></Button>
  const [title, text, action] = {
    height: [`What is the height between this floor and ${floor}?`, 'The wire goes up or down between the floors. It has no length and no price before you say how far.', canEdit && <SmallButton variant="secondary" onClick={() => setAsking(true)}>Type the height</SmallButton>],
    panel: ['The panel on the other floor is gone', 'It was removed from its plan. Choose another one, or a panel on this plan.', change],
    way: [`No way to the panel on ${floor} was found`, 'Look where the wires come through on that plan. It must be on the same drawing as the panel.', change],
    end: ['This wire does not reach the place where it goes through', 'Drag its end to the mark of the other floor, or choose the place again.', change],
    scale: [`${floor} has no scale yet`, 'Set the scale on the plan with the panel. Then the length there can be measured.', visit('scale', 'Open that plan')],
    ceiling: [`${floor} has no ceiling height yet`, 'Set it on the plan with the panel. Then the way there can be measured.', visit('heights', 'Open that plan')],
    ceiling_here: ['This plan has no ceiling height yet', 'The wire runs in the ceiling, so its length depends on it.', canEdit && <SmallButton variant="secondary" onClick={() => openScale('heights')}>Add the height</SmallButton>],
  }[part.state] || []
  const meters = value => value == null ? null : `${value.toFixed(1)} m`
  return <>
    {title && <Question title={title} actions={action}>{text}</Question>}
    {part.state === 'ok' && <Facts items={[['Between floors', meters(part.between_meters)], [`On ${floor}`, meters(part.there_meters)]]}/>}
    {canEdit && part.state === 'ok' && <div className="flex flex-wrap gap-2"><SmallButton onClick={() => setAsking(true)}>Height between floors</SmallButton>{onChoose && <SmallButton onClick={onChoose}>Change the way</SmallButton>}</div>}
    {asking && <FloorHeightDialog editor={editor} part={part} onClose={() => setAsking(false)}/>}
  </>
}
