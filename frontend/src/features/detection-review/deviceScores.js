/** Below this score the app says that the software was unsure. It only picks what is pointed out:
 *  every device stays on the plan, and the detector itself drops scores below 0.50. */
export const UNSURE_BELOW = 0.7

/** The score of every device the software found, {id: 0.5812}. The analysis keeps it in its warnings. */
export function detectorScores(record) {
  const scores = {}
  for (const { code, message = '', entity_refs: refs = [] } of record?.candidate?.payload?.warnings || []) {
    const score = code === 'experimental_detector_score' && Number(/; score (\d\.\d+) /.exec(message)?.[1])
    if (score) for (const ref of refs) if (ref.startsWith('symbol:')) scores[ref.slice(7)] = score
  }
  return scores
}

/** The room around a point, or null. The last one drawn wins where two overlap. */
export function roomAround({ x, y }, rooms) {
  const inside = ({ boundary }) => boundary.reduce((within, point, index) => {
    const before = boundary.at(index - 1)
    return (point.y > y) !== (before.y > y) && x < (before.x - point.x) * (y - point.y) / (before.y - point.y) + point.x ? !within : within
  }, false)
  return rooms.findLast(room => room.disposition !== 'rejected' && inside(room)) || null
}

/** The name of the room around a point, or null. */
export const roomAt = (point, rooms) => roomAround(point, rooms.filter(room => room.name))?.name || null
