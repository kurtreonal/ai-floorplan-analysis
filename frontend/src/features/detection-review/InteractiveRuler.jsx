import { useState } from 'react'
import { Circle, Group, Line, Text } from 'react-konva'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Note, SmallButton } from './editor/CardParts.jsx'
import { Flyout, LinkButton } from './editor/pills.jsx'

const number = value => new Intl.NumberFormat(undefined, {maximumFractionDigits:2}).format(value)

/** The measured line on the plan. Drag it, or one of its ends. While someone is still `measuring`, the end under the
 *  pointer lets every click through to the plan: that click is the second point. `place` puts a dragged end on what is near. */
export function RulerOverlay({points, pixelsPerMeter, scale, width, height, onChange, disabled, measuring=false, place=point=>point}) {
  const [a,b] = points
  return <Group listening={!measuring} draggable={!disabled} onMouseDown={event=>{event.cancelBubble=true}} onClick={event=>{event.cancelBubble=true}} onTap={event=>{event.cancelBubble=true}}
    onDragEnd={event=>{
      if(event.target!==event.currentTarget)return
      const dx=Math.max(-Math.min(a.x,b.x),Math.min(width-Math.max(a.x,b.x),event.target.x()))
      const dy=Math.max(-Math.min(a.y,b.y),Math.min(height-Math.max(a.y,b.y),event.target.y()))
      event.target.position({x:0,y:0})
      onChange(points.map(p=>({x:p.x+dx,y:p.y+dy})))
    }}>
    <Line points={[a.x,a.y,b.x,b.y]} stroke="#c94e28" strokeWidth={3/scale} hitStrokeWidth={20/scale} lineCap="round"/>
    <Text x={(a.x+b.x)/2-60/scale} y={(a.y+b.y)/2-24/scale} width={120/scale} align="center" text={pixelsPerMeter>0 ? `${number(Math.hypot(b.x-a.x,b.y-a.y)/pixelsPerMeter)} m`:''} fontSize={15/scale}
      fontStyle="bold" fontFamily="IBM Plex Sans, sans-serif" fill="#a83b1e" stroke="#ffffff" strokeWidth={5/scale} fillAfterStrokeEnabled listening={false}/>
    {points.map((p,index)=><Circle key={index} {...p} radius={8/scale} fill="#fff" stroke="#c94e28" strokeWidth={2.5/scale}
      draggable={!disabled} onDragStart={event=>{event.cancelBubble=true}}
      onDragMove={event=>{
        event.cancelBubble=true
        const next=place({x:Math.max(0,Math.min(width,event.target.x())),y:Math.max(0,Math.min(height,event.target.y()))},points[1-index])
        event.target.position(next)
        onChange(points.map((value,i)=>i===index ? next:value))
      }} onDragEnd={event=>{event.cancelBubble=true}}/>)}
  </Group>
}

/** The distance someone measured. A distance that is printed on the drawing can set the scale of the plan. */
export function RulerControls({ points, measured = true, lengthMeters, onLengthChange, context = {}, onApply, onClose, status, canSave }) {
  const pixels = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y), scaled = context.pixels_per_meter > 0, busy = status?.status === 'saving'
  const [setting, setSetting] = useState(false), valid = Number(lengthMeters) > 0 && Number(lengthMeters) <= 100000 && pixels > 0
  return <Flyout title="Distance" onClose={onClose}><form aria-label="Distance" className="flex flex-col gap-3 px-2.5 pb-2.5" onSubmit={event => {
    event.preventDefault()
    if (valid && !busy && canSave) onApply({ start: points[0], end: points[1], length_meters: Number(lengthMeters) })
  }}>
    <p role="status" className="m-0 text-[22px] leading-tight font-semibold tabular-nums">{!measured || !pixels ? 'Not measured yet' : scaled ? `${number(pixels / context.pixels_per_meter)} m` : `${number(pixels)} pixels`}</p>
    {!scaled && <Note>Set the scale to see meters.</Note>}
    {context.multiple_scale_views ? <Note>This page holds more than one plan. Choose the plan to measure first.</Note> : measured && canSave && (setting ? <>
      <FormField id="ruler-length" label="Its real length, m" hint="Use a distance that is printed on the drawing.">{field => <Input {...field} autoFocus type="number" inputMode="decimal" min="0.001" max="100000" step="any" required value={lengthMeters} disabled={busy} onChange={event => onLengthChange(event.target.value)}/>}</FormField>
      <SmallButton type="submit" variant="secondary" className="self-start" disabled={!valid || busy}>{busy ? 'Saving…' : 'Set the scale'}</SmallButton>
    </> : <LinkButton className="-ml-1.5 self-start" onClick={() => setSetting(true)}>Use it to set the scale</LinkButton>)}
    {status?.message && <Note role={status.status === 'error' ? 'alert' : 'status'}>{status.message}</Note>}
  </form></Flyout>
}
