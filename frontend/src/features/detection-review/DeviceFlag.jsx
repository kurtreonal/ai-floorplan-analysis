import { Circle, Group, Text } from 'react-konva'

/** A number beside a device, for a list next to the drawing. It keeps its size at every zoom. */
export function DeviceFlag({ number, scale = 1 }) {
  const size = value => value / scale
  return <Group listening={false}>
    <Circle radius={size(23)} stroke="#1b1a17" strokeWidth={size(1.8)} dash={[size(5), size(4)]}/>
    <Circle x={size(21)} y={size(-21)} radius={size(11)} fill="#1b1a17"/>
    <Text x={size(10)} y={size(-32)} width={size(22)} height={size(22)} text={String(number)} align="center" verticalAlign="middle" fontSize={size(14)} fontStyle="bold" fontFamily="IBM Plex Sans, sans-serif" fill="#ffffff"/>
  </Group>
}
