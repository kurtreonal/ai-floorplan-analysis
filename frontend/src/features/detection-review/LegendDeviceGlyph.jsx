import { Group, Rect, Text, Image as KonvaImage } from 'react-konva'
import { useLegendArtwork } from './legendArtwork.js'

export function LegendDeviceGlyph({ legendId, artworkSrc, mark = '?', scale = 1, color = '#af5837', sourceImage, sourceBounds }) {
  const { image } = useLegendArtwork(legendId, artworkSrc)
  const zoom = Number.isFinite(scale) && scale > 0 ? scale : 1
  const crop = sourceImage && sourceBounds && {
    x: Math.max(0, sourceBounds.x), y: Math.max(0, sourceBounds.y),
    width: Math.min(sourceImage.width, sourceBounds.x + sourceBounds.width) - Math.max(0, sourceBounds.x),
    height: Math.min(sourceImage.height, sourceBounds.y + sourceBounds.height) - Math.max(0, sourceBounds.y),
  }
  const detected = crop && [crop.x, crop.y, crop.width, crop.height].every(Number.isFinite) && crop.width > 0 && crop.height > 0
  const raster = image || (detected ? sourceImage : null)
  const aspect = image ? { width: image.width, height: image.height } : detected ? crop : { width: 28, height: 28 }
  const factor = 34 / Math.max(aspect.width, aspect.height) / zoom
  const width = aspect.width * factor, height = aspect.height * factor, padding = 2 / zoom
  return <Group listening={false}>
    <Rect x={-width/2-padding} y={-height/2-padding} width={width+2*padding} height={height+2*padding}
      cornerRadius={2/zoom} fill={raster ? undefined : '#fffdf8e6'} stroke={raster ? undefined : color} strokeWidth={1.2/zoom} dash={raster ? undefined : [3/zoom,2/zoom]}/>
    {raster ? <KonvaImage image={raster} crop={image ? undefined : crop} x={-width/2} y={-height/2}
      width={width} height={height} listening={false}/>
      : <Text text={mark} x={-width/2} y={-height/2} width={width} height={height} align="center" verticalAlign="middle" fontSize={18/zoom} fill={color}/>}
  </Group>
}
