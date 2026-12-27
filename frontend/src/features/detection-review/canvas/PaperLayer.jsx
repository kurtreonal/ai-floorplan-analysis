import { Image as KonvaImage, Layer, Rect } from 'react-konva'
import { CanvasLabel } from '../CanvasLabel.jsx'

/** The sheet of paper with the uploaded drawing on it. The marks above it share its size and place. */
export function PaperLayer({
  readOnlyPresentation, paperFrame, width, height, scale, layers, image, blueprintOpacity,
}) {
  return (
    <Layer listening={false}>
      {!readOnlyPresentation && <Rect name="source-paper-sheet" x={paperFrame.x} y={paperFrame.y} width={paperFrame.width} height={paperFrame.height}
        fill="#ffffff" stroke="#c7cdd4" strokeWidth={1/scale}
        shadowColor="#182736" shadowOpacity={.12} shadowBlur={10/scale} shadowOffsetY={3/scale}/>}
      {!readOnlyPresentation && paperFrame.width * scale > 480 && <CanvasLabel x={paperFrame.x} y={paperFrame.y} up={24} scale={scale} text={paperFrame.label} color="#586574"/>}
      {layers.source && image && (
        <KonvaImage
          name="blueprint-image"
          image={image}
          width={width}
          height={height}
          opacity={blueprintOpacity}
        />
      )}
      {!readOnlyPresentation && <Rect x={0} y={0} width={width} height={height} stroke="#e3e7ec" strokeWidth={1/scale}/>}
    </Layer>
  )
}
