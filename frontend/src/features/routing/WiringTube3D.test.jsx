import { expect, it, vi } from 'vitest'
import { WiringTube3D } from './WiringTube3D.jsx'
const effects=vi.hoisted(()=>[])
vi.mock('react', async importOriginal => ({...await importOriginal(),useMemo:fn=>fn(),useEffect:fn=>effects.push(fn)}))
// The inspection stroke sizes itself from the canvas; no R3F root exists in this render-function test.
vi.mock('@react-three/fiber', () => ({ useThree: () => ({ size: { width: 800, height: 600 } }) }))

it('renders smooth continuous pickable tubes, exact terminal caps, and disposes both geometries',()=>{
  effects.length=0
  const run={points:[[0,3,0],[2,3,0],[2,3,2]],anchors:[],laneOffset:0}
  const onClick=vi.fn(), tree=WiringTube3D({run,radius:.02,color:'#f05a28',onClick})
  const [tube,pick,inspection,caps]=tree.props.children
  expect(tube.props.geometry.type).toBe('TubeGeometry')
  expect(tube.props.geometry.parameters.radialSegments).toBe(12)
  // The bend is rounded into extra samples while both terminals stay exact.
  const samples=tube.props.geometry.parameters.path.points
  expect(samples.length).toBeGreaterThan(run.points.length)
  expect([samples[0].toArray(),samples.at(-1).toArray()]).toEqual([run.points[0],run.points.at(-1)])
  expect(tube.props.children.props).toMatchObject({roughness:.3,metalness:.15})
  expect(inspection).toBeNull()
  expect(caps.map(c=>c.props.position)).toEqual([run.points[0],run.points.at(-1)])
  expect(pick.props.geometry.parameters.radius).toBeCloseTo(.044)
  expect(tree.props.onClick).toBe(onClick)
  const dispose=vi.spyOn(tube.props.geometry,'dispose'), disposePick=vi.spyOn(pick.props.geometry,'dispose')
  effects.forEach(effect=>effect()?.())
  expect(dispose).toHaveBeenCalledOnce();expect(disposePick).toHaveBeenCalledOnce()
})
it('keeps X-ray explicit and retains exact underground depth',()=>{
  const run={points:[[0,-.4,0],[2,-.4,0]],anchors:[]}
  const normal=WiringTube3D({run,radius:.02,color:'#2563eb'}).props.children
  const xray=WiringTube3D({run,radius:.02,color:'#2563eb',xray:true}).props.children
  // Physical tubes always occlude normally; only the thin X-ray stroke ignores depth.
  expect(normal[0].props.children.props.depthTest).toBe(true)
  expect(normal[2]).toBeNull()
  expect(xray[0].props.children.props.depthTest).toBe(true)
  expect(xray[0].props.renderOrder).toBe(10)
  expect(xray[2].props.object.material).toMatchObject({depthTest:false,depthWrite:false})
  expect(xray[0].props.geometry.parameters.path.getPoint(.5).y).toBe(-.4)
})
