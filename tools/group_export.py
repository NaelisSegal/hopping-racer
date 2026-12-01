"""Export several named nodes of a pack as ONE prop (origin at the bottom centre), with a thumbnail.
  Blender -b --python tools/group_export.py -- <pack.glb> <out.glb> <node name> [<node name> ...]
"""
import bpy, sys, os, math
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]
pack, out, names = argv[0], argv[1], argv[2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=pack)
scene = bpy.context.scene
roots = [bpy.data.objects[n] for n in names]
keep = set()
for r in roots:
    keep.add(r); keep.update(r.children_recursive)
ms = [o for o in keep if o.type == "MESH"]
lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
for m in ms:
    for c in m.bound_box:
        w = m.matrix_world @ Vector(c); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
centre = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
for r in roots:
    mw = r.matrix_world.copy(); mw.translation = mw.translation - centre; r.matrix_world = mw
bpy.context.view_layer.update()
bpy.ops.object.select_all(action="DESELECT")
for o in keep: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format="GLB")
size = hi - lo
print("GROUP", os.path.basename(out), [round(size.x, 2), round(size.z, 2), round(size.y, 2)], sum(len(m.data.polygons) for m in ms))
# thumbnail
scene.render.engine = "BLENDER_WORKBENCH"; scene.display.shading.light = "STUDIO"; scene.display.shading.color_type = "TEXTURE"
scene.render.resolution_x = 360; scene.render.resolution_y = 360
for o in scene.objects:
    if o.type == "MESH": o.hide_render = o not in keep
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scene.collection.objects.link(cam); scene.camera = cam
mid = Vector((0, 0, size.z / 2)); d = size.length * 0.5 / math.tan(cam.data.angle / 2) * 1.15
cam.location = mid + Vector((1.0, -1.2, 0.7)).normalized() * d
cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.render.filepath = out.replace(".glb", ".png"); bpy.ops.render.render(write_still=True)
