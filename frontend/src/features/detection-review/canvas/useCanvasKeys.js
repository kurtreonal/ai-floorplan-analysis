import { useEffect } from 'react'
import { selectionItems } from '../workspaceSelection.js'

/** The keys of the plan: Escape stops, Delete removes, Shift keeps a line straight and Space moves the plan. */
export function useCanvasKeys({
  active, activeWireTarget, setPendingWireTarget, tool, setWireSession, editingSession, wireVertices,
  onDrawingPendingChange, onAddWire, onToolChange, setDrawingAnchor, setPlacementPointer, setIsShiftHeld,
  setIsSpaceHeld, wireDrag, setWireDeviceSnap, regionAnchor, setRegionStart, drawingStart, setDeviceSnap,
  onSelect, selected, onDeleteWall, onDeleteSymbol, onDeleteOpening, onDeleteFurniture, grip,
}) {
  useEffect(() => {
    if (!active) return
    function handleKeyDown(event) {
      // This Escape has just closed a window on top, so the tool and the selection stay.
      if (event.key === 'Escape' && event.defaultPrevented) return
      if (event.key === 'Escape' && activeWireTarget) {
        event.preventDefault()
        setPendingWireTarget(null)
        return
      }
      if (tool==='wire' && ['Enter','Escape','Backspace'].includes(event.key)) {
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName) || event.target?.isContentEditable) return
        event.preventDefault()
        if (event.key==='Backspace') {setWireSession({session:editingSession,vertices:wireVertices.slice(0,-1)});onDrawingPendingChange?.(wireVertices.length>1)}
        else {
          if (wireVertices.length>=2 && onAddWire?.(wireVertices.map(v=>v.point),wireVertices)===false) return
          setWireSession(null)
          onDrawingPendingChange?.(false)
          if(event.key==='Escape')onToolChange?.('select')
        }
        return
      }
      if(event.key==='Escape'&&tool==='draw') {
        setDrawingAnchor(null);onToolChange?.('select');return
      }
      if (event.key === 'Escape' && tool === 'place-device') {
        setPlacementPointer(null)
        onToolChange?.('select')
        return
      }
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName)) return
      if (event.key === 'Shift') setIsShiftHeld(true)
      if (event.code === 'Space') { event.preventDefault(); setIsSpaceHeld(true) }
      if (event.key === 'Escape') {
        if (grip.current) { grip.current.stop(); return }
        if (wireDrag.current) {
          const drag = wireDrag.current
          drag.cancelled = true
          drag.target.stopDrag?.()
          drag.target.position(drag.point)
          setWireDeviceSnap(null)
          return
        }
        if (regionAnchor) {
          setRegionStart(null)
        } else if (drawingStart) {
          setDrawingAnchor(null)
          if (tool === 'draw') onToolChange?.('select')
        } else if (tool !== 'select') {
          setPlacementPointer(null)
          setDeviceSnap(null)
          onToolChange?.('select')
        } else {
          onSelect?.(null)
        }
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectionItems(selected).length>1) return
        if (tool === 'region' || tool === 'ruler') return
        if (selected?.kind === 'wall' && onDeleteWall) {
          event.preventDefault()
          onDeleteWall(selected.id)
        } else if (['symbol', 'proposal'].includes(selected?.kind) && onDeleteSymbol) {
          event.preventDefault()
          onDeleteSymbol(selected.id)
        } else if (selected?.kind === 'opening' && onDeleteOpening) {
          event.preventDefault()
          onDeleteOpening(selected.id)
        } else if (selected?.kind === 'furniture' && onDeleteFurniture) {
          event.preventDefault()
          onDeleteFurniture(selected.id)
        }
      }
    }
    function handleKeyUp(event) {
      if (event.key === 'Shift') setIsShiftHeld(false)
      if (event.code === 'Space') setIsSpaceHeld(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [active,drawingStart, regionAnchor, tool, selected, onSelect, onDeleteWall, onDeleteSymbol, onDeleteOpening, onDeleteFurniture, onToolChange, wireVertices, editingSession,onAddWire,onDrawingPendingChange,activeWireTarget,
    setDeviceSnap, setDrawingAnchor, setIsShiftHeld, setIsSpaceHeld, setPendingWireTarget, setPlacementPointer, setRegionStart, setWireDeviceSnap, setWireSession, wireDrag, grip])
}
