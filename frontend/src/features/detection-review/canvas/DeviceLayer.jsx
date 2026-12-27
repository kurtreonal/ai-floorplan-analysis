import { Circle, Group, Layer } from 'react-konva'
import { CanvasLabel } from '../CanvasLabel.jsx'
import { findDeviceWireSnap } from '../deviceConnections.js'
import { DeviceFlag, DeviceQuestion, DeviceQuestionMark } from '../DeviceFlag.jsx'
import { deviceWallSnap } from '../deviceWallSnap.js'
import { LegendDeviceGlyph } from '../LegendDeviceGlyph.jsx'
import { isSelected } from '../workspaceSelection.js'

/** The devices with their symbols and names. */
export function DeviceLayer({
  layers, draft, selected, onUpdateSymbol, multiple, isShiftHeld, tool, isSpaceHeld, onSelect, preferences,
  presentations, scale, setDeviceSnap, dropDevice, asks, image, flags,
}) {
  return (
    <Layer>
      {/* Suggestions lie under the devices and look like something that waits for an answer. */}
      {layers.symbols && draft.proposals?.map(({ id, center }) => {
        const chosen = isSelected(selected, 'proposal', id), look = presentations[id]
        const pick = event => { event.cancelBubble = true; onSelect?.({ kind: 'proposal', id }, event) }
        return <Group key={id} name={`proposal-${id}`} x={center.x} y={center.y} onClick={pick} onTap={pick}>
          <Circle radius={18 / scale} fill="transparent"/>
          <DeviceQuestion scale={scale} selected={chosen}/>
          <LegendDeviceGlyph legendId={look?.legendId} family={look?.family || 'unknown'} artworkSrc={look?.artworkSrc} mark={look?.mark} label={look?.label} color={chosen ? '#2563eb' : '#af5837'} scale={scale}/>
          <DeviceQuestionMark scale={scale}/>
        </Group>
      })}
      {layers.symbols && draft.symbols.filter((symbol) => symbol.disposition !== 'rejected').sort((a,b) => Number(a.id===selected?.id)-Number(b.id===selected?.id)).map((symbol) => (
        <Group
          key={symbol.id}
          name={`device-${symbol.id}`}
          x={symbol.center.x}
          y={symbol.center.y}
          draggable={Boolean(onUpdateSymbol) && !multiple && !isShiftHeld && tool === 'select' && !isSpaceHeld}
          onDragStart={(event) => { event.cancelBubble = true; onSelect?.({ kind: 'symbol', id: symbol.id },event) }}
          onDragMove={(event) => {
            const point = {x: event.target.x(), y: event.target.y()}
            const target = preferences.snapping ? deviceWallSnap(point, symbol, draft, presentations[symbol.id], 28 / scale) : null
            setDeviceSnap(target || (preferences.snapping ? findDeviceWireSnap(point, symbol.id, draft.wirings, 12 / scale) : null))
          }}
          onDragEnd={(event) => {
            event.cancelBubble = true
            event.target.position(dropDevice(symbol, { x: event.target.x(), y: event.target.y() }))
            setDeviceSnap(null)
          }}
          onClick={(e) => {
            e.cancelBubble = true
            onSelect?.({ kind: 'symbol', id: symbol.id },e)
          }}
          onTap={(e) => {
            e.cancelBubble = true
            onSelect?.({ kind: 'symbol', id: symbol.id },e)
          }}
        >
          <Circle name={`device-hit-${symbol.id}`} radius={18 / scale} fill="transparent" />
          {isSelected(selected,'symbol',symbol.id) && !asks?.has(symbol.id) && <Circle radius={18 / scale}
            fill="#e3edff" stroke="#2563eb" strokeWidth={1.8 / scale} listening={false} />}
          {asks?.has(symbol.id) && <DeviceQuestion scale={scale} selected={isSelected(selected,'symbol',symbol.id)}/>}
          <LegendDeviceGlyph legendId={presentations[symbol.id]?.legendId} family={presentations[symbol.id]?.family || 'unknown'}
            artworkSrc={presentations[symbol.id]?.artworkSrc} mark={presentations[symbol.id]?.mark} sourceImage={image} sourceBounds={presentations[symbol.id]?.detectionBounds}
            label={presentations[symbol.id]?.label} color={isSelected(selected,'symbol',symbol.id) ? '#2563eb' : '#af5837'} scale={scale} />
          {asks?.has(symbol.id) && <DeviceQuestionMark scale={scale}/>}
          {flags?.[symbol.id] && <DeviceFlag number={flags[symbol.id]} scale={scale}/>}
          {(layers.names !== false || (selected?.id === symbol.id && !multiple)) && <CanvasLabel x={0} y={0} right={16} up={-9} scale={scale} text={presentations[symbol.id]?.label || 'No type yet'}/>}
        </Group>
      ))}
    </Layer>
  )
}
