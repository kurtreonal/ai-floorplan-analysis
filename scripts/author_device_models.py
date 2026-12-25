"""Blender models of the devices, doors and windows in the 3D view.

Branded housings follow the product pages of the saved VED catalog. Generic ones
stand for a device without a chosen product, and carry no brand.

Blender X right, Z up, -Y front; glTF X right, Y up, +Z front. Original
geometry only: reference photographs are never embedded or redistributed.
Catalog families remain identified as families, not fabricated exact SKUs.
Run: blender --background --factory-startup --python scripts/author_device_models.py -- generic
(or: -- brands). Add keys to build only those.
"""
import json,math,sys
from pathlib import Path
import bmesh,bpy
from mathutils import Matrix,Vector

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'frontend/public/studio-devices/brands-v4'
CATALOG=json.loads((ROOT/'docs/catalog/device-visuals-2026-11-02.json').read_text(encoding='utf-8'))
CATALOG['products'].extend(json.loads((ROOT/'docs/catalog/device-brand-skus-2026-11-03.json').read_text(encoding='utf-8'))['visuals'])
SOURCE_ADDITIONS={
    'VED-ASSEMBLY-SMOKE-CONV':['https://electxelectrical.myshopify.com/products/horing-lih-smoke-alarm-24v-dc-photoelectric-smoke-detector-ah-8321'],
    'VED-BRAND-HOCHIKI-SMOKE':['https://www.hochikiasiapacific.com/storage/product_resources/soc-24v-1563256571.pdf'],
    'VED-BRAND-SYSTEMSENSOR-SMOKE':['https://prod-edam.honeywell.com/content/dam/honeywell-edam/hbt/en-us/documents/manuals-and-guides/installation-guides/I56-1800-08R_A.pdf'],
    'VED-BRAND-HORING-CALL':['https://www.horinglih.com/backend/?id=10001018&p_action_name=get-file'],
    'VED-BRAND-HORING-HORN':['https://www.horinglih.com/backend/?id=10008131&p_action_name=get-file'],
    'VED-BRAND-HORING-CALL-HORN':['https://www.horinglih.com/backend/?id=10008131&p_action_name=get-file'],
    'VED-BRAND-HORING-CALL-BELL':['https://www.horinglih.com/backend/?id=10008131&p_action_name=get-file'],
    'VED-BRAND-BOSCH-KEYPAD':['https://cdn.commerce.boschsecurity.com/public/documents/B915_Data_sheet_enUS_15485450635.pdf'],
    'VED-ASSEMBLY-KEYPAD868':['https://www.hikvision.com/content/dam/hikvision/products/S000000001/S000000601/S000000933/S000000935/OFR001821/M000007548/Data_Sheet/_DS-PKA-WLM-Wireless-Keypad__V1.0_RTF-SPEC-HQ_en-US_2020630.pdf'],
    'VED-ASSEMBLY-BELDEN-POPUP-CAT5E':['https://apsindustrial.com.au/wp-content/uploads/2022/03/Belden-APAC-Enterprise-Cabling-Solution-Master-Catalog_High-Res_version_ENG_Mar-2022-small.pdf'],
    'VED-ASSEMBLY-BELDEN-POPUP-CAT6':['https://apsindustrial.com.au/wp-content/uploads/2022/03/Belden-APAC-Enterprise-Cabling-Solution-Master-Catalog_High-Res_version_ENG_Mar-2022-small.pdf'],
}
for row in CATALOG['products']:
    row['sources']=list(dict.fromkeys(SOURCE_ADDITIONS.get(row['code'],[])+row['sources']))
MATERIALS={}

def material(name,color,metal=0,rough=.3,transmission=0):
    mat=bpy.data.materials.new(name);mat.use_nodes=True;mat.diffuse_color=(*color,1)
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*color,1)
    shader.inputs['Metallic'].default_value=metal;shader.inputs['Roughness'].default_value=rough
    if transmission:shader.inputs['Transmission Weight'].default_value=transmission;shader.inputs['IOR'].default_value=1.49
    MATERIALS[name]=mat
    return mat

WHITE=material('Satin moulded polycarbonate',(.82,.835,.82),rough=.26)
IVORY=material('Ivory ABS',(.76,.74,.66),rough=.28)
BLACK=material('Black engineering polymer',(.012,.015,.018),rough=.32)
VOID=material('Unlit internal cavity',(.003,.004,.005),rough=.85)
STEEL=material('Brushed zinc plated steel',(.45,.49,.51),.85,.30)
CHROME=material('Nickel screw and contacts',(.74,.76,.77),.62,.27)
BRASS=material('Brushed brass',(.55,.36,.10),.87,.27)
GREY=material('Panasonic metallic grey',(.30,.34,.36),.48,.24)
RED=material('Fire alarm ABS',(.51,.013,.012),rough=.28)
BLUE=material('Optical blue',(.012,.12,.36),rough=.17)
GREEN=material('Royu reflector',(.015,.24,.11),rough=.18)
GLASS=material('Coated optical glass',(.012,.034,.046),.42,.075)
CLEAR=material('Optical dome polycarbonate',(.65,.72,.76),rough=.045,transmission=.85)
CAMERA_DOME=material('Smoked optical dome',(.16,.19,.21),rough=.035,transmission=.92)
DIFFUSER=material('Opal diffuser',(.93,.94,.92),rough=.3)
GOLD=material('Gold jack contacts',(.65,.43,.12),.85,.22)
PRINT=material('Laser printed legends',(.13,.15,.16),rough=.7)
LCD=material('Unpowered green LCD',(.24,.37,.30),rough=.4)

def smooth(obj):
    shape=bmesh.new();shape.from_mesh(obj.data)
    for face in shape.faces:face.smooth=True
    # Only a rounded edge is shaded round. A cut edge stays sharp, or its light spreads over the plate.
    for edge in shape.edges:edge.smooth=len(edge.link_faces)==2 and edge.calc_face_angle(0)<math.radians(38)
    shape.to_mesh(obj.data);shape.free()
    mod=obj.modifiers.new('Face weighted manufacturing normals','WEIGHTED_NORMAL');mod.keep_sharp=True;mod.weight=100 # flat faces decide, so a cut plate stays flat
    bpy.context.view_layer.objects.active=obj
    try:bpy.ops.object.modifier_apply(modifier=mod.name)
    except RuntimeError:obj.modifiers.remove(mod)
    return obj

def box(name,size,pos=(0,0,0),mat=WHITE,bevel=.001):
    bpy.ops.mesh.primitive_cube_add(size=1,location=pos)
    obj=bpy.context.object;obj.name=name;obj.dimensions=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.data.materials.append(mat)
    if bevel:
        mod=obj.modifiers.new('Radiused production edge','BEVEL');mod.width=min(bevel,min(size)*.42);mod.segments=4
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return smooth(obj)

def cylinder(name,radius,depth,pos=(0,0,0),mat=WHITE,front=False,vertices=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=radius,depth=depth,location=pos,rotation=(math.pi/2,0,0) if front else (0,0,0))
    obj=bpy.context.object;obj.name=name;obj.data.materials.append(mat)
    bevel=obj.modifiers.new('Rolled edge','BEVEL');bevel.width=min(.00055,depth*.15);bevel.segments=2
    bpy.ops.object.modifier_apply(modifier=bevel.name)
    return smooth(obj)

def difference(body,cutter):
    for target in body if isinstance(body,list) else [body]:
        bpy.context.view_layer.objects.active=target
        mod=target.modifiers.new('Real manufactured opening','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.material_mode='TRANSFER';mod.object=cutter # the inside of a hole is as dark as its cutter
        bpy.ops.object.modifier_apply(modifier=mod.name)
        # One face around several holes is split wrongly later, which covers a hole.
        shape=bmesh.new();shape.from_mesh(target.data)
        bmesh.ops.triangulate(shape,faces=[face for face in shape.faces if len(face.verts)>4])
        shape.to_mesh(target.data);shape.free()
    bpy.data.objects.remove(cutter,do_unlink=True)

def text(value,width,pos,mat=PRINT):
    if not value:return None
    bpy.ops.object.text_add(location=pos,rotation=(math.pi/2,0,0))
    obj=bpy.context.object;obj.name='Printed '+value;obj.data.body=value;obj.data.size=.008
    obj.data.align_x='CENTER';obj.data.align_y='CENTER';obj.data.resolution_u=3;obj.data.materials.append(mat)
    bpy.context.view_layer.update();obj.scale*=min(1,width/max(.0001,obj.dimensions.x))
    bpy.ops.object.convert(target='MESH')
    return obj

def screw(x,y,z,r=.0018):
    obj=cylinder('Recessed screw head',r,.0009,(x,y,z),CHROME,True,20)
    # A real recessed slot, not a large painted dot.
    cut=box('Screw slot',(.00055,.002,r*1.4),(x,y-.0005,z),VOID,0);difference(obj,cut)

def seam(w,h,y,z=0,mat=BLACK):
    box('Housing join shadow',(w,.0006,h),(0,y,z),mat,.0008)

def housing(w,h,d,mat=WHITE):
    box('Back housing',(w*.96,d*.52,h*.97),(0,d*.24,0),mat,.004)
    seam(w*.968,h*.977,-.0004,mat=GREY)
    return box('Moulded front housing',(w,d*.51,h),(0,-d*.255,0),mat,.004)

def rounded_face(name,w,h,y,z,mat):
    return box(name,(w,.004,h),(0,y,z),mat,.0014)

def socket_openings(body,z,y,grounded=True,flat=False,australian=False,underlays=(),ground_top=False):
    body=[body,*underlays]
    direction=-1 if ground_top else 1
    if australian:
        for x,angle in ((-.008,-30),(.008,30)):
            cut=box('Angled Australian pin opening',(.0028,.016,.010),(x,y,z+.004),VOID,.0003);cut.rotation_euler[1]=math.radians(angle);difference(body,cut)
        difference(body,box('Earth pin opening',(.003,.016,.008),(0,y,z-.010),VOID,.0003))
    else:
        for x in (-.0085,.0085):
            difference(body,box('Live neutral opening',(.0037,.016,.010),(x,y,z+.003*direction),VOID,.00035))
            if not flat:
                # Universal receptacles have a second lobed aperture joining the flat slot.
                cut=cylinder('Universal round-pin lobe',.0038,.016,(x+(-.0018 if x<0 else .0018),y,z+.003*direction),VOID,True,24)
                difference(body,cut)
        if grounded:
            cut=cylinder('Recessed earth aperture',.0032,.016,(0,y,z-.010*direction),VOID,True,24);difference(body,cut)
            difference(body,box('Earth aperture square shoulder',(.0064,.016,.003),(0,y,z-.0115*direction),VOID,0))
    # Contacts sit inside a cavity several millimetres behind the face.
    box('Receptacle internal well',(.033,.002,.032),(0,y+.005,z),VOID,.001)
    for x in (-.0085,.0085):box('Recessed brass contact',(.001,.001,.006),(x,y+.0035,z+.003*direction),BRASS,0)

def jack(z,y,voice=False,shutter=False,brand='',underlays=()):
    insert=rounded_face('Telephone insert' if voice else 'Data insert',.036,.0225,y,z,WHITE)
    if shutter:
        rounded_face('Spring shutter outline',.016,.012,y-.0023,z-.001,GREY)
        rounded_face('Closed jack dust shutter',.0145,.0105,y-.0028,z-.001,WHITE)
        text('↑',.008,(0,y-.005,z-.001),PRINT)
    else:
        difference([insert,*underlays],box('Jack opening',(.0115 if voice else .014,.014,.010),(0,y,z-.001),VOID,.0002))
        difference([insert,*underlays],box('Modular latch slot',(.005,.014,.004),(0,y,z-.007),VOID,0))
        box('RJ internal cavity',(.015,.001,.014),(0,y+.003,z-.001),VOID,0)
        for i in range(6 if voice else 8):box('RJ spring contact',(.0005,.001,.004),((i-(5 if voice else 7)/2)*.0011,y+.002,z+.002),GOLD,0)
    if brand=='Panasonic' and not voice:text('LAN',.013,(0,y-.003,z+.0075),PRINT)

def plate(row):
    kind,name,brand=row['device_type'],row['name'].lower(),row['brand']
    if any(term in name for term in ('floor','pop-up','popup')):return floor_box(row)
    if brand in ('Hager','Legrand') or brand=='Panasonic' and kind=='fan_controller':return square_control(row)
    w,h=.07,.12
    color=GREY if row.get('finish')=='metallic-grey' or 'metallic gray' in name or 'metallic grey' in name else STEEL if 'stainless' in name else IVORY if brand=='Omni' and 'designer' in name else WHITE
    if brand=='Clipsal':w,h=.075,.115
    weather='weatherproof' in name
    depth=.035 if 'surface' in name else .024
    box('Rear mechanism',(w*.72,depth,h*.58),(0,.012,0),WHITE if 'surface' in name else BLACK,.002)
    # Rear mounting yoke with terminal fastenings, visible at close inspection.
    yoke=box('Steel fixing yoke',(.051,.0013,.103),(0,.0015,0),STEEL,.001)
    for z in (-.04175,.04175):
        difference(yoke,cylinder('Fixing hole',.0022,.008,(0,.002,z),VOID,True,20))
        screw(0,-.001,z)
    frame=box('Gently radiused faceplate',(w,.0058,h),(0,-.002,0),color,.0025)
    count=3 if kind=='switch_3gang' else 2 if kind in ('switch_2gang','duplex_outlet','data_duplex') else 1
    if kind.startswith('switch_'):
        royutall=brand=='Royu' and kind!='switch_3way'
        module_h=.069/count if royutall else .0227
        pitch=.072/count if royutall else .0237
        for i in range(count):
            z=((count-1)/2-i)*pitch
            difference(frame,box('Faceplate switch opening',(.0375,.016,module_h+.0012),(0,-.003,z),VOID,.0006))
            rounded_face('Module gasket',.0388,module_h+.002,-.0048,z,GREY)
            rocker=box('Convex switch rocker',(.0358,.0052,module_h),(0,-.007,z),color,.0009)
            rocker.rotation_euler[0]=math.radians(1.4)
            if royutall:box('Recessed green reflector',(.0011,.0005,module_h*.72),(.0142,-.0101,z),GREEN,.0002)
            elif brand=='Panasonic':
                box('Recessed rocker marker',(.0064,.0007,.0014),(0,-.0101,z-module_h*.32),VOID,.0005)
            # Terminal housing and screws are separate from the decorative plate.
            for x in (-.020,.020):cylinder('Mechanism terminal',.0022,.002,(x,.016,z),BRASS,True,16)
    elif kind in ('data_simplex','data_duplex','voice_outlet'):
        for i in range(count):
            z=((count-1)/2-i)*.024
            difference(frame,box('Jack module opening',(.0368,.016,.0232),(0,-.003,z),VOID,.0005))
            jack(z,-.0053,kind=='voice_outlet',brand=='Panasonic' and kind!='voice_outlet',brand)
    elif kind in ('fan_switch','fan_controller'):
        rounded_face('Control bezel',.041,.050,-.006,0,color)
        if kind=='fan_switch':rounded_face('Fan rocker',.036,.044,-.009,0,color)
        else:
            cylinder('Rotary fan regulator',.016,.015,(0,-.015,0),color,True)
            box('Dial index',(.0008,.0007,.009),(0,-.023,.008),PRINT,0)
    else:
        gfci='gfci' in name
        flat='flat-pin' in name or 'flat pin' in name or row['code'] in ('VED-ASSEMBLY-DUPLEX16-PANA','VED-BRAND-PANASONIC-SINGLE10')
        body=rounded_face('GFCI moulding' if gfci else 'Receptacle insert',.039,.078 if gfci or count==2 else .024,-.006,0,color)
        if count==2 and not gfci:
            for z in (-.023,.023):
                # Subtle moulded contours on Panasonic grounding receptacles.
                if brand=='Panasonic':
                    pad=rounded_face('Outlet moulded contour',.034,.033,-.0082,z,color)
                    socket_openings(pad,z,-.009,True,flat,brand=='Clipsal',(body,frame))
                else:socket_openings(body,z,-.0078,True,flat,brand=='Clipsal',(frame,),ground_top=brand in ('Royu','Omni'))
        elif gfci:
            for z in (-.025,.025):socket_openings(body,z,-.0078,True,False,underlays=(frame,),ground_top=brand=='Royu')
            for x,value in ((-.011,'TEST'),(.003,'RESET')):
                button=box(value+' actuator',(.010,.0025,.009),(x,-.009,0),GREY if value=='RESET' else color,.0005)
                text(value,.008,(x,-.0104,0),PRINT)
            box('GFCI status window',(.0025,.001,.006),(.015,-.009,0),GREEN,.0003)
        else:socket_openings(body,0,-.0078,'ground' in name,flat,brand=='Clipsal',(frame,))
    text(brand,.026,(.011,-.0054,-.052),GREY if color!=GREY else WHITE)
    if weather:
        # The WEG8981P has a top hinge and smoked lift-up canopy, not an opaque slab.
        for x in (-.031,.031):box('Cover side skirt',(.003,.021,.12),(x,-.016,0),GREY,.001)
        lid=box('Smoked weatherproof lid',(.074,.004,.120),(0,-.037,.010),BLACK,.003)
        lid.rotation_euler[0]=math.radians(-30)
        cylinder('Cover top hinge',.003,.066,(0,-.023,.065),CHROME).rotation_euler[1]=math.pi/2

def floor_box(row):
    name=row['name'].lower();color=BRASS if row['brand']=='Royu' or 'gold' in name else STEEL
    w=.12
    # Draw a loaded box with its lid open so its outlets remain identifiable.
    box('Recessed floor backbox',(.102,.055,.102),(0,.030,0),BLACK,.002)
    rim=box('Cast metal floor rim',(w,.004,w),(0,-.001,0),color,.006)
    difference(rim,box('Floor outlet access well',(.084,.015,.084),(0,-.002,0),VOID,.002))
    carrier=box('Outlet carrier',(.080,.004,.080),(0,.006,0),WHITE,.002)
    if row['device_type']=='data_duplex':
        if row['brand']=='Belden':
            # AP500412's manufacturer catalog shows two side-by-side ports.
            for x in (-.020,.020):
                before=set(bpy.context.scene.objects)
                jack(0,.002,False,False,'Belden')
                for obj in set(bpy.context.scene.objects)-before:obj.location.x+=x
                difference(carrier,box('Floor data aperture',(.017,.015,.016),(x,.004,-.001),VOID,.0002))
        else:
            for z in (-.018,.018):jack(z,.003,False,True,row['brand'])
    else:
        body=box('Duplex floor receptacle',(.044,.004,.075),(0,.001,0),WHITE,.001)
        for z in (-.021,.021):socket_openings(body,z,0,True)
    bpy.ops.object.empty_add(type='PLAIN_AXES',location=(0,-.002,.048));hinge=bpy.context.object;hinge.name='Raised hinged floor cover'
    lid=box('Solid hinged cover',(.090,.003,.094),(0,-.002,.001),color,.003)
    lid.parent=hinge;lid.matrix_parent_inverse=hinge.matrix_world.inverted();hinge.rotation_euler[0]=math.radians(-85)
    for x in (-.048,.048):
        for z in (-.048,.048):screw(x,-.004,z,.0024)
    text(row['brand'],.030,(.025,-.0045,-.052),PRINT)

def square_control(row):
    w=h=.086;brand=row['brand'];kind=row['device_type']
    box('Square wall plate',(w,.006,h),(0,-.003,0),WHITE,.003)
    box('Rear switch housing',(.054,.023,.054),(0,.012,0),BLACK,.002)
    if kind=='fan_controller':
        cylinder('Stepped rotary control',.017,.018,(0,-.016,0),WHITE,True)
        for i in range(5):
            angle=math.radians(-125+i*62.5)
            text(str(i+1),.004,(math.sin(angle)*.028,-.0065,math.cos(angle)*.028),PRINT)
        box('Dial pointer',(.001,.001,.010),(0,-.025,.009),PRINT,0)
    else:
        rounded_face('Isolator rocker surround',.043,.036,-.006,0,BLACK)
        rounded_face('Isolator rocker',.041,.034,-.0075,0,WHITE)
        text('OFF',.015,(0,-.0068,.028),PRINT);text('ON',.013,(0,-.0068,-.026),PRINT)
        for x in (-.031,.031):screw(x,-.0065,0,.0028)
    text(brand,.020,(.021,-.0065,-.035),PRINT)

def lathe(name,profile,mat=WHITE,segments=64):
    vertices=[];faces=[]
    for radius,z in profile:
        for i in range(segments):
            a=2*math.pi*i/segments;vertices.append((radius*math.cos(a),radius*math.sin(a),z))
    for ring in range(len(profile)-1):
        for i in range(segments):
            j=(i+1)%segments;a=ring*segments+i;b=ring*segments+j
            faces.append((a,b,b+segments,a+segments))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(vertices,[],faces);mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
    for face in mesh.polygons:face.use_smooth=True
    return obj

def smoke(row):
    brand=row['brand'];r=.067 if brand=='System Sensor' else .050
    if brand=='Daytech':r=.047
    if brand=='Daytech':
        cylinder('Detector twist-lock base',r,.008,(0,0,.011),WHITE)
        lathe('Moulded detector canopy',[(0,.015),(r*.92,.015),(r,.010),(r,-.007),(r*.87,-.020),(r*.62,-.025),(0,-.025)],WHITE)
        for i in range(5):
            x=(i-2)*.009
            box('Diagonal acoustic grille',(.003,.034,.001),(x,.010,-.025),GREY,.001).rotation_euler[2]=math.radians(28)
        cylinder('Sensor indicator',.0015,.001,(0,-.012,-.026),VOID)
        return
    if brand=='Horing Lih':
        # AH-8321: exposed mesh chamber beneath a flat head, surrounded by ribs.
        cylinder('Detector twist-lock base',r,.010,(0,0,.016),WHITE)
        lathe('Moulded detector skirt',[(0,.012),(r,.012),(r,.002),(r*.94,-.004),(r*.77,-.007),(0,-.007)],WHITE)
        cylinder('Black smoke chamber mesh',r*.69,.020,(0,0,-.016),VOID)
        cylinder('Flat detector head',r*.64,.004,(0,0,-.029),WHITE)
        for i in range(32):
            a=2*math.pi*i/32
            rib=box('Tapered chamber support rib',(.006,.0026,.025),(math.cos(a)*r*.70,math.sin(a)*r*.70,-.016),WHITE,.0003)
            rib.rotation_euler=(0,math.radians(12),a)
        cylinder('Single confirmation light pipe',.0022,.002,(r*.91,0,-.003),RED)
        return
    color=IVORY if brand=='Hochiki' else WHITE
    cylinder('Detector twist-lock base',r,.008,(0,0,.011),color)
    profile=[(0,.012),(r,.012),(r,.001),(r*.88,-.010),(r*.70,-.017),(r*.44,-.031),(0,-.035)] if brand=='System Sensor' else [(0,.012),(r,.012),(r,-.006),(r*.88,-.017),(r*.64,-.034),(0,-.037)]
    canopy=lathe('Moulded detector canopy',profile,color)
    chamber_radius=r*.46 if brand=='System Sensor' else r*.68
    difference(canopy,cylinder('Internal smoke chamber clearance',chamber_radius,.016,(0,0,-.023),VOID))
    cylinder('Internal dark smoke chamber',chamber_radius*.95,.015,(0,0,-.023),VOID)
    vents=16 if brand=='System Sensor' else 8
    radius=r*.49 if brand=='System Sensor' else r*.72
    for i in range(vents):
        a=2*math.pi*i/vents
        cut=box('Detector air inlet',(.006 if brand=='System Sensor' else .014,.026,.010 if brand=='System Sensor' else .013),(math.cos(a)*radius,math.sin(a)*radius,-.023),VOID,.0015)
        cut.rotation_euler[2]=a-math.pi/2;difference(canopy,cut)
    indicators=(0,math.pi) if brand=='System Sensor' else (0,)
    for a in indicators:cylinder('Status light pipe',.0017,.001,(math.cos(a)*r*.80,0,-.011),RED)

def downlight(row):
    r=.100 if row['brand']=='Philips' else .1125
    lathe('Stamped downlight trim',[(0,.009),(r*.85,.009),(r,.002),(r,-.002),(r*.81,-.003),(r*.79,.0005),(0,.0005)],WHITE)
    cylinder('Opal recessed diffuser',r*.785,.002,(0,0,-.0006),DIFFUSER)
    cylinder('Die-cast heat sink',r*.77,.005 if row['brand']=='Philips' else .048,(0,0,.005 if row['brand']=='Philips' else .016),STEEL)
    for x in (-r*.88,r*.88):
        box('Spring mounting clip',(.011,.035,.004),(x,0,.009),BLACK,.0005)
        cylinder('Clip hinge',.002,.022,(x,0,.009),CHROME).rotation_euler[0]=math.pi/2

def luminaire(row):
    kind=row['device_type'];brand=row['brand']
    if kind=='troffer':
        fumaco=brand=='Fumaco';w,h=(.3048,.6096) if fumaco else (.60,.60)
        box('Folded steel recessed pan',(w,h,.052),(0,0,.022),WHITE,.002)
        box('Ceiling flange',(w+.014,h+.014,.003),(0,0,-.006),WHITE,.001)
        if brand=='Philips':
            for x in (-w*.24,w*.24):
                box('PowerBalance optical bank',(w*.43,h*.90,.003),(x,0,-.008),DIFFUSER,.001)
                for i in range(8):box('Optic cell divider',(w*.43,.003,.004),(x,(i-3.5)*h*.106,-.010),WHITE,.0002)
        elif fumaco:
            # The VED TT00475 is a rectangular 12x24-inch recessed fitting, not a 2x2 panel.
            box('Recessed reflector',(w*.85,h*.9,.002),(0,0,-.008),STEEL,.001)
            tube=cylinder('Single 8W LED tube',.013,h*.82,(0,0,-.023),DIFFUSER);tube.rotation_euler[0]=math.pi/2
            for y in (-h*.43,h*.43):box('G13 lampholder',(.035,.020,.030),(0,y,-.010),WHITE)
        else:box('Panel diffuser',(w*.92,h*.92,.003),(0,0,-.008),DIFFUSER,.001)
    else:
        count=2 if kind=='light_twin' else 1;w=.065 if count==1 else .13
        box('Folded fluorescent batten',(w,1.218,.024),(0,0,.016),WHITE,.001)
        for i in range(count):
            x=(i-(count-1)/2)*.068
            tube=cylinder('T12 fluorescent glass tube',.019,1.195,(x,0,-.014),DIFFUSER,vertices=40);tube.rotation_euler[0]=math.pi/2
            for y in (-.603,.603):
                cap=cylinder('Aluminium lamp end cap',.0193,.019,(x,y,-.014),CHROME,vertices=32);cap.rotation_euler[0]=math.pi/2
                box('G13 rotary lampholder',(.040,.018,.043),(x,y,-.003),WHITE,.001)
        for y in (-.42,.42):box('Batten fixing slot',(.007,.020,.001),(0,y,.0285),GREY,.0005)

def camera(row):
    name=row['name'].lower();brand=row['brand']
    if 'bullet' in name:
        # DS-2CE16D0T-IRPF is a cylindrical bullet with a sunshield and articulated foot.
        body=cylinder('Tubular camera body',.030,.095,(0,0,0),WHITE,True)
        cylinder('Camera sunshield',.032,.082,(0,.005,.003),WHITE,True)
        cylinder('Black lens face',.026,.004,(0,-.049,0),BLACK,True)
        cylinder('Lens bezel',.012,.005,(0,-.052,0),CHROME,True)
        cylinder('Coated objective',.009,.002,(0,-.055,0),GLASS,True)
        for i in range(12):
            a=2*math.pi*i/12;cylinder('IR LED',.002,.001,(math.cos(a)*.019,-.052,math.sin(a)*.019),GLASS,True,16)
        cylinder('Rear ball joint',.011,.024,(0,.057,0),STEEL,True)
        box('Adjustable mounting arm',(.016,.042,.016),(0,.079,0),WHITE)
        cylinder('Three-hole mounting foot',.028,.006,(0,.101,0),WHITE,True)
        return
    r=.05495 if brand=='Dahua' else .0575 if brand=='TP-Link VIGI' else .0555
    cylinder('Dome mounting flange',r,.006,(0,0,.034),WHITE)
    cylinder('Dome metal housing',r,.026,(0,0,.018),WHITE)
    lathe('Dome retaining bezel',[(r,.006),(r,-.005),(r*.88,-.011),(r*.77,-.009),(r*.77,.005),(r,.006)],WHITE)
    # Transparent cover, with separate inner gimbal and optical components.
    lathe('Transparent impact dome',[(0,-.049),(r*.22,-.047),(r*.45,-.042),(r*.67,-.033),(r*.79,-.020),(r*.82,-.007)],CAMERA_DOME)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=12,radius=r*.64,location=(0,0,-.010))
    gimbal=bpy.context.object;gimbal.name='Internal aiming gimbal';gimbal.data.materials.append(BLACK)
    for face in gimbal.data.polygons:face.use_smooth=True
    cylinder('Lens focusing barrel',.015,.017,(0,-.023,-.023),BLACK,True)
    cylinder('Lens nickel ring',.011,.002,(0,-.032,-.023),CHROME,True)
    cylinder('Objective lens',.0095,.001,(0,-.0335,-.023),GLASS,True)
    emitters=2 if brand=='TP-Link VIGI' else 12
    for i in range(emitters):
        a=2*math.pi*i/emitters
        cylinder('Illuminator',.0035 if emitters==2 else .0016,.001,(math.cos(a)*.023,-.025,-.023+math.sin(a)*.020),DIFFUSER if emitters==2 else GLASS,True,16)
    for i in range(3):
        a=2*math.pi*i/3
        cylinder('Tamper resistant fixing',.0024,.001,(math.cos(a)*r*.89,math.sin(a)*r*.89,-.006),CHROME,vertices=16)
    # Housing wordmark follows the front-facing section of the metal ring.
    text(brand,.027,(0,-r-.0002,.018),PRINT)

def contact(row):
    brand=row['brand'];kind=row['device_type']
    if kind=='vibration_detector' and brand=='Daytech':
        before=set(bpy.context.scene.objects);smoke(row)
        rotation=Matrix.Rotation(-math.pi/2,4,'X')
        for obj in set(bpy.context.scene.objects)-before:obj.matrix_world=rotation@obj.matrix_world
        return
    if kind=='vibration_detector':
        housing(.028,.085,.018)
        box('Opening magnet',(.012,.015,.064),(.024,0,0),WHITE,.003)
        return
    h=.060 if brand=='Bosch' else .064 if brand=='Hikvision' else .050
    w=.014 if brand=='Bosch' else .019
    housing(w,h,.014)
    housing_start=set(bpy.context.scene.objects)
    box('Companion magnet',(w*.62,.012,h*.85),(w*.95,0,0),WHITE,.002)
    for z in (-h*.35,h*.35):screw(0,-.0075,z,.0015)
    if brand=='Unbranded':
        for x in (-.003,.003):box('Contact lead',(.001,.001,.032),(x,.003,h*.6),WHITE,.0003)

def keypad(row):
    brand=row['brand']
    if brand=='Hikvision':
        # Manufacturer DS-PKA-WLM datasheet specifies a circular 131.5 x 23 mm housing.
        cylinder('Circular wireless keypad',.06575,.023,(0,0,0),WHITE,True)
        cylinder('Glass touch surface',.062,.001,(0,-.012,0),WHITE,True)
        for i,value in enumerate('123456789*0#'):
            x=(i%3-1)*.028;z=.027-(i//3)*.022;text(value,.006,(x,-.0127,z),PRINT)
        for i,value in enumerate(('ARM','HOME','OFF')):text(value,.010,((i-1)*.032,-.0127,-.047),PRINT)
        text('HIKVISION',.029,(0,-.0127,.049),GREY)
    elif brand=='Dahua':
        housing(.086,.146,.015)
        rounded_face('Capacitive touch fascia',.080,.139,-.009,0,DIFFUSER)
        for i,value in enumerate('123456789*0#'):
            text(value,.005,((i%3-1)*.024,-.0113,.035-(i//3)*.023),PRINT)
        for i,value in enumerate(('ARM','HOME','SOS')):text(value,.008,((i-1)*.023,-.0113,-.055),PRINT)
        text('dahua',.018,(0,-.0113,-.065),GREY)
    else:
        housing(.118,.139,.023)
        rounded_face('Black upper fascia',.111,.060,-.013,.032,BLACK)
        rounded_face('Two-line LCD',.082,.024,-.015,.039,LCD)
        text('BOSCH',.025,(0,-.015,.061),WHITE)
        # B915 has three navigation keys followed by four full-width rows;
        # the previous generic keypad incorrectly added a fourth column.
        for i,value in enumerate(('PREV','ENTER','NEXT','1','2','3','4','5','6','7','8','9','ESC','0','CMD')):
            x=(i%3-1)*.035;z=.005-(i//3)*.013
            box('Illuminated keypad key',(.033,.002,.0115),(x,-.014,z),WHITE,.0007)
            text(value,.019 if len(value)>1 else .004,(x,-.0155,z),PRINT)

def motion(row):
    brand=row['brand'];w,h,d=(.061,.105,.044) if brand=='Bosch' else (.059,.100,.036) if brand=='Dahua' else (.055,.100,.040)
    if brand=='Dahua':
        housing(.035,h,d)
        for x in (-.024,.024):box('ARD1233 moulded side wing',(.013,.022,.088),(x,.004,-.003),WHITE,.005)
    else:
        body=lathe('Curved PIR housing',[(0,-h/2),(.8,-h/2),(.94,-h/2+.002),(.99,-h/2+.005),(1,-h/2+.008),(1,h/2-.008),(.99,h/2-.005),(.94,h/2-.002),(.8,h/2),(0,h/2)],WHITE,48)
        body.scale.x=w/2;body.scale.y=d/2
    # Curved segmented Fresnel window, rather than three dark painted lines.
    lens_width=.028 if brand=='Dahua' else w*.72
    lens=box('Curved Fresnel optical lens',(lens_width,.008,h*.40),(0,-d*.52,-h*.20),DIFFUSER,.003)
    for i in range(6):
        z=-h*.38+i*h*.059
        box('Fresnel optical facet',(lens_width*.96,.00025,.00035),(0,-d*.52-.0041,z),DIFFUSER,0)
    if brand=='Bosch':
        vertices=[];faces=[]
        for i in range(17):
            x=(i/16-.5)*.030;arc=1-(x/.015)**2
            vertices.extend(((x,-d*.53,.013+arc*.002),(x,-d*.53,.014+arc*.004)))
        for i in range(16):faces.append((2*i,2*i+1,2*i+3,2*i+2))
        mesh=bpy.data.meshes.new('Blue Line curved indicator');mesh.from_pydata(vertices,[],faces);mesh.materials.append(BLUE)
        indicator=bpy.data.objects.new('Blue Line curved indicator',mesh);bpy.context.collection.objects.link(indicator)
    else:box('Status indicator',(.009,.001,.002),(0,-d*.53,.019),PRINT,.0006)
    text(brand,.018,(0,-d*.535,h*.34),GREY)

def chime(row):
    kind,brand=row['device_type'],row['brand']
    if kind=='hold_up_button':
        if brand=='Honeywell':
            housing(.050,.085,.024,STEEL)
            cylinder('Recessed hold-up actuator',.009,.002,(0,-.013,.014),BLACK,True)
            for x in (-.020,.020):
                for z in (-.036,.036):screw(x,-.013,z,.0017)
        else:
            housing(.034,.080,.022)
            box('Recessed panic push button',(.019,.003,.024),(0,-.013,0),RED,.002)
        return
    if kind=='push_button':
        if brand=='Omni':
            box('Clip-in pushbutton module',(.036,.023,.023),(0,0,0),GREEN,.001)
            rounded_face('Bell push actuator',.035,.022,-.014,0,WHITE)
            text('♪',.009,(0,-.0165,0),GREY)
        else:
            housing(.044,.075,.024)
            rounded_face('Pushbutton surround',.031,.027,-.013,-.016,GREY)
            rounded_face('Surface push actuator',.028,.024,-.015,-.015,WHITE)
        return
    if brand=='Royu':
        housing(.085,.145,.034)
        # RDOR2 has a plain sculpted cover and a side sound opening.
        for x in (-.038,.038):box('Side acoustic opening',(.0015,.018,.042),(x,.002,0),GREY,.0005)
    else:
        housing(.086,.12,.038)
        for i in range(9):box('Chime outlet',(.046,.0015,.0018),(0,-.020,(i-4)*.004),GREY,.0005)
    text(brand,.025,(0,-.020,-.052),GREY)

def fire(row):
    kind,brand=row['device_type'],row['brand']
    if kind in ('fire_bell','bell_pull'):
        lathe('Pressed steel alarm gong',[(0,.010),(.073,.010),(.076,.002),(.076,-.017),(.068,-.032),(.042,-.043),(0,-.046)],RED)
        # Turn gong toward the wall-facing -Y axis.
        gong=bpy.context.object if bpy.context.object and bpy.context.object.name=='Pressed steel alarm gong' else bpy.data.objects.get('Pressed steel alarm gong')
        gong.rotation_euler[0]=-math.pi/2
        cylinder('Bell centre label',.018,.0007,(0,-.047,0),BLACK,True)
        screw(0,-.048,0,.0028)
        text(brand,.023,(0,-.0485,.007),WHITE)
    if kind in ('pull_station','pull_horn_strobe','bell_pull'):
        z=-.145 if kind=='bell_pull' else -.115 if kind=='pull_horn_strobe' else 0
        before=set(bpy.context.scene.objects)
        if brand=='Horing Lih':
            # AH-9717 is a 140 mm circular press alarm, not a square break-glass unit.
            cylinder('AH-9717 round mounting base',.070,.024,(0,.010,0),RED,True)
            cylinder('AH-9717 round front cover',.067,.021,(0,-.011,0),RED,True)
            cylinder('Recessed push actuator bezel',.019,.003,(0,-.023,-.007),GREY,True)
            cylinder('Round alarm push button',.016,.002,(0,-.025,-.007),BLACK,True)
            text('PUSH',.026,(0,-.0265,-.007),WHITE)
            rounded_face('Call point service cap',.044,.018,-.024,.031,RED)
            text('MANUAL CALL POINT',.040,(0,-.0265,.033),WHITE)
            cylinder('Confirmation indicator',.002,.001,(0,-.025,.019),RED,True)
        else:
            housing(.090,.135,.041,RED)
            rounded_face('Pull handle recess',.066,.058,-.023,.002,BLACK)
            rounded_face('Pull handle',.055,.027,-.027,.012,BLACK)
            text('FIRE',.055,(0,-.023,.050),WHITE)
            text('PUSH IN',.035,(0,-.030,.016),WHITE);text('PULL DOWN',.047,(0,-.030,.002),WHITE)
            screw(.026,-.023,-.047,.0045)
        for obj in set(bpy.context.scene.objects)-before:obj.location.z+=z
    if kind in ('horn_strobe','pull_horn_strobe'):
        before=set(bpy.context.scene.objects)
        if brand=='Horing Lih':
            box('Sounder conduit base',(.077,.077,.035),(0,0,-.037),RED,.003)
            cylinder('AH-03127 sounder cylinder',.04625,.040,(0,0,.001),RED)
            cylinder('Sounder base gasket',.0464,.0008,(0,0,-.018),BLACK)
            for x in (-.018,.018):cylinder('Conduit base knockout',.010,.0007,(x,-.0386,-.036),RED,True,24)
            for i in range(24):
                a=2*math.pi*i/24
                vent=box('Radial sounder grille',(.012,.0035,.017),(math.cos(a)*.038,math.sin(a)*.038,.030),RED,.0005);vent.rotation_euler[2]=a
            cylinder('Red prismatic beacon',.031,.024,(0,0,.043),RED)
            cylinder('Beacon crown',.029,.002,(0,0,.056),RED)
            for i in range(32):
                a=2*math.pi*i/32
                bar=box('Beacon lens flute',(.0007,.0008,.019),(math.cos(a)*.031,math.sin(a)*.031,.043),RED,.0002);bar.rotation_euler[2]=a
            if kind=='pull_horn_strobe':
                for obj in set(bpy.context.scene.objects)-before:obj.location.z+=.080
            return
        w,h=.088,.165
        housing(w,h,.046,RED)
        text('FIRE',.046,(0,-.025,.064),WHITE)
        for i in range(9):box('Horn acoustic grille',(.044,.0012,.0018),(0,-.025,.045-i*.004),VOID,.0006)
        # Goal Team's clear strobe is below its grille; the old model had it above.
        lens=cylinder('Prismatic clear strobe',.027,.013,(0,-.030,-.035),CLEAR,True,48)
        cylinder('Strobe reflector',.022,.001,(0,-.037,-.035),CHROME,True)
        for i in range(-3,4):
            box('Strobe optical prism',(.0016,.001,2*math.sqrt(.019**2-(i*.0052)**2)),(i*.0052,-.039,-.035),DIFFUSER,.0002)
        if kind=='pull_horn_strobe':
            for obj in set(bpy.context.scene.objects)-before:obj.location.z+=.08

def utility(row):
    w,h,d=.05398,.1016,.05398
    steel=box('Folded utility box',(w,d,h),(0,d/2,0),STEEL,.001)
    difference(steel,box('Open device box interior',(w-.0024,d+.004,h-.0024),(0,d/2-.002,0),VOID,.0005))
    box('Utility box back wall',(w-.0024,.0012,h-.0024),(0,d-.0006,0),STEEL,.0002)
    for x in (-w/2,w/2):
        for z in (-.022,.022):
            disc=cylinder('Concentric side knockout',.010,.0005,(x,d*.52,z),GREY);disc.rotation_euler[1]=math.pi/2
            inner=cylinder('Knockout stamped centre',.0089,.00055,(x+(.0002 if x>0 else -.0002),d*.52,z),STEEL);inner.rotation_euler[1]=math.pi/2
    for z in (-.046,.046):
        tab=box('Device screw lug',(.015,.010,.002),(0,.003,z),STEEL,.0003)
        difference(tab,cylinder('Threaded screw hole',.0016,.020,(0,.003,z),VOID,vertices=16))

def enclosure(row):
    kind,brand,name=row['device_type'],row['brand'],row['name'].lower()
    if kind=='utility_box':return utility(row)
    if 'air circuit' in name:return air_breaker(row)
    if kind=='pull_box':
        w,h,d=(.2032,.2032,.1016) if brand=='Orbit' else (.1524,.1524,.1016)
        box('Folded steel pull enclosure',(w,d,h),(0,d/2,0),STEEL,.001)
        box('Removable screw cover',(w+.002,.0014,h+.002),(0,-.001,0),STEEL,.0005)
        for x in (-w*.43,w*.43):
            for z in (-h*.43,h*.43):screw(x,-.002,z,.0024)
        for z in (-h*.28,0,h*.28):
            obj=cylinder('Side conduit knockout',.012,.0007,(w/2+.0003,d*.5,z),GREY);obj.rotation_euler[1]=math.pi/2
        return
    alarm=kind=='fire_panel';w,h,d=(.32,.40,.10) if alarm else (.27,.36,.10)
    color=RED if alarm and brand=='Hochiki' else WHITE if brand=='Omni' else GREY
    housing(w,h,d,color)
    if alarm:
        rounded_face('Status membrane fascia',w*.84,h*.37,-d*.52,h*.20,BLACK)
        text(brand,w*.40,(0,-d*.53,h*.33),WHITE)
        for i in range(8):
            for j in range(2):cylinder('Zone status lamp',.0018,.001,((i-3.5)*.023,-d*.535,h*.18-j*.024),GREEN if j==0 else RED,True,12)
        for x in (-.060,0,.060):box('Membrane function key',(.035,.001,.015),(x,-d*.535,h*.065),GREY,.001)
        screw(w*.37,-d*.52,-h*.23,.004)
    elif brand=='Omni':
        rounded_face('Distribution enclosure smoked door',w*.87,h*.67,-d*.52,.015,BLACK)
        box('Door finger latch',(.035,.008,.012),(0,-d*.56,-h*.31),WHITE,.001)
    else:
        rounded_face('Inset cabinet door',w*.90,h*.91,-d*.52,0,color)
        box('Recessed cabinet handle',(.014,.004,.041),(w*.34,-d*.55,0),BLACK,.001)
        for z in (-h*.29,h*.29):box('Door hinge',(.008,.006,.030),(-w*.44,-d*.51,z),STEEL,.0005)
        if 'nema' in name:
            box('NEMA-3R rain hood',(w+.018,d+.012,.010),(0,0,h*.52),STEEL,.001)
            cylinder('External operating handle',.014,.006,(.025,-d*.55,.050),BLACK,True)
    text(brand,w*.22,(-w*.23,-d*.535,-h*.38),PRINT if color!=GREY else WHITE)

def air_breaker(row):
    brand=row['brand'];w,h,d=.30,.34,.20
    housing(w,h,d,BLACK)
    plate=WHITE if brand=='ABB' else GREY
    rounded_face('Moulded breaker fascia',w*.9,h*.92,-d*.52,0,plate)
    rounded_face('Electronic trip unit',.095,.16,-d*.54,.040,BLACK)
    rounded_face('Trip-unit display',.071,.040,-d*.55,.080,DIFFUSER)
    for x,mat in ((-.065,RED),(.065,GREEN)):
        cylinder('Mechanical opening closing control',.018,.008,(x,-d*.56,-.085),mat,True,32)
    box('Spring charging handle',(.026,.024,.115),(.105,-d*.58,.010),BLACK,.003)
    text('ABB' if brand=='ABB' else 'Schneider Electric',.095,(-.065,-d*.55,.145),RED if brand=='ABB' else GREEN)
    for i in (-1,0,1):box('Copper terminal pad',(.052,.065,.020),(i*.083,.02,h*.54),BRASS,.001)

def meter(row):
    landis=row['brand']=='Landis+Gyr';w,h,d=(.170,.270,.080) if landis else (.180,.300,.090)
    housing(w,h,d)
    rounded_face('Meter display window',w*.68,h*.19,-d*.52,h*.22,BLACK)
    rounded_face('LCD meter display',w*.52,h*.10,-d*.54,h*.23,DIFFUSER)
    text('000000.0',w*.44,(0,-d*.55,h*.23),PRINT)
    box('Meter optical interface',(.022,.004,.014),(-w*.20,-d*.54,.005),BLACK,.002)
    cylinder('Reading button',.006,.002,(w*.31,-d*.53,h*.10),BLUE,True)
    box('Sealable terminal compartment',(w*.95,d*.45,h*.26),(0,-d*.15,-h*.36),WHITE,.003)
    for x in (-w*.35,w*.35):screw(x,-d*.40,-h*.31,.002)
    text(row['brand'],w*.54,(0,-d*.54,h*.41),PRINT)

def build(row):
    kind=row['device_type']
    if kind.startswith('switch_') or kind in ('simplex_outlet','duplex_outlet','data_simplex','data_duplex','voice_outlet','fan_controller','fan_switch'):plate(row)
    elif kind=='downlight':downlight(row)
    elif kind=='smoke_detector':smoke(row)
    elif kind in ('light_single','light_twin','troffer'):luminaire(row)
    elif kind=='cctv':camera(row)
    elif kind in ('magnetic_contact','vibration_detector'):contact(row)
    elif kind=='motion_detector':motion(row)
    elif kind=='keypad':keypad(row)
    elif kind in ('door_chime','push_button','hold_up_button'):chime(row)
    elif kind in ('pull_station','horn_strobe','pull_horn_strobe','fire_bell','bell_pull'):fire(row)
    elif kind in ('utility_box','pull_box','panelboard','circuit_breaker','fire_panel'):enclosure(row)
    elif kind=='service_meter':meter(row)
    else:raise ValueError('Missing profile '+kind)

HIDDEN=('Rear mechanism','Steel fixing yoke','Mechanism terminal') # inside the wall; they made a plate look shrunken
CURVED=('Printed ','Dome ','Transparent ','Moulded detector canopy','Pressed steel alarm gong','Curved ')

def clear():
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)

def export(filename,budget=250_000):
    """Write what is in the scene as one mesh per material. Returns its size in bytes and in metres."""
    # Recompute normals after all aperture cuts. Pre-boolean custom normals
    # otherwise produce false triangular highlights across flat faceplates.
    for obj in list(bpy.context.scene.objects):
        if obj.type=='MESH' and not obj.name.startswith(CURVED):smooth(obj)
    bpy.context.view_layer.update()
    corners=[obj.matrix_world@Vector(corner) for obj in bpy.context.scene.objects if obj.type=='MESH' for corner in obj.bound_box]
    dims=[max(p[i] for p in corners)-min(p[i] for p in corners) for i in range(3)]
    for mat in MATERIALS.values():
        matching=[obj for obj in bpy.context.scene.objects if obj.type=='MESH' and obj.data.materials and obj.data.materials[0]==mat]
        if not matching:continue
        bpy.ops.object.select_all(action='DESELECT')
        for obj in matching:obj.select_set(True)
        bpy.context.view_layer.objects.active=matching[0];bpy.ops.object.join()
    OUT.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT/filename),export_format='GLB',export_yup=True,export_cameras=False,export_lights=False,
        export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=6,export_draco_position_quantization=14)
    size=(OUT/filename).stat().st_size
    if size>budget:raise ValueError('Asset budget exceeded '+filename+' '+str(size))
    return size,[dims[0],dims[2],dims[1]]

def brands(keys):
    manifest={'revision':4,'license':'Original VED mesh geometry; manufacturer photographs are not redistributed.','policy':'Reference-based authored previews. Family-only catalog entries are not exact SKU replicas. No pricing or canonical geometry is stored in these assets.','assets':{}}
    for row in CATALOG['products']:
        if keys and row['code'] not in keys:continue
        clear();build(row)
        for obj in list(bpy.context.scene.objects):
            if obj.name.startswith(HIDDEN) and 'surface' not in row['name'].lower():bpy.data.objects.remove(obj,do_unlink=True)
        filename=row['code'].lower()+'.glb'
        size,dims=export(filename)
        family=any(term in row['name'].lower() for term in ('family','configuration','series 1-device','series 2-device','series 3-device'))
        manifest['assets'][row['code']]={'key':row['code'],'url':'/studio-devices/brands-v4/'+filename,'brand':row['brand'],'deviceType':row['device_type'],'productName':row['name'],'status':row['brand']+(' · exact model needs specification' if family else ' · detailed reference-based model'),'revision':4,'referenceSources':row['sources'],'referenceStatus':'family-reference' if family else 'photo-referenced-authored-model','bytes':size,'nominalDimensions':dims,'authoring':'scripts/author_device_models.py; Blender glTF 2.0'}
    if not keys:(OUT/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    print('VED_BRANDED_MODELS_COMPLETE',len(manifest['assets']))


# ---------------------------------------------------------------- generic models
SHELL=material('Warm white moulding',(.90,.89,.85),rough=.34)
STEEL_PAINT=material('Light grey powder coat',(.60,.62,.60),.05,.42)
HAZARD=material('Warning label',(.95,.62,.02),rough=.5)
PAPER=material('Circuit card',(.93,.92,.87),rough=.75)
WOOD=material('Painted door leaf',(.80,.74,.64),rough=.5)
ALUMINIUM=material('Window aluminium',(.78,.79,.80),.35,.38)
PANE=material('Window glass',(.70,.82,.88),rough=.06)
PANE.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=.28
PANE.surface_render_method='BLENDED'

def moved(x,z,make):
    """What `make` builds around the middle, moved to its place on the plate."""
    before=set(bpy.context.scene.objects);make()
    for obj in set(bpy.context.scene.objects)-before:obj.location.x+=x;obj.location.z+=z

def vault(name,width,length,sag,mat,segments=20):
    """A lens that bows down between its two long sides."""
    vertices=[];faces=[]
    for y in (-length/2,length/2):
        for i in range(segments+1):
            t=2*i/segments-1;vertices.append((t*width/2,y,-sag*(1-t*t)))
    n=segments+1
    for i in range(segments):faces.append((i,i+1,i+1+n,i+n))
    faces+=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(vertices,[],faces);mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
    for face in mesh.polygons:face.use_smooth=len(face.vertices)==4
    return obj

def faceplate(w,h):
    seam(w*.985,h*.98,.0006,mat=GREY)
    return box('Rounded faceplate',(w,.0062,h),(0,-.003,0),SHELL,.0028)

def socket():
    pad=box('Socket face',(.0365,.0062,.046),(0,-.0052,0),SHELL,.0016)
    # Two upright slots and a round earth: the grounded 3-prong outlet of the legend.
    for x,h in ((-.0064,.0092),(.0064,.0078)):difference(pad,box('Contact slot',(.0021,.02,h),(x,-.006,.0055),VOID,.0002))
    difference(pad,cylinder('Earth hole',.0027,.02,(0,-.006,-.0085),VOID,True,24))
    box('Socket well',(.030,.0008,.036),(0,-.0026,0),VOID,0)
    for x in (-.0064,.0064):box('Contact spring',(.0009,.0006,.006),(x,-.0032,.0055),BRASS,0)

def port():
    pad=box('Data port face',(.0225,.0062,.0335),(0,-.0052,0),SHELL,.0012)
    difference(pad,box('Port opening',(.0122,.02,.0090),(0,-.006,.0008),VOID,.0002))
    difference(pad,box('Latch opening',(.0060,.02,.0042),(0,-.006,-.0052),VOID,0))
    box('Port well',(.0165,.0008,.0175),(0,-.0026,-.001),VOID,0)
    for i in range(8):box('Port contact',(.00045,.0007,.0048),((i-3.5)*.00118,-.0033,.0028),GOLD,0)
    box('Port label window',(.013,.0008,.0042),(0,-.0085,.0115),PAPER,.0001)

def generic_outlet(count,make,w,h):
    frame=faceplate(.12,.075)
    for i in range(count):
        x=(i-(count-1)/2)*.0435
        difference(frame,box('Module opening',(w+.0011,.02,h+.0011),(x,-.003,0),VOID,.0008))
        box('Module gap',(w+.001,.0006,h+.001),(x,-.0012,0),BLACK,0)
        moved(x,0,make)
    for x in (-.0485,.0485):screw(x,-.0063,0,.0024)

def generic_switch(count):
    frame=faceplate(.07,.115);w,h=.0375,.0685
    difference(frame,box('Rocker opening',(w+.0012,.02,h+.0012),(0,-.003,0),VOID,.0008))
    box('Rocker gap',(w+.001,.0006,h+.001),(0,-.0012,0),BLACK,0)
    each=(w-.0009*(count-1))/count
    for i in range(count):
        x=(i-(count-1)/2)*(each+.0009)
        # A rocker is two flat halves that meet in the middle; the lower one is pressed in.
        for z,tilt in ((h/4,-3.2),(-h/4,-3.2)):
            half=box('Rocker half',(each,.0066,h/2+.0004),(x,-.0052-(.0008 if z>0 else -.0002),z),SHELL,.0008);half.rotation_euler[0]=math.radians(tilt)
        box('Rocker marker',(min(.0075,each*.45),.0005,.0013),(x,-.0100,h*.40),GREEN,.0002)
    for z in (-.0475,.0475):screw(0,-.0063,z,.0024)

def generic_troffer():
    w,l=.6,1.2
    box('Recessed pan',(w-.02,l-.02,.066),(0,0,.008),STEEL_PAINT,.003)
    for x in (-w/2+.011,w/2-.011):box('Ceiling frame',(.022,l,.006),(x,0,-.028),SHELL,.0015)
    for y in (-l/2+.011,l/2-.011):box('Ceiling frame',(w,.022,.006),(0,y,-.028),SHELL,.0015)
    for side in (-1,1):
        wing=box('Reflector wing',(.150,l-.044,.003),(side*.212,0,-.022),SHELL,.0008);wing.rotation_euler[1]=math.radians(-6*side)
        box('Lens rail',(.008,l-.044,.012),(side*.137,0,-.031),SHELL,.001)
    vault('Curved lamp cover',.266,l-.050,.022,DIFFUSER).location.z=-.028
    for y in (-l/6,l/6):box('Cover joint',(.27,.0022,.0025),(0,y,-.0285),SHELL,.0004)

def generic_downlight():
    r=.1
    lathe('Curved downlight trim',[(r*.70,.020),(r*.72,.004),(r*.80,-.004),(r*.86,-.0065),(r*.96,-.006),(r,-.003),(r,0),(r*.84,.001),(r*.80,.022)],SHELL)
    cylinder('Recessed diffuser',r*.715,.003,(0,0,.0095),DIFFUSER,vertices=64)
    cylinder('Lamp housing',r*.80,.026,(0,0,.0245),STEEL_PAINT)
    for i in range(12):
        a=2*math.pi*i/12
        box('Cooling fin',(r*.5,.0022,.014),(math.cos(a)*r*.48,math.sin(a)*r*.48,.043),STEEL_PAINT,.0004).rotation_euler[2]=a

def generic_heat_detector():
    r=.05
    cylinder('Detector base',r,.008,(0,0,.011),SHELL)
    lathe('Curved detector body',[(0,.012),(r*.97,.012),(r*.97,.002),(r*.86,-.006),(r*.42,-.010),(r*.36,-.012),(0,-.012)],SHELL)
    for i in range(6):
        a=2*math.pi*i/6
        box('Sensor cage bar',(.0022,.0022,.017),(math.cos(a)*.0135,math.sin(a)*.0135,-.0195),SHELL,.0005)
    cylinder('Sensor cage ring',.0155,.0026,(0,0,-.0285),SHELL)
    cylinder('Heat sensor',.0045,.012,(0,0,-.0185),CHROME)
    cylinder('Status light pipe',.0017,.0014,(r*.72,0,-.0075),RED)

def generic_panel():
    w,h,d=.45,.60,.12
    box('Panel box',(w-.012,d-.012,h-.012),(0,.008,0),STEEL_PAINT,.003)
    trim=box('Panel trim',(w,.014,h),(0,-d/2+.007,0),STEEL_PAINT,.0035)
    difference(trim,box('Door opening',(w*.80,.05,h*.84),(0,-d/2,0),VOID,.002))
    box('Door gap',(w*.80,.001,h*.84),(0,-d/2+.0085,0),BLACK,0)
    box('Panel door',(w*.80-.004,.008,h*.84-.004),(0,-d/2+.0025,0),STEEL_PAINT,.0022)
    box('Pressed door field',(w*.66,.0022,h*.70),(0,-d/2-.0022,0),STEEL_PAINT,.0010)
    for z in (-.19,0,.19):
        hinge=cylinder('Door hinge',.0042,.052,(-w*.40,-d/2-.0022,z),CHROME,vertices=24)
        for step in (-.0088,.0088):cylinder('Hinge joint',.0044,.0007,(-w*.40,-d/2-.0022,z+step),BLACK,vertices=24)
    box('Latch plate',(.026,.003,.068),(w*.345,-d/2-.0032,0),CHROME,.0012)
    cylinder('Turn latch',.0098,.007,(w*.345,-d/2-.0075,.010),BLACK,True,32)
    box('Latch grip',(.0042,.006,.017),(w*.345,-d/2-.0125,.010),BLACK,.0008)
    cylinder('Key hole',.0034,.0016,(w*.345,-d/2-.0050,-.018),VOID,True,20)
    box('Circuit card',(.115,.0008,.040),(-.055,-d/2-.0037,h*.27),PAPER,.0003)
    for i in range(4):box('Card line',(.098,.0004,.0009),(-.055,-d/2-.0043,h*.27+.012-i*.008),PRINT,0)
    label=cylinder('Warning triangle',.021,.0009,(-.055,-d/2-.0037,-h*.26),HAZARD,True,3);label.rotation_euler=(math.pi/2,math.pi/6*0,0)
    for x in (-w*.465,w*.465):
        for z in (-h*.465,h*.465):screw(x,-d/2-.0004,z,.0042)
    for x in (-.12,-.04,.04,.12):
        cylinder('Conduit knockout',.0145,.0012,(x,.012,h/2-.0058),GREY,vertices=28)

def generic_door():
    # The leaf only: the wall decides the width of the opening, so the app draws the frame.
    w,h,t=.80,2.05,.04
    leaf=box('Door leaf',(w,t,h),(0,0,h/2),WOOD,.002)
    for z,ph in ((.50,.70),(1.42,.94)):
        for side in (-1,1):
            difference(leaf,box('Panel recess',(w-.26,.016,ph),(0,side*t/2,z),WOOD,.001))
            box('Raised panel',(w-.32,.010,ph-.06),(0,side*(t/2-.0085),z),WOOD,.0048)
    for side in (-1,1):
        cylinder('Handle rose',.026,.008,(w/2-.065,side*(t/2+.004),1.0),CHROME,True)
        cylinder('Handle neck',.0085,.045,(w/2-.065,side*(t/2+.026),1.0),CHROME,True,24)
        lever=cylinder('Door lever',.0085,.118,(w/2-.115,side*(t/2+.047),1.0),CHROME,vertices=24);lever.rotation_euler[1]=math.pi/2
        cylinder('Lock cylinder',.0125,.006,(w/2-.065,side*(t/2+.003),.915),CHROME,True,28)
    for z in (.22,1.02,1.83):cylinder('Butt hinge',.0072,.10,(-w/2-.004,-t/2-.002,z),CHROME,vertices=20)

def generic_window():
    w,h,d=1.2,1.2,.08;f=.045
    for x in (-w/2+f/2,w/2-f/2):box('Window jamb',(f,d,h),(x,0,h/2),ALUMINIUM,.003)
    for z in (f/2,h-f/2):box('Window rail',(w,d,f),(0,0,z),ALUMINIUM,.003)
    for x,y in ((-(w-2*f)/4,-.016),((w-2*f)/4,.016)):
        sw,sh,s=(w-2*f)/2+.022,h-2*f,.036
        for sx in (-sw/2+s/2,sw/2-s/2):box('Sash stile',(s,.026,sh),(x+sx,y,h/2),ALUMINIUM,.002)
        for sz in (-sh/2+s/2,sh/2-s/2):box('Sash rail',(sw,.026,s),(x,y,h/2+sz),ALUMINIUM,.002)
        box('Sash glass',(sw-2*s+.004,.005,sh-2*s+.004),(x,y,h/2),PANE,0)
    box('Window latch',(.012,.010,.060),(.018,-.034,h/2),BLACK,.002)

def plain(kind,name=''):return {'device_type':kind,'brand':'','name':name,'code':'','sources':[]}
GENERIC={
    'outlet-1':lambda:generic_outlet(1,socket,.0365,.046),'outlet-2':lambda:generic_outlet(2,socket,.0365,.046),
    'data-1':lambda:generic_outlet(1,port,.0225,.0335),'data-2':lambda:generic_outlet(2,port,.0225,.0335),
    'switch-1':lambda:generic_switch(1),'switch-2':lambda:generic_switch(2),'switch-3':lambda:generic_switch(3),
    'linear-1':lambda:luminaire(plain('light_single')),'linear-2':lambda:luminaire(plain('light_twin')),
    'troffer':generic_troffer,'downlight':generic_downlight,
    'smoke-detector':lambda:smoke(plain('smoke_detector')),'heat-detector':generic_heat_detector,
    'pull-station':lambda:fire(plain('pull_station')),'horn-strobe':lambda:fire(plain('horn_strobe')),'fire-bell':lambda:fire(plain('fire_bell')),
    'panel':generic_panel,'door':generic_door,'window':generic_window,
}

def generic(keys):
    for key,make in GENERIC.items():
        if keys and key not in keys:continue
        clear();make()
        size,dims=export('generic-'+key+'.glb',150_000)
        print('VED_MODEL',key,size,[round(v,3) for v in dims],flush=True)

if __name__=='__main__':
    chosen=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    {'generic':generic,'brands':brands}[chosen[0] if chosen else 'generic'](chosen[1:])
