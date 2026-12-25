import {expect,it} from 'vitest'
import {buildWallTopology} from '../../geometry/wallTopology.js'
import {joinedWallGeometry,lowWall} from './wallGeometry.js'
it('emits no internal T end caps and keeps exterior faces/top normals',()=>{
  const rows=[{id:'a',start:{x:0,y:0},end:{x:20,y:0},thickness:2,height:3,elevation:0},
    {id:'b',start:{x:10,y:0},end:{x:10,y:10},thickness:2,height:3,elevation:0}]
  const wall=buildWallTopology(rows).walls[1],geometry=joinedWallGeometry(wall)
  const positions=geometry.attributes.position,normals=geometry.attributes.normal
  const triangles=[]
  for(let i=0;i<positions.count;i+=3)triangles.push([0,1,2].map(k=>[positions.getX(i+k),positions.getY(i+k),positions.getZ(i+k)]))
  expect(triangles.some(t=>t.every(p=>Math.abs(p[2]+1)<1e-6))).toBe(false)
  expect(triangles.some(t=>t.every(p=>p[1]===3))).toBe(true)
  expect(Array.from(normals.array).every(Number.isFinite)).toBe(true)
  expect(geometry.boundingBox.min.y).toBe(0);expect(geometry.boundingBox.max.y).toBe(3)
  geometry.dispose()
})
it('cuts a wall down to a low one from its foot, and leaves the plan itself as it is',()=>{
  const box={id:'a',position:[1,1.5,2],size:[4,3,.2]},joined={id:'b',footprints:[[]],elevation:0,height:3}
  expect(lowWall(box,1)).toEqual({id:'a',position:[1,.5,2],size:[4,1,.2]})
  expect(lowWall(joined,1)).toEqual({...joined,height:1})
  expect(box.size[1]).toBe(3)
  // A wall that is lower than that stays; one that starts above it is not shown.
  expect(lowWall({...box,position:[1,.4,2],size:[4,.8,.2]},1).size[1]).toBe(.8)
  expect(lowWall({...joined,elevation:2},1)).toBeNull()
})
