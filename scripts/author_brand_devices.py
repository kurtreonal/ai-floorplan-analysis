"""Reproducible, source-referenced device previews: Blender -> glTF -> Three.js.

Run Blender --background --python scripts/author_brand_devices.py
Reads the checked visual catalog, never prices or project geometry. These original
low-poly meshes interpret catalog photos; they are not manufacturer CAD models.
Blender X right, Z up, -Y wall front -> glTF X right, Y up, +Z wall front.
"""
import json
import math
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'frontend/public/studio-devices/brands-v2'
OUT.mkdir(parents=True, exist_ok=True)
CATALOG = ROOT / 'docs/catalog/device-visuals-2026-11-02.json'
MATERIALS = {}


def material(name, color, metal=0, rough=.38):
    if name not in MATERIALS:
        mat = bpy.data.materials.new(name); mat.use_nodes = True
        mat.diffuse_color = (*color, 1)
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = (*color, 1)
        shader.inputs['Metallic'].default_value = metal
        shader.inputs['Roughness'].default_value = rough
        MATERIALS[name] = mat
    return MATERIALS[name]


WHITE = material('White polymer', (.92, .935, .93))
IVORY = material('Ivory polymer', (.91, .885, .80))
GREY = material('Metallic grey plate', (.44, .47, .48), .4)
BLACK = material('Graphite recess', (.018, .025, .03))
STEEL = material('Satin steel', (.48, .54, .56), .75, .28)
RED = material('Fire alarm red', (.55, .025, .02))
GREEN = material('Reflector green', (.035, .35, .20))
LENS = material('Frosted diffuser', (.87, .92, .95), 0, .23)
BLUE = material('Blue indicator', (.025, .18, .50))
GLASS = material('Dark optical glass', (.006, .016, .02), .35, .12)
BRASS = material('Bronze floor cover', (.56, .37, .12), .65)


def box(name, size, position=(0, 0, 0), mat=WHITE, bevel=.0015):
    bpy.ops.mesh.primitive_cube_add(size=1, location=position)
    obj = bpy.context.object; obj.name = name; obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new('Manufactured edge', 'BEVEL'); mod.width = min(bevel, min(size)/3); mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def cylinder(name, radius, depth, position=(0, 0, 0), mat=WHITE, front=False):
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=radius, depth=depth,
        location=position, rotation=(math.pi/2, 0, 0) if front else (0, 0, 0))
    obj = bpy.context.object; obj.name = name; obj.data.materials.append(mat)
    for polygon in obj.data.polygons: polygon.use_smooth = len(polygon.vertices) == 4
    return obj


def text(value, width, position, mat=BLACK):
    bpy.ops.object.text_add(location=position, rotation=(math.pi/2, 0, 0))
    obj = bpy.context.object; obj.name = 'Plain product brand label'
    obj.data.body = value; obj.data.align_x = 'CENTER'; obj.data.align_y = 'CENTER'; obj.data.size = .01
    obj.data.resolution_u = 2; obj.data.materials.append(mat)
    bpy.context.view_layer.update()
    obj.scale *= min(1, width/max(.0001, obj.dimensions.x))
    bpy.ops.object.convert(target='MESH')


def plate(row):
    kind, name, brand = row['device_type'], row['name'].lower(), row['brand']
    color = GREY if row.get('finish') == 'metallic-grey' or 'metallic gray' in name or 'metallic grey' in name else IVORY if brand == 'Omni' and 'designer' in name else WHITE
    floor = any(term in name for term in ('floor', 'pop-up', 'popup'))
    if floor: color = BRASS if 'gold' in name or 'bronze' in name else STEEL
    if 'stainless' in name: color = STEEL
    w, h = (.12, .12) if floor else (.07, .115)
    box('Rear module housing', (w*.87, .021, h*.84), (0, .013, 0), BLACK)
    box('Faceplate frame', (w, .007, h), (0, -.002, 0), color, .003)
    text(brand, w*.46, (0, -.006, -h*.415), GREY if color != GREY else WHITE)
    count = 3 if kind == 'switch_3gang' else 2 if kind in ('switch_2gang', 'duplex_outlet', 'data_duplex') else 1
    if kind.startswith('switch'):
        # Royu WD511 has a tall rocker; WD513/515 stack 2/3 rockers.
        tall = brand == 'Royu' and kind != 'switch_3way'
        height = (.068/count if tall else .024)
        for i in range(count):
            z = (i-(count-1)/2)*(.027 if not tall else .073/count)
            box('Rocker surround', (.041, .0015, height+.003), (0, -.006, z), GREY)
            box('Switch rocker', (.038, .005, height), (0, -.009, z), color)
            if tall: box('Royu reflector', (.0016, .0008, height*.64), (.015, -.012, z), GREEN, .0002)
            elif brand == 'Panasonic': box('Rocker edge seam', (.034, .0005, .0007), (0, -.012, z-height*.36), GREY, 0)
    elif kind in ('fan_controller', 'fan_switch'):
        if kind == 'fan_controller':
            cylinder('Rotary fan dial', .018, .017, (0, -.015, .004), color, True)
            box('Dial index', (.001, .001, .01), (0, -.024, .011), GREY)
        else:
            box('Fan isolator rocker', (.043, .005, .049), (0, -.009, .002), color)
            text('FAN', .022, (0, -.013, -.006))
    else:
        for i in range(count):
            z = (i-(count-1)/2)*(.040 if kind == 'duplex_outlet' else .028)
            if kind.startswith('data') or kind == 'voice_outlet':
                box('Keystone surround', (.032, .003, .023), (0, -.007, z), color)
                box('Modular jack opening', (.014 if kind != 'voice_outlet' else .010, .001, .012), (0, -.009, z), BLACK)
                for pin in range(8 if kind != 'voice_outlet' else 4):
                    box('Visible jack contact', (.0006, .0005, .003), ((pin-3.5)*.0014, -.010, z-.003), STEEL, 0)
            else:
                box('Receptacle insert', (.038, .002, .034), (0, -.007, z), color)
                for x in (-.008, .008):
                    slot = box('Socket pin aperture', (.003, .001, .011), (x, -.009, z+.002), BLACK, .0003)
                    if 'universal' in name: slot.rotation_euler[1] = (-1 if x < 0 else 1)*.3
                if kind != 'simplex_outlet' or 'ground' in name:
                    cylinder('Ground pin aperture', .0025, .001, (0, -.009, z-.010), BLACK, True)
        if 'gfci' in name:
            for z, mat in [(.006, RED), (-.006, BLUE)]: box('GFCI test/reset button', (.010, .003, .006), (0, -.012, z), mat)
        if 'weatherproof' in name:
            box('Weatherproof hinged lid', (w*.94, .004, h*.92), (0, -.021, .004), color)
            box('Lid hinge', (w*.8, .008, .006), (0, -.014, h*.45), STEEL)
        if floor:
            for x in (-w*.42, w*.42): cylinder('Cover screw', .003, .001, (x, -.007, h*.4), STEEL, True)


def round_device(row):
    kind, brand = row['device_type'], row['brand']
    radius = .10 if kind == 'downlight' else .052
    height = .018 if kind == 'downlight' and brand == 'Philips' else .042
    cylinder('Ceiling mounting body', radius, height, (0, 0, .008), WHITE)
    cylinder('Trim / detector skirt', radius*1.04, .005, (0, 0, -height/2), WHITE)
    if kind == 'downlight':
        cylinder('Recessed LED diffuser', radius*.87, .003, (0, 0, -height/2-.004), LENS)
        if brand == 'LEDVANCE': cylinder('Deep aluminium housing', radius*.83, .055, (0, 0, .035), GREY)
    else:
        cylinder('Detector face', radius*.76, .008, (0, 0, -height/2-.005), WHITE)
        vents = 16 if brand == 'Hochiki' else 12
        for i in range(vents):
            angle = 2*math.pi*i/vents
            obj = box('Smoke entry vent', (.012, .002, .006), (math.cos(angle)*radius*.81, math.sin(angle)*radius*.81, -height/2), BLACK, .0002)
            obj.rotation_euler[2] = angle
        cylinder('Status indicator', .002, .001, (.018, 0, -height/2-.01), RED)


def luminaire(row):
    kind = row['device_type']
    if kind == 'troffer':
        box('Recessed troffer pan', (.6, .6, .065), mat=STEEL, bevel=.004)
        box('Ceiling trim', (.62, .62, .006), (0, 0, -.034), WHITE)
        if row['brand'] == 'Philips':
            for x in (-.145, .145): box('PowerBalance optic bank', (.265, .55, .006), (x, 0, -.039), LENS)
        else: box('Frosted diffuser', (.56, .56, .006), (0, 0, -.039), LENS)
    else:
        count = 2 if kind == 'light_twin' else 1
        box('Linear metal channel', (.09*count, 1.2, .026), (0, 0, .02), STEEL)
        for i in range(count):
            x = (i-(count-1)/2)*.07
            obj = cylinder('T12 fluorescent tube', .019, 1.17, (x, 0, -.009), LENS)
            obj.rotation_euler[0] = math.pi/2
            for y in (-.59, .59): box('Lamp holder', (.045, .024, .042), (x, y, -.003), WHITE)


def camera(row):
    name, brand = row['name'].lower(), row['brand']
    if 'analog' in name and 'bullet' in name:
        box('Bullet camera', (.07, .13, .06), (0, 0, -.015), WHITE, .008)
        cylinder('Lens bezel', .027, .006, (0, -.07, -.015), BLACK, True)
    else:
        radius = .054 if brand == 'Dahua' else .061
        cylinder('Circular dome mounting base', radius, .035, (0, 0, .024), WHITE)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=radius*.82, location=(0, 0, -.004))
        obj = bpy.context.object; obj.name = 'Dome optical housing'; obj.scale.z = .83
        obj.data.materials.append(BLACK)
        cylinder('Camera lens ring', .016, .009, (0, -.037, -.019), GREY, True)
        cylinder('Camera lens', .011, .010, (0, -.041, -.019), GLASS, True)
        if brand == 'Dahua':
            for x in (-.035, .035): cylinder('Dome fixing screw', .003, .002, (x, 0, .003), STEEL)


def enclosure(row):
    kind, brand, name = row['device_type'], row['brand'], row['name'].lower()
    alarm = kind == 'fire_panel'
    color = RED if alarm and brand == 'Hochiki' else WHITE if brand == 'Omni' else STEEL
    air = 'air circuit' in name
    w, h, depth = (.36, .42, .20) if air else (.28, .38, .10)
    box('Enclosure housing', (w, depth, h), mat=BLACK if air else color, bevel=.004)
    if kind == 'utility_box':
        box('Open utility box cavity', (w*.87, .002, h*.86), (0, -depth/2-.002, 0), BLACK)
    else:
        box('Service door', (w*.94, .006, h*.95), (0, -depth/2-.005, 0), BLACK if air else color)
        box('Front information window', (w*.62, .003, h*.22), (0, -depth/2-.01, h*.22), BLACK)
        if kind in ('panelboard', 'fire_panel'):
            for i in range(4): cylinder('Panel status indicator', .0035, .002, ((i-1.5)*.025, -depth/2-.012, -.02), GREEN if i == 0 else RED, True)
        if 'nema' in name: box('Rain hood', (w*1.06, depth*1.08, .014), (0, 0, h*.52), STEEL)
        if air:
            for i in (-1, 0, 1): box('Terminal lug', (.042, .07, .037), (i*.10, .015, h*.53), STEEL)
            cylinder('Trip control', .018, .006, (.06, -depth/2-.011, -.04), RED, True)
        box('Door latch', (.012, .01, .045), (w*.40, -depth/2-.01, -.03), BLACK)
    text(brand, w*.5, (0, -depth/2-.015, h*.38))


def control(row):
    kind, brand = row['device_type'], row['brand']
    if kind in ('magnetic_contact', 'vibration_detector'):
        box('Sensor housing', (.025, .018, .08), mat=WHITE, bevel=.004)
        if kind == 'magnetic_contact': box('Magnet housing', (.012, .015, .065), (.026, 0, 0), WHITE)
        cylinder('Indicator', .0015, .001, (0, -.01, .025), BLUE, True)
    elif kind == 'motion_detector':
        box('PIR housing', (.065, .032, .105), mat=WHITE, bevel=.008)
        box('Fresnel lens', (.052, .005, .048), (0, -.019, -.021), LENS, .006)
        for z in (-.03, -.02, -.01): box('Fresnel facets', (.05, .001, .0007), (0, -.022, z), GREY, 0)
        cylinder('PIR status LED', .002, .001, (0, -.018, .025), BLUE if brand == 'Bosch' else RED, True)
    elif kind == 'keypad':
        box('Keypad housing', (.14, .025, .11), mat=WHITE, bevel=.007)
        box('LCD display', (.094, .002, .027), (0, -.014, .023), BLACK)
        for x in range(4):
            for z in range(3): box('Key', (.018, .003, .012), ((x-1.5)*.025, -.015, -.008-z*.019), GREY)
    elif kind in ('door_chime', 'push_button', 'hold_up_button'):
        box('Control housing', (.07, .025, .115), mat=WHITE, bevel=.006)
        if kind == 'door_chime':
            for i in range(6): box('Chime grille', (.038, .002, .002), (0, -.014, (i-2.5)*.01), GREY)
        else: box('Push actuator', (.038, .005, .048), (0, -.016, 0), RED if kind == 'hold_up_button' else WHITE)
    else:
        box('Utility meter housing', (.17, .10, .26), mat=WHITE, bevel=.007)
        box('LCD meter window', (.10, .002, .036), (0, -.053, .05), BLACK)
        box('Sealed terminal cover', (.155, .035, .075), (0, -.035, -.09), GREY)
    text(brand, .045, (0, -.025 if kind not in ('keypad', 'service_meter') else -.055, .04))


def fire_device(row):
    kind, brand = row['device_type'], row['brand']
    if kind in ('fire_bell', 'bell_pull'):
        cylinder('Alarm bell gong', .075, .045, (0, -.012, .04), RED, True)
        cylinder('Bell center fixing', .006, .002, (0, -.036, .04), STEEL, True)
    if kind in ('pull_station', 'pull_horn_strobe', 'bell_pull'):
        z = -.10 if kind != 'pull_station' else 0
        box('Call point housing', (.09, .04, .11), (0, 0, z), RED, .004)
        box('Call point actuator', (.063, .004, .04), (0, -.023, z), WHITE if brand == 'Horing Lih' else RED)
        text('PRESS' if brand == 'Horing Lih' else 'PULL', .05, (0, -.027, z+.035), WHITE)
    if kind in ('horn_strobe', 'pull_horn_strobe'):
        z = .075 if kind == 'pull_horn_strobe' else 0
        box('Sounder housing', (.09, .04, .12), (0, 0, z), RED, .005)
        box('Strobe lens', (.076, .012, .025), (0, -.028, z+.032), LENS)
        for i in range(5): box('Horn grille', (.06, .001, .002), (0, -.022, z-.01-i*.007), BLACK)


def build(row):
    kind = row['device_type']
    if kind in ('simplex_outlet', 'duplex_outlet', 'data_simplex', 'data_duplex', 'voice_outlet', 'fan_controller', 'fan_switch') or kind.startswith('switch_'):
        plate(row)
    elif kind in ('downlight', 'smoke_detector', 'heat_detector'): round_device(row)
    elif kind in ('light_single', 'light_twin', 'troffer'): luminaire(row)
    elif kind == 'cctv': camera(row)
    elif kind in ('panelboard', 'circuit_breaker', 'fire_panel', 'utility_box', 'pull_box'): enclosure(row)
    elif kind in ('pull_station', 'horn_strobe', 'pull_horn_strobe', 'fire_bell', 'bell_pull'): fire_device(row)
    elif kind in ('door_chime', 'push_button', 'magnetic_contact', 'motion_detector', 'keypad', 'vibration_detector', 'hold_up_button', 'service_meter'): control(row)
    else: raise ValueError('No visual profile for ' + kind)


catalog = json.loads(CATALOG.read_text(encoding='utf-8'))
manifest = {'revision': 2, 'license': 'Original VED generated mesh geometry; reference photos are not redistributed',
    'policy': 'Photo/catalog-based approximations, not certified CAD. Canonical anchors, terminals and pricing are unchanged.', 'assets': {}}
for row in catalog['products']:
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    build(row)
    bpy.context.view_layer.update()
    corners = [obj.matrix_world @ Vector(corner) for obj in bpy.context.scene.objects if obj.type == 'MESH' for corner in obj.bound_box]
    dims = [max(p[i] for p in corners)-min(p[i] for p in corners) for i in range(3)]
    # Merge by material to bound draw calls, retaining only original geometry.
    for mat in MATERIALS.values():
        matching = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH' and obj.data.materials and obj.data.materials[0] == mat]
        if not matching: continue
        bpy.ops.object.select_all(action='DESELECT')
        for obj in matching: obj.select_set(True)
        bpy.context.view_layer.objects.active = matching[0]; bpy.ops.object.join()
    filename = row['code'].lower() + '.glb'
    bpy.ops.export_scene.gltf(filepath=str(OUT / filename), export_format='GLB', export_yup=True, export_cameras=False, export_lights=False)
    size = (OUT / filename).stat().st_size
    if size > 250_000: raise ValueError('Asset budget exceeded: ' + filename)
    manifest['assets'][row['code']] = dict(key=row['code'], url='/studio-devices/brands-v2/'+filename,
        brand=row['brand'], deviceType=row['device_type'], productName=row['name'],
        status=row['brand']+' · catalog-based visual', revision=2, referenceSources=row['sources'],
        referenceStatus=row['reference_status'], bytes=size, nominalDimensions=[dims[0],dims[2],dims[1]],
        authoring='scripts/author_brand_devices.py; Blender glTF 2.0')
(OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
(ROOT / 'frontend/src/features/viewer-3d/deviceVisualAssets.json').write_text(json.dumps(manifest['assets'], indent=2), encoding='utf-8')
print('VED_BRAND_ASSETS_COMPLETE', len(manifest['assets']))
