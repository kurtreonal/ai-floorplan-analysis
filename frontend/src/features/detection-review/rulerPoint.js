import { constrainPoint, findSnapPoint } from './wallEditorUtils.js'

/** Where an end of the ruler goes. `reach` is how near a wall or device must be, in drawing pixels. A straight
 *  ruler stays straight, so then it does not move to what is near. */
export function rulerPoint(point, { from = null, straight = false, walls = [], devices = [], reach = 0 }) {
  if (straight && from) return constrainPoint(from, point, true)
  const away = target => Math.hypot(target.x - point.x, target.y - point.y)
  const device = devices.filter(item => item.disposition !== 'rejected' && item.center).map(item => item.center).filter(center => away(center) <= reach).sort((one, other) => away(one) - away(other))[0]
  const wall = findSnapPoint(point, walls, { threshold: reach })
  const { x, y } = device && (!wall.snapped || away(device) <= away(wall)) ? device : wall.snapped ? wall : point
  return { x, y }
}
