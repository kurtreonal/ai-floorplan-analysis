import { useMemo } from 'react'
import { DoubleSide, Shape } from 'three'
import { canonicalRoomShapePoints } from './canonicalScene.js'
import { DeviceMesh } from './DeviceMesh.jsx'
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
import { floorTexture, LIGHT, SURFACE } from './look3d.js'
import { lowWall } from './wallGeometry.js'
import {StudioWallMaterial} from './StudioWallMaterial.jsx'

function RoomSurface({ room, elevation, roof = false, pale = false, grain = null, selected = false, onClick }) {
  const shape = useMemo(() => {
    const result = new Shape()
    canonicalRoomShapePoints(room.boundary).forEach(([x, y], index) => {
      if (index === 0) result.moveTo(x, y)
      else result.lineTo(x, y)
    })
    result.closePath()
    return result
  }, [room])
  return <mesh receiveShadow castShadow={roof} name={roof ? 'roof-preview' : 'room-floor'} rotation={[-Math.PI / 2, 0, 0]} position={[0, elevation, 0]} onClick={onClick}>
    <shapeGeometry args={[shape]} />
    <meshStandardMaterial color={roof ? '#e2e1dc' : selected ? '#cddcfb' : pale ? SURFACE.floor : '#b8c1c3'} map={roof ? null : grain} roughness={.82} side={DoubleSide} polygonOffset polygonOffsetFactor={-1} />
  </mesh>
}

export function CanonicalScene({ scene, showRoof = false, selectedItems=[], selectedSymbolId, selectedWallId, onSelectSymbol, onSelectWall, onMoveSymbol, movingId=null, onPressSymbol, onSymbolMenu, onDraggingChange,
  wallMode='full',wallTop=null,bounds,showArchitecture=true,showDevices=true,showWiring=true,products={},asks=null,signs=false,night=false,lights=null,onSelectRoom,onSelectOpening }) {
  const walls=useMemo(()=>wallTop==null ? scene.walls : scene.walls.map(wall=>lowWall(wall,wallTop)).filter(Boolean),[scene.walls,wallTop])
  const unit=scene.unitsPerMeter ?? 1,grain=signs ? floorTexture(1.6*unit) : null
  const runs=useMemo(()=>{
    const routes=new Map()
    for(const segment of scene.routeSegments ?? []) {
      if(!routes.has(segment.routeId)) routes.set(segment.routeId,[])
      routes.get(segment.routeId).push(segment)
    }
    return displayWiringRuns([...routes].flatMap(([id,segments])=>wiringRuns(segments,id,s=>wiringDesign(s).color)
      .map(run=>({...run,connectionAnchors:segments.flatMap(s => s.connectionAnchors || []),
        spread:false}))),ROUTE_DISPLAY_RADIUS)
  },[scene.routeSegments])
  return <group>
    <mesh name="presentation-platform" receiveShadow position={[bounds?.target[0] ?? scene.width/2, scene.elevation-.015, bounds?.target[2] ?? scene.depth/2]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[(bounds?.width ?? scene.width)*1.12, (bounds?.depth ?? scene.depth)*1.12]} />
      <meshStandardMaterial color={signs ? LIGHT[night ? 'night' : 'day'].ground : '#c7ced0'} roughness={.95} side={DoubleSide} />
    </mesh>
    {showArchitecture && scene.rooms.map((room) => <RoomSurface key={room.id} room={room} elevation={scene.elevation} pale={signs} grain={grain} selected={selectedItems.some(item=>item.kind==='room' && item.id===room.id)}
      onClick={onSelectRoom ? event=>{event.stopPropagation();onSelectRoom(room.id,event)} : undefined} />)}
    {signs && showArchitecture && bounds && <FloorShade3D walls={scene.walls} bounds={bounds} elevation={scene.elevation} unit={unit}/>}
    {showArchitecture && showRoof && roofPreview(scene).map((room) => <RoomSurface key={`roof-${room.id}`} room={room} elevation={room.elevation} roof />)}
    {showArchitecture && walls.map((wall) => wall.footprints ? <JoinedWallMesh key={wall.id} wall={wall} pale={signs} selected={(wall.id === selectedWallId || selectedItems.some(item=>item.kind==='wall' && item.id===wall.id))} wallMode={wallMode} bounds={bounds}
      onClick={onSelectWall ? event=>{event.stopPropagation();onSelectWall(wall.id,event)} : undefined} /> : <mesh castShadow receiveShadow key={wall.id} position={wall.position} rotation={wall.rotation}
      onClick={onSelectWall ? event=>{event.stopPropagation();onSelectWall(wall.id,event)} : undefined}>
      <boxGeometry args={wall.size} />
      <StudioWallMaterial mode={wallMode} pale={signs} bounds={bounds} selected={(wall.id === selectedWallId || selectedItems.some(item=>item.kind==='wall' && item.id===wall.id))} wall={wall} />
    </mesh>)}
    {showArchitecture && walls.flatMap(wall => (wall.openings ?? []).map(opening => <OpeningModel3D key={opening.id} opening={opening} wall={wall} unit={unit} clear={wallMode==='xray'}
      selected={selectedItems.some(item=>item.kind==='opening' && item.id===opening.id)} onClick={onSelectOpening ? event=>{event.stopPropagation();onSelectOpening(opening.id,event)} : undefined}/>))}
    {showWiring && runs.map((run) => {
      const segment=run.segment
      const color = wiringDesign(segment).color
      return <group name="canonical-route" key={run.id}
        userData={{ routeId: segment.routeId, provenance: segment.provenance,
          installationMethod: segment.installationMethod, elevationState: segment.elevationState,
          displayRadiusOnly: true }}>
        <WiringTube3D run={run} radius={ROUTE_DISPLAY_RADIUS} color={color} xray />
      </group>
    })}
    {showDevices && scene.symbols.map((symbol) => <DeviceMesh key={symbol.id} symbol={symbol} scene={scene}
      product={products[symbol.id]} lit={isLamp(symbol) ? isLit(lights,symbol.id) : undefined} sign={signs ? asks?.has(symbol.id) ? 'ask' : 'plain' : null}
      selected={(selectedSymbolId === symbol.id || selectedItems.some(item=>item.kind==='symbol' && item.id===symbol.id))} onSelect={onSelectSymbol} onMove={symbol.id===movingId ? onMoveSymbol : undefined} onPress={onPressSymbol} onMenu={onSymbolMenu} onDraggingChange={onDraggingChange} />)}
    {signs && showArchitecture && <RoomNames rooms={scene.rooms} elevation={scene.elevation} onSelect={onSelectRoom}/>}
  </group>
}
