"""Trim "Medieval castle scene 01" (blackspire, CC BY 4.0) down to the castle on its hill, as one prop.
  Blender -b --python tools/castle_trim.py -- <castle2.glb> <out.glb>
Recolours it to suit Crag Keep (warm pale stone, red tile, brighter grass).
Removes: flat ground, water, loose rocks, and the land, trees and edging in front of the gate.
"""
import bpy, bmesh, sys, re
import numpy as np
argv = sys.argv[sys.argv.index("--") + 1:]
src, out = argv[0], argv[1]
FRONT = -0.47      # pack units: the outer gate wall is at about -0.48
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.context.scene.objects):
    if o.type == "MESH" and re.search(r"Water|Terreno|_Roccia_01_Mat", o.name):
        bpy.data.objects.remove(o)
from mathutils import Vector
objs = {k: next(o for o in bpy.context.scene.objects if o.type == "MESH" and k in o.name) for k in ("Zolla", "Erba")}
cut_edges = []      # world-space ends of the grass edges left along the cut
for key, o in objs.items():   # joined land: cut cleanly along the plane y = FRONT, keep the castle side
    bm = bmesh.new(); bm.from_mesh(o.data)
    inv = o.matrix_world.inverted()
    co = inv @ Vector((0, FRONT, 0)); no = (inv.to_3x3().transposed().inverted() @ Vector((0, -1, 0))).normalized()
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
    if key == "Erba":
        cut_edges = [[o.matrix_world @ v.co for v in e.verts] for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
    bm.to_mesh(o.data); bm.free()
# close the cut: an earth face from each cut grass edge straight down to the ground
o = objs["Zolla"]; bm = bmesh.new(); bm.from_mesh(o.data); uv = bm.loops.layers.uv.verify(); inv = o.matrix_world.inverted()
k, v_up = 8.0, True     # texture repeats per unit, and which way its layers run: measured from an upright edge
for f in bm.faces:
    for l in f.loops:
        a, b = o.matrix_world @ l.vert.co, o.matrix_world @ l.link_loop_next.vert.co
        d = b - a
        if d.length > 0.01 and abs(d.z) > 0.9 * d.length:
            du, dv = (l.link_loop_next[uv].uv - l[uv].uv)
            k, v_up = max(abs(du), abs(dv)) / d.length, abs(dv) >= abs(du); break
    else: continue
    break
for a, b in cut_edges:
    if (a - b).length < 1e-5 or max(a.z, b.z) < 0.002: continue
    quad = [a, b, Vector((b.x, b.y, -0.006)), Vector((a.x, a.y, -0.006))]
    vs = [bm.verts.new(inv @ q) for q in quad]
    f = bm.faces.new(vs)
    for l, q in zip(f.loops, quad): l[uv].uv = (q.x * k, q.z * k) if v_up else (q.z * k, q.x * k)
bm.normal_update(); bm.to_mesh(o.data); bm.free()
print("SKIRT", len(cut_edges), round(k, 2), v_up)
for o in bpy.context.scene.objects:
    if o.type != "MESH" or not re.search(r"Albero|Legno01", o.name):
        continue
    bm = bmesh.new(); bm.from_mesh(o.data)
    if True:                                # trees and beams in front of the gate: whole pieces go
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        seen, bad = set(), []
        for f in bm.faces:
            if f in seen: continue
            stack, isl = [f], []
            seen.add(f)
            while stack:
                g = stack.pop(); isl.append(g)
                for v in g.verts:
                    for h in v.link_faces:
                        if h not in seen: seen.add(h); stack.append(h)
            cs = [o.matrix_world @ g.calc_center_median() for g in isl]
            cx, cy = sum(c.x for c in cs) / len(cs), sum(c.y for c in cs) / len(cs)
            if cy < FRONT and abs(cx) > 0.12: bad += isl      # the gate's own doors (near x = 0) stay
    bmesh.ops.delete(bm, geom=bad, context="FACES")
    bm.to_mesh(o.data); bm.free()
# average colour each texture is moved to (as seen, 0..1); its light and dark detail stays
TEXTURES = {"Mura_01": (0.85, 0.82, 0.75), "Mura_03": (0.80, 0.77, 0.70), "Passerella": (0.66, 0.53, 0.40),
            "Bordo_Zolla": (0.74, 0.66, 0.54), "Erba": (0.50, 0.78, 0.33)}
DETAIL = {"Bordo_Zolla": 0.55}    # how much of a texture's light and dark stays (0.9 unless listed): the earth layers are toned down
# plain colours, as seen: the stone tones are the ones the track's own walls use (src/scene.js)
def lin(h): return tuple((((h >> s & 255) / 255 + 0.055) / 1.055) ** 2.4 for s in (16, 8, 0))
PLAIN = {"RocciaMura_01": lin(0xc9c1b3), "RocciaMura_02": lin(0xbdb5a6), "RocciaMura_03": lin(0xc4bcae),
         "RocciaMura_04": lin(0xb5ad9f), "RocciaMura_05": lin(0xd3cbbd),
         "Tetto_01": lin(0xdd5a3c), "Tegola_01": lin(0xc64a32), "Tegola_02": lin(0xd25238)}
for m in bpy.data.materials:
    b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not b: continue
    sock = b.inputs["Base Color"]
    for key, col in PLAIN.items():
        if m.name.startswith(key) and not sock.links: sock.default_value = (*col, 1)
    for key, col in TEXTURES.items():
        if m.name.startswith(key) and sock.links:
            im = sock.links[0].from_node.image
            a = np.array(im.pixels[:], dtype=np.float32).reshape(-1, 4)
            mean = a[:, :3].mean(0)
            a[:, :3] = np.clip(np.array(col) + (a[:, :3] - mean) * DETAIL.get(key, 0.9), 0, 1)
            im.pixels[:] = a.ravel().tolist(); im.update(); im.pack()
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format="GLB")
print("OUT", sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == "MESH"))
for im in bpy.data.images: print("IMG", im.name, list(im.size))
