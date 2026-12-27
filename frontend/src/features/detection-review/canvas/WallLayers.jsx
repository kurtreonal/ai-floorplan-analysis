import { useMemo, useState } from 'react'
import { Circle, Group, Layer, Line } from 'react-konva'
import { buildWallTopology } from '../../../geometry/wallTopology.js'
import { CanvasLabel } from '../CanvasLabel.jsx'
import { OpeningMarks } from '../OpeningMarks.jsx'
import { WALL_APPEARANCE as wallStyle } from '../wallAppearance.js'
import { wallPointerTarget } from '../wallDrawing.js'
import { constrainPoint, wallMidpoint } from '../wallEditorUtils.js'
import { formatWallMeasure, wallMeasurements } from '../wallMeasurements.js'
import { isSelected } from '../workspaceSelection.js'
import { roomPoints } from './canvasPoints.js'

/** The place for the length of a wall: above it, or to the right of an upright one. */
function besideWall({ start, end }, middle, text, scale) {
  const turn = start.x <= end.x ? 1 : -1, length = Math.hypot(end.x - start.x, end.y - start.y) || 1
  const across = turn * (end.y - start.y) / length, up = -turn * (end.x - start.x) / length
  return { x: middle.x + across * (14 + text.length * 4) / scale, y: middle.y + up * 18 / scale }
}

/** The walls with their doors and windows. */
export function WallLayer({
  layers, draft, selected, scaleMeters, wallUnit, onUpdateWall, multiple, isShiftHeld, movingWalls, isSpaceHeld,
  preferences, scale, tool, onDeleteWall, onSelect, openings, thicknessOf, readOnlyPresentation, onUpdateOpening,
}) {
  const wallFootprints=useMemo(()=>new Map(buildWallTopology(draft.walls.map(w=>({...w,
    thickness:scaleMeters>0&&w.thickness_meters ? w.thickness_meters*scaleMeters : w.estimated_thickness_pixels||w.thickness_pixels||12}))).walls.map(w=>[w.id,w])),[draft.walls,scaleMeters])
  const [hoveredWall, setHoveredWall] = useState(null)
  const wallLabels=useMemo(()=>wallMeasurements(draft.walls,w=>scaleMeters>0&&w.thickness_meters ? w.thickness_meters*scaleMeters : w.estimated_thickness_pixels??12),[draft.walls,scaleMeters])

  return (
    <Layer>
      {layers.walls && draft.walls.filter(wall => wall.disposition !== 'rejected').map((wall) => {
        const wallSelected = isSelected(selected,'wall',wall.id)
        const isRejected = wall.disposition === 'rejected'
        const length = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y)
        const label=wallLabels.get(wall.id)
        const mid = label?.center || wallMidpoint(wall.start, wall.end)
        const dimText = formatWallMeasure(label?.length??length,scaleMeters,wallUnit)
        const highlighted=wallSelected||hoveredWall===wall.id

        return (
          <Group
            key={wall.id}
            draggable={Boolean(onUpdateWall) && !multiple && !isShiftHeld && movingWalls && wallSelected && !isSpaceHeld}
            onMouseEnter={()=>setHoveredWall(wall.id)}
            onMouseLeave={()=>setHoveredWall(null)}
            onDragEnd={(e) => {
              e.cancelBubble = true
              let dx = e.target.x()
              let dy = e.target.y()
              if(preferences.snapping&&!e.evt?.altKey) {
                const raw={x:wall.start.x+dx,y:wall.start.y+dy}
                const target=wallPointerTarget(raw,draft.walls,{scale:scale,excludeWallId:wall.id})
                if(target.snapped){dx=target.point.x-wall.start.x;dy=target.point.y-wall.start.y}
              }
              e.target.position({ x: 0, y: 0 })
              if (onUpdateWall) {
                onUpdateWall({
                  ...wall,
                  start: {
                    x: wall.start.x + dx,
                    y: wall.start.y + dy,
                  },
                  end: {
                    x: wall.end.x + dx,
                    y: wall.end.y + dy,
                  },
                },{detach:Boolean(e.evt?.altKey)})
              }
            }}
            onClick={(e) => {
              e.cancelBubble = true
              if (tool === 'delete') {
                onDeleteWall?.(wall.id)
              } else {
                onSelect?.({ kind: 'wall', id: wall.id },e)
              }
            }}
            onTap={(e) => {
              e.cancelBubble = true
              if (tool === 'delete') {
                onDeleteWall?.(wall.id)
              } else {
                onSelect?.({ kind: 'wall', id: wall.id },e)
              }
            }}
          >
            {!isRejected && layers.wallFootprints && <>
              {(wallFootprints.get(wall.id)?.footprints||[]).map((poly,i)=><Line key={`body-${i}`}
                points={roomPoints(poly)} closed fill={highlighted?wallStyle.active:wallStyle.normal}
                strokeWidth={0} hitStrokeWidth={12/scale} />)}
              {(wallFootprints.get(wall.id)?.boundary||[]).map((edge,i)=><Line key={`edge-${i}`}
                points={roomPoints(edge)} stroke={highlighted?wallStyle.active:wallStyle.edge}
                strokeWidth={1/scale} listening={false} />)}
            </>}
            {!isRejected && !layers.wallFootprints && tool === 'draw' &&
              (wallFootprints.get(wall.id)?.boundary||[]).map((edge,i)=><Line key={`outline-${i}`}
                points={roomPoints(edge)} stroke={highlighted?wallStyle.active:wallStyle.edge}
                strokeWidth={wallStyle.edgeWidth/scale} listening={false} />)}

            {/* Inner Centerline */}
            <Line
              points={[wall.start.x, wall.start.y, wall.end.x, wall.end.y]}
              name={`wall-centerline-${wall.id}`}
              stroke={isRejected||highlighted&&tool==='delete' ? wallStyle.delete : highlighted ? wallStyle.active : wallStyle.normal}
              strokeWidth={(highlighted ? wallStyle.activeWidth : wallStyle.width) / scale}
              hitStrokeWidth={12 / scale}
              lineCap="butt"
              dash={isRejected ? [4 / scale, 4 / scale] : []}
            />

            {/* Measurements belong to the selected wall, not the editing tool. */}
            {!isRejected && wallSelected && (
              <CanvasLabel name={`wall-description-${wall.id}`} {...besideWall(wall,mid,dimText,scale)} up={8} centered scale={scale} text={dimText}/>
            )}
          </Group>
        )
      })}
      {layers.openings !== false && <OpeningMarks openings={openings} walls={draft.walls} thicknessOf={thicknessOf} scale={scale} pixelsPerMeter={scaleMeters} unit={wallUnit}
        selected={selected} single={!multiple} ready={movingWalls && !isSpaceHeld && !readOnlyPresentation} onSelect={onSelect} onUpdate={onUpdateOpening}/>}
    </Layer>
  )
}

/** The two ends of the chosen wall, to make it longer or turn it. */
export function WallHandles({
  layers, multiple, selected, draft, scale, onUpdateWall, movingWalls, isSpaceHeld, stageRef, getSourcePoint,
  isShiftHeld,
}) {
  return (
    <Layer>
      {layers.walls && !multiple && selected?.kind === 'wall' && draft.walls
        .filter((wall) => wall.id === selected.id && wall.disposition !== 'rejected')
        .map((wall) => (
          <Group key={`handles-${wall.id}`}>
            {/* Start Point Handle */}
            <Circle
              x={wall.start.x}
              y={wall.start.y}
              radius={7 / scale}
              fill={wallStyle.active}
              stroke="#ffffff"
              strokeWidth={2 / scale}
              draggable={Boolean(onUpdateWall) && movingWalls && !isSpaceHeld}
              onDragMove={(e) => {
                e.cancelBubble = true
                const stage = stageRef.current
                const point = getSourcePoint(stage)
                if (!point) return
                const next = wallPointerTarget(point,draft.walls,{scale:scale,anchor:wall.end,excludeWallId:wall.id,shift:isShiftHeld}).point
                e.target.position(next)
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true
                const stage = stageRef.current
                const point = getSourcePoint(stage)
                if (!point || !onUpdateWall) return
                let next = wallPointerTarget(point,draft.walls,{scale:scale,anchor:wall.end,excludeWallId:wall.id,shift:isShiftHeld}).point
                if (isShiftHeld) {
                  next = constrainPoint(wall.end, next, true)
                }
                e.target.position(next)
                onUpdateWall({ ...wall, start: next },{detach:Boolean(e.evt?.altKey)})
              }}
            />

            {/* End Point Handle */}
            <Circle
              x={wall.end.x}
              y={wall.end.y}
              radius={7 / scale}
              fill={wallStyle.active}
              stroke="#ffffff"
              strokeWidth={2 / scale}
              draggable={Boolean(onUpdateWall) && movingWalls && !isSpaceHeld}
              onDragMove={(e) => {
                e.cancelBubble = true
                const stage = stageRef.current
                const point = getSourcePoint(stage)
                if (!point) return
                const next = wallPointerTarget(point,draft.walls,{scale:scale,anchor:wall.start,excludeWallId:wall.id,shift:isShiftHeld}).point
                e.target.position(next)
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true
                const stage = stageRef.current
                const point = getSourcePoint(stage)
                if (!point || !onUpdateWall) return
                let next = wallPointerTarget(point,draft.walls,{scale:scale,anchor:wall.start,excludeWallId:wall.id,shift:isShiftHeld}).point
                if (isShiftHeld) {
                  next = constrainPoint(wall.start, next, true)
                }
                e.target.position(next)
                onUpdateWall({ ...wall, end: next },{detach:Boolean(e.evt?.altKey)})
              }}
            />
          </Group>
        ))}
    </Layer>
  )
}

/** The wall being drawn, and where it catches on. */
export function WallPreview({
  tool, snap, effectivePoint, scale, drawingStart, scaleMeters, wallUnit,
}) {
  return (
    <Layer listening={false}>
      {tool==='draw' && snap.guides?.map((guide,index)=><Line key={`alignment-${index}`}
        points={roomPoints([guide.from,effectivePoint])} stroke={wallStyle.active}
        dash={[4/scale,4/scale]} strokeWidth={1/scale} />)}
      {tool === 'draw' && drawingStart && (
        <Group>
          {/* Live Wall Preview */}
          <Line
            points={[drawingStart.x, drawingStart.y, effectivePoint.x, effectivePoint.y]}
            stroke={wallStyle.active}
            strokeWidth={wallStyle.activeWidth / scale}
            lineCap="butt"
          />
          <Line
            points={[drawingStart.x, drawingStart.y, effectivePoint.x, effectivePoint.y]}
            stroke={wallStyle.active}
            strokeWidth={wallStyle.activeWidth / scale}
          />
          {/* Start Point Dot */}
          <Circle
            x={drawingStart.x}
            y={drawingStart.y}
            radius={wallStyle.cornerRadius / scale}
            fill={wallStyle.active}
            stroke="#ffffff"
            strokeWidth={2 / scale}
          />
          {/* Dimension label on live wall */}
          {Math.hypot(effectivePoint.x - drawingStart.x, effectivePoint.y - drawingStart.y) > 15 && (
            <CanvasLabel x={(drawingStart.x + effectivePoint.x) / 2} y={(drawingStart.y + effectivePoint.y) / 2} up={26} centered scale={scale}
              text={`${formatWallMeasure(
                Math.hypot(effectivePoint.x - drawingStart.x, effectivePoint.y - drawingStart.y),
                scaleMeters,
                wallUnit,
              )}`}/>
          )}
        </Group>
      )}

      {/* Snapping Indicator Circle */}
      {(tool === 'draw' || tool === 'move') && snap.snapped && (
        <Circle
          x={snap.x}
          y={snap.y}
          radius={wallStyle.cornerRadius / scale}
          stroke={wallStyle.active}
          strokeWidth={2.5 / scale}
          fill={wallStyle.active}
        />
      )}
    </Layer>
  )
}
