import { useState } from 'react'
import { DrawingRegionPanel } from './DrawingRegionPanel.jsx'
import { Note, SmallButton } from './editor/CardParts.jsx'
import { sourceViewChoices } from './sourceViewChoices.js'

/** One page can hold several plans, each with its own scale. Here someone picks the one to measure. */
export function SourceViewsPanel({ record, region, onRegionChange, onSelectRegion, onFreezeRegion, ...context }) {
  const [locked, setLocked] = useState(false), choices = sourceViewChoices(record)
  return <div className="flex flex-col gap-3.5">
    <Note>This page holds more than one plan. Pick one, and leave out the notes, the legend and drawings without a scale.</Note>
    {choices.length > 0 && <div className="flex flex-wrap gap-2">{choices.map((choice, index) => <SmallButton key={`${choice.label}-${index}`} disabled={locked} onClick={() => onRegionChange({ ...choice.region })}>{choice.label}</SmallButton>)}</div>}
    <DrawingRegionPanel record={record} region={region} onRegionChange={onRegionChange} onSelectRegion={onSelectRegion} onFreezeRegion={value => { setLocked(Boolean(value)); onFreezeRegion?.(value) }} {...context}/>
  </div>
}
