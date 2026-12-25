import { Arrow, Group, Line } from 'react-konva'
import { CanvasLabel } from './CanvasLabel.jsx'
import { formatWallMeasure } from './wallMeasurements.js'

// Dimensions are derived from source geometry; never from the display grid.
export function CanvasMeasurements({ walls, scale, pixelsPerMeter, unit }) {
  const points = walls.filter(w => w.disposition !== 'rejected').flatMap(w => [w.start,w.end])
  if (!points.length) return null
  const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x))
  const top = Math.min(...points.map(p => p.y)), bottom = Math.max(...points.map(p => p.y))
  const offset = 28/scale, color = '#365267'
  return <Group listening={false} name="plan-dimensions">
    <Line points={[left,top,left,top-offset-6/scale]} stroke={color} strokeWidth={.7/scale} />
    <Line points={[right,top,right,top-offset-6/scale]} stroke={color} strokeWidth={.7/scale} />
    <Arrow points={[left,top-offset,right,top-offset]} stroke={color} fill={color} strokeWidth={1/scale} pointerLength={4/scale} pointerWidth={4/scale} pointerAtBeginning />
    <CanvasLabel x={(left+right)/2} y={top-offset} up={20} centered scale={scale} color={color} text={formatWallMeasure(right-left,pixelsPerMeter,unit)}/>
    <Line points={[right,top,right+offset+6/scale,top]} stroke={color} strokeWidth={.7/scale} />
    <Line points={[right,bottom,right+offset+6/scale,bottom]} stroke={color} strokeWidth={.7/scale} />
    <Arrow points={[right+offset,top,right+offset,bottom]} stroke={color} fill={color} strokeWidth={1/scale} pointerLength={4/scale} pointerWidth={4/scale} pointerAtBeginning />
    <CanvasLabel x={right+offset} y={(top+bottom)/2} up={-6} rotation={-90} centered scale={scale} color={color} text={formatWallMeasure(bottom-top,pixelsPerMeter,unit)}/>
  </Group>
}
