import { Circle, Group, Layer, Line, Rect } from 'react-konva'
import { CanvasLabel } from '../CanvasLabel.jsx'
import { CanvasMeasurements } from '../CanvasMeasurements.jsx'
import { drawingRegionFromPoints } from '../drawingRegion.js'
import { RulerOverlay } from '../InteractiveRuler.jsx'
import { LegendDeviceGlyph } from '../LegendDeviceGlyph.jsx'
import { OpeningGhost } from '../OpeningMarks.jsx'
import { formatWallMeasure } from '../wallMeasurements.js'
import { wiringAppearance } from '../wiringAppearance.js'
import { wiringTargetLabel } from '../wiringTargetLabel.js'
import { roomPoints } from './canvasPoints.js'
import { FurnitureGhost } from './FurnitureLayer.jsx'

/** What the tool in use shows. Its clear sheet on top catches the clicks, so nothing below is chosen by accident. */
export function ToolLayers({
  tool, wireVertices, scale, layers, draft, scaleMeters, wallUnit, wireSnapPreview, activeWireTarget,
  presentations, width, height, setPlacementPointer, ghost, hand, meter, placementPointer, mark, deviceSnap, snap,
  drawingStart, effectivePoint, drawingWireMethod, mousePos, openingPlace, thicknessOf, regionAnchor, pointing,
  analysisRegion, ruler, rulerState, image, savedRuler, rulerStatus, measureAt, setRulerState,
}) {
  return (
    <>
      <Layer listening={false}>
        {tool==='wire' && wireVertices.length>1 && <Line name="wire-committed-preview" points={roomPoints(wireVertices.map(v=>v.point))}
          stroke="#ff7a45" strokeWidth={2/scale} lineCap="round" lineJoin="round" />}
        {layers.dimensions && <CanvasMeasurements walls={draft.walls} scale={scale} pixelsPerMeter={scaleMeters} unit={wallUnit} />}
      </Layer>
      <Layer>
        {wireSnapPreview && <Group listening={false}>
          <Circle name="wire-device-magnet" x={wireSnapPreview.point.x} y={wireSnapPreview.point.y}
            radius={12 / scale} stroke="#13816c" fill="#13816c20" strokeWidth={2 / scale} />
          <CanvasLabel name="wire-target-label" x={wireSnapPreview.point.x} y={wireSnapPreview.point.y} right={16} up={22} scale={scale} color="#116c5c"
            text={`${activeWireTarget ? 'Choose' : 'Let go to connect'}: ${wiringTargetLabel(wireSnapPreview,presentations)}`}/>
        </Group>}
        {tool === 'place-device' && <Rect name="device-place-hit" x={0} y={0} width={width} height={height}
          fill="rgba(0,0,0,0.001)" onMouseLeave={() => setPlacementPointer(null)} />}
        {ghost && placementPointer && <Group name="device-placement-preview"
          x={placementPointer.x} y={placementPointer.y} opacity={.7} listening={false}>
          <LegendDeviceGlyph legendId={ghost.legendId} artworkSrc={ghost.artworkSrc} mark={ghost.mark} color="#13816c" scale={scale} />
        </Group>}
        {hand?.center && placementPointer && <FurnitureGhost hand={hand} meter={meter} width={width} height={height}/>}
        {tool === 'select' && deviceSnap && <Group listening={false}>
          <Circle name="device-wire-snap-preview" x={deviceSnap.point.x} y={deviceSnap.point.y}
            radius={10 / scale} stroke="#13816c" strokeWidth={2 / scale} />
          <CanvasLabel x={deviceSnap.point.x} y={deviceSnap.point.y} right={14} up={22} scale={scale} color="#116c5c"
            text={deviceSnap.kind === 'wall' ? 'Let go to put it on the wall' : 'Let go to join the end of the wire'}/>
        </Group>}
        {tool === 'draw' && <Rect name="wall-draw-hit" x={0} y={0} width={width} height={height}
          fill="rgba(0,0,0,0.001)" />}
        {tool === 'wire' && <Rect name="wiring-draw-hit" x={0} y={0} width={width} height={height}
          fill="rgba(0,0,0,0.001)" />}
        {tool === 'wire' && drawingStart && <Line name="wiring-draw-preview"
          points={[drawingStart.x, drawingStart.y, effectivePoint.x, effectivePoint.y]}
          listening={false} stroke={wiringAppearance({ installation_method: drawingWireMethod }).color}
          strokeWidth={2 / scale}
          dash={drawingWireMethod === 'concealed_under_floor' ? [8 / scale, 5 / scale] : undefined} />}
        {tool === 'wire' && snap.snapped && <>
          <Circle name="wiring-magnet" x={snap.x} y={snap.y} radius={8 / scale}
            stroke="#13816c" fill="#13816c20" strokeWidth={2 / scale} listening={false} />
          <CanvasLabel x={snap.x} y={snap.y} right={12} up={22} scale={scale} color="#116c5c" text={snap.kind === 'device' ? 'On the device' : 'On the wire'}/>
        </>}
        {tool === 'wire' && snap.ambiguous && <CanvasLabel x={mousePos.x} y={mousePos.y} right={12} up={22} scale={scale} color="#9a3d1e" text="Several wires meet here. Click along the one you mean."/>}
        {tool === 'opening' && placementPointer && <OpeningGhost place={openingPlace} point={placementPointer} thickness={openingPlace ? thicknessOf(draft.walls.find(wall => wall.id === openingPlace.wallId)) : 0} scale={scale} pixelsPerMeter={scaleMeters} unit={wallUnit}/>}
        {['room', 'move', 'opening', 'furniture'].includes(tool) && <Rect name={`${tool}-hit`} x={0} y={0} width={width} height={height} fill="rgba(0,0,0,0.001)" onMouseLeave={tool === 'furniture' ? () => setPlacementPointer(null) : undefined}/>}
        {tool === 'room' && regionAnchor && (() => {
          const size = { width: Math.abs(effectivePoint.x - regionAnchor.x), height: Math.abs(effectivePoint.y - regionAnchor.y) }, corner = { x: Math.min(effectivePoint.x, regionAnchor.x), y: Math.min(effectivePoint.y, regionAnchor.y) }
          return <><Rect name="room-draw-preview" {...corner} {...size} listening={false} fill="rgba(37,99,235,0.08)" stroke="#2563eb" strokeWidth={2 / scale} dash={[7 / scale, 5 / scale]}/>
            <CanvasLabel name="room-draw-size" x={corner.x} y={corner.y} right={8} up={-8} scale={scale} text={`${formatWallMeasure(size.width, scaleMeters, wallUnit)} × ${formatWallMeasure(size.height, scaleMeters, wallUnit)}`}/></>
        })()}
        {mark && pointing && <Group name="keyboard-mark" {...effectivePoint} listening={false}>{[[-14, 0, 14, 0], [0, -14, 0, 14]].map(line => <Line key={line.join()} points={line.map(value => value / scale)} stroke="#c94e28" strokeWidth={2 / scale}/>)}<Circle radius={7 / scale} stroke="#c94e28" strokeWidth={2 / scale}/></Group>}
        {tool === 'region' && <Rect name="drawing-region-hit" x={0} y={0} width={width} height={height}
          fill="rgba(0,0,0,0.001)" />}
        {(analysisRegion || (tool === 'region' && regionAnchor)) && (() => {
          const region = tool === 'region' && regionAnchor
            ? drawingRegionFromPoints(regionAnchor, mousePos, width, height) : analysisRegion
          return region && <Rect name="drawing-region-outline" {...region} listening={false}
            stroke="#0284c7" strokeWidth={2 / scale}
            fill="rgba(2,132,199,0.08)" dash={[8 / scale, 5 / scale]} />
        })()}
      </Layer>
      {tool==='ruler' && <Layer>
        <Rect x={0} y={0} width={width} height={height} fill="rgba(0,0,0,0.001)"/>
        {(rulerState?.image===image || savedRuler) && <RulerOverlay points={ruler.points} pixelsPerMeter={scaleMeters} scale={scale} width={width} height={height}
          disabled={rulerStatus?.status==='saving'} measuring={Boolean(regionAnchor)} place={measureAt} onChange={points=>setRulerState({...ruler,points})}/>}
      </Layer>}
    </>
  )
}
