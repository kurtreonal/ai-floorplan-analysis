import { useEffect, useMemo, useRef, useState } from 'react'
import { drawingBounds, fitCanvas, focusCanvasItem } from '../detectionCanvasGeometry.js'
import { sheetGeometry } from '../sheetGeometry.js'

/** What part of the plan shows: the size of the canvas, zoom, moving about, and going to an item that was asked for. */
export function useCanvasView({ active, draft, width, height, sheetContext, sheetModel, focusRequest, readOnlyPresentation }) {
  const containerRef = useRef(null)
  const stageRef = useRef(null)
  const [containerSize, setContainerSize] = useState({ width: 900, height: 600 })
  const paperFrame=sheetGeometry(width,height,sheetContext,sheetModel?.values)
  const contentFrame=useMemo(()=>readOnlyPresentation ? drawingBounds(draft,width,height) : {x:0,y:0,width,height},[readOnlyPresentation,draft,width,height])
  const defaultFit = (() => {
    if (!width || !height || !containerSize.width || !containerSize.height) {
      return { scale: 1, x: 0, y: 0 }
    }
    // The editor keeps room for its floating tools; a drawing to look at fills its box.
    const [left, top, sides, ends] = readOnlyPresentation ? [28, 28, 56, 56] : containerSize.width <= 900 ? [16, 132, 32, 300] : containerSize.width <= 1290 ? [84, 136, 168, 214] : [84, 86, 168, 164]
    const availableWidth = Math.max(64,containerSize.width-sides)
    const availableHeight = Math.max(64,containerSize.height-ends)
    const frame=readOnlyPresentation ? contentFrame:paperFrame
    const fit = fitCanvas(frame.width, frame.height, availableWidth, availableHeight)
    const initialX = Math.round(left+(availableWidth-fit.width)/2-frame.x*fit.scale)
    const initialY = Math.round(top+(availableHeight-fit.height)/2-frame.y*fit.scale)
    return { scale: fit.scale, x: initialX, y: initialY }
  })()

  const [userTransform, setUserTransform] = useState(null)
  const stageTransform = userTransform || defaultFit
  const stageNow = useRef(stageTransform)
  useEffect(() => { stageNow.current = stageTransform })
  const focusedRequest = useRef(null)
  useEffect(() => {
    if (!active || !focusRequest || focusedRequest.current === focusRequest) return
    const frame = requestAnimationFrame(() => {
      const container = containerRef.current
      if (!container) return
      const bounds = container.getBoundingClientRect()
      let right = containerSize.width - 40
      // Keep the item in the part of the drawing that no card covers.
      const card = container.closest('.plan-editor')?.querySelector('[data-editor-card]')?.getBoundingClientRect()
      if (card && card.left > bounds.left + 200 && card.left < bounds.right) right = Math.min(right, card.left - bounds.left - 24)
      const transform = focusCanvasItem(draft, focusRequest, { x: 72, y: 92,
        width: Math.max(64, right - 72), height: Math.max(64, containerSize.height - 160) }, stageNow.current)
      if (transform) focusedRequest.current = focusRequest
      if (transform && transform !== stageNow.current) setUserTransform(transform)
    })
    return () => cancelAnimationFrame(frame)
  }, [active, focusRequest, draft, containerSize.width, containerSize.height])

  // Measure container dimensions
  useEffect(() => {
    const element = containerRef.current
    if (!element) return undefined
    const update = () => {
      const w = Math.max(1, element.clientWidth || 900)
      const h = Math.max(1, element.clientHeight || 600)
      setContainerSize({ width: w, height: h })
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Zoom with mouse wheel centered on pointer
  function handleWheel(event) {
    // A drawing to look at is part of a page that scrolls, so there the wheel zooms only with Ctrl.
    if (readOnlyPresentation && !event.evt.ctrlKey && !event.evt.metaKey) return
    event.evt.preventDefault()
    const stage = stageRef.current
    if (!stage) return
    const pointer = stage.getPointerPosition()
    if (!pointer) return

    const oldScale = stageTransform.scale
    const zoomFactor = event.evt.deltaY < 0 ? 1.1 : 0.909
    const newScale = Math.min(8, Math.max(0.1, oldScale * zoomFactor))

    const newX = pointer.x - (pointer.x - stageTransform.x) * (newScale / oldScale)
    const newY = pointer.y - (pointer.y - stageTransform.y) * (newScale / oldScale)

    setUserTransform({ scale: newScale, x: newX, y: newY })
  }

  // Fit to screen helper (resets user transform back to default fit)
  const handleFit = () => setUserTransform(null)
  // Zoom by step helper (+ or -)
  const handleZoomStep = (factor) => {
    const center = { x: containerSize.width / 2, y: containerSize.height / 2 }
    const oldScale = stageTransform.scale
    const newScale = Math.min(8, Math.max(0.1, oldScale * factor))
    const newX = center.x - (center.x - stageTransform.x) * (newScale / oldScale)
    const newY = center.y - (center.y - stageTransform.y) * (newScale / oldScale)
    setUserTransform({ scale: newScale, x: newX, y: newY })
  }

  // Holding the right button down moves the plan, whatever tool is in use.
  const panGesture = useRef(null)
  const [rightPanning, setRightPanning] = useState(false)
  const panHandlers = {
    onContextMenu: event => event.preventDefault(),
    onPointerDownCapture: event => {
      if (event.button !== 2) return
      event.preventDefault(); event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      panGesture.current = {x:event.clientX, y:event.clientY, transform:stageTransform}
      setRightPanning(true)
    },
    onPointerMoveCapture: event => {
      if (!panGesture.current) return
      event.preventDefault(); event.stopPropagation()
      const {x,y,transform} = panGesture.current
      setUserTransform({...transform, x:transform.x+event.clientX-x, y:transform.y+event.clientY-y})
    },
    onPointerUpCapture: event => {
      if (!panGesture.current) return
      event.preventDefault(); event.stopPropagation()
      panGesture.current = null; setRightPanning(false)
      event.currentTarget.releasePointerCapture(event.pointerId)
    },
    onPointerCancel: () => { panGesture.current = null; setRightPanning(false) },
  }

  return { containerRef, stageRef, containerSize, paperFrame, stageTransform, setUserTransform, handleWheel, handleFit, handleZoomStep, rightPanning, panHandlers }
}
