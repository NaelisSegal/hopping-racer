"""Split a Sketchfab pack GLB into single props, with Blender (run headless).

  Blender -b --python tools/split_pack.py -- <pack.glb> <out_dir> <prefix> [thumbs]

For each prop: one small GLB with its origin at the bottom centre, an entry in
<out_dir>/<prefix>.json (size in metres as imported, faces), and, if "thumbs" is given,
a small picture in <out_dir>/thumbs/ so the props can be looked at before use.
"""
import bpy, sys, os, json, math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
pack, out_dir, prefix = argv[0], argv[1], argv[2]
want_thumbs = len(argv) > 3
os.makedirs(out_dir, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=pack)

def meshes_under(o):
    out = [o] if o.type == "MESH" else []
    for c in o.children_recursive:
        if c.type == "MESH":
            out.append(c)
    return out

# walk down from the roots while there is only one child: the first level with many
# children is the level of the props
roots = [o for o in bpy.context.scene.objects if o.parent is None]
level = roots
while len(level) == 1 and len(level[0].children) > 0 and level[0].type != "MESH":
    level = list(level[0].children)
props = [o for o in level if meshes_under(o)]
# if a level has few nodes that each hold many children, go one deeper
if len(props) <= 3:
    deeper = []
    for o in props:
        kids = [c for c in o.children if meshes_under(c)]
        deeper += kids if len(kids) > 1 else [o]
    props = deeper

def bbox(objs):
    lo = Vector((1e9, 1e9, 1e9)); hi = Vector((-1e9, -1e9, -1e9))
    for m in objs:
        for c in m.bound_box:
            w = m.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi

scene = bpy.context.scene
if want_thumbs:
    os.makedirs(os.path.join(out_dir, "thumbs"), exist_ok=True)
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "TEXTURE"
    scene.render.resolution_x = 200; scene.render.resolution_y = 200
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("w"); scene.world = world
    cam_data = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam); scene.camera = cam

manifest = []
all_meshes = [o for o in scene.objects if o.type == "MESH"]
for i, p in enumerate(props):
    ms = meshes_under(p)
    lo, hi = bbox(ms)
    size = hi - lo
    faces = sum(len(m.data.polygons) for m in ms)
    name = "%s_%02d" % (prefix, i)
    centre = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    if want_thumbs:
        for m in all_meshes:
            m.hide_render = m not in ms
        mid = (lo + hi) / 2
        r = max(size.length * 0.5, 0.01)
        d = r / math.tan(cam.data.angle / 2) * 1.15
        direction = Vector((1.0, -1.2, 0.7)).normalized()
        cam.location = mid + direction * d
        cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.clip_start = d * 0.01; cam.data.clip_end = d * 10
        scene.render.filepath = os.path.join(out_dir, "thumbs", name + ".png")
        bpy.ops.render.render(write_still=True)
    # move so the bottom centre sits at the origin, export, move back
    old = p.matrix_world.copy()
    mw = p.matrix_world.copy(); mw.translation = mw.translation - centre; p.matrix_world = mw
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    p.select_set(True)
    for m in ms:
        m.select_set(True)
    for c in p.children_recursive:
        c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out_dir, name + ".glb"), use_selection=True, export_format="GLB", export_apply=False)
    p.matrix_world = old
    bpy.context.view_layer.update()
    manifest.append({"name": name, "node": p.name, "size": [round(size.x, 3), round(size.z, 3), round(size.y, 3)], "faces": faces})

json.dump(manifest, open(os.path.join(out_dir, prefix + ".json"), "w"), indent=0)
print("PROPS", prefix, len(manifest))
