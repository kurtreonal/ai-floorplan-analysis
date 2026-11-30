import { expect, it, vi } from 'vitest'
import { RouteLines3D } from './RouteLines3D.jsx'
import { routeAppearance } from './routeProjection.js'
import { ROUTE_DISPLAY_RADIUS } from './routeMesh.js'
vi.mock('react', async importOriginal => ({...await importOriginal(),useMemo:fn=>fn()}))

// Each route run renders one display tube. Tubes occlude normally; generated
// routes always add the thin see-through inspection stroke (xray).
const tubes=segments=>RouteLines3D({ segments }).props.children.map(group=>({ group, tube: group.props.children }))

it('renders stored elevations and distinct ceiling/wall styles as separate runs', () => {
  const start = { x: 1, y: 2, elevation_meters: 3 }
  const segments = [
    { kind: 'ceiling_service', start, end: { ...start, x: 4 } },
    { kind: 'wall_drop', start, end: { ...start, elevation_meters: .4 } },
  ]
  const before = JSON.stringify(segments)
  const [ceiling, wall] = tubes(segments)
  expect(ceiling.tube.props.run.points).toEqual([[1,3,2],[4,3,2]])
  expect(ceiling.tube.props.color).toBe(routeAppearance('ceiling_service').color)
  expect(ceiling.group.props.userData).toEqual({ kind: 'ceiling_service', displayRadiusOnly: true })
  expect(wall.tube.props.run.points).toEqual([[1,3,2],[1,.4,2]])
  expect(wall.tube.props.color).toBe(routeAppearance('wall_drop').color)
  expect(wall.tube.props.color).not.toBe(ceiling.tube.props.color)
  expect(wall.tube.props.radius).toBe(ROUTE_DISPLAY_RADIUS)
  expect(JSON.stringify(segments)).toBe(before)
})

it('keeps underground depth unchanged and always adds the inspection stroke', () => {
  const start = { x: 1, y: 2, elevation_meters: -.4 }
  const segments = [
    { kind: 'underground', start, end: { ...start, x: 4 } },
    { kind: 'wall_rise', start: { ...start, elevation_meters: 0 }, end: { ...start, elevation_meters: 1.2 } },
  ]
  const [underground, rise] = tubes(segments)
  expect(underground.tube.props).toMatchObject({ color: routeAppearance('underground').color, xray: true })
  expect(underground.tube.props.run.points).toEqual([[1,-.4,2],[4,-.4,2]])
  expect(rise.tube.props.run.points).toEqual([[1,0,2],[1,1.2,2]])
  expect(rise.tube.props.xray).toBe(true)
})

it('preserves every underground bend in one continuous run', () => {
  const points=[{x:0,y:0,elevation_meters:-.4},{x:3,y:0,elevation_meters:-.4},{x:3,y:4,elevation_meters:-.4}]
  const segments=points.slice(1).map((end,index)=>({route_id:'buried',kind:'underground',start:points[index],end}))
  const before=structuredClone(segments)
  const runs=tubes(segments)
  expect(runs).toHaveLength(1)
  expect(runs[0].tube.props.run.points).toEqual([[0,-.4,0],[3,-.4,0],[3,-.4,4]])
  expect(segments).toEqual(before)
})
