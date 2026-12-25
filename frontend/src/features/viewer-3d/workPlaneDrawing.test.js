import { describe,it,expect } from 'vitest'
import { drawingWorkPlane, sourcePointOnPlane, spatialDrawingTarget, drawingTargetVertex } from './workPlaneDrawing.js'
import { commitWiringPath } from '../detection-review/connectedWiring.js'
import { withWiringMethod } from '../detection-review/wireDrawing.js'
import { draftWiringScene } from '../detection-review/draftWiringScene.js'

const scene={sourceScale:.1,unitsPerMeter:1,width:20,depth:20,ceilingElevation:3,serviceHeightAboveFloor:2.8,automaticHeights:true}
const context={pixels_per_meter:10}
const blank=()=>({symbols:[],walls:[],wirings:[],openings:[]})
describe('drawing in the 3D view',()=>{
  it('needs the scale of the drawing and a scene that matches it',()=>{
    for(const scale of [null,0,NaN])expect(()=>drawingWorkPlane('wire',{pixels_per_meter:scale},scene)).toThrow(/Set the scale/)
    expect(()=>drawingWorkPlane('wire',context,{...scene,unitsPerMeter:.5})).toThrow(/does not match the scale/)
    expect(()=>drawingWorkPlane('wire',context,null)).toThrow(/does not match the scale/)
  })
  it('draws walls on the floor and a wire at the level where it will lie afterwards',()=>{
    expect(drawingWorkPlane('draw',context,scene,'concealed_in_ceiling')).toEqual({ppm:10,sceneElevation:0})
    expect(drawingWorkPlane('wire',context,scene,'concealed_in_ceiling').sceneElevation).toBe(2.8)
    expect(drawingWorkPlane('wire',context,scene,'concealed_under_floor').sceneElevation).toBe(0)
    expect(drawingWorkPlane('wire',context,scene).sceneElevation).toBe(3)
    for(const method of ['concealed_in_ceiling','concealed_under_floor','unknown']) {
      const next=commitWiringPath(blank(),[{point:{x:20,y:20}},{point:{x:90,y:20}}],withWiringMethod({},method))
      const [wire]=draftWiringScene(next.wirings,{...scene,symbols:[]})
      expect(wire.points[0][1]).toBe(drawingWorkPlane('wire',context,scene,method).sceneElevation)
      expect(next.wirings[0].elevation_meters).toBeNull() // No height is made up for the new wire.
      expect(next.wirings[0]).not.toHaveProperty('height_above_floor_meters')
    }
  })
  it('maps actual oblique rays and rejects parallel/backwards/out-of-page intersections',()=>{
    const ray={origin:{x:1,y:10,z:2},direction:{x:.5,y:-1,z:1}}
    expect(sourcePointOnPlane(ray,2,scene)).toEqual({x:50,y:100})
    expect(sourcePointOnPlane({...ray,direction:{x:1,y:0,z:1}},2,scene)).toBeNull()
    expect(sourcePointOnPlane(ray,12,scene)).toBeNull()
    expect(sourcePointOnPlane(ray,-100,scene)).toBeNull()
    expect(sourcePointOnPlane({origin:{x:2,y:-2,z:3},direction:{x:0,y:1,z:0}},0,scene)).toEqual({x:20,y:30})
  })
  it('keeps a line straight with Shift, also when a corner is near',()=>{
    const vertices=[{point:{x:0,y:0}}],draft=blank()
    expect(spatialDrawingTarget({x:30,y:4},{tool:'draw',vertices,draft,snapping:false}).point).toEqual({x:30,y:4})
    expect(spatialDrawingTarget({x:30,y:4},{tool:'draw',vertices,draft,snapping:false,shift:true}).point).toEqual({x:30,y:0})
    expect(spatialDrawingTarget({x:3,y:40},{tool:'wire',vertices,draft,snapping:false,shift:true}).point).toEqual({x:0,y:40})
    draft.walls=[{id:'wall-0001',start:{x:32,y:5},end:{x:32,y:90},disposition:'added'}]
    expect(spatialDrawingTarget({x:30,y:4},{tool:'draw',vertices,draft}).point).toEqual({x:32,y:5})
    expect(spatialDrawingTarget({x:30,y:4},{tool:'draw',vertices,draft,shift:true}).point.y).toBe(0)
  })
  it('joins the wire that is clicked and takes over its height and place',()=>{
    const draft=blank()
    draft.wirings=[{id:'segment-0001',points:[{x:20,y:40},{x:100,y:40}],elevation_meters:14.8,installation_method:'concealed_in_ceiling'}]
    const target=spatialDrawingTarget({x:60,y:41},{tool:'wire',vertices:[],draft})
    expect(target.snap).toMatchObject({kind:'wire',id:'segment-0001',x:60,y:40})
    const next=commitWiringPath(draft,[{point:target.point,snap:target.snap},{point:{x:60,y:80}}],withWiringMethod({},'concealed_under_floor'))
    expect(next.wirings[0].points).toHaveLength(3)
    expect(next.wirings[1]).toMatchObject({elevation_meters:14.8,installation_method:'concealed_in_ceiling'})
    const projected=draftWiringScene(JSON.parse(JSON.stringify(next.wirings)),{...scene,automaticHeights:false,floorElevationMeters:12,symbols:[]})
    expect(projected.every(wire=>wire.points.every(point=>Math.abs(point[1]-2.8)<1e-8))).toBe(true)
    expect(projected[0].networkId).toBe(projected[1].networkId)
  })
  it('offers devices that lie on top of each other one by one, and still reaches a device that has a wire',()=>{
    const draft=blank()
    draft.symbols=['symbol-0001','symbol-0002'].map(id=>({id,center:{x:50,y:50}}))
    const target=spatialDrawingTarget({x:50,y:50},{tool:'wire',vertices:[],draft})
    expect(target.choices).toHaveLength(2)
    expect(target.snap).toBeUndefined()
    const next=commitWiringPath(draft,[drawingTargetVertex(target.choices[1]),{point:{x:100,y:50}}],{})
    expect(next.wirings[0].device_attachments).toEqual([{symbol_id:'symbol-0002',terminal_id:'design-anchor',point_index:0}])
    expect(spatialDrawingTarget({x:50,y:50},{tool:'wire',vertices:[],draft:next}).choices.map(choice=>choice.symbolId)).toContain('symbol-0002')
  })
})
