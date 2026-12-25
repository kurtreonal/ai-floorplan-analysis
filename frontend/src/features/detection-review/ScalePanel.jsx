import {useEffect,useRef} from 'react'
import { cn } from '../../lib/utils.js'
import { cardClass, Note } from './editor/CardParts.jsx'
import { PlainClose } from './editor/pills.jsx'
import {SheetControls,DisplayPaperControls} from './SheetControls.jsx'
import {SourceViewsPanel} from './SourceViewsPanel.jsx'

export function ScalePanel({open,onOpenChange,section,model,context,canSave,onUseRuler,onSelectArea,record,region,onRegionChange,
  onFreezeRegion,projectId,projectFloorId,floorPlanId,unsaved,onSaveDraft,draft}) {
  const needsArea=Boolean(context?.multiple_scale_views)
  const panel=useRef(null),wasOpen=useRef(false)
  useEffect(()=>{
    if(open){
      const selector = { view: '[data-select-plan-area]', layout: '[data-display-paper]', heights: '[data-height="floor_to_ceiling_height_meters"]' }[section] || 'button'
      ;(panel.current?.querySelector(selector) || panel.current)?.focus()
    }else if(wasOpen.current)document.getElementById('plan-menu')?.focus()
    wasOpen.current=open
  },[open,section])
  // Keep processing controls mounted while closed so active jobs and retries survive.
  return <aside ref={panel} hidden={!open} data-editor-card={open || undefined} className={cn(cardClass, open ? 'flex' : 'hidden', 'w-92 focus-visible:outline-none')} role="dialog" aria-modal="false" tabIndex={-1} aria-labelledby="scale-panel-title" aria-describedby="scale-panel-description" onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); onOpenChange(false) }
  }}>
    <div className={"flex min-h-0 flex-col gap-3.5 overflow-auto px-4.5 pt-4 pb-4.5"}>
      <h2 id="scale-panel-title" className="m-0 pr-9 text-lg leading-6 font-semibold">{section === 'layout' ? 'Paper for printing' : 'Scale and heights'}</h2>
      <Note id="scale-panel-description">{section === 'layout' ? 'This changes the printed page only. Lengths and prices stay the same.' : 'These set the wire lengths and the 3D view. A distance that is printed on the drawing gives the most exact scale.'}</Note>
      <section aria-label="Edit drawing scale">
        {section==='layout' ? <DisplayPaperControls model={model} canSave={canSave}/>:<SheetControls model={model} context={context} canSave={canSave} draft={draft} needsArea={needsArea} onImproveAccuracy={onUseRuler} advancedOpen={section==='heights'}/>}
      </section>
      {needsArea && section!=='layout' && <section aria-labelledby="scale-plan-area-title">
        <h3 id="scale-plan-area-title" className="m-0 mb-1.5 text-base font-semibold">Choose the plan to measure</h3>
        <SourceViewsPanel record={record} region={region} onRegionChange={onRegionChange} onSelectRegion={onSelectArea}
          onFreezeRegion={onFreezeRegion} projectId={projectId} projectFloorId={projectFloorId} floorPlanId={floorPlanId}
          unsaved={unsaved} onSaveDraft={onSaveDraft}/>
      </section>}
    </div>
    <PlainClose label="Close" onClick={() => onOpenChange(false)} className="absolute top-2 right-2 z-1"/>
  </aside>
}
