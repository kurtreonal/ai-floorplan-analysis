import { Circle, Group, Layer, Line, Text } from 'react-konva'
import { CanvasLabel } from '../CanvasLabel.jsx'
import { roomMeasurementLabels, roomMeasurements } from '../roomMeasurements.js'
import { formatWallMeasure } from '../wallMeasurements.js'
import { roomPoints } from './canvasPoints.js'

/** The rooms with their names and sizes. What stands in the rooms, the children, goes under the names. */
export function RoomAreas({
  layers, draft, movingWalls, isSpaceHeld, selected, scale, onSelect, scaleMeters, wallUnit,
  readOnlyPresentation, children,
}) {
  return (
    <>
      <Layer>
        {layers.rooms && draft.rooms.filter(room => room.disposition !== 'rejected').map((room) => (
          <Line
            key={room.id}
            points={roomPoints(room.boundary)}
            closed
            fill="rgba(109,40,217,0.04)"
            listening={movingWalls && !isSpaceHeld}
            stroke={selected?.kind === 'room' && selected?.id === room.id ? '#2563eb' : '#a99fd4'}
            strokeWidth={selected?.kind === 'room' && selected?.id === room.id ? 4 / scale : 1 / scale}
            dash={room.disposition === 'rejected' ? [6 / scale, 4 / scale] : undefined}
            onClick={(e) => {
              e.cancelBubble = true
              onSelect?.({ kind: 'room', id: room.id })
            }}
            onTap={(e) => {
              e.cancelBubble = true
              onSelect?.({ kind: 'room', id: room.id })
            }}
          />
        ))}
      </Layer>

      {children}
      <Layer listening={false}>
        {layers.rooms && draft.rooms.filter(room=>room.disposition!=='rejected').map(room=>{
          const measurement=roomMeasurements(room.boundary,scaleMeters)
          if(!measurement)return null
          const labels=roomMeasurementLabels(measurement,wallUnit),isSelected=selected?.kind==='room' && selected.id===room.id
          return <Group key={`room-measures-${room.id}`} name={`room-measurements-${room.id}`}>
            {[[room.name || 'Room', -20, 15, 'bold', '#0f2030'], [`${labels.area}${readOnlyPresentation && measurement.rectangular && labels.dimensions && !isSelected ? `\n${labels.dimensions}` : ''}`, 0, 14, 'normal', '#586574']].map(([text, down, size, weight, color]) => <Text key={down} x={measurement.center.x-90/scale} y={measurement.center.y+down/scale} width={180/scale} align="center" text={text} fontSize={size/scale} fontStyle={weight} fontFamily="IBM Plex Sans, sans-serif" lineHeight={1.35} fill={color} stroke="#ffffff" strokeWidth={4/scale} fillAfterStrokeEnabled/>)}
            {isSelected && room.boundary.map((a,i)=>{const b=room.boundary[(i+1)%room.boundary.length];const side={x:(a.x+b.x)/2,y:(a.y+b.y)/2},inward=Math.atan2(measurement.center.y-side.y,measurement.center.x-side.x);return <CanvasLabel key={i} x={side.x+Math.cos(inward)*26/scale} y={side.y+Math.sin(inward)*20/scale} up={8} centered scale={scale} text={formatWallMeasure(Math.hypot(b.x-a.x,b.y-a.y),scaleMeters,wallUnit)}/>})}
          </Group>
        })}
      </Layer>
    </>
  )
}

/** The corners of the chosen room, to pull it into shape. */
export function RoomHandles({
  layers, selected, onUpdateRoom, draft, tool, isSpaceHeld, scale, width, height,
}) {
  return (
    <Layer>
      {layers.rooms && selected?.kind === 'room' && onUpdateRoom && draft.rooms
        .filter((room) => room.id === selected.id && room.disposition !== 'rejected' && tool !== 'pan' && !isSpaceHeld)
        .flatMap((room) => room.boundary.map((point, index) => (
          <Circle
            key={`${room.id}-handle-${index}`}
            x={point.x}
            y={point.y}
            radius={7 / scale}
            fill="#ffffff"
            stroke="#7c3aed"
            strokeWidth={2 / scale}
            draggable
            onDragEnd={(event) => {
              const next = {
                x: Math.max(0, Math.min(width, Math.round(event.target.x()))),
                y: Math.max(0, Math.min(height, Math.round(event.target.y()))),
              }
              event.target.position(next)
              onUpdateRoom({
                ...room,
                boundary: room.boundary.map((item, i) => i === index ? next : item),
              })
            }}
          />
        )))}
    </Layer>
  )
}
