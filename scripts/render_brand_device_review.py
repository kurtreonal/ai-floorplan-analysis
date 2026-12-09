"""Render a local visual review of representative authored brand meshes."""
import json
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
out = ROOT / 'storage/previews/workspace-refinement'
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
manifest = json.loads((ROOT / 'frontend/public/studio-devices/brands-v2/manifest.json').read_text())['assets']
codes = ['VED-ASSEMBLY-SWITCH1-PANA', 'VED-BRAND-ROYU-SW1', 'VED-BRAND-OMNI-SW1',
    'VED-ASSEMBLY-SWITCH2-PANA', 'VED-BRAND-ROYU-SW2', 'VED-BRAND-OMNI-SW2',
    'VED-ASSEMBLY-DUPLEX16-PANA', 'VED-BRAND-ROYU-DUPLEX', 'VED-BRAND-OMNI-DUPLEX',
    'VED-BRAND-DAHUA-CCTV', 'VED-BRAND-PHILIPS-DOWN200', 'VED-BRAND-HOCHIKI-SMOKE']
for i, code in enumerate(codes):
    row = manifest[code]; before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / 'frontend/public' / row['url'].lstrip('/')))
    objects = [obj for obj in bpy.context.scene.objects if obj not in before and obj.type == 'MESH']
    bpy.context.view_layer.update()
    corners = [obj.matrix_world @ Vector(corner) for obj in objects for corner in obj.bound_box]
    lo = Vector([min(p[k] for p in corners) for k in range(3)]); hi = Vector([max(p[k] for p in corners) for k in range(3)])
    center = (lo+hi)/2; factor = .14/max(hi-lo)
    target = Vector(((i%3-1)*.24, 0, (1.5-i//3)*.24))
    # Apply in world coordinates; imported hierarchy remains disposable QA data.
    for obj in objects:
        world = obj.matrix_world.copy(); obj.parent = None; obj.matrix_world = world
        obj.location = (obj.location-center)*factor+target; obj.scale *= factor
    bpy.ops.object.text_add(location=(target.x, -.11, target.z-.095), rotation=(1.570796, 0, 0))
    label = bpy.context.object; label.data.body = row['brand']+' / '+row['deviceType'].replace('_',' ')
    label.data.align_x = 'CENTER'; label.data.size = .011
    mat = bpy.data.materials.get('Review text') or bpy.data.materials.new('Review text'); mat.diffuse_color = (.8, .85, .9, 1)
    label.data.materials.append(mat)
scene = bpy.context.scene; scene.render.engine = 'CYCLES'; scene.cycles.samples = 24
scene.world.color = (.65, .65, .65)
bpy.ops.object.camera_add(location=(.08, -2, .15)); camera = bpy.context.object
camera.rotation_euler = (Vector((0, 0, 0))-camera.location).to_track_quat('-Z','Y').to_euler()
camera.data.type = 'ORTHO'; camera.data.ortho_scale = 1.03; scene.camera = camera
bpy.ops.object.light_add(type='AREA', location=(-.5, -1, 1)); light = bpy.context.object; light.data.energy = 65; light.data.shape = 'DISK'; light.data.size = 1
light.rotation_euler = (Vector((0, 0, 0))-light.location).to_track_quat('-Z','Y').to_euler()
scene.render.resolution_x = 1100; scene.render.resolution_y = 1300; scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'; scene.render.filepath = str(out/'brand-device-review.png')
bpy.ops.render.render(write_still=True)
print('VED_BRAND_REVIEW_RENDERED')
