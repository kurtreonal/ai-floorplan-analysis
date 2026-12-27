import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BoxGeometry, EdgesGeometry, Vector3 } from 'three'
import { deviceFamily } from '../detection-review/devicePresentation.js'
import { startDeviceDrag, deviceDragPosition, mountDraggedDevice } from './deviceDrag.js'
import { devicePlacement } from './devicePlacement.js'
import { StudioDeviceAsset } from './StudioDeviceAsset.jsx'
import { studioAsset } from './studioAssets.js'
import { DeviceSign } from './PlanMarks3D.jsx'
import { SELECTION_CLICK_PIXELS } from './selectionGesture.js'

const NEAR = 14 // times its own size: from there a device needs no frame to be found
function DeviceOutline({selected,size}) {
  const frame=useRef(null),place=useMemo(()=>new Vector3(),[])
  useFrame(({camera})=>{ if(frame.current)frame.current.visible=camera.position.distanceTo(frame.current.getWorldPosition(place))>size*NEAR })
  const geometry=useMemo(()=>{const box=new BoxGeometry(1.08,1.08,1.08);const edges=new EdgesGeometry(box);box.dispose();return edges},[])
  useEffect(()=>()=>geometry.dispose(),[geometry])
  return <lineSegments ref={frame} geometry={geometry} renderOrder={21}><lineBasicMaterial color={selected?'#2563eb':'#4f7c93'} depthTest={false} depthWrite={false}/></lineSegments>
}

const pointerShape = (gl, shape) => { gl.domElement.style.cursor = shape }

// Physical-size preview defaults. Authoritative XY anchors remain in the shared draft.
/** A device can be dragged only while `onMove` is given: across the plan at its own height or, with Alt,
 *  up and down its wall. `onPress` hears where a press starts, `onMenu` a right button that is let go. `sign` marks it while it is too small to see. */
export function DeviceMesh({ symbol, scene, selected, onSelect, onMove, onDraggingChange,onPress,onMenu,product,lit,sign=null }) {
  const { invalidate, gl } = useThree()
  const groupRef = useRef(null), body = useRef(null)
  const drag = useRef(null)
  const [hovered, setHovered] = useState(false)
  const family = symbol.presentation?.family || deviceFamily(symbol.classification?.name)
  const name = symbol.presentation?.label || symbol.classification?.name || 'Unclassified device'
  const placement = useMemo(()=>devicePlacement(symbol, scene, family),[symbol,scene,family])
  useEffect(()=>{
    const cancel = event => {
      if (event.type !== 'blur' && event.key !== 'Escape' || !drag.current) return
      const current = drag.current; drag.current = null
      if (current.target.hasPointerCapture?.(current.pointerId)) current.target.releasePointerCapture?.(current.pointerId)
      groupRef.current?.position.set(...placement.position)
      onDraggingChange?.(false); invalidate()
    }
    window.addEventListener('blur',cancel); window.addEventListener('keydown',cancel)
    return ()=>{cancel({type:'blur'});window.removeEventListener('blur',cancel);window.removeEventListener('keydown',cancel)}
  },[invalidate,onDraggingChange,placement])
  const finishDrag = (event, commit) => {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    drag.current = null
    event.stopPropagation()
    if (event.target.hasPointerCapture?.(event.pointerId)) event.target.releasePointerCapture?.(event.pointerId)
    onDraggingChange?.(false); pointerShape(gl, commit ? 'grab' : '')
    const position = groupRef.current?.position
    if (commit && current.moved && position) onMove?.(symbol.id, {
      x: current.mount?.anchorX ?? position.x - placement.anchorOffset[0], y: current.mount?.anchorZ ?? position.z - placement.anchorOffset[1],
      ...(placement.mount === 'wall' ? { mountingWallId: current.mount?.wallId || null } : {}),
      ...(current.upright ? { mountingHeight: (position.y - scene.elevation) / (scene.unitsPerMeter ?? 1),
        mountingWallId: current.mount?.wallId || placement.mountedWallId } : {}),
    })
    groupRef.current?.position.set(...placement.position)
    invalidate()
  }
  return <group ref={groupRef} name={`${symbol.id}: ${name}`} position={placement.position} userData={{vedDeviceId:symbol.id}}
    onPointerOver={(event) => { event.stopPropagation(); setHovered(true); pointerShape(gl, onMove ? 'grab' : onSelect ? 'pointer' : '') }}
    onPointerOut={() => { setHovered(false); if (!drag.current) pointerShape(gl, '') }}
    onClick={(event) => { if (onMove) event.stopPropagation(); if (!onSelect) return; event.stopPropagation(); onSelect(symbol.id,event) }}
    onPointerDown={(event) => {
      onPress?.(symbol.id,event)
      if (event.button !== 0 || event.shiftKey || event.nativeEvent?.shiftKey) return
      if (!onMove) return
      event.stopPropagation()
      const upright = placement.mount === 'wall' && Boolean(event.altKey ?? event.nativeEvent?.altKey)
      const normal = upright ? [Math.sin(placement.rotation), 0, Math.cos(placement.rotation)] : undefined
      const start = startDeviceDrag(event.ray, placement.position, normal)
      if (!start) return
      drag.current = { ...start, upright, pointerId: event.pointerId, moved: false, screen:{x:event.clientX,y:event.clientY},target:event.target }
      event.target.setPointerCapture?.(event.pointerId)
      onDraggingChange?.(true)
    }}
    onPointerMove={(event) => {
      const current = drag.current
      if (!current || current.pointerId !== event.pointerId) return
      event.stopPropagation()
      if (!current.moved && Math.hypot(event.clientX-current.screen.x,event.clientY-current.screen.y) <= SELECTION_CLICK_PIXELS) return
      const point = deviceDragPosition(event.ray, current, scene)
      if (!point) return
      const mounted = mountDraggedDevice(point, placement, scene)
      const { x, y, z } = mounted
      current.mount = mounted
      current.moved ||= Math.hypot(x - placement.position[0], y - placement.position[1], z - placement.position[2]) > 0.001
      if (current.moved) pointerShape(gl, 'grabbing')
      groupRef.current?.position.set(x, y, z)
      invalidate()
    }} onPointerUp={(event) => { finishDrag(event, true); if (event.button === 2 && onMenu) { event.stopPropagation(); onMenu(symbol.id,event) } }} onPointerCancel={(event) => finishDrag(event, false)}
    onLostPointerCapture={(event) => finishDrag(event, false)}>
    <group ref={body} scale={placement.size} rotation={[0, placement.rotation, 0]}>
      {onSelect && <mesh name="device-pick-target"><boxGeometry args={[1.4,1.4,1.8]}/><meshBasicMaterial visible={false}/></mesh>}
      <StudioDeviceAsset asset={studioAsset(symbol,product)} envelope={placement.size} family={family} label={name} selected={selected} lit={lit} />
      {(selected || hovered) && <DeviceOutline selected={selected} size={Math.max(...placement.size)}/>}
    </group>
    {sign && <DeviceSign family={family} state={sign === 'ask' ? 'ask' : selected ? 'selected' : 'plain'} size={Math.max(...placement.size)} onCover={covered => { if (body.current) body.current.visible = !covered }}/>}
  </group>
}
