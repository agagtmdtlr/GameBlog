"""CRT monitor (17" class) for the home page desk (resource handheld/crt-monitor, docs/analysis/home/crtMonitor.md).
Build: npm run assets:build -- handheld/crt-monitor
Direct: blender --background --factory-startup --python tools/blender/crtMonitor.py -- --out <path.glb> [--save-blend]
Built procedurally. Units: meters. Blender Z up, front faces -Y.
Exports GLB (glTF: Y up, front +Z). Origin = bottom center of the stand.
Meshes: crt_case (bezel+back+stand+buttons, one material) and crt_screen (curved glass, UV 0..1 over the visible area).
"""
import bpy, bmesh, math, sys, json
from mathutils import Vector

import os
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT_GLB = os.path.abspath(argv[argv.index('--out') + 1] if '--out' in argv else '.assets/build/handheld/crt-monitor.glb')
OUT_BLEND = os.path.splitext(OUT_GLB)[0] + '.blend' if '--save-blend' in argv else None
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---- dimensions ----
SCR_W, SCR_H = 0.325, 0.244          # visible screen (4:3)
SIDE, TOP, BOTTOM = 0.040, 0.034, 0.092
BEZ_W = SCR_W + 2 * SIDE
BEZ_H = SCR_H + TOP + BOTTOM
BEZ_D = 0.065
STAND_H = 0.075                      # base + neck height
BEZ_Z0 = STAND_H                     # bezel bottom
SCR_CZ = BEZ_Z0 + BOTTOM + SCR_H / 2
BEZ_CZ = BEZ_Z0 + BEZ_H / 2
FRONT_Y = -BEZ_D / 2                 # bezel front face (bezel centered at y=0)


def mat(name, color, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    return m

CASE = mat('crt_case', (0.78, 0.76, 0.70), 0.55)
SCREEN = mat('crt_screen', (0.05, 0.06, 0.06), 0.08)


def link(obj):
    scene.collection.objects.link(obj)
    return obj


def box(name, size, loc, bevel=0.0, seg=3):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me))
    o.location = loc
    if bevel > 0:
        md = o.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = seg; md.limit_method = 'ANGLE'
    return o


def frustum(name, front, back, y0, y1, cz0, cz1):
    """Rectangular frustum: front rect (w,h) at y0 centered z=cz0, back rect at y1 centered z=cz1."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    def rect(w, h, y, cz):
        return [bm.verts.new((sx * w / 2, y, cz + sz * h / 2)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    a = rect(*front, y0, cz0); b = rect(*back, y1, cz1)
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    return link(bpy.data.objects.new(name, me))


def apply_all(o):
    bpy.context.view_layer.objects.active = o
    for o2 in bpy.context.selected_objects: o2.select_set(False)
    o.select_set(True)
    for md in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)


# ---- front bezel with a wide sloped screen opening ----
# The front bezel is a separate shell (front face at FRONT_Y); a slightly smaller collar behind it leaves a seam groove.
FRONT_D = 0.05
bezel = box('bezel', (BEZ_W, FRONT_D, BEZ_H), (0, FRONT_Y + FRONT_D / 2, BEZ_CZ))
bv = bezel.modifiers.new('bevel', 'BEVEL'); bv.width = 0.012; bv.segments = 4; bv.limit_method = 'ANGLE'
apply_all(bezel)
LIP = 0.022                                  # wide slope around the glass, like the photo
cutter = frustum('cut', (SCR_W + 2 * LIP, SCR_H + 2 * LIP), (SCR_W + 0.004, SCR_H + 0.004),
                 FRONT_Y - 0.01, FRONT_Y + 0.024, SCR_CZ, SCR_CZ)
# extend cutter straight through the rest of the bezel
cutter2 = box('cut2', (SCR_W + 0.004, BEZ_D, SCR_H + 0.004), (0, FRONT_Y + 0.022 + BEZ_D / 2 - 0.001, SCR_CZ))
for c in (cutter, cutter2):
    md = bezel.modifiers.new('bool', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.object = c; md.solver = 'EXACT'
    apply_all(bezel)
    bpy.data.objects.remove(c)

# ---- seam collar, stepped back housing with vents ----
BEZ_BACK = FRONT_Y + FRONT_D
collar = box('collar', (BEZ_W - 0.01, 0.009, BEZ_H - 0.01), (0, BEZ_BACK + 0.0035, BEZ_CZ), bevel=0.008)
apply_all(collar)
SHOULDER_Y = 0.12
shoulder = frustum('shoulder', (BEZ_W - 0.014, BEZ_H - 0.02), (BEZ_W - 0.05, BEZ_H - 0.06),
                   BEZ_BACK + 0.007, SHOULDER_Y, BEZ_CZ, BEZ_CZ + 0.01)
md = shoulder.modifiers.new('bevel', 'BEVEL'); md.width = 0.016; md.segments = 4; md.limit_method = 'ANGLE'
apply_all(shoulder)
TUBE_FRONT = (0.30, 0.27)
TUBE_BACK = (0.25, 0.22)
TUBE_CZ = (BEZ_CZ + 0.015, BEZ_CZ + 0.03)
back = frustum('back', TUBE_FRONT, TUBE_BACK, SHOULDER_Y - 0.004, 0.40, TUBE_CZ[0], TUBE_CZ[1])
md = back.modifiers.new('bevel', 'BEVEL'); md.width = 0.02; md.segments = 4; md.limit_method = 'ANGLE'
apply_all(back)
# vent slots across the top of the tube
def tube_top(y):
    t = (y - SHOULDER_Y) / (0.40 - SHOULDER_Y)
    h = TUBE_FRONT[1] + (TUBE_BACK[1] - TUBE_FRONT[1]) * t
    cz = TUBE_CZ[0] + (TUBE_CZ[1] - TUBE_CZ[0]) * t
    return cz + h / 2
for i in range(7):
    y = 0.18 + i * 0.022
    slot = box('vent', (0.17, 0.007, 0.012), (0, y, tube_top(y)))
    md = back.modifiers.new('vent', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.object = slot; md.solver = 'EXACT'
    apply_all(back)
    bpy.data.objects.remove(slot)
# inner dark cavity behind the screen so the gap around glass is not see-through
cavity = box('cavity', (SCR_W + 0.006, 0.02, SCR_H + 0.006), (0, FRONT_Y + 0.045, SCR_CZ))

# ---- stand ----
base = bpy.data.objects.new('base', bpy.data.meshes.new('base'))
link(base)
bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=48, radius1=0.5, radius2=0.47, depth=1.0)
bm.to_mesh(base.data); bm.free()
base.scale = (0.30, 0.25, 0.022); base.location = (0, 0.09, 0.011)
bpy.context.view_layer.objects.active = base; base.select_set(True)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
md = base.modifiers.new('bevel', 'BEVEL'); md.width = 0.004; md.segments = 2; md.limit_method = 'ANGLE'
apply_all(base)
neck = box('neck', (0.15, 0.13, STAND_H - 0.02), (0, 0.10, 0.02 + (STAND_H - 0.02) / 2), bevel=0.01)
apply_all(neck)

# ---- control band (lower bezel) ----
parts = []
band_z = BEZ_Z0 + 0.035
for i in range(3):
    parts.append(box(f'btn{i}', (0.018, 0.006, 0.008), (-0.13 + i * 0.026, FRONT_Y - 0.001, band_z), bevel=0.0015, seg=2))
# diamond pad cluster + small buttons + power
pad = box('pad_plate', (0.11, 0.006, 0.026), (0.065, FRONT_Y - 0.001, band_z), bevel=0.004)
parts.append(pad)
for dx, dz in ((0, 0.006), (0, -0.006), (-0.008, 0), (0.008, 0)):
    parts.append(box('pad', (0.007, 0.004, 0.006), (0.065 + dx, FRONT_Y - 0.0045, band_z + dz), bevel=0.0015, seg=2))
for dx in (-0.035, -0.022):
    parts.append(box('pbtn', (0.011, 0.004, 0.007), (0.065 + dx, FRONT_Y - 0.0045, band_z), bevel=0.0015, seg=2))
parts.append(box('power', (0.026, 0.006, 0.022), (0.155, FRONT_Y - 0.001, band_z), bevel=0.003))
for p in parts: apply_all(p)

# ---- join case ----
case_objs = [bezel, collar, shoulder, back, base, neck, cavity] + parts
bpy.ops.object.select_all(action='DESELECT')
for o in case_objs:
    o.data.materials.clear(); o.data.materials.append(CASE); o.select_set(True)
bpy.context.view_layer.objects.active = bezel
bpy.ops.object.join()
case = bezel; case.name = 'crt_case'; case.data.name = 'crt_case'
bpy.ops.object.shade_auto_smooth(angle=math.radians(35))

# ---- curved screen with exact UV ----
NX, NZ = 40, 30
R = 1.3                                   # sphere radius of the face
corner = math.hypot(SCR_W / 2, SCR_H / 2)
EDGE_Y = FRONT_Y + 0.026                  # corners sit inside the lip
def sag(x, z):
    return math.sqrt(R * R - x * x - z * z) - math.sqrt(R * R - corner * corner)
me = bpy.data.meshes.new('crt_screen')
bm = bmesh.new()
uvl = bm.loops.layers.uv.new('UVMap')
grid = []
for j in range(NZ + 1):
    row = []
    for i in range(NX + 1):
        u, v = i / NX, j / NZ
        x, z = (u - 0.5) * SCR_W, (v - 0.5) * SCR_H
        row.append(bm.verts.new((x, EDGE_Y - sag(x, z), SCR_CZ + z)))
    grid.append(row)
for j in range(NZ):
    for i in range(NX):
        f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
        # face winding: front (-Y) facing
        for loop in f.loops:
            co = loop.vert.co
            loop[uvl].uv = ((co.x / SCR_W) + 0.5, ((co.z - SCR_CZ) / SCR_H) + 0.5)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
# make sure normals face -Y
if bm.faces[0].normal.y > 0:
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
screen = link(bpy.data.objects.new('crt_screen', me))
me.materials.append(SCREEN)
for p in me.polygons: p.use_smooth = True

# ---- export ----
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', use_selection=False, export_apply=True,
                          export_yup=True, export_materials='EXPORT')
if OUT_BLEND:
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

info = {
    'screen': {'width': SCR_W, 'height': SCR_H, 'centerZ': SCR_CZ, 'edgeY': EDGE_Y, 'bulge': sag(0, 0)},
    'bezel': {'width': BEZ_W, 'height': BEZ_H, 'depth': BEZ_D, 'bottom': BEZ_Z0},
    'tris': {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects},
}
print('CRT_INFO ' + json.dumps(info))



