import { useCallback, useEffect, useMemo, useState } from 'react'
import { appendDrawingVertex } from '../detection-review/connectedWiring.js'
import { drawingWorkPlane, drawingTargetVertex, spatialDrawingTarget } from './workPlaneDrawing.js'

/** Draws walls and wires in the 3D view, with the same result as on the flat plan. `reason` says why that is
 *  not possible yet. A stroke belongs to its `editingSession`, so an undo never leaves half of one behind. */
export function useSpatialDrawing({tool,scene,draft,context,presentations,method,editingSession,onAddWire,onAddWall,onPendingChange,onToolChange,snapping,disabled}) {
  const [session,setSession]=useState(null)
  const [hover,setHover]=useState(null)
  const [pending,setPending]=useState(null)
  const [error,setError]=useState(null)
  const active=['wire','draw'].includes(tool)
  const vertices=useMemo(()=>session&&session.tool===tool&&session.id===editingSession ? session.vertices : [],[session,tool,editingSession])
  let config=null,reason=null
  if(active)try{config=drawingWorkPlane(tool,context,scene,method)}catch(e){reason=e.message}
  const enabled=active&&config!==null&&!disabled
  const activePending=pending&&pending.draft===draft&&pending.tool===tool&&pending.id===editingSession?pending:null
  const clear=useCallback(()=>{setSession(null);setPending(null);setHover(null);setError(null);onPendingChange?.(false)},[onPendingChange])
  const cancel=useCallback(()=>{clear();onToolChange?.('select')},[clear,onToolChange])
  // The tool stays chosen, so the next wall or wire can start at once.
  const finish=useCallback(()=>{
    if(!enabled)return
    if(tool==='wire'&&vertices.length>=2&&onAddWire?.(vertices.map(v=>v.point),vertices)===false)return
    clear()
  },[enabled,tool,vertices,onAddWire,clear])
  useEffect(()=>{
    if(!active)return
    const key=event=>{
      if(event.target?.closest?.('input,select,textarea,[contenteditable="true"]'))return
      if(event.key!=='Escape'&&event.target?.closest?.('button'))return
      if(!['Enter','Escape','Backspace'].includes(event.key))return
      event.preventDefault()
      if(event.key==='Escape')cancel()
      else if(event.key==='Enter')finish()
      else {const next=vertices.slice(0,-1);setSession({id:editingSession,tool,vertices:next});setPending(null);onPendingChange?.(next.length>0)}
    }
    window.addEventListener('keydown',key)
    return()=>window.removeEventListener('keydown',key)
  },[active,cancel,finish,vertices,editingSession,tool,onPendingChange])
  function addVertex(target) {
    if(!enabled)return
    const point=target.point
    if(![point.x,point.y].every(Number.isFinite)||point.x<0||point.y<0||point.x*scene.sourceScale>scene.width||point.y*scene.sourceScale>scene.depth){setError('Click a place on the plan.');return}
    if(tool==='draw'&&vertices.length) {
      const start=vertices.at(-1).point
      if(Math.hypot(start.x-point.x,start.y-point.y)<1e-6)return
      // The usual 10 cm of a new wall. Its card has the exact thickness, height and length.
      if(onAddWall?.({start,end:point,thickness_meters:.1,estimated_thickness_pixels:.1*config.ppm})===false)return
      setSession({id:editingSession,tool,vertices:[{point}]})
    } else {
      const next=appendDrawingVertex(vertices,point,target.snap)
      setSession({id:editingSession,tool,vertices:next})
    }
    setPending(null);setHover(null);setError(null);onPendingChange?.(true)
  }
  function pointer(raw,options,commit=false) {
    if(!enabled || activePending)return
    const target=spatialDrawingTarget(raw,{tool,vertices,draft,presentations,snapping,...options})
    setHover({...target,tool,id:editingSession})
    if(commit) {
      if(target.choices?.length>1){setPending({choices:target.choices,draft,tool,id:editingSession});return}
      addVertex(target)
    }
  }
  return {active,enabled,config,vertices,reason,error,
    hover:hover&&hover.tool===tool&&hover.id===editingSession?hover:null,
    choices:activePending?.choices,
    pointer,finish,cancel,clear,
    choose:target=>{if(activePending)addVertex(drawingTargetVertex(target))},
    preview:target=>setHover({...drawingTargetVertex(target),tool,id:editingSession}),cancelChoice:()=>{setPending(null);setHover(null)}}
}
