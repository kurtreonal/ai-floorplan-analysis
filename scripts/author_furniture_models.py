"""Blender models of the furniture, one file for each piece of the catalog.

frontend/src/features/furniture/catalog.json says which pieces there are and how large each one is.
Here x goes right, y from the wall into the room and z up, in meters, and 0, 0, 0 is the middle of a
piece on the floor: the same middle and the same front as in its plan symbol. In the files y goes up
and +z is the front, as in Three.js.
Original geometry only: no outside model, picture or texture, and no brand.
Run: blender --background --factory-startup --python-exit-code 1 --python scripts/author_furniture_models.py
Add -- and ids to build only those.
"""
import json,math,sys
from contextlib import contextmanager
from pathlib import Path
import bmesh,bpy
from mathutils import Matrix,Vector
from mathutils.bvhtree import BVHTree

ROOT=Path(__file__).resolve().parents[1]
CATALOG=json.loads((ROOT/'frontend/src/features/furniture/catalog.json').read_text(encoding='utf-8'))
PUBLIC=ROOT/'frontend/public'

# Color and roughness, shared by all pieces. The colors are those of the house on the landing page.
STUFF={
    'oak':('#a77d53',.6),'walnut':('#5b4130',.55),'trim':('#f2efe8',.5),'linen':('#e4ddd0',.98),'stone':('#8f887c',.98),
    'charcoal':('#34322f',.9),'rust':('#95552f',.95),'sage':('#76836c',.95),'leaf':('#4d6241',.6),'rug':('#c9bfae',1),
    'ceramic':('#f5f4f1',.18),'steel':('#a9acaf',.34),'black':('#171716',.28),'iron':('#3b3936',.5),'counter':('#d8d4cc',.3),
    'granite':('#75716b',.32),'slate':('#55585b',.92),'brass':('#b08a55',.35),'mirror':('#dfe7ea',.06),'screen':('#4b5157',.16),'paint':('#b5b2a8',.5),'glass':('#a9bcc6',.06),
}
CLEAR={'glass':.22} # how much of it shows; everything else is solid
THIN={'leaf'} # a skin that is seen from both sides

def linear(color):return [c/12.92 if c<=.04045 else((c+.055)/1.055)**2.4 for c in(int(color[i:i+2],16)/255 for i in(1,3,5))]
def bounced(light,stuff):
    """In a white bowl the light goes on from side to side, so it is brighter in there than in a dark one. A leaf lets light through."""
    r,g,b=linear(STUFF[stuff][0]);light/=1-.85*(.21*r+.72*g+.07*b)*(1-light);return .5+.5*light if stuff in THIN else light

def material(name):
    """The Blender material of one stuff, made once for all pieces."""
    if name in bpy.data.materials:return bpy.data.materials[name]
    color,rough=STUFF[name];mat=bpy.data.materials.new(name);mat.use_nodes=True;mat.use_backface_culling=name not in THIN
    shader=mat.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value=(*linear(color),1)
    shader.inputs['Roughness'].default_value=rough;shader.inputs['Metallic'].default_value=0
    if name in CLEAR:shader.inputs['Alpha'].default_value=CLEAR[name];mat.surface_render_method='BLENDED'
    return mat

# ---------------------------------------------------------------- how a piece is put together
PARTS=[];PLACE=[Matrix()]

@contextmanager
def at(x,y,turn=0,z=0):
    """Everything made inside stands at x, y and is turned clockwise, as seen on the plan."""
    PLACE.append(PLACE[-1]@Matrix.Translation((x,y,z))@Matrix.Rotation(math.radians(turn),4,'Z'));yield;PLACE.pop()

def stand(spot,turn=0,tilt=0):
    """Where a part stands. With `tilt` its top leans back to the wall."""
    return Matrix.Translation(spot)@Matrix.Rotation(math.radians(turn),4,'Z')@Matrix.Rotation(math.radians(tilt),4,'X')

def keep(stuff,shape,where,tint=1,crease=62):
    """Takes a shape over into the piece. Edges flatter than `crease` are shaded round; the large faces decide, so they stay flat.
    `tint` makes it darker, everywhere or by a function of the place."""
    shape.transform(PLACE[-1]@where);shape.normal_update();shape.verts.index_update();shape.faces.index_update()
    size=[face.calc_area() for face in shape.faces];limit=math.cos(math.radians(crease));normals=[];foot=shape.faces.layers.int.get('foot')
    for face in shape.faces:
        for corner in face.loops:
            total=Vector()
            for other in corner.vert.link_faces:
                if other is face or other.normal.dot(face.normal)>=limit and not(foot and(other[foot] or face[foot])):total+=other.normal*size[other.index]
            normals.append(total.normalized() if total.length>1e-12 else face.normal.copy())
    PARTS.append({'stuff':stuff,'points':[vert.co.copy() for vert in shape.verts],'faces':[[vert.index for vert in face.verts] for face in shape.faces],'normals':normals,
        'flat':[(face.calc_center_median(),face.normal.copy(),area) for face,area in zip(shape.faces,size)],'tint':tint})
    shape.free()

def cube(size,soft,steps=1,ends=True):
    """A box around 0, 0, 0 with soft edges. Without `ends` only its long edges are soft, which is enough for a rail."""
    shape=bmesh.new();bmesh.ops.create_cube(shape,size=1);bmesh.ops.scale(shape,vec=size,verts=shape.verts[:])
    long=max(range(3),key=lambda i:size[i]);edges=[edge for edge in shape.edges if ends or abs(edge.verts[0].co[long]-edge.verts[1].co[long])>1e-6]
    if soft:bmesh.ops.bevel(shape,geom=edges,offset=min(soft,min(size)*.42),segments=steps,profile=.5,affect='EDGES')
    return shape

def box(stuff,size,spot,soft=.006,steps=1,turn=0,tilt=0,tint=1,ends=True):
    """A box with soft edges. `spot` is the middle of its foot."""
    keep(stuff,cube(size,soft,steps,ends),stand(spot,turn,tilt)@Matrix.Translation((0,0,size[2]/2)),tint)

def rail(stuff,size,spot,soft=.005,tint=1):box(stuff,size,spot,soft,tint=tint,ends=False)

def beam(stuff,start,end,wide,thick,soft=.004,tint=1):
    """A straight bar from one point to another, `wide` along x."""
    start,end=Vector(start),Vector(end);way=(end-start).normalized();side=Vector((1,0,0)) if abs(way.x)<.9 else Vector((0,1,0))
    side=(side-way*side.dot(way)).normalized();up=way.cross(side)
    keep(stuff,cube((wide,thick,(end-start).length),soft,1,False),Matrix.Translation((start+end)/2)@Matrix((side,up,way)).transposed().to_4x4(),tint)

def loft(stuff,rings,spot=(0,0,0),turn=0,tilt=0,tint=1,crease=62,ends=True):
    """A skin over rings of points. A ring of one point closes it to a tip; `ends` closes the first and the last ring."""
    shape=bmesh.new();rows=[[shape.verts.new(point) for point in ring] for ring in rings]
    for one,two in zip(rows,rows[1:]):
        for i in range(max(len(one),len(two))):
            around=[one[i%len(one)],one[(i+1)%len(one)],two[(i+1)%len(two)],two[i%len(two)]];corners=list(dict.fromkeys(around))
            if len(corners)>2:shape.faces.new(corners)
    if ends:
        for row in(rows[0],rows[-1]):
            if len(row)>2:shape.faces.new(row)
    bmesh.ops.recalc_face_normals(shape,faces=shape.faces[:])
    keep(stuff,shape,stand(spot,turn,tilt),tint,crease)

def flat(stuff,points,tint=1):
    """A thin face that looks up, for a pattern."""
    shape=bmesh.new();shape.faces.new([shape.verts.new(point) for point in points]);keep(stuff,shape,Matrix(),tint)

def outline(wide,deep,r,z=0,x=0,y=0,steps=4):
    """The points of a rectangle with round corners, all the way round."""
    r=max(1e-4,min(r,wide/2-1e-4,deep/2-1e-4));points=[]
    for quarter,(a,b) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        for step in range(steps+1):
            angle=math.pi/2*(quarter+step/steps);points.append((x+a*(wide/2-r)+r*math.cos(angle),y+b*(deep/2-r)+r*math.sin(angle),z))
    return points

def oval(half,back,front,z=0,x=0,y=0,sides=20):
    """The points of an oval that can be longer to the front than to the back. It begins between two corners of an outline."""
    points=[]
    for i in range(sides):
        angle=2*math.pi*(i+.5)/sides;points.append((x+half*math.cos(angle),y+(front if math.sin(angle)>0 else back)*math.sin(angle),z))
    return points

def ring(r,z,sides):return [(0,0,z)] if r<1e-6 else oval(r,r,r,z,sides=sides)

def slab(stuff,size,spot,r=.03,soft=.005,steps=4,under=False,**more):
    """A plate with round corners and a soft edge on top."""
    wide,deep,high=size;less=[(2*soft,0)] if under else [];rings=[outline(wide-2*soft,deep-2*soft,r-soft,0,steps=steps),outline(wide,deep,r,soft,steps=steps)] if under else [outline(wide,deep,r,0,steps=steps)]
    loft(stuff,rings+[outline(wide,deep,r,high-soft,steps=steps),outline(wide-2*soft,deep-2*soft,max(.001,r-soft),high,steps=steps)],spot,**more)

def turned(stuff,profile,spot,sides=20,**more):
    """What a lathe makes from (radius, height) points."""
    loft(stuff,[ring(r,z,sides) for r,z in profile],spot,**more)

def leg(stuff,spot,high,top=.02,foot=.012,lean=(0,0),sides=8,z=0):
    """A round leg that gets thinner to the floor and stands a little outward."""
    x,y=spot;loft(stuff,[[(px+lean[0],py+lean[1],z) for px,py,_ in ring(foot,0,sides)],ring(top,z+high,sides)],(x,y,0),crease=80)

def legs(stuff,wide,deep,high,top=.02,foot=.012,lean=.015,y=0,sides=8):
    for a in(-1,1):
        for b in(-1,1):leg(stuff,(a*wide/2,y+b*deep/2),high,top,foot,(a*lean,b*lean),sides)

def bent(points,r,steps=4):
    """The same way with round corners."""
    points=[Vector(point) for point in points];way=[points[0]]
    for before,here,after in zip(points,points[1:],points[2:]):
        a=here+(before-here).normalized()*r;b=here+(after-here).normalized()*r
        way+=[a.lerp(here,t).lerp(here.lerp(b,t),t) for t in(step/steps for step in range(steps+1))]
    return way+[points[-1]]

def pipe(stuff,r,points,sides=8,tint=1):
    """A round bar along a line of points."""
    points=[Vector(point) for point in points];rings=[];side=None
    for i,point in enumerate(points):
        way=(points[min(i+1,len(points)-1)]-points[max(i-1,0)]).normalized()
        side=(side-way*side.dot(way)).normalized() if side else way.orthogonal().normalized()
        up=way.cross(side);rings.append([point+r*(math.cos(2*math.pi*k/sides)*side+math.sin(2*math.pi*k/sides)*up) for k in range(sides)])
    loft(stuff,rings,tint=tint,crease=75)

def folds(x,y):
    """Soft folds of a cloth, the same for everything that lies on one bed."""
    return math.sin(8.3*x+1.3)*math.sin(6.1*y+.4)+.7*math.sin(11*x+7*y)*math.sin(4*y-3*x+1)+.35*math.sin(21*x-9*y)

def soft(stuff,size,spot,r=.04,ends=None,grid=(3,3),crown=0,pinch=0,wave=0,rounds=(2,1),corner=2,turn=0,tilt=0,lean=None,tint=1):
    """Something filled or made of cloth: a cushion, a mattress, a cover. `crown` lifts its middle, `pinch` pulls its corners in and `wave`
    makes folds. `ends` is the rounding of its short sides, `rounds` how fine its upper and its lower edge are. With `lean` it stands on its
    long side and leans back by that many degrees."""
    wide,deep,high=size;ends=r if ends is None else ends;a,b=wide/2-r,deep/2-ends;nu,nv=grid
    turns=[(math.sin(t),math.cos(t)) for t in(math.pi/2*k/corner for k in range(corner))]
    edge=[((-a+2*a*i/nu,-b),(0,-1)) for i in range(nu)]+[((a,-b),(s,-c)) for s,c in turns]
    edge+=[((a,-b+2*b*j/nv),(1,0)) for j in range(nv)]+[((a,b),(c,s)) for s,c in turns]
    edge+=[((a-2*a*i/nu,b),(0,1)) for i in range(nu)]+[((-a,b),(-s,c)) for s,c in turns]
    edge+=[((-a,b-2*b*j/nv),(-1,0)) for j in range(nv)]+[((-a,-b),(-c,-s)) for s,c in turns]
    def put(x,y,z,low):
        u,v=min(1,abs(x)*2/wide),min(1,abs(y)*2/deep)
        if not low:z+=crown*(1-u*u)*(1-v*v)+wave*folds(x+spot[0],y+spot[1])*min(1,.35+2.5*(1-max(u,v)))
        elif wave:swell=wave*(.6+math.sin(19*(x+y)+x*7));x+=math.copysign(swell,x)*(u>.98);y+=math.copysign(swell,y)*(v>.98)
        return (x*(1-pinch*v*v),y*(1-pinch*u*u),z)
    shape=bmesh.new();foot=shape.faces.layers.int.new('foot');top={}
    for i in range(nu+1):
        for j in range(nv+1):top[i,j]=shape.verts.new(put(-a+2*a*i/nu,-b+2*b*j/nv,high,False))
    for i in range(nu):
        for j in range(nv):shape.faces.new((top[i,j],top[i+1,j],top[i+1,j+1],top[i,j+1]))
    around=[top[i,0] for i in range(nu)]+[top[nu,0]]*corner+[top[nu,j] for j in range(nv)]+[top[nu,nv]]*corner+[top[nu-i,nv] for i in range(nu)]+[top[0,nv]]*corner+[top[0,nv-j] for j in range(nv)]+[top[0,0]]*corner
    up,down=rounds;less=min(r,high/2);bend=lambda k,n:math.pi/2*k/n
    levels=[(math.sin(bend(k,up)),high-less*(1-math.cos(bend(k,up))),False) for k in range(1,up+1)]
    levels+=[(math.cos(bend(k,down)*.7),less*(1-math.sin(bend(k,down))),True) for k in range(0 if high>2*less+1e-6 else 1,down+1)] if down else [(1,0,True)]
    for out,z,low in levels:
        row=[shape.verts.new(put(x+nx*r*out,y+ny*ends*out,z,low)) for (x,y),(nx,ny) in edge]
        for i in range(len(row)):
            corners=list(dict.fromkeys((around[i],around[(i+1)%len(row)],row[(i+1)%len(row)],row[i])))
            if len(corners)>2:shape.faces.new(corners)
        around=row
    shape.faces.new(around)[foot]=int(lean is None);bmesh.ops.remove_doubles(shape,verts=shape.verts[:],dist=1e-5);bmesh.ops.recalc_face_normals(shape,faces=shape.faces[:])
    keep(stuff,shape,stand(spot,turn,tilt) if lean is None else stand(spot,turn,lean-90)@Matrix.Translation((0,-deep/2,0)),tint,180)

def pillow(stuff,size,spot,turn=0,tilt=0,lean=None,grid=(9,7),tint=1):
    """A pillow: thick in the middle, thin at its seam, with its corners a little out. With `lean` it stands and leans back."""
    wide,deep,high=size;nu,nv=grid;shape=bmesh.new();sides=[]
    for up in(True,False):
        side={}
        for i in range(nu+1):
            for j in range(nv+1):
                rim=i in(0,nu) or j in(0,nv)
                if rim and not up:side[i,j]=sides[0][i,j];continue
                u,v=math.sin(math.pi/2*(2*i/nu-1)),math.sin(math.pi/2*(2*j/nv-1));full=0 if rim else((1-abs(u)**2.5)*(1-abs(v)**2.5))**.5
                x,y=wide/2*u*(1-.055*(1-v*v)*u*u),deep/2*v*(1-.075*(1-u*u)*v*v);crease=.035*high*math.sin(5*u+3*v+turn)*math.sin(4*v-u)*full
                side[i,j]=shape.verts.new((x,y,high*(.36+.64*full)+crease if up else high*.36*(1-min(1,1.5*full))))
        sides.append(side)
        for i in range(nu):
            for j in range(nv):four=(side[i,j],side[i+1,j],side[i+1,j+1],side[i,j+1]);shape.faces.new(four if up else four[::-1])
    keep(stuff,shape,stand(spot,turn,tilt) if lean is None else stand(spot,turn,lean-90)@Matrix.Translation((0,-deep/2,0)),tint,85)

def sheen(stuff,wide,high,spot,bright=1,dark=.3,grid=(4,3)):
    """The flat front of a screen or a mirror, lighter to its upper left, as if it reflected a room."""
    shape=bmesh.new();x0,y0,z0=spot;rows=[[shape.verts.new((-wide/2+wide*i/grid[0],0,high*j/grid[1])) for i in range(grid[0]+1)] for j in range(grid[1]+1)]
    for one,two in zip(rows,rows[1:]):
        for i in range(grid[0]):shape.faces.new((one[i],two[i],two[i+1],one[i+1]))
    keep(stuff,shape,stand(spot),lambda p:dark+(bright-dark)*max(0,min(1,.5+(x0-p.x)/wide*.7+((p.z-z0)/high-.5)*.7))**1.6)

# ---------------------------------------------------------------- light, check and file
REACH,DEPTH,LEAST=.35,.75,.4 # how far a part takes light from another one, how much, and what always stays
WAYS=[(math.sqrt((i+.5)/32)*math.cos(i*2.39996),math.sqrt((i+.5)/32)*math.sin(i*2.39996),math.sqrt(1-(i+.5)/32)) for i in range(32)]

def open_sky(tree,thin,point,normal):
    """How much light from around reaches a point of a face: 1 in the open, less in a gap or under a top. None inside another part."""
    side=normal.orthogonal().normalized();up=normal.cross(side);start=point+normal*.003;lost=within=0
    for a,b,c in WAYS:
        way=side*a+up*b+normal*c;_,facing,index,far=tree.ray_cast(start,way,REACH)
        if far is None:
            if way.z<0 and start.z<-way.z*REACH:lost+=.45*(1+start.z/way.z/REACH) # the floor
        elif facing.dot(way)>0 and index not in thin:within+=1
        else:lost+=1-far/REACH
    return None if within>len(WAYS)/3 else max(LEAST,1-DEPTH*lost/len(WAYS))

def lights():
    """The light at the corners of all faces, by place and direction. It is measured between a corner and the middle of its face, so
    something small on a large top does not darken all of it. The file keeps it in its colors."""
    points,faces,thin=[],[],set()
    for part in PARTS:
        if part['stuff'] in CLEAR:continue
        if part['stuff'] in THIN:thin.update(range(len(faces),len(faces)+len(part['faces'])))
        faces+=[[len(points)+i for i in face] for face in part['faces']];points+=part['points']
    tree=BVHTree.FromPolygons(points,faces);sums={}
    for part in PARTS:
        corner=0
        for face,(middle,normal,area) in zip(part['faces'],part['flat']):
            for i in face:
                known=sums.setdefault(spot_of(part['points'][i],part['normals'][corner]),[0,0]);corner+=1
                for near in(.1,.4,.7):
                    light=open_sky(tree,thin,part['points'][i].lerp(middle,near),normal)
                    if light is not None:known[0]+=light*area;known[1]+=area
    return {spot:total/area if area else .7 for spot,(total,area) in sums.items()}

def spot_of(point,normal):return tuple(round(v,4) for v in(*point,*normal))

def write(piece):
    """Checks the size and the middle of what was built, and writes it as one mesh. Returns its size, its triangles and its bytes."""
    points=[point for part in PARTS for point in part['points']];low=[min(p[i] for p in points) for i in range(3)];high=[max(p[i] for p in points) for i in range(3)]
    size=[high[i]-low[i] for i in range(3)];off=[size[i]-piece['size'][i] for i in range(3)]+[(low[0]+high[0])/2,(low[1]+high[1])/2,low[2]]
    if max(map(abs,off))>.005:raise ValueError(f"{piece['id']} is {[round(v,3) for v in size]}, not {piece['size']}; middle {[round(v,3) for v in off[3:]]}")
    faces=[];first=0
    for part in PARTS:faces+=[[first+i for i in face] for face in part['faces']];first+=len(part['points'])
    light=lights();names=list(dict.fromkeys(part['stuff'] for part in PARTS))
    # The other way round than here: Blender's front is -y, which the file turns into +z.
    mesh=bpy.data.meshes.new(piece['id']);mesh.from_pydata([(p.x,-p.y,p.z) for p in points],[],[face[::-1] for face in faces])
    for name in names:mesh.materials.append(material(name))
    colors=mesh.color_attributes.new('Light','FLOAT_COLOR','CORNER');normals=[];face_at=corner_at=0
    for part in PARTS:
        taken=0;tint=part['tint']
        for face in part['faces']:
            polygon=mesh.polygons[face_at];polygon.material_index=names.index(part['stuff']);polygon.use_smooth=True;face_at+=1
            for back in range(len(face)-1,-1,-1):
                point,normal=part['points'][face[back]],part['normals'][taken+back];value=bounced(light[spot_of(point,normal)],part['stuff'])*(tint(point) if callable(tint) else tint)
                colors.data[corner_at].color=(value,value,value,1);normals.append((normal.x,-normal.y,normal.z));corner_at+=1
            taken+=len(face)
    mesh.normals_split_custom_set(normals);mesh.color_attributes.active_color=colors
    thing=bpy.data.objects.new(piece['id'],mesh);bpy.context.collection.objects.link(thing)
    path=PUBLIC/piece['model'].lstrip('/');path.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_yup=True,export_texcoords=False,export_animations=False,export_skins=False,export_morph=False,
        export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=6,export_draco_position_quantization=14)
    return size,sum(len(face)-2 for face in faces),path.stat().st_size

# ---------------------------------------------------------------- what several pieces share
def front(stuff,left,right,low,high,y,thick=.02,tint=1):
    """A door or the front of a drawer, with a narrow gap around it."""
    box(stuff,(right-left-.008,thick,high-low-.008),((left+right)/2,y+thick/2,low+.004),soft=.003,tint=tint)

def pull(size,spot,stuff='brass'):rail(stuff,size,spot,soft=.004)
def knob(x,y,z,r=.011,stuff='brass'):turned(stuff,[(r*.5,0),(r*.5,r*.7),(r,r),(r,r*1.5),(0,r*1.6)],(x,y,z),sides=10,tilt=-90)

def bedding(wide,head,foot,z,cover,pillows,thick=.2,start=.54,band=.22,grid=(6,7),size=(.62,.42,.16),fine=(9,7)):
    """Mattress, cover with a turned-down sheet, and pillows, between the head and the foot of a bed."""
    top=z+thick;begin=head+start
    soft('trim',(wide-.02,foot-.02-head,thick),(0,(head+foot-.02)/2,z),r=.03,grid=(1,2),tint=.96)
    soft(cover,(wide+.03,foot-begin,.19),(0,(begin+foot)/2,top-.165),r=.045,grid=grid,crown=.018,wave=.006,rounds=(3,0))
    soft('linen',(wide+.036,band,.19),(0,begin+band/2-.004,top-.155),r=.045,ends=.014,grid=(grid[0],2),crown=.008,wave=.006,rounds=(3,0),tint=.97)
    for i,x in enumerate(pillows):pillow('trim',size,(x,head+.03+size[1]/2,top-.004),tilt=-9,turn=(-2,3)[i%2],grid=fine,tint=1-.03*i)

def tap(spot,high,reach,z,way=(0,1)):
    """A tap with a lever. Its spout reaches out by `reach`, to the front or to the side that `way` gives."""
    x,y=spot;a,b=way;out=lambda far,up:(x+a*far,y+b*far,z+up)
    turned('steel',[(.025,0),(.025,.008),(.017,.014),(.017,.06),(0,.063)],(x,y,z),sides=14)
    pipe('steel',.011,bent([out(0,.04),out(0,high-.011),out(reach,high-.011),out(reach,high-.06)],.045,4),sides=8)
    pipe('steel',.0055,[(x+b*.012,y+a*.012,z+.05),(x+b*.06,y+a*.06,z+.078)],sides=6)

def dining_chair(wood='oak',pad='stone',rails=True):
    """A wooden chair with a filled seat, 44 cm wide, 50 cm deep and 86 cm high. Under a table its rails do not show."""
    for side in(-1,1):
        pipe(wood,.0145,[(side*.183,-.19,0),(side*.186,-.178,.44),(side*.19,-.2355,.86)],sides=6)
        leg(wood,(side*.18,.195),.42,.017,.0115,(side*.006,.02),6)
        if rails:box(wood,(.02,.36,.045),(side*.178,.01,.385),soft=0)
    if rails:box(wood,(.36,.02,.045),(0,.195,.385),soft=0)
    slab(pad,(.44,.43,.05),(0,.035,.425),r=.055,soft=.018,steps=2)
    for low,high in((.60,.665),(.74,.835)): # two bowed rails for the back
        rows=[]
        for i in range(6):
            x=-.19+.076*i;y=-.2095-.0215*(1-(x/.19)**2)-(low-.6)*.06;rows.append([(x,y+.009,low),(x,y+.003,high),(x,y-.011,high),(x,y-.005,low)])
        loft(wood,rows,crease=40)

def table_legs(wood,wide,deep,high):
    for a in(-1,1):
        for b in(-1,1):loft(wood,[outline(.032,.032,.006,0,a*wide/2,b*deep/2,1),outline(.055,.055,.008,high,a*(wide/2-.006),b*(deep/2-.006),1)],crease=50)
    for b in(-1,1):box(wood,(wide-.05,.02,.07),(0,b*(deep/2-.012),high-.07),soft=0)
    for a in(-1,1):box(wood,(.02,deep-.05,.07),(a*(wide/2-.012),0,high-.07),soft=0)

def bowl(spot,stuff='ceramic',r=.12,high=.06):turned(stuff,[(r*.45,0),(r*.8,high*.45),(r,high),(r*.95,high),(r*.65,high*.42),(0,high*.2)],spot,sides=18)

def cupboard(wide,columns,top=.86):
    """The lower cupboard of a kitchen with a drawer above each door. Its inside is open above `top`, for a sink."""
    box('charcoal',(wide-.02,.46,.1),(0,-.06,0),soft=0);box('trim',(wide,.53,top-.1),(0,-.035,.1),soft=.003,tint=.93)
    if top<.86:
        for x in(-1,1):box('trim',(.018,.53,.861-top),(x*(wide/2-.009),-.035,top-.001),soft=0,tint=.93)
        for y in(-.291,.221):box('trim',(wide-.03,.018,.861-top),(0,y,top-.001),soft=0,tint=.93)
    box('charcoal',(wide-.012,.004,.75),(0,.231,.105),soft=0);each=wide/columns
    for i in range(columns):
        left=-wide/2+each*i;front('trim',left,left+each,.7,.858,.233);front('trim',left,left+each,.102,.7,.233)
        pull((.16,.012,.012),(left+each/2,.259,.79),'steel');pull((.012,.012,.16),(left+(each-.05 if i%2==0 else .05),.259,.5),'steel')

def sheet_with_hole(stuff,left,right,rear,near,hole,z,thick,r=.0005,steps=4,**more):
    """A plate with a hole that has round corners. `hole` is left, right, rear, near and the radius."""
    a,b,c,d,inside=hole;inner=lambda z:outline(b-a,d-c,inside,z,(a+b)/2,(c+d)/2,steps);outer=lambda z:outline(right-left,near-rear,r,z,(left+right)/2,(rear+near)/2,steps)
    loft(stuff,[inner(z-thick),outer(z-thick),outer(z),inner(z),inner(z-thick)],ends=False,**more)

def basin(stuff,hole,z,deep,shrink=.05,steps=4,tint=1):
    """The inside of a sink, from the edge of its hole down, with its drain."""
    a,b,c,d,r=hole;x,y=(a+b)/2,(c+d)/2;size=lambda less,z,r:outline(b-a-less,d-c-less,r,z,x,y,steps)
    loft(stuff,[size(-.004,z-deep-.006,r),size(-.004,z-.001,r),size(0,z,r),size(.004,z-.004,r),size(shrink*.4,z-deep*.8,r),size(shrink,z-deep*.97,r),size(shrink*2.4,z-deep,r*.6)],tint=tint)
    turned('steel',[(.036,0),(.036,.004),(.026,.004),(.02,.0005),(0,.0005)],(x,y,z-deep),sides=16);turned('black',[(.018,0),(.018,.002),(0,.002)],(x,y,z-deep),sides=10)

# ---------------------------------------------------------------- bedroom
def bed_single():
    for low,high in((.28,.605),(.615,.95)):box('oak',(1,.042,high-low),(0,-.979,low),soft=.014,steps=2,tint=1 if low>.5 else .96)
    box('oak',(.94,.02,.6),(0,-.98,.3),soft=0,tint=.8)
    for x in(-.465,.465):rail('oak',(.055,.04,.29),(x,-.979,0));leg('oak',(x,.94),.17,.024,.016)
    for x in(-.484,.484):box('oak',(.032,1.93,.15),(x,.012,.16),soft=.008)
    box('oak',(1,.03,.19),(0,.985,.15),soft=.012);bedding(.93,-.955,.965,.27,'sage',[0])

def bed_double():
    for i in range(5):box('linen',(.3,.09,.79),(-.6+.3*i,-.98,.26),soft=.03,steps=2,tint=.97-.03*(i%2))
    for x in(-.69,.69):rail('walnut',(.06,.06,.27),(x,-.98,0));leg('walnut',(x*.96,.94),.13,.028,.019)
    box('walnut',(1.48,1.955,.17),(0,.0475,.12),soft=.014);bedding(1.43,-.93,1.005,.28,'stone',[-.355,.355],size=(.66,.43,.17),fine=(8,6))
    soft('rust',(1.482,.46,.19),(0,.66,.352),r=.05,ends=.014,grid=(6,3),crown=.008,wave=.006,rounds=(3,0))

def bed_double_deck():
    for x in(-.48,.48):
        for y in(-1.11,.85):rail('oak',(.06,.06,1.7),(x,y,0),soft=.01)
    for z,cover in((.28,'stone'),(1.2,'sage')):
        for x in(-.485,.485):rail('oak',(.03,1.9,.13),(x,-.13,z),tint=.96)
        for y in(-1.11,.85):rail('oak',(.9,.03,.13),(0,y,z),tint=.96)
        bedding(.91,-1.085,.825,z+.03,cover,[0],thick=.15,start=.5,band=.18,grid=(3,4),size=(.6,.4,.14),fine=(8,6))
    for z in(1.46,1.6):
        for x in(-.485,.485):rail('oak',(.024,1.9,.065),(x,-.13,z))
        rail('oak',(.9,.024,.065),(0,-1.11,z));rail('oak',(.46,.024,.065),(-.22,.85,z))
    box('oak',(.024,.03,.3),(.01,.85,1.32),soft=0)
    for z in(.52,.68):rail('oak',(.9,.024,.065),(0,-1.11,z))
    for x in(.058,.422):beam('oak',(x,1.1235,.002),(x,.893,1.52),.036,.03)
    for z in(.3,.6,.9,1.2):pipe('oak',.016,[(.06,1.123-z*.1517,z),(.42,1.123-z*.1517,z)],sides=8,tint=.94)

def wardrobe():
    for x in(-.589,.589):box('oak',(.022,.565,2.05),(x,-.0175,0),soft=.003)
    box('oak',(1.157,.565,.022),(0,-.0175,2.026),soft=.003);box('charcoal',(1.156,.5,.075),(0,-.04,0),soft=0);box('charcoal',(1.156,.552,1.95),(0,-.012,.075),soft=0)
    box('oak',(1.157,.012,1.95),(0,-.294,.075),soft=0,tint=.9)
    for i in range(3):left=-.578+.3853*i;front('trim',left,left+.3853,.077,2.024,.267,thick=.021);pull((.014,.012,.42),(left+(.343 if i==0 else .042),.294,.92))

def night_table():
    legs('oak',.34,.28,.15,.017,.01,y=-.015)
    for x in(-.214,.214):box('oak',(.022,.39,.35),(x,-.015,.15),soft=.003)
    for z in(.15,.33,.478):box('oak',(.407 if z<.4 else .45,.39,.022),(0,-.015,z),soft=.003)
    box('oak',(.42,.012,.33),(0,-.2,.16),soft=0,tint=.9);front('trim',-.203,.203,.173,.33,.17);knob(0,.19,.25,.012)
    box('rust',(.2,.14,.026),(-.03,-.01,.352),soft=.003,turn=8);box('linen',(.18,.13,.02),(-.02,-.01,.378),soft=.003,turn=-6)
    turned('sage',[(.046,0),(.06,.01),(.069,.04),(.064,.08),(.04,.118),(.018,.14),(.012,.16),(.012,.21)],(0,-.03,.5),sides=20,crease=100)
    loft('linen',[ring(.125,0,24),ring(.085,.19,24),ring(.081,.19,24),ring(.121,0,24),ring(.125,0,24)],(0,-.03,.69),crease=30,ends=False)

def chest_of_drawers():
    legs('oak',.86,.3,.14,.02,.012,y=-.015)
    for x in(-.489,.489):box('oak',(.022,.43,.70),(x,-.015,.14),soft=.003)
    box('oak',(1,.43,.024),(0,-.015,.816),soft=.004);box('oak',(.956,.43,.022),(0,-.015,.14),soft=.003);box('charcoal',(.956,.417,.655),(0,-.0115,.161),soft=0);box('oak',(.956,.01,.655),(0,-.225,.161),soft=0,tint=.9)
    for row in range(3):
        for side in(-1,1):front('trim',min(0,side*.478),max(0,side*.478),.163+.2175*row,.3805+.2175*row,.2);pull((.14,.0105,.012),(side*.239,.225,.265+.2175*row))

def dressing_table():
    slab('oak',(1,.43,.028),(0,-.185,.722),r=.012,soft=.004,steps=2,under=True);box('oak',(.95,.38,.1),(0,-.19,.622),soft=.003,tint=.95)
    for side in(-1,1):front('trim',min(0,side*.45),max(0,side*.45),.627,.717,0,thick=.016);knob(side*.225,.0145,.672,.0095)
    legs('oak',.86,.29,.625,.02,.012,y=-.19)
    turned('brass',[(.262,0),(.29,.004),(.29,.018),(.272,.022),(.272,.017),(0,.017)],(0,-.367,1.06),sides=36,tilt=-90)
    turned('mirror',[(.272,.0185),(.19,.0185),(.1,.0185),(0,.0185)],(0,-.367,1.06),sides=36,tilt=-90,tint=lambda p:.62+.38*max(0,min(1,.5+(p.z-1.06-p.x)*1.25)))
    for x in(-.09,.09):rail('brass',(.014,.02,.07),(x,-.356,.75),soft=.003)
    box('brass',(.26,.07,.01),(0,-.355,.75),soft=.003)
    slab('trim',(.17,.11,.05),(.32,-.24,.75),r=.012,soft=.005,steps=2);turned('sage',[(.02,0),(.024,.008),(.024,.05),(.009,.06),(.009,.08),(0,.081)],(.2,-.27,.75),sides=12);turned('rust',[(.016,0),(.018,.03),(.011,.036),(.011,.055),(0,.056)],(.145,-.235,.75),sides=12)
    with at(0,.22):
        turned('linen',[(.16,0),(.176,.012),(.18,.035),(.176,.058),(.15,.076),(.08,.085),(0,.088)],(0,0,.36),sides=24,crease=180);turned('oak',[(.15,0),(.155,.02),(0,.02)],(0,0,.342),sides=16)
        for turn in(45,135,225,315):
            with at(0,0,turn):leg('oak',(0,.105),.345,.016,.01,(0,.03))

# ---------------------------------------------------------------- living room
def seat(x,y,wide=.55,deep=.64,tint=1,stuff='stone',z=.27,high=.17):soft(stuff,(wide,deep,high),(x,y,z),r=.05,crown=.016,pinch=.01,wave=.0022,tint=tint)
def back(x,y,wide=.54,high=.36,turn=0,tint=1,stuff='stone',z=.408,thick=.17):
    with at(x,y,turn):soft(stuff,(wide,high,thick),(0,0,z),r=.06,grid=(3,2),crown=.03,pinch=.03,lean=11,tint=tint)
def cushion(x,y,turn,stuff,size=(.42,.38,.17),z=.42,lean=20):
    with at(x,y,turn):pillow(stuff,size,(0,0,z),lean=lean,grid=(8,6))
def arm(x,y,wide,deep,stuff='stone'):soft(stuff,(wide,deep,.46),(x,y,.12),r=.05,grid=(1,3) if deep>wide else (3,1),crown=.008,corner=3,tint=.97)

def sofa():
    legs('walnut',1.76,.68,.13,.022,.014,sides=6)
    box('stone',(1.86,.83,.17),(0,0,.12),soft=.02,tint=.9);slab('stone',(1.68,.17,.56),(0,-.355,.12),r=.045,soft=.04,steps=2,crease=100)
    for side in(-1,1):arm(side*.915,.005,.17,.87)
    for i,x in enumerate((-.554,0,.554)):seat(x,.114,tint=1-.03*(i%2));back(x,-.285,tint=.98-.03*(i%2))
    cushion(-.6,-.075,-16,'rust');cushion(.61,-.075,14,'linen')

def sofa_corner():
    for x,y in((-1.1,-.78),(1.1,-.78),(1.1,-.1),(-1.1,.78),(-.42,.78)):leg('walnut',(x,y),.13,.022,.014,sides=6)
    box('stone',(2.3,.83,.17),(0,-.435,.12),soft=.02,tint=.9);box('stone',(.83,.88,.17),(-.76,.39,.12),soft=.02,tint=.9)
    slab('stone',(2.23,.17,.56),(-.085,-.79,.12),r=.045,soft=.04,steps=2,crease=100);slab('stone',(.17,1.5,.56),(-1.114,-.045,.12),r=.045,soft=.04,steps=2,crease=100)
    arm(1.115,-.435,.17,.87);arm(-.76,.79,.87,.17)
    for x,wide,tint in((-.652,.66,.98),(.018,.67,1),(.692,.67,.97)):seat(x,-.326,wide,tint=tint)
    seat(-.652,.36,.66,.69,1)
    for x,wide,tint in((-.665,.68,.95),(.018,.66,.98),(.692,.66,.95)):back(x,-.72,wide,tint=tint)
    back(-1.045,.375,.64,turn=-90,tint=.98);back(-1.045,-.245,.58,turn=-90,tint=.95)
    cushion(.76,-.51,16,'rust');cushion(-.8,.42,-76,'linen')

def armchair():
    legs('walnut',.6,.58,.17,.021,.013)
    way=[(.336,.41,.045),(.336,.4,.014),(.336,.375,0)]+[(.336,.27-.1*i,0) for i in range(4)]+[(.166+.17*math.cos(t),-.176-.17*math.sin(t),0) for t in(math.pi/2*k/5 for k in range(6))]+[(0,-.346,0)]
    way+=[(-x,y,less) for x,y,less in way[-2::-1]];rings=[]
    for i,(x,y,less) in enumerate(way):
        ahead=Vector(way[min(i+1,len(way)-1)][:2])-Vector(way[max(i-1,0)][:2]);out=-Vector((-ahead.y,ahead.x)).normalized();rise=min(1,max(0,(.12-y)/.42));top=.56+.26*(rise*rise*(3-2*rise))-less;thick=.064-less;foot=.17+less*.5
        rings.append([(x+out.x*o,y+out.y*o,z) for o,z in((-thick*.8,foot),(thick*.8,foot),(thick,foot+.04),(thick,top-.045),(thick*.62,top-.009),(0,top),(-thick*.62,top-.009),(-thick,top-.045),(-thick,foot+.04))])
    loft('linen',rings,crease=80);box('linen',(.6,.72,.13),(0,.02,.16),soft=.02,tint=.9)
    seat(0,.075,.545,.655,.97,'linen');cushion(0,-.185,0,'rust',(.46,.31,.15),.44,16)

def coffee_table():
    loft('walnut',[outline(1.1,.6,.06,0),outline(1.1,.6,.06,.028),outline(1.09,.59,.055,.033),outline(1,.5,.03,.033),outline(1,.5,.03,.012)],(0,0,.367));slab('counter',(.998,.498,.026),(0,0,.37),r=.03,soft=.002)
    legs('walnut',.94,.44,.37,.021,.013);slab('walnut',(.88,.38,.016),(0,0,.14),r=.02,soft=.004,steps=2,under=True)
    box('sage',(.24,.17,.022),(-.2,.02,.397),soft=.003,turn=12,tint=.95);box('trim',(.21,.15,.018),(-.195,.02,.419),soft=.003,turn=4);bowl((.22,-.03,.396),r=.09,high=.05)

def side_table():
    turned('oak',[(.2,0),(.22,.004),(.225,.012),(.225,.034),(.221,.038),(.204,.038),(.2,.034),(.2,.022)],(0,0,.482),sides=36,crease=40)
    for turn in(30,150,270):
        with at(0,0,turn):pipe('iron',.009,[(0,.195,0),(0,.11,.484)],sides=8)
    turned('iron',[(.118,-.006),(.124,0),(.118,.006),(.112,0),(.118,-.006)],(0,0,.4),sides=20,ends=False)

def tv_bench():
    for x in(-.7,.7):
        for y in(-.13,.1):leg('iron',(x,y),.13,.014,.01)
    for x in(-.789,-.267,.267,.789):box('walnut',(.022,.39,.33),(x,-.015,.13),soft=.003)
    for z in(.13,.438):box('walnut',(1.6,.39,.022),(0,-.015,z),soft=.003)
    box('walnut',(1.56,.012,.31),(0,-.2,.14),soft=0,tint=.7);box('walnut',(.512,.37,.016),(0,-.02,.285),soft=0,tint=.9)
    for left,right in((-.778,-.278),(.278,.778)):front('walnut',left,right,.153,.437,.175,thick=.02,tint=.95);pull((.2,.012,.012),((left+right)/2,.204,.4))
    box('iron',(.3,.2,.045),(-.06,-.02,.301),soft=.004);books(0,.245,.152,.125,23,-.06);bowl((-.14,.03,.152),'linen',.08,.055)
    slab('black',(.32,.19,.012),(0,-.045,.46),r=.02,soft=.003,steps=2);box('black',(.07,.03,.06),(0,-.055,.47),soft=.004)
    box('black',(1.22,.04,.7),(0,-.0525,.45),soft=.006);sheen('screen',1.2,.67,(0,-.0318,.467));box('charcoal',(.5,.02,.3),(0,-.078,.6),soft=.004)

def books(left,right,low,most,seed,y=-.13):
    """A row of books between two places on a shelf, with their backs at `y`. The same seed gives the same row."""
    x=left
    while True:
        seed=seed*16807%2147483647;wide=.02+seed%23/1000;high=most*(.7+seed%7*.045)
        if x+wide>right:return
        box(('rust','stone','sage','charcoal','linen','walnut','sage','stone','rust','charcoal','trim')[seed//29%11],(wide-.002,.15+seed%5*.012,high),(x+wide/2,y+.075+seed%5*.006,low),soft=0,tint=.86+seed%4*.045);x+=wide

def bookshelf():
    for x in(-.389,.389):box('oak',(.022,.3,1.8),(x,0,0),soft=.004)
    box('oak',(.76,.014,1.71),(0,-.142,.07),soft=0,tint=.92)
    for z in(.06,.4,.74,1.08,1.42,1.765):box('oak',(.757,.279,.022),(0,.0045,z),soft=.003)
    box('oak',(.757,.02,.06),(0,.11,0),soft=0,tint=.9)
    books(-.37,.02,.422,.26,11);books(.12,.37,.422,.27,97);books(-.37,.36,.762,.26,5);books(-.1,.37,1.102,.27,31);books(-.37,-.05,1.442,.25,71)
    for x in(-.19,.19):soft('rug',(.34,.24,.25),(x,.01,.082),r=.02,grid=(1,1),corner=1,tint=.95)
    turned('ceramic',[(.045,0),(.07,.05),(.062,.13),(.03,.17),(.034,.2),(0,.19)],(-.25,.02,1.102),sides=14);bowl((.14,.02,1.442),'rust',.09,.07);turned('trim',[(.03,0),(.032,.14),(.026,.15),(0,.15)],(.29,.02,1.442),sides=12)

# ---------------------------------------------------------------- dining
def tucked(spots,**look):
    """Chairs with their seats under the table. A spot is where the edge of the table crosses the chair, and the way it faces."""
    for x,y,turn in spots:
        with at(x,y,turn),at(0,-.125):dining_chair(rails=False,**look)

def dining_set_4():
    tucked([(-.29,-.375,0),(.29,-.375,0),(-.29,.375,180),(.29,.375,180)]);slab('oak',(1.2,.75,.03),(0,0,.72),r=.04,soft=.006,under=True);table_legs('oak',1.09,.64,.72);bowl((0,0,.75),r=.13,high=.065)

def dining_set_6():
    tucked([(-.35,-.425,0),(.35,-.425,0),(.75,0,90),(.35,.425,180),(-.35,.425,180),(-.75,0,270)],wood='walnut',pad='linen');slab('walnut',(1.5,.85,.032),(0,0,.72),r=.04,soft=.006,under=True);table_legs('walnut',1.38,.73,.72)
    slab('linen',(.95,.3,.003),(0,0,.752),r=.004,soft=.001,steps=1,tint=.95);bowl((.0,0,.755),r=.12,high=.065)

def dining_set_round():
    tucked([(0,-.525,0),(.525,0,90),(0,.525,180),(-.525,0,270)]);turned('oak',[(.545,0),(.57,.012),(.57,.024),(.563,.03)],(0,0,.72),sides=48,crease=50)
    turned('iron',[(.27,0),(.27,.012),(.24,.024),(.06,.05),(.04,.1),(.04,.62),(.16,.72)],(0,0,0),sides=20,crease=50);bowl((0,0,.75),r=.13,high=.065)

def chair():dining_chair()

# ---------------------------------------------------------------- kitchen
def kitchen_counter():
    cupboard(1.2,3);box('granite',(1.2,.6,.04),(0,0,.86),soft=.004);box('granite',(1.2,.022,.025),(0,-.289,.895),soft=.003)

def kitchen_sink():
    cupboard(1,2,top=.715);sheet_with_hole('granite',-.5,.5,-.3,.3,(-.42,.42,-.19,.22,.02),.9,.04);box('granite',(1,.022,.025),(0,-.289,.895),soft=.003)
    pan=(-.4,.03,-.165,.195,.06);sheet_with_hole('steel',-.43,.43,-.2,.23,pan,.904,.006,r=.03);basin('steel',pan,.904,.17)
    for i in range(6):rail('steel',(.012,.33,.005),(.1+.058*i,.015,.903),soft=.002)
    tap((-.185,-.236),.246,.176,.904)

def stove():
    for x in(-.25,.25):
        for y in(-.25,.18):turned('black',[(.018,0),(.018,.04)],(x,y,0),sides=8)
    box('steel',(.6,.555,.845),(0,-.0325,.035),soft=.006);box('black',(.584,.54,.01),(0,-.0325,.876),soft=.003);box('steel',(.6,.02,.035),(0,-.3,.88),soft=.004)
    for x,y,r in((-.14,-.15,.1),(.14,-.15,.085),(-.14,.11,.085),(.14,.11,.1)):
        turned('steel',[(r*.56,0),(r*.52,.008),(r*.38,.009)],(x,y,.885),sides=16,ends=False);turned('iron',[(r*.4,.004),(r*.4,.014),(r*.32,.018),(0,.0185)],(x,y,.888),sides=16,ends=False)
        turned('iron',[(r,.024),(r,.034),(r-.009,.034),(r-.009,.024)],(x,y,.886),sides=20,ends=False,crease=40)
        for turn in(45,135,225,315):
            with at(x,y,turn):beam('iron',(0,r*.45,.915),(0,r,.915),.009,.01,soft=0);box('iron',(.009,.009,.028),(0,r-.005,.886),soft=0)
    box('steel',(.596,.03,.095),(0,.258,.782),soft=.006,tint=.95)
    for i in range(5):turned('black',[(.021,0),(.0205,.02),(.018,.024),(0,.024)],(-.22+.11*i,.273,.83),sides=10,tilt=-90,ends=False);box('steel',(.004,.004,.016),(-.22+.11*i,.2965,.834),soft=0)
    box('charcoal',(.58,.006,.74),(0,.246,.04),soft=0);front('steel',-.298,.298,.225,.775,.247,thick=.032);box('black',(.46,.004,.29),(0,.2795,.36),soft=0);sheen('screen',.44,.27,(0,.2821,.37),.8,.25);front('steel',-.298,.298,.045,.22,.247,thick=.03)
    pipe('steel',.0095,[(-.24,.3005,.705),(.24,.3005,.705)],sides=10)
    for x in(-.2,.2):box('steel',(.014,.024,.012),(x,.288,.699),soft=0)

def fridge():
    for x in(-.24,.24):
        for y in(-.27,.2):turned('black',[(.02,0),(.02,.035)],(x,y,0),sides=8)
    box('steel',(.6,.585,1.62),(0,-.0475,.03),soft=.012,tint=.82);box('charcoal',(.57,.012,1.58),(0,.249,.045),soft=0)
    for low,high in((.05,1.105),(1.115,1.65)):soft('steel',(.6,.066,high-low),(0,.287,low),r=.016,ends=.02,grid=(1,1),corner=3)
    for low,long in((.62,.42),(1.16,.26)):
        rail('iron',(.022,.012,long),(-.245,.334,low),soft=.005)
        for z in(low+.03,low+long-.05):box('iron',(.014,.016,.02),(-.245,.324,z),soft=0)

# ---------------------------------------------------------------- bathroom
def toilet():
    egg=lambda half,rear,near,y,z:oval(half,rear,near,z,0,y,30)
    loft('ceramic',[egg(.105,.23,.17,.02,0),egg(.108,.235,.175,.02,.012),egg(.098,.22,.155,.02,.1),egg(.105,.23,.165,.03,.19),egg(.14,.25,.2,.06,.28),egg(.17,.255,.236,.09,.345),egg(.178,.255,.249,.1,.378),egg(.174,.25,.245,.1,.392)],crease=80)
    box('ceramic',(.23,.24,.38),(0,-.2,0),soft=.03,steps=2)
    loft('trim',[egg(.176,.25,.246,.1,.393),egg(.18,.253,.25,.1,.4),egg(.18,.253,.25,.1,.407),egg(.176,.25,.246,.1,.411)],crease=70)
    loft('trim',[egg(.176,.248,.246,.1,.412),egg(.18,.252,.25,.1,.417),egg(.178,.25,.248,.1,.424),egg(.145,.205,.21,.105,.434),egg(.06,.08,.09,.105,.4385)],crease=12)
    for x in(-.075,.075):box('steel',(.03,.026,.02),(x,-.148,.412),soft=.005)
    slab('ceramic',(.366,.18,.36),(0,-.257,.392),r=.03,soft=.004,under=True);slab('ceramic',(.38,.196,.034),(0,-.252,.75),r=.032,soft=.008,under=True);turned('steel',[(.024,0),(.024,.004),(.02,.0055)],(0,-.252,.7843),sides=18)

def wash_basin():
    for x in(-.25,.25):
        for y in(-.17,.15):leg('iron',(x,y),.16,.013,.01)
    box('oak',(.57,.4,.56),(0,-.02,.15),soft=.004,tint=.95);box('charcoal',(.556,.004,.6),(0,.181,.16),soft=0)
    for x in(-.277,.277):box('oak',(.016,.4,.07),(x,-.02,.7),soft=0,tint=.95)
    for side in(-1,1):front('oak',min(0,side*.283),max(0,side*.283),.156,.766,.183);pull((.012,.012,.16),(side*.03,.209,.52))
    deep=lambda k,z,r=0:oval(.215*k,.145*k,.145*k,z,0,.035-r,28);rim=lambda wide,far,r,z:outline(wide,far,r,z,steps=6)
    loft('ceramic',[rim(.57,.43,.02,.765),rim(.6,.46,.03,.775),rim(.6,.46,.03,.832),rim(.588,.448,.026,.84),deep(1.02,.84),deep(.985,.834),deep(.9,.78),deep(.68,.735,.002),deep(.3,.722,.004)],crease=70)
    turned('steel',[(.024,0),(.024,.003),(.018,.004),(0,.002)],(0,.03,.7222),sides=14);tap((0,-.17),.18,.125,.84)

def shower():
    a,b=.9,.79;inner=lambda less,z:outline(b-less,b-less,.03,z)
    loft('ceramic',[outline(a,a,.012,0),outline(a,a,.012,.062),outline(a-.012,a-.012,.01,.068),inner(0,.068),inner(.012,.062),inner(.03,.036),oval(.05,.05,.05,.026)],crease=55)
    turned('steel',[(.044,0),(.044,.004),(.036,.005),(0,.003)],(0,0,.026),sides=18)
    for i in range(5):box('black',(.05-.012*abs(i-2),.004,.0015),(0,-.024+.012*i,.0295),soft=0)
    box('trim',(.9,.012,1.93),(0,-.444,.06),soft=.002) # the panel behind it
    for x in(-.4375,.4375):rail('steel',(.022,.022,1.9),(x,.4375,.066),soft=.003);rail('steel',(.022,.014,1.9),(x,-.431,.066),soft=.003);box('glass',(.006,.855,1.862),(x,0,.085),soft=0)
    for z in(.066,1.946):
        rail('steel',(.86,.02,.02),(0,.4375,z),soft=.003)
        for x in(-.4375,.4375):rail('steel',(.02,.86,.02),(x,0,z),soft=.003)
    box('glass',(.43,.006,1.862),(-.213,.4425,.085),soft=0);box('glass',(.43,.006,1.862),(.205,.4325,.085),soft=0)
    rail('steel',(.014,.014,1.862),(0,.4375,.085),soft=.003);pipe('steel',.008,bent([(.04,.446,.98),(.04,.408,.98),(.04,.408,1.28),(.04,.446,1.28)],.012,2),sides=6)
    pipe('steel',.0105,bent([(0,-.415,1.02),(0,-.415,2.0395),(0,-.17,2.0395),(0,-.17,2.01)],.05,4),sides=8);turned('steel',[(.12,0),(.12,.008),(.1,.014),(.02,.022),(0,.022)],(0,-.17,1.99),sides=24)
    rail('steel',(.26,.045,.045),(0,-.412,1),soft=.012)
    for x in(-.14,.14):turned('steel',[(.024,0),(.024,.035),(.02,.04),(0,.04)],(x,-.412,1.022),sides=12,turn=90 if x<0 else -90,tilt=90)
    pipe('steel',.007,bent([(.08,-.405,1.0),(.08,-.385,.6),(.16,-.405,.6),(.16,-.412,1.5)],.05,4),sides=6);pipe('steel',.011,[(.16,-.412,1.42),(.16,-.405,1.56),(.16,-.37,1.63)],sides=8);turned('steel',[(.03,0),(.036,.008),(.036,.02),(0,.024)],(.16,-.347,1.615),sides=14,tilt=35)

def bathtub():
    tub=lambda wide,deep,r,z,x:outline(wide,deep,r,z,x,0,6)
    loft('ceramic',[tub(1.42,.68,.03,0,0),tub(1.44,.69,.03,.01,0),tub(1.47,.72,.03,.5,0),tub(1.5,.75,.03,.515,0),tub(1.5,.75,.03,.542,0),tub(1.486,.736,.028,.55,0),tub(1.27,.6,.2,.55,-.035),tub(1.25,.58,.195,.541,-.033),tub(1.18,.53,.19,.36,-.012),tub(1.08,.46,.17,.19,.02),tub(.96,.38,.14,.14,.05),tub(.7,.2,.09,.128,.09)],crease=60)
    turned('steel',[(.032,0),(.032,.004),(.024,.005),(0,.003)],(.4,0,.13),sides=14);turned('steel',[(.03,0),(.03,.008),(.024,.012),(0,.012)],(.5735,0,.42),sides=14,turn=90,tilt=-83)
    turned('steel',[(.024,0),(.024,.008),(.015,.014),(.015,.05),(0,.052)],(.68,0,.549),sides=12);pipe('steel',.012,bent([(.68,0,.58),(.68,0,.708),(.54,0,.708),(.54,0,.66)],.045,4),sides=8)
    for y in(-.085,.085):turned('steel',[(.02,0),(.02,.006),(.012,.012),(.012,.035),(.021,.04),(.021,.054),(0,.056)],(.68,y,.549),sides=12)

# ---------------------------------------------------------------- work
def office_chair():
    """A chair on wheels, 60 cm wide, that looks to its front."""
    for turn in range(0,360,72):
        with at(0,0,turn):
            beam('iron',(0,.02,.085),(0,.245,.062),.04,.026);turned('black',[(.024,-.012),(.024,.012)],(0,.243,.0245),sides=8,turn=90,tilt=90);box('iron',(.018,.018,.03),(0,.243,.03),soft=0)
    turned('iron',[(.036,0),(.036,.1),(.024,.11),(.024,.33),(.075,.34),(.075,.36)],(0,0,.07),sides=12)
    soft('slate',(.48,.45,.09),(0,0,.42),r=.042,crown=.012,pinch=.03)
    rows=[]
    for i in range(7):
        x=-.205+.0683*i;y=-.252+.05*(abs(x)/.205)**2.2;thin=.02 if i in(0,6) else 0;low,high=.58+thin,.985-thin
        rows.append([(x,y+.032,low),(x,y+.044,low+.08),(x,y+.03,high-.05),(x,y+.018,high),(x,y+.004,high-.008),(x,y+.0,(low+high)/2),(x,y+.008,low)])
    loft('slate',rows,crease=75);beam('iron',(0,-.2,.4),(0,-.236,.72),.07,.018);box('iron',(.07,.2,.018),(0,-.12,.4),soft=.004)
    for side in(-1,1):
        pipe('iron',.011,bent([(side*.2,0,.42),(side*.272,0,.42),(side*.272,0,.65)],.03,2),sides=6);soft('iron',(.056,.25,.03),(side*.272,-.005,.645),r=.014,grid=(1,1),rounds=(1,1))

def desk_with_chair():
    slab('oak',(1.2,.6,.028),(0,-.25,.722),r=.012,soft=.004,steps=2,under=True)
    for y in(-.51,.01):rail('iron',(.03,.03,.722),(.55,y,0),soft=.003)
    for z in(0,.692):box('iron',(.03,.49,.03 if z else .02),(.55,-.25,z),soft=0)
    box('iron',(1.1,.03,.05),(0,-.5,.67),soft=0)
    box('trim',(.38,.52,.66),(-.385,-.265,.05),soft=.004,tint=.95);box('charcoal',(.34,.46,.05),(-.385,-.265,0),soft=0);box('charcoal',(.37,.004,.64),(-.385,-.004,.06),soft=0)
    for low,high in((.055,.33),(.33,.52),(.52,.708)):front('trim',-.575,-.195,low,high,-.002,thick=.018);pull((.12,.012,.012),(-.385,.022,high-.05))
    slab('black',(.24,.16,.01),(0,-.43,.75),r=.02,soft=.003,steps=2);box('black',(.045,.02,.16),(0,-.452,.755),soft=.003);box('black',(.54,.028,.33),(0,-.43,.83),soft=.005);sheen('screen',.525,.305,(0,-.4155,.845))
    slab('charcoal',(.42,.13,.014),(0,-.135,.75),r=.012,soft=.004,steps=2)
    for row in range(4):box('slate',(.39,.021,.004),(0,-.1755+.027*row,.7625),soft=0)
    soft('charcoal',(.06,.1,.032),(.29,-.13,.75),r=.015,grid=(1,1),rounds=(2,0))
    turned('ceramic',[(.037,0),(.04,.09),(.035,.09),(.033,.02),(0,.02)],(.45,-.42,.75),sides=12)
    for i,x in enumerate((.44,.455,.462)):beam(('rust','walnut','sage')[i],(x,-.42,.77),(x+.012*(i-1),-.43+.012*i,.9),.008,.008,soft=0)
    box('linen',(.2,.27,.012),(-.42,-.2,.75),soft=.002,turn=6)
    with at(0,.298,180):office_chair()

def visitor_chair():
    """A filled chair on steel legs for a meeting room, as large as the dining chair."""
    for side in(-1,1):
        for low,high in((-.215,-.15),(.215,.17)):pipe('iron',.011,[(side*.195,low,0),(side*.185,high,.44)],sides=6)
    slab('slate',(.44,.45,.06),(0,.025,.43),r=.07,soft=.02,steps=2);rows=[]
    for i in range(6):
        x=-.2+.08*i;y=-.2-.03*(1-(x/.2)**2);less=.03 if i in(0,5) else 0
        rows.append([(x,y+.04,.5+less),(x,y+.024,.7),(x,y+.002,.86-less),(x,y-.02,.852-less),(x,y-.012,.68),(x,y+.01,.5+less)])
    loft('slate',rows,crease=75)

def meeting_table():
    slab('walnut',(2.45,1.15,.034),(0,0,.711),r=.12,soft=.008,steps=5,under=True);box('iron',(.9,.12,.005),(0,0,.7435),soft=.0015)
    for x in(-.78,.78):rail('iron',(.09,.56,.69),(x,0,.02),soft=.01);box('iron',(.16,.72,.025),(x,0,0),soft=.006)
    box('iron',(1.5,.04,.12),(0,0,.5),soft=0)
    for x,y,turn in [(x,-.575,0) for x in(-.75,0,.75)]+[(1.225,0,90)]+[(x,.575,180) for x in(-.75,0,.75)]+[(-1.225,0,270)]:
        with at(x,y,turn),at(0,-.125):visitor_chair()

def filing_cabinet():
    box('paint',(.46,.58,1.33),(0,-.02,0),soft=.006);box('charcoal',(.44,.008,1.28),(0,.272,.025),soft=0)
    for i in range(4):
        low=.03+.3205*i;front('paint',-.228,.228,low,low+.3205,.275,thick=.018,tint=.97);rail('steel',(.15,.018,.016),(0,.3,low+.2),soft=.004);box('steel',(.09,.004,.045),(0,.294,low+.235),soft=.001);box('trim',(.078,.002,.033),(0,.297,low+.241),soft=0)
    knob(.185,.293,1.285,.01,'steel')

# ---------------------------------------------------------------- laundry
def washing_machine():
    for x in(-.22,.22):
        for y in(-.22,.22):turned('charcoal',[(.022,0),(.022,.035)],(x,y,0),sides=8)
    slab('trim',(.55,.57,.84),(0,0,.03),r=.035,soft=.006,under=True);slab('paint',(.56,.58,.035),(0,0,.866),r=.04,soft=.008,under=True)
    turned('steel',[(.205,0),(.205,.01),(.198,.015),(.168,.015),(.165,.011)],(0,.06,.9),sides=36,crease=40,ends=False)
    turned('screen',[(.166,0),(.164,.012),(.12,.019),(.06,.023),(0,.024)],(0,.06,.901),sides=36,tint=lambda p:.35+.5*max(0,min(1,.5-(p.x+p.y-.06)*1.9)));box('steel',(.09,.022,.012),(0,.243,.909),soft=.004)
    panel=[[(x,-.29,.898),(x,-.165,.898),(x,-.165,.922),(x,-.182,.94),(x,-.268,.976),(x,-.284,.98),(x,-.29,.974)] for x in(-.28,.28)];loft('paint',panel,crease=40)
    slope=math.degrees(math.atan2(.036,.086))
    turned('steel',[(.032,0),(.031,.014),(.027,.018),(0,.018)],(.17,-.225,.957),sides=18,tilt=-slope);box('black',(.12,.045,.002),(.04,-.225,.9575),soft=0,tilt=-slope)
    for i in range(4):turned('steel',[(.011,0),(.011,.004),(0,.005)],(-.22+.06*i,-.225,.957),sides=10,tilt=-slope)

def laundry_sink():
    legs('steel',.52,.46,.56,.016,.016,0);box('steel',(.53,.47,.018),(0,0,.16),soft=.004)
    turned('rug',[(.13,0),(.16,.02),(.19,.25),(.196,.262),(.184,.262),(.17,.17)],(-.02,0,.178),sides=20,crease=50,ends=False);soft('sage',(.28,.24,.07),(-.02,0,.4),r=.034,grid=(4,4),crown=.025,wave=.01,rounds=(2,0))
    edge=lambda less,r,z:outline(.51-less,.4-less,r,z,0,.035)
    loft('ceramic',[outline(.55,.5,.03,.55),outline(.585,.535,.025,.56),outline(.6,.55,.02,.8),outline(.6,.55,.02,.834),outline(.588,.538,.016,.84),edge(-.004,.052,.84),edge(.008,.05,.834),edge(.016,.05,.795)],crease=60,ends=False)
    pan=(-.247,.03,-.157,.227,.05);sheet_with_hole('ceramic',-.252,.252,-.162,.232,pan,.7955,.004,r=.05);basin('ceramic',pan,.795,.22,.03);box('ceramic',(.222,.386,.06),(.139,.035,.735),soft=.004)
    for i in range(6):pipe('ceramic',.011,[(.05,-.1+.055*i,.796),(.235,-.1+.055*i,.796)],sides=8)
    tap((-.11,-.222),.24,.17,.84)

# ---------------------------------------------------------------- decoration
def rug():
    box('rug',(2.18,1.6,.011),(0,0,0),soft=.004,tint=.9)
    def band(stuff,wide,deep,thick,tint=1):
        edge=lambda less,z:outline(wide-2*less,deep-2*less,.001,z,steps=1);loft(stuff,[edge(0,.01),edge(0,.0145),edge(thick,.0145),edge(thick,.01)],ends=False,tint=tint)
    band('stone',1.96,1.38,.05,.75);band('rust',1.8,1.22,.014,.9);band('stone',1.74,1.16,.008,.75)
    for i in range(43):x=-.86+.04*i;flat('rug',[(x,-.57,.0135),(x+.04,-.57,.0135),(x+.04,.57,.0135),(x,.57,.0135)],(.98,.86,1,.9,.94)[i*3%5]) # the woven middle
    for side in(-1,1):
        for i in range(20):box('linen',(.062,.024,.006),(side*1.119,-.76+.08*i,.001),soft=0,tint=.9)

def frond(turn,way,long,wide,tint=1):
    """A long leaf on its own stem. `way` are four points (outward, up) that bend it; the last `long` part of the way is the leaf."""
    a,b,c,d=(Vector((0,y,z)) for y,z in way);go=lambda t:(1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d
    with at(0,0,turn):
        pipe('leaf',.0065,[go((1-long+.03)*k/3) for k in range(4)],sides=4,tint=.85);shape=bmesh.new();rows=[]
        for k in range(10):
            s=k/9;t=1-long+long*s;here=go(t);ahead=(go(min(1,t+.02))-go(t-.02)).normalized();up=Vector((1,0,0)).cross(ahead);half=wide/2*max(.015,math.sin(math.pi*s**.75))**.85
            rows.append([shape.verts.new(here+Vector((v*half,0,0))+up*half*(.62*abs(v)-.3*v*v)) for v in(-1,-.5,0,.5,1)])
        for one,two in zip(rows,rows[1:]):
            for i in range(4):shape.faces.new((one[i],one[i+1],two[i+1],two[i]))
        keep('leaf',shape,Matrix(),tint,40)

FRONDS=(0,47,90,134,180,226,270,316) # the way of the outer leaves, as in the plan symbol

def plant():
    turned('trim',[(.11,0),(.135,.006),(.158,.24),(.158,.262),(.146,.262),(.142,.225),(0,.225)],(0,0,.1),sides=28,crease=50,tint=.97);turned('walnut',[(.143,0),(.08,.012),(0,.014)],(0,0,.322),sides=14,tint=.6)
    for turn in(45,135,225,315):
        with at(0,0,turn):leg('oak',(0,.163),.29,.013,.01,(0,.004))
    beam('oak',(-.115,-.115,.09),(.115,.115,.09),.02,.022);beam('oak',(-.115,.115,.09),(.115,-.115,.09),.02,.022)
    for i,turn in enumerate(FRONDS):frond(turn,((.02,.33),(.03,.62+.1*(i%2)),(.19,.98+.12*(i%2)),(.35,.6+.14*(i%2))),.62,.15,1-.05*(i%3))
    for turn,reach,high in((20,.13,1.197),(100,.2,1.1),(165,.17,1.15),(245,.21,1.08),(310,.16,1.14)):frond(turn,((.01,.33),(.02,.7),(reach*.35,high-.1),(reach,high)),.5,.125,1.02-.05*(turn%3))

if __name__=='__main__':
    chosen=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [];total=0;wrong=[]
    for piece in CATALOG['pieces']:
        if chosen and piece['id'] not in chosen:continue
        for thing in list(bpy.data.objects):bpy.data.objects.remove(thing,do_unlink=True)
        PARTS.clear();globals()[piece['id']]()
        try:size,triangles,bytes_=write(piece)
        except ValueError as problem:wrong.append(str(problem));continue
        total+=bytes_;print('VED_FURNITURE',piece['id'],triangles,'triangles',bytes_,'bytes',[round(v,3) for v in size],sorted({part['stuff'] for part in PARTS}),flush=True)
    print('VED_FURNITURE_TOTAL',total,'bytes',flush=True)
    if wrong:sys.exit('\n'.join(['Not written, because the size or the middle is not that of the catalog:',*wrong]))
