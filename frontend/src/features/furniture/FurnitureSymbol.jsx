import { SYMBOL_LOOK, symbolPaths } from './symbol.js'

/** The plan symbol of a piece as a picture, for the list of pieces. Its name stands beside it, so it is hidden from screen readers. */
export function FurnitureSymbol({ piece, className, style }) {
  const { edge, lines, dashed } = symbolPaths(piece), [wide, deep] = piece.size, room = Math.max(wide, deep) * .03
  const thin = { fill: 'none', stroke: SYMBOL_LOOK.line, strokeWidth: SYMBOL_LOOK.lineWidth, strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' }
  return <svg className={className} style={style} viewBox={[-wide / 2 - room, -deep / 2 - room, wide + 2 * room, deep + 2 * room].map(value => +value.toFixed(4)).join(' ')} aria-hidden="true" focusable="false">
    {edge.map(line => <path key={line} d={line} fill={SYMBOL_LOOK.paper} stroke={SYMBOL_LOOK.edge} strokeWidth={SYMBOL_LOOK.edgeWidth} strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>)}
    {lines && <path d={lines} {...thin}/>}
    {dashed && <path d={dashed} {...thin} strokeDasharray={SYMBOL_LOOK.dash.join(' ')}/>}
  </svg>
}
