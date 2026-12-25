import {wallPieces} from './wallCuts.js'
import {BufferGeometry,Float32BufferAttribute,ShapeUtils,Vector2} from 'three'

/** The same wall, drawn only up to `top`. For looking into the rooms; the plan keeps its real height. */
export function lowWall(wall,top) {
  const foot=wall.footprints ? wall.elevation : wall.position[1]-wall.size[1]/2
  const full=wall.footprints ? wall.height : wall.size[1],height=Math.min(full,top-foot)
  if(height<=0)return null
  if(height===full)return wall
  if(wall.footprints)return {...wall,height}
  return {...wall,size:[wall.size[0],height,wall.size[2]],position:[wall.position[0],foot+height/2,wall.position[2]]}
}

// Partitioned top/bottom surfaces plus UNION exterior sides only. No hidden
// shared end-cap faces are emitted, and every mesh retains its wall identity.
export function joinedWallGeometry(wall) {
  const positions=[]
  const push=(p,y)=>positions.push(p.x,y,p.y)
  const upright=([a,b],[low,high])=>{
    push(a,low);push(b,high);push(b,low)
    push(a,low);push(a,high);push(b,high)
  }
  // Doors and windows split a wall into upright pieces, each solid only below and above its opening.
  for(const {outlines,solid,sides,boundary} of wallPieces(wall)) {
    for(const poly of outlines)for(const [a,b,c] of ShapeUtils.triangulateShape(poly.map(p=>new Vector2(p.x,p.y)),[]))for(const [low,high] of solid) {
      push(poly[a],low);push(poly[b],low);push(poly[c],low)
      push(poly[c],high);push(poly[b],high);push(poly[a],high)
    }
    for(const edge of boundary)for(const range of solid)upright(edge,range)
    for(const {edge,ranges} of sides)for(const range of ranges)upright(edge,range)
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere()
  return geometry
}
