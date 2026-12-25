import { findWireEndpointTargets } from '../detection-review/wirePathSnap.js'
import { draftWiringScene } from '../detection-review/draftWiringScene.js'
import { findSnapPoint } from '../detection-review/wallEditorUtils.js'
import { withWiringMethod } from '../detection-review/wireDrawing.js'

/** The level that a new wall or wire is drawn on: the one it will lie on afterwards. It only turns a click in
 *  the 3D view into a place on the plan. No height is saved with the new item, just as on the flat plan. */
export function drawingWorkPlane(tool, context, scene, method = 'unknown') {
  const ppm = context?.pixels_per_meter
  if (!Number.isFinite(ppm) || ppm <= 0) throw new Error('Set the scale of the drawing first. Then you can draw in 3D.')
  if (!scene || !Number.isFinite(scene.unitsPerMeter) || scene.unitsPerMeter <= 0
    || Math.abs(scene.sourceScale * ppm - scene.unitsPerMeter) > 1e-8) throw new Error('The 3D view does not match the scale of the drawing. Go to 2D and come back.')
  const probe = { ...withWiringMethod({ id: 'new' }, method), points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }
  return { ppm, sceneElevation: tool === 'draw' ? 0 : draftWiringScene([probe], { symbols: [], ...scene })[0].points[0][1] }
}

// Intersect a real camera ray with the selected horizontal plane, not the
// perspective screen's X/Y. Parallel, backwards and out-of-page hits reject.
export function sourcePointOnPlane(ray, elevation, scene) {
  if (!ray || !Number.isFinite(elevation) || !Number.isFinite(scene?.sourceScale) || scene.sourceScale<=0) return null
  const {origin:o,direction:d}=ray
  if (![o.x,o.y,o.z,d.x,d.y,d.z].every(Number.isFinite) || Math.abs(d.y)<1e-8) return null
  const t=(elevation-o.y)/d.y
  if (t<0) return null
  const x=o.x+t*d.x,z=o.z+t*d.z
  if (x<0 || z<0 || x>scene.width || z>scene.depth) return null
  return {x:x/scene.sourceScale,y:z/scene.sourceScale}
}

export function spatialDrawingTarget(raw,{tool,vertices,draft,presentations,snapping=true,shift=false,screenScale=1,deviceDistance,pathDistance}) {
  const anchor=vertices.at(-1)?.point
  // Shift keeps the line straight along the page.
  const axis=anchor&&shift ? Math.abs(raw.x-anchor.x)>=Math.abs(raw.y-anchor.y)?'x':'y' : 'none'
  let point=axis==='x' ? {x:raw.x,y:anchor.y} : axis==='y' ? {x:anchor.x,y:raw.y} : raw
  if (tool==='draw') {
    const snap=snapping ? findSnapPoint(point,draft.walls,{threshold:12/Math.max(screenScale,1e-8)}) : {...point,snapped:false}
    point={x:snap.x,y:snap.y}
    if((axis==='x'&&point.y!==anchor.y)||(axis==='y'&&point.x!==anchor.x))return {point:axis==='x'?{x:raw.x,y:anchor.y}:{x:anchor.x,y:raw.y}}
    return {point,snapped:snap.snapped}
  }
  if (!snapping) return {point}
  // Where the new wire runs does not matter here: it takes over what the wire it joins already says.
  const probe={id:'drawing-probe',points:[point,anchor || {x:-1,y:-1}]}
  const choices=findWireEndpointTargets(point,probe.id,0,{...draft,wirings:[...draft.wirings,probe]},presentations,12,
    deviceDistance || (s=>Math.hypot(s.center.x-point.x,s.center.y-point.y)*screenScale),
    pathDistance || (p=>Math.hypot(p.x-point.x,p.y-point.y)*screenScale))
    .filter(c=> !(anchor&&((axis==='x'&&c.point.y!==anchor.y)||(axis==='y'&&c.point.x!==anchor.x))))
  if (choices.length!==1) return {point,choices}
  return {...drawingTargetVertex(choices[0]),choices}
}

export function drawingTargetVertex(target) {
  const point={...target.point}
  return {point,snapped:true,snap:{x:point.x,y:point.y,snapped:true,
    kind:target.kind==='device'?'device':'wire',id:target.symbolId || target.wireId,
    ...(target.terminalId?{terminalId:target.terminalId}:{})}}
}
