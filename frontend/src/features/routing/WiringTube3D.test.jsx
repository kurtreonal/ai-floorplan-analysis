import { expect, it, vi } from 'vitest'
import { GreaterDepth, LessEqualDepth } from 'three'
import { PIPE } from '../viewer-3d/look3d.js'
import { WiringTube3D } from './WiringTube3D.jsx'
const effects=vi.hoisted(()=>[])
vi.mock('react', async importOriginal => ({...await importOriginal(),useMemo:fn=>fn(),useEffect:fn=>effects.push(fn)}))
// A pipe keeps itself visible from the size of the canvas; no R3F root exists in this render-function test.
vi.mock('@react-three/fiber', () => ({ useThree: () => ({ size: { width: 800, height: 600 }, camera: { fov: 42 } }) }))

const run={points:[[0,3,0],[2,3,0],[2,3,2]],anchors:[],laneOffset:0}
it('draws one round pipe that can be picked, shows it faintly behind a wall, and cleans up',()=>{
  effects.length=0
  const onClick=vi.fn(), tree=WiringTube3D({run,radius:.018,color:'#f05a28',onClick}), [pipe,behind,pick]=tree.props.children
  expect(behind.props.geometry).toBe(pipe.props.geometry)
  expect(pipe.props.material).toMatchObject({transparent:false,opacity:1,depthWrite:true,depthFunc:LessEqualDepth})
  expect(behind.props.material).toMatchObject({transparent:true,depthWrite:false,depthFunc:GreaterDepth})
  expect(behind.props.material.opacity).toBeLessThan(.5)
  // The same orange as on the landing page, and it shines a little.
  expect(pipe.props.material.color.getHexString()).toBe('fa8e01')
  expect(pipe.props.material.emissiveIntensity).toBe(PIPE.glow)
  expect(pick.props.geometry.parameters.radius).toBeCloseTo(.0396)
  expect(tree.props.onClick).toBe(onClick)
  const gone=[pipe.props.geometry,pick.props.geometry,pipe.props.material,behind.props.material].map(part=>vi.spyOn(part,'dispose'))
  effects.forEach(effect=>effect()?.())
  gone.forEach(dispose=>expect(dispose).toHaveBeenCalledOnce())
  expect(pipe.props.material.userData.pixel.value).toBeGreaterThan(0)
})
it('has nothing to pick where nobody can pick, and nothing at all for a run without length',()=>{
  expect(WiringTube3D({run,radius:.018,color:'#f05a28'}).props.children[2]).toBeNull()
  expect(WiringTube3D({run:{points:[[0,0,0],[0,0,0]],anchors:[]},radius:.018,color:'#f05a28'})).toBeNull()
})
