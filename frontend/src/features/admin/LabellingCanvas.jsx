import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Image as KonvaImage, Layer, Rect, Stage, Transformer } from 'react-konva'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { boxFromPoints, clampBox, fitView, MAXIMUM_ZOOM, MINIMUM_BOX, stageToSource, zoomAt } from './labellingGeometry.js'

// A sheet is always white paper, so these colors are the same in the dark theme.
const COLORS = { symbol: '#2563eb', ignore: '#6b7280', problem: '#dc2626', draft: '#c2410c', suggestion: '#d97706', ring: '#fa8e01' }
const viewHeight = () => Math.round(Math.min(760, Math.max(360, window.innerHeight * 0.68)))

// The sheet with its boxes, in pixels of the picture. The wheel zooms; dragging moves the sheet in
// select mode or while Space is held; the drawing tools make one box per drag. Suggestions are
// dashed boxes under the others. The parent zooms, fits, cancels and focuses through `ref`.
// `children` is the line below the sheet, beside the zoom.
export function LabellingCanvas({ ref, image, imageWidth, imageHeight, items, selectedId, mode, readOnly,
  panHeld = false, problemIds = new Set(), suggestions = [], selectedSuggestionId = null, onSelectSuggestion,
  onSelect, onCreate, onChange, children }) {
  const containerRef = useRef(null)
  const transformerRef = useRef(null)
  const nodes = useRef(new Map())
  const [{ width: viewWidth, height: VIEW_HEIGHT }, setSize] = useState({ width: 900, height: 640 })
  const [fitToken, setFitToken] = useState(0)
  const [userView, setUserView] = useState(null)
  const [draft, setDraft] = useState(null)
  // A new page, canvas width or fit request resets to the fitted view.
  const fitKey = `${imageWidth}x${imageHeight}x${viewWidth}x${VIEW_HEIGHT}x${fitToken}`
  const fitted = useMemo(() => fitView(imageWidth, imageHeight, viewWidth, VIEW_HEIGHT),
    [imageWidth, imageHeight, viewWidth, VIEW_HEIGHT])
  const view = userView?.key === fitKey ? userView.view : fitted
  const setView = (next) => setUserView({ key: fitKey, view: typeof next === 'function' ? next(view) : next })
  const panning = mode === 'select' || panHeld || readOnly

  const zoomBy = (factor) => setView((current) => zoomAt(current, { x: viewWidth / 2, y: VIEW_HEIGHT / 2 }, factor))
  const fit = () => { setUserView(null); setFitToken((value) => value + 1) }
  useImperativeHandle(ref, () => ({
    zoomBy,
    fit,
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
    const update = () => { const width = Math.max(240, element.clientWidth || 900), height = viewHeight(); setSize(size => size.width === width && size.height === height ? size : { width, height }) }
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
    const least = Math.max(MINIMUM_BOX, 4 / view.scale) // A click that slips a little is not a box.
    if (box.width >= least && box.height >= least) onCreate(box, mode)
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
  const ringed = suggestions.find((one) => one.id === selectedSuggestionId) || (readOnly || mode !== 'select' ? items.find((one) => one.id === selectedId) : null)
  const cursor = panHeld ? 'grabbing' : panning ? 'grab' : 'crosshair'
  return (
    <>
    <div ref={containerRef} className="min-w-0 touch-none overflow-hidden border border-border bg-accent select-none" style={{ cursor }}>
      <Stage width={viewWidth} height={VIEW_HEIGHT} x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}
        draggable={panning} onWheel={wheel} onPointerDown={down} onPointerMove={move} onPointerUp={up}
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
            onPointerDown={(event) => { if (mode === 'select' && !panHeld) { event.cancelBubble = true; onSelectSuggestion?.(suggestion.id) } }} />)}
          {items.map((item) => {
            const color = problemIds.has(item.id) ? COLORS.problem : item.id === selectedId ? COLORS.ring : COLORS[item.kind]
            return <Rect key={item.id} ref={(node) => { if (node) nodes.current.set(item.id, node); else nodes.current.delete(item.id) }}
              x={item.x} y={item.y} width={item.width} height={item.height}
              stroke={color} strokeWidth={(item.id === selectedId ? 2.5 : 1) * stroke}
              dash={item.kind === 'ignore' ? [6 / view.scale, 4 / view.scale] : undefined}
              fill={item.kind === 'ignore' ? 'rgba(107,114,128,0.18)' : item.id === selectedId ? 'rgba(37,99,235,0.18)' : 'rgba(37,99,235,0.06)'}
              draggable={mode === 'select' && !readOnly && !panHeld}
              onPointerDown={(event) => { if (mode === 'select' && !panHeld) { event.cancelBubble = true; onSelect(item.id) } }}
              onDragEnd={(event) => { event.cancelBubble = true; commitNode(item.id, event.target) }}
              onTransformEnd={(event) => commitNode(item.id, event.target)} />
          })}
          {ringed && <Rect x={ringed.x - 3 * stroke} y={ringed.y - 3 * stroke} width={ringed.width + 6 * stroke} height={ringed.height + 6 * stroke} stroke={COLORS.ring} strokeWidth={2 * stroke} listening={false}/>}
          {draft && <Rect {...draft.box} stroke={COLORS.draft} strokeWidth={stroke} dash={[5 / view.scale, 3 / view.scale]} listening={false} />}
          <Transformer ref={transformerRef} rotateEnabled={false} keepRatio={false} ignoreStroke borderStroke={COLORS.ring} borderStrokeWidth={2} anchorStroke={COLORS.ring} anchorSize={9}
            boundBoxFunc={(previous, next) => (next.width < MINIMUM_BOX * view.scale || next.height < MINIMUM_BOX * view.scale ? previous : next)} />
        </Layer>
      </Stage>
    </div>
    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4">
      <p className="m-0 text-muted-foreground">{children}</p>
      <div role="group" aria-label="Zoom" className="flex items-center">
        <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => zoomBy(0.8)}><Icon name="minus"/></Button>
        <span className="min-w-13 text-center tabular-nums">{Math.round(view.scale * 100)}%</span>
        <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => zoomBy(1.25)}><Icon name="plus"/></Button>
        <Button variant="ghost" className="px-2.5" onClick={fit}>Whole sheet</Button>
      </div>
    </div>
    </>
  )
}
