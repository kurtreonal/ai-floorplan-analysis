import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { DeviceBody } from './DeviceBody.jsx'
import { modelFit } from './devicePlacement.js'
import { loadModel } from './loadModel.js'
import { LENS } from './look3d.js'

const glass=material=>/diffuser$/i.test(material.name || '') || material.userData.lens

const foregroundFrames=new WeakMap()
function beginDevicePass(renderer) {
  const frame=renderer.info.render.frame
  if(foregroundFrames.get(renderer)===frame)return
  // Reveal devices through architecture without drawing their rear housings
  // over their own faceplates. Devices still depth-test against one another.
  // They come after everything see-through too, which still needs the depth of the walls.
  renderer.clearDepth()
  foregroundFrames.set(renderer,frame)
}
/** `lit` is for lamps only: true makes the glass shine. */
export function StudioDeviceAsset({asset,family,label,selected,envelope,lit}) {
  const {invalidate}=useThree()
  const [loaded,setLoaded]=useState(null)
  const visual = useRef(null)
  useLayoutEffect(() => {
    const originals = []
    visual.current?.traverse(object => {
      if (!object.isMesh) return
      const original = object.material
      const beforeRender=object.onBeforeRender,order=object.renderOrder
      const clone = material => { const result = material.clone(); result.depthTest = true; result.depthWrite = !material.transparent; result.transparent = true; return result }
      object.material = Array.isArray(original) ? original.map(clone) : clone(original)
      object.renderOrder = 20
      object.onBeforeRender=function(renderer,...args){beginDevicePass(renderer);beforeRender.call(this,renderer,...args)}
      originals.push([object, original, object.material,beforeRender,order])
    })
    invalidate()
    return () => originals.forEach(([object, original, temporary,beforeRender,order]) => {
      object.material = original
      object.onBeforeRender=beforeRender
      object.renderOrder=order
      ;(Array.isArray(temporary) ? temporary : [temporary]).forEach(material => material.dispose())
    })
  }, [loaded, family, label, selected,invalidate])
  useLayoutEffect(() => {
    if (lit===undefined) return
    visual.current?.traverse(object => {
      if (object.isMesh) for (const material of [object.material].flat()) if (glass(material)) { material.emissive.set(lit ? LENS : material.userData.lens || '#000000'); material.emissiveIntensity=lit ? 1.15 : material.userData.lens ? .12 : 1 }
    })
    invalidate()
  }, [lit, loaded, family, label, selected, invalidate])
  useEffect(()=>{
    let active=true
    if(asset)loadModel(asset.url).then(value=>{
      if(active)setLoaded({url:asset.url,root:value.root.clone(true),size:value.size})
    }).catch(()=>{/* The procedural body remains usable after an asset failure. */})
    return()=>{active=false}
  },[asset?.url]) // eslint-disable-line react-hooks/exhaustive-deps
  if(!asset || loaded?.url!==asset.url)return <group ref={visual}><DeviceBody family={family} label={label} selected={selected}/></group>
  const fit=asset.revision>=2 && envelope?.every(value=>Number.isFinite(value)&&value>0)
    ? modelFit(loaded.size,envelope) : null
  const scale=fit!=null ? envelope.map(value=>fit/value) : [1/loaded.size.x,1/loaded.size.y,1/loaded.size.z]
  return <group ref={visual} scale={scale}>
    <primitive object={loaded.root} dispose={null}/>
  </group>
}
