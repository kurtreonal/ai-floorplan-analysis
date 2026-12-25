import { Circle, Group, Rect, Text } from 'react-konva'

const FONT = 'IBM Plex Sans, sans-serif'

/** A number beside a device, for a list next to the drawing. It keeps its size at every zoom. */
export function DeviceFlag({ number, scale = 1 }) {
  const size = value => value / scale
  return <Group listening={false}>
    <Circle radius={size(23)} stroke="#1b1a17" strokeWidth={size(1.8)} dash={[size(5), size(4)]}/>
    <Circle x={size(21)} y={size(-21)} radius={size(11)} fill="#1b1a17"/>
    <Text x={size(10)} y={size(-32)} width={size(22)} height={size(22)} text={String(number)} align="center" verticalAlign="middle" fontSize={size(14)} fontStyle="bold" fontFamily={FONT} fill="#ffffff"/>
  </Group>
}

/** Marks a device that waits for an answer: the box goes under the symbol, the question mark over it. */
export function DeviceQuestion({ scale = 1, selected = false }) {
  const size = value => value / scale
  return <Group listening={false} name="device-question">
    <Rect x={size(-22)} y={size(-22)} width={size(44)} height={size(44)} cornerRadius={size(6)} fill={selected ? '#e3edff' : '#fff6f1'} stroke={selected ? '#2563eb' : '#c94e28'} strokeWidth={size(2)} dash={[size(5), size(4)]}/>
  </Group>
}
export function DeviceQuestionMark({ scale = 1 }) {
  const size = value => value / scale
  return <Group listening={false} x={size(-22)} y={size(-22)}>
    <Circle radius={size(10)} fill="#c94e28"/>
    <Text x={size(-10)} y={size(-10)} width={size(20)} height={size(21)} text="?" align="center" verticalAlign="middle" fontSize={size(14)} fontStyle="bold" fontFamily={FONT} fill="#ffffff"/>
  </Group>
}
