import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Image as KonvaImage, Layer, Rect, Stage, Transformer } from 'react-konva'
import { boxFromPoints, clampBox, fitView, MAXIMUM_ZOOM, MINIMUM_BOX, stageToSource, zoomAt } from './labellingGeometry.js'

const VIEW_HEIGHT = 640
const COLORS = { symbol: '#2563eb', ignore: '#6b7280', problem: '#dc2626', draft: '#c2410c', suggestion: '#d97706' }

// Source-pixel labelling canvas. Wheel zooms; dragging empty canvas pans in
// select mode or while Space is held; draw modes create a box per drag.
// Detector suggestions draw as dashed amber boxes under the labels; clicking
// one selects it. The parent drives keyboard zoom/fit/cancel/focus through `ref`.
export function LabellingCanvas({ ref, image, imageWidth, imageHeight, items, selectedId, mode, readOnly,
  panHeld = false, problemIds = new Set(), suggestions = [], selectedSuggestionId = null, onSelectSuggestion,
  onSelect, onCreate, onChange }) {
  const containerRef = useRef(null)
  const transformerRef = useRef(null)
  const nodes = useRef(new Map())
  const [viewWidth, setViewWidth] = useState(900)
  const [fitToken, setFitToken] = useState(0)
  const [userView, setUserView] = useState(null)
  const [draft, setDraft] = useState(null)
  // A new page, canvas width or fit request resets to the fitted view.
  const fitKey = `${imageWidth}x${imageHeight}x${viewWidth}x${fitToken}`
  const fitted = useMemo(() => fitView(imageWidth, imageHeight, viewWidth, VIEW_HEIGHT),
    [imageWidth, imageHeight, viewWidth])
  const view = userView?.key === fitKey ? userView.view : fitted
  const setView = (next) => setUserView({ key: fitKey, view: typeof next === 'function' ? next(view) : next })
  const panning = mode === 'select' || panHeld || readOnly

  useImperativeHandle(ref, () => ({
    zoomBy: (factor) => setView((current) => zoomAt(current, { x: viewWidth / 2, y: VIEW_HEIGHT / 2 }, factor)),
    fit: () => { setUserView(null); setFitToken((value) => value + 1) },
    cancelDraft: () => setDraft(null),
    // Centre a source-pixel box, zooming in to at least 1:1 so it is readable.
    focusOn: (box) => setView((current) => {
      const scale = Math.min(Math.max(current.scale, 1), MAXIMUM_ZOOM)
      return { scale, x: viewWidth / 2 - (box.x + box.width / 2) * scale, y: VIEW_HEIGHT / 2 - (box.y + box.height / 2) * scale }
    }),
  }))

  useEffect(() => {
    const element = containerRef.current
    if (!element) return undefined
    const update = () => setViewWidth(Math.max(320, element.clientWidth || 900))
    update()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const transformer = transformerRef.current
    if (!transformer) return
    const node = selectedId && !readOnly && mode === 'select' ? nodes.current.get(selectedId) : null
    transformer.nodes(node ? [node] : [])
    transformer.getLayer()?.batchDraw()
  }, [selectedId, items, mode, readOnly])

  const pointer = (event) => stageToSource(event.target.getStage().getPointerPosition(), view)

  function wheel(event) {
    event.evt.preventDefault()
    const position = event.target.getStage().getPointerPosition()
    setView((current) => zoomAt(current, position, event.evt.deltaY > 0 ? 1 / 1.15 : 1.15))
  }

  function down(event) {
    if (panning) {
      if (event.target === event.target.getStage() && !panHeld) onSelect(null)
      return
    }
    const start = pointer(event)
    setDraft({ start, box: boxFromPoints(start, start, imageWidth, imageHeight) })
  }

  function move(event) {
    if (!draft) return
    setDraft({ ...draft, box: boxFromPoints(draft.start, pointer(event), imageWidth, imageHeight) })
  }

  function up() {
    if (!draft) return
    const { box } = draft
    setDraft(null)
    if (box.width >= MINIMUM_BOX && box.height >= MINIMUM_BOX) onCreate(box, mode)
  }

  function commitNode(id, node) {
    const box = clampBox({ x: node.x(), y: node.y(), width: node.width() * node.scaleX(),
      height: node.height() * node.scaleY() }, imageWidth, imageHeight)
    node.scaleX(1)
    node.scaleY(1)
    node.position({ x: box.x, y: box.y })
    onChange(id, box)
  }

  const stroke = 2 / view.scale
  const cursor = panHeld ? 'grabbing' : panning ? 'grab' : 'crosshair'
  return (
    <div ref={containerRef} className="labelling-canvas" style={{ cursor }}>
      <Stage width={viewWidth} height={VIEW_HEIGHT} x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}
        draggable={panning} onWheel={wheel} onMouseDown={down} onMouseMove={move} onMouseUp={up}
        onDragEnd={(event) => { if (event.target === event.target.getStage()) setView({ ...view, x: event.target.x(), y: event.target.y() }) }}>
        <Layer listening={false}>
          {image && <KonvaImage image={image} width={imageWidth} height={imageHeight} />}
        </Layer>
        <Layer>
          {suggestions.map((suggestion) => <Rect key={suggestion.id} x={suggestion.x} y={suggestion.y}
            width={suggestion.width} height={suggestion.height} stroke={COLORS.suggestion}
            strokeWidth={(suggestion.id === selectedSuggestionId ? 3 : 1.25) * stroke}
            dash={[4 / view.scale, 3 / view.scale]}
            fill={suggestion.id === selectedSuggestionId ? 'rgba(217,119,6,0.22)' : 'rgba(217,119,6,0.05)'}
            onMouseDown={(event) => { if (mode === 'select' && !panHeld) { event.cancelBubble = true; onSelectSuggestion?.(suggestion.id) } }} />)}
          {items.map((item) => {
            const color = problemIds.has(item.id) ? COLORS.problem : COLORS[item.kind]
            return <Rect key={item.id} ref={(node) => { if (node) nodes.current.set(item.id, node); else nodes.current.delete(item.id) }}
              x={item.x} y={item.y} width={item.width} height={item.height}
              stroke={color} strokeWidth={(item.id === selectedId ? 2.5 : 1) * stroke}
              dash={item.kind === 'ignore' ? [6 / view.scale, 4 / view.scale] : undefined}
              fill={item.kind === 'ignore' ? 'rgba(107,114,128,0.18)' : item.id === selectedId ? 'rgba(37,99,235,0.18)' : 'rgba(37,99,235,0.06)'}
              draggable={mode === 'select' && !readOnly && !panHeld}
              onMouseDown={(event) => { if (mode === 'select' && !panHeld) { event.cancelBubble = true; onSelect(item.id) } }}
              onDragEnd={(event) => { event.cancelBubble = true; commitNode(item.id, event.target) }}
              onTransformEnd={(event) => commitNode(item.id, event.target)} />
          })}
          {draft && <Rect {...draft.box} stroke={COLORS.draft} strokeWidth={stroke} dash={[5 / view.scale, 3 / view.scale]} listening={false} />}
          <Transformer ref={transformerRef} rotateEnabled={false} keepRatio={false} ignoreStroke
            boundBoxFunc={(previous, next) => (next.width < MINIMUM_BOX * view.scale || next.height < MINIMUM_BOX * view.scale ? previous : next)} />
        </Layer>
      </Stage>
    </div>
  )
}
