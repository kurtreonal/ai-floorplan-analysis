import { useEffect, useMemo } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Shape, ShapeGeometry } from 'three'
import { canonicalRoomShapePoints } from './canonicalScene.js'
import { DeviceMesh } from './DeviceMesh.jsx'
import { roomOutline } from './roomOutline.js'
import { roofPreview } from './roofPreview.js'
import { ROUTE_DISPLAY_RADIUS } from '../routing/routeMesh.js'
import { wiringDesign } from '../routing/wiringDesign.js'
import { displayWiringRuns, wiringRuns } from '../routing/wiringPresentation.js'
import { WiringTube3D } from '../routing/WiringTube3D.jsx'
import { OpeningModel3D } from './OpeningModel3D.jsx'
import {JoinedWallMesh} from './JoinedWallMesh.jsx'
import { RoomNames } from './PlanMarks3D.jsx'
import { FloorShade3D } from './FloorShade3D.jsx'
import { isLamp, isLit } from './lamps.js'
import { Furniture3D } from './Furniture3D.jsx'
import { furniturePiece } from '../furniture/catalog.js'
import { pieceArea } from './furnishRooms.js'
import { floorOf } from './furnitureModels.js'
import { PIECES } from './furniturePieces.js'
import { floorPicture } from './floorFinish.js'
import { floorRoughness, floorSide } from './floorLook.js'
import { FLOOR_LAYERS, PIPE } from './look3d.js'
import { OpenWalls3D } from './OpenWalls3D.jsx'
import { FloorBetween3D, PlanGround3D } from './PlanGround3D.jsx'
import { planInside } from './planInside.js'
import { sweptRuns } from '../routing/pipes.js'
import { lowWall } from './wallGeometry.js'
import {StudioWallMaterial} from './StudioWallMaterial.jsx'

const nothing = () => null, NONE = [], ON_WALLS = { polygonOffset: true, polygonOffsetFactor: -1 }

function RoomSurface({ room, elevation, roof = false, unit = 1, onClick }) {
  const { floor = 'wood' } = room
  const geometry = useMemo(() => {
    const result = new Shape()
    canonicalRoomShapePoints(room.boundary).forEach(([x, y], index) => {
      if (index === 0) result.moveTo(x, y)
      else result.lineTo(x, y)
    })
    result.closePath()
    // True to size, and whole tiles from the corner of the room on.
    const surface = new ShapeGeometry(result), { position, uv } = surface.attributes, side = floorSide(floor) * unit, left = Math.min(...room.boundary.map(({ x }) => x)), top = Math.min(...room.boundary.map(({ y }) => y))
    for (let index = 0; index < uv.count; index++) uv.setXY(index, (position.getX(index) - left) / side, (position.getY(index) + top) / side)
    return surface
  }, [room, floor, unit])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh receiveShadow castShadow={roof} name={roof ? 'roof-preview' : 'room-floor'} rotation={[-Math.PI / 2, 0, 0]} position={[0, elevation, 0]} onClick={onClick} geometry={geometry}>
    <meshStandardMaterial color={roof ? '#e2e1dc' : '#fff'} map={roof ? null : floorPicture(floor)} roughness={roof ? .82 : floorRoughness(floor)} side={DoubleSide} {...(roof ? ON_WALLS : FLOOR_LAYERS.room.offset)} />
  </mesh>
}

/** Shows which room is selected. The floor itself stays as it is, so that its look can be judged. */
function RoomOutline({ room, elevation, unit }) {
  const geometry = useMemo(() => new BufferGeometry().setAttribute('position', new Float32BufferAttribute(roomOutline(room.boundary, .11 * unit, .19 * unit).flatMap(([x, y]) => [x, 0, y]), 3)), [room, unit])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh name="room-outline" geometry={geometry} position={[0, elevation + FLOOR_LAYERS.outline.height * unit, 0]} raycast={nothing}><meshBasicMaterial color="#4b86ff" side={DoubleSide} toneMapped={false} {...FLOOR_LAYERS.outline.offset}/></mesh>
}

export function CanonicalScene({ scene, showRoof = false, selectedItems=[], selectedSymbolId, selectedWallId, onSelectSymbol, onSelectWall, onMoveSymbol, movingId=null, onPressSymbol, onSymbolMenu, onDraggingChange,
  wallMode='full',wallTop=null,bounds,showArchitecture=true,showDevices=true,showWiring=true,products={},asks=null,signs=false,night=false,lights=null,furniture=NONE,liftedId=null,onSelectRoom,onSelectOpening }) {
  const walls=useMemo(()=>wallTop==null ? scene.walls : scene.walls.map(wall=>lowWall(wall,scene.elevation+wallTop)).filter(Boolean),[scene.walls,scene.elevation,wallTop])
  const unit=scene.unitsPerMeter ?? 1,standing=scene.mountingWalls ?? scene.walls
  // The look of the landing page, where the walls make room for the view.
  const open=signs && wallMode!=='xray' && wallTop!=null
  const inside=useMemo(()=>planInside(standing,unit),[standing,unit])
  // Walls that do not go round the plan say nothing about its shape: then the floor lies under all of them.
  const between=useMemo(()=>inside.closed ? inside.floor : scene.rooms.length || !inside.whole ? [] : [inside.whole],[inside,scene.rooms.length])
  // What stands at a wall has a soft shade at its foot. A table stands on legs, and a rug lies flat.
  const under=useMemo(()=>[...furniture.filter(({piece})=>!PIECES[piece].free).map(piece=>pieceArea(piece).map(([x,y])=>[x*unit,y*unit])),
    ...(scene.placedFurniture ?? NONE).filter(({id,kind})=>id!==liftedId && furniturePiece(kind).place==='wall').map(item=>floorOf(item,{sourceScale:scene.sourceScale,unitsPerMeter:unit}))],[furniture,unit,scene.placedFurniture,scene.sourceScale,liftedId])
  const chosen=(kind,id)=>(kind==='wall' && id===selectedWallId) || selectedItems.some(item=>item.kind===kind && item.id===id)
  const runs=useMemo(()=>{
    const routes=new Map()
    for(const segment of scene.routeSegments ?? []) {
      if(!routes.has(segment.routeId)) routes.set(segment.routeId,[])
      routes.get(segment.routeId).push(segment)
    }
    return sweptRuns(displayWiringRuns([...routes].flatMap(([id,segments])=>wiringRuns(segments,id,s=>wiringDesign(s).color)
      .map(run=>({...run,connectionAnchors:segments.flatMap(s => s.connectionAnchors || []),
        spread:false}))),ROUTE_DISPLAY_RADIUS),PIPE.bend)
  },[scene.routeSegments])
  return <group>
    <group>
      <PlanGround3D bounds={bounds ?? {target:[scene.width/2,0,scene.depth/2],width:scene.width,depth:scene.depth}} elevation={scene.elevation} unit={unit} night={night}/>
      {showArchitecture && <FloorBetween3D pieces={between} elevation={scene.elevation} unit={unit}/>}
    </group>
    {showArchitecture && scene.rooms.map((room) => <RoomSurface key={room.id} room={room} elevation={scene.elevation} unit={unit}
      onClick={onSelectRoom ? event=>{event.stopPropagation();onSelectRoom(room.id,event)} : undefined} />)}
    {signs && showArchitecture && bounds && <FloorShade3D walls={scene.walls} under={under} bounds={bounds} elevation={scene.elevation} unit={unit}/>}
    {showArchitecture && showRoof && roofPreview(scene).map((room) => <RoomSurface key={`roof-${room.id}`} room={room} elevation={room.elevation} roof />)}
    {showArchitecture && walls.map((wall) => wall.footprints ? <JoinedWallMesh key={wall.id} wall={wall} pale={signs} selected={(wall.id === selectedWallId || selectedItems.some(item=>item.kind==='wall' && item.id===wall.id))} wallMode={wallMode} bounds={bounds}
      onClick={onSelectWall ? event=>{event.stopPropagation();onSelectWall(wall.id,event)} : undefined} /> : <mesh castShadow receiveShadow key={wall.id} position={wall.position} rotation={wall.rotation}
      onClick={onSelectWall ? event=>{event.stopPropagation();onSelectWall(wall.id,event)} : undefined}>
      <boxGeometry args={wall.size} />
      <StudioWallMaterial mode={wallMode} pale={signs} bounds={bounds} selected={(wall.id === selectedWallId || selectedItems.some(item=>item.kind==='wall' && item.id===wall.id))} wall={wall} />
    </mesh>)}
    {showArchitecture && walls.flatMap(wall => (wall.openings ?? []).map(opening => <OpeningModel3D key={opening.id} opening={opening} wall={wall} unit={unit} clear={wallMode==='xray'}
      selected={selectedItems.some(item=>item.kind==='opening' && item.id===opening.id)} onClick={onSelectOpening ? event=>{event.stopPropagation();onSelectOpening(opening.id,event)} : undefined}/>))}
    {open && showArchitecture && scene.walls.length>0 && <OpenWalls3D walls={scene.walls} outward={inside.outward} cut={wallTop} unit={unit} night={night} selected={chosen} onSelectWall={onSelectWall} onSelectOpening={onSelectOpening}/>}
    {showWiring && runs.map((run) => {
      const segment=run.segment
      const color = wiringDesign(segment).color
      return <group name="canonical-route" key={run.id}
        userData={{ routeId: segment.routeId, provenance: segment.provenance,
          installationMethod: segment.installationMethod, elevationState: segment.elevationState,
          displayRadiusOnly: true }}>
        <WiringTube3D run={run} radius={ROUTE_DISPLAY_RADIUS} color={color} />
      </group>
    })}
    {showDevices && scene.symbols.map((symbol) => <DeviceMesh key={symbol.id} symbol={symbol} scene={scene}
      product={products[symbol.id]} lit={isLamp(symbol) ? isLit(lights,symbol.id) : undefined} sign={signs ? asks?.has(symbol.id) ? 'ask' : 'plain' : null}
      selected={(selectedSymbolId === symbol.id || selectedItems.some(item=>item.kind==='symbol' && item.id===symbol.id))} onSelect={onSelectSymbol} onMove={symbol.id===movingId ? onMoveSymbol : undefined} onPress={onPressSymbol} onMenu={onSymbolMenu} onDraggingChange={onDraggingChange} />)}
    {signs && showArchitecture && <RoomNames rooms={scene.rooms} elevation={scene.elevation} onSelect={onSelectRoom}/>}
    {furniture.length>0 && <Furniture3D pieces={furniture} elevation={scene.elevation} unit={unit}/>}
    {showArchitecture && scene.rooms.filter(room => chosen('room', room.id)).map(room => <RoomOutline key={room.id} room={room} elevation={scene.elevation} unit={unit}/>)}
  </group>
}
