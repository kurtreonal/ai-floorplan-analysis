import { Text } from 'react-konva'

const WIDE = 320

/** A word on the drawing. It keeps its size when the plan is zoomed, and its white edge keeps it readable on a line.
 *  `right` and `up` move it away from its point, in pixels of the screen. */
export function CanvasLabel({ x, y, right = 0, up = 0, centered = false, scale, text, size = 14, color = '#0f2030', ...props }) {
  return <Text listening={false} {...props} x={x} y={y} offsetX={(centered ? WIDE / 2 : -right) / scale} offsetY={up / scale} width={centered ? WIDE / scale : undefined} align={centered ? 'center' : 'left'}
    text={text} fontSize={size / scale} fontFamily="IBM Plex Sans, sans-serif" fill={color} stroke="#ffffff" strokeWidth={4 / scale} fillAfterStrokeEnabled/>
}
