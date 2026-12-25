import { displayUnit } from '../../utils/displayUnits.js'
import { useMemo, useRef, useState } from 'react'
import { ViewportFullscreenButton } from '../../components/ViewportFrame.jsx'
import { useUserPreferences } from '../settings/useUserPreferences.js'
import { devicePlacement } from './devicePlacement.js'
import { savePicture } from './savePicture.js'
import { studioAsset, studioProductRows } from './studioAssets.js'
import { StudioCanvas } from './StudioCanvas.jsx'
import './studio3d.css'

/** The 3D plan to look at, with its own small tool bar: saved snapshots and the Client's plan. */
export function Viewer3DCanvas({ controlsRef, onControlsReady, scene, showRoof = false, routeSegments = [], inspectUnderground = false, selectedSymbolId, onSelectSymbol, presentations = {}, projectLabel='VED plan',bom,productOverrides }) {
  const products=useMemo(()=>{
    const rows=studioProductRows(bom)
    for(const [id,product] of Object.entries(productOverrides || {}))rows[id]={...rows[id],...product}
    return rows
  },[bom,productOverrides])
  const {preferences,updatePreferences}=useUserPreferences()
  const [showcase,setShowcase]=useState(false)
  const [inspectWiring,setInspectWiring]=useState(false)
  const [visibility,setVisibility]=useState({architecture:true,devices:true,wiring:true,roof:showRoof})
  const [exportError,setExportError]=useState('')
  const [revealed,setRevealed]=useState(false)
  const renderer=useRef(null)
  const internalControls=useRef(null)
  const cameraControls=controlsRef || internalControls
  const wallMode=revealed ? 'xray' : preferences.studioWalls === 'xray' ? 'xray' : 'full'
  const grid=preferences.studioGrid ?? false
  const selectedDevice=scene?.symbols?.find(s=>s.id===selectedSymbolId)
  const selectedPosition=selectedDevice && devicePlacement(selectedDevice,scene,selectedDevice.presentation?.family || 'unknown').position
  const technical=!showcase || inspectWiring
  async function exportImage() {
    try { await savePicture(renderer.current,`${projectLabel} · Planning visualization`);setExportError('') }
    catch {setExportError('Image export failed. Try again in a WebGL-enabled browser.')}
  }
  function selectSymbol(id,event) {
    onSelectSymbol?.(id,event)
    if (event?.shiftKey || event?.nativeEvent?.shiftKey) return
    const symbol=scene?.symbols?.find(item=>item.id===id)
    if (!symbol) return
    const family=symbol.presentation?.family || 'unknown'
    const placement=devicePlacement(symbol,scene,family)
    const unit=scene.unitsPerMeter ?? 1
    const normal=[Math.sin(placement.rotation),Math.cos(placement.rotation)]
    const approach=placement.mount==='wall' ? [normal[0]*1.1+normal[1]*.18,.18,normal[1]*1.1-normal[0]*.18]
      : placement.mount==='ceiling' ? [.8,-.7,.8] : [1,.8,1]
    const distance=(['linear-light','troffer'].includes(family)?2:family==='panel'?1.4:.85)*unit
    cameraControls.current?.focus(placement.position,distance,approach)
  }
  return (
    <StudioCanvas className="viewer-3d-canvas" controlsRef={cameraControls} onControlsReady={onControlsReady} onCreated={state=>{renderer.current=state}}
      scene={scene} products={products} visibility={visibility} wallMode={wallMode} grid={grid} technical={technical} routeSegments={routeSegments} inspectUnderground={inspectUnderground || inspectWiring}
      selectedSymbolId={showcase ? null : selectedSymbolId} onSelectSymbol={showcase ? undefined : selectSymbol} presentations={presentations}>
      <ViewportFullscreenButton />
      <div className="ved-studio-toolbar" aria-label="3D Studio controls">
        <div role="group" aria-label="Presentation mode">
          <button type="button" aria-pressed={!showcase} onClick={()=>setShowcase(false)}>Design</button>
          <button type="button" aria-pressed={showcase} onClick={()=>setShowcase(true)}>Showcase</button>
        </div>
        <div role="group" aria-label="Studio camera">
          <select aria-label="Camera preset" defaultValue="isometric" onChange={e=>cameraControls.current?.[e.target.value]?.()}>
            <option value="isometric">Isometric</option><option value="top">Top</option><option value="front">Front</option>
          </select>
          <button type="button" onClick={()=>cameraControls.current?.fit()}>Fit model</button>
          {selectedDevice && <button type="button" onClick={()=>cameraControls.current?.focus(selectedPosition)}>Focus selection</button>}
        </div>
        <details><summary>Visibility</summary><div className="ved-studio-visibility">
          <label>Walls<select aria-label="Studio wall visibility" value={wallMode} onChange={e=>{setRevealed(false);updatePreferences({studioWalls:e.target.value})}}><option value="full">Full walls</option><option value="xray">X-ray walls</option></select></label>
          {Object.entries(visibility).map(([key,value])=><label key={key}><input type="checkbox" checked={value} onChange={e=>setVisibility(v=>({...v,[key]:e.target.checked}))}/>{key==='roof' ? 'Illustrative ceiling' : key}</label>)}
          <label><input type="checkbox" checked={grid} onChange={e=>updatePreferences({studioGrid:e.target.checked})}/>Grid</label>
        </div></details>
        {showcase && <><button type="button" aria-pressed={inspectWiring} onClick={()=>setInspectWiring(v=>!v)}>Inspect wiring</button><button type="button" onClick={exportImage}>Export PNG</button></>}
      </div>
      {exportError && <p className="ved-studio-notice" role="alert">{exportError}</p>}
      {technical && visibility.wiring && <div className="ved-studio-legend" aria-label="Wiring legend"><span>● Ceiling / service</span><span>● Under floor</span><span>● Unresolved</span><small>Display thickness only</small></div>}
      {!showcase && selectedDevice && <aside className="ved-studio-inspector" aria-label="Selected device">
        <strong>{selectedDevice.presentation?.label || selectedDevice.classification?.name || selectedDevice.id}</strong>
        <small title="Illustrative visual only. The priced product and connection terminals are unchanged; a procedural preview is used if loading fails.">{studioAsset(selectedDevice,products[selectedSymbolId])?.status || 'Representative model'}</small>
        {products[selectedSymbolId] ? <><span>{products[selectedSymbolId].client_product_name || products[selectedSymbolId].material_name || 'No priced product assigned'}</span>
          <small>{products[selectedSymbolId].unit_price!=null ? `${products[selectedSymbolId].currency || ''} ${products[selectedSymbolId].unit_price} / ${displayUnit(products[selectedSymbolId].unit)}` : 'Price unavailable'} · backend takeoff</small></> : <small>Price details unavailable for this view.</small>}
        <button type="button" onClick={()=>setRevealed(v=>!v)}>{revealed ? 'Restore walls' : 'Reveal through walls'}</button>
      </aside>}
      <details className="studio-navigation-help"><summary>Navigation <span>Left drag to orbit</span></summary><p>Left-drag orbit · right-drag look · middle-drag pan · scroll zoom. Click the scene, then use WASD / arrows to move, Q/E to descend/rise, Shift to move faster. Click without dragging to select.</p></details>
    </StudioCanvas>
  )
}
