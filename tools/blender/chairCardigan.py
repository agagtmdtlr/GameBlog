"""의자 등받이에 걸친 니트 가디건 (리소스 handheld/chair-cardigan, docs/content/home/chair.md "가디건").
만들기: npm run assets:build -- handheld/chair-cardigan
직접:   blender --background --factory-startup --python-exit-code 1 --python tools/blender/chairCardigan.py -- --out <path.glb> [--preview <dir>] [--frames 1,40] [--save-blend]
        (맞춰 볼 때: --edge, --bend, --length, --quality, --debug)

옷본(앞판 둘·뒤판·소매)을 솔기에서 점을 함께 쓰는 한 장의 메시로 짓고, 의자 윗부분에 입혀 Blender 천 시뮬레이션으로 떨어뜨린 뒤
다 처진 모양을 굳혀 GLB로 낸다. 페이지는 굳은 모양만 읽는다 (실행 중 시뮬레이션 없음).

단위: 미터. Blender z 위. 원점과 축은 의자의 돌아가는 윗부분(`DeskChair.swivel`)과 같다: 기둥 축이 z, 앉은 사람이 보는 쪽이 +y.
의자 치수는 src/content/home/handheld/graphics/deskChair.ts의 `CHAIR`와 같아야 한다 (tools/blender/chairCardigan.test.mjs가 본다).
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def option(name, fallback=None):
    return argv[argv.index(name) + 1] if name in argv else fallback


OUT = os.path.abspath(option("--out", ".assets/build/handheld/chair-cardigan.glb"))
PREVIEW = option("--preview")
os.makedirs(os.path.dirname(OUT), exist_ok=True)

# ---- 의자 치수 (deskChair.ts의 CHAIR, 월드 1 = 9cm) ----
UNIT = 0.09
SEAT = {"top": 5.25, "width": 4.7, "depth": 4.5, "forward": 0.2}
BACK = {"bottom": 6.0, "height": 3.4, "width": 4.3, "offset": 2.55, "lean": 0.12}

# ---- 옷본 (미터, 옆목점이 z 0, 오른쪽 반. 왼쪽은 거울) ----
EDGE = float(option("--edge", "0.013"))    # 메시 한 변. 더 촘촘하면 천끼리 미는 거리(`self_distance_min`)와 비슷해져 떨린다
NECK = Vector((0.085, 0.0))        # 옆목점
SHOULDER = Vector((0.235, -0.032))
ARMPIT = Vector((0.235, -0.235))
HEM = Vector((0.235, -0.56))
SLEEVE = 0.46                      # 어깨점에서 소맷부리까지
CUFF = 0.098                       # 소맷부리 납작 너비
SLEEVE_ANGLE = math.radians(54)    # 옷본에서 소매가 수평 아래로 처진 각
BACK_NECK = -0.016                 # 뒤 목둘레 가운데 깊이
V_DEPTH = -0.22                    # 앞섶이 만나는 높이 (V 목)
OPENING = 0.008                    # 앞섶 사이 반 틈
BAND = {"hem": 0.05, "cuff": 0.05, "front": 0.028}   # 고무단 너비
PINCH = {"hem": 0.9, "cuff": 0.86}                    # 고무단이 조이는 몫 (쉬는 길이)
TILE = 0.144                       # 골 무늬 그림 한 장의 길이 (deskChair.ts의 `garment.tile`)

ALONG = Vector((math.cos(SLEEVE_ANGLE), -math.sin(SLEEVE_ANGLE)))
ACROSS = Vector((-math.sin(SLEEVE_ANGLE), -math.cos(SLEEVE_ANGLE)))
CUFF_TOP = SHOULDER + ALONG * SLEEVE
CUFF_LOW = CUFF_TOP + ACROSS * CUFF

# ---- 걸치기 ----
FRAMES = int(option("--length", "240"))
SEAT_RISE = (12, 60)               # 좌판이 아래에서 올라와 앞자락을 받치는 프레임
SEAT_DROP = 0.24
FIT = (2, 30)                      # 부풀린 옷이 제 크기로 줄어드는 프레임
TILT = math.radians(1.8)           # 조금 삐뚤게
SHIFT = 0.010
CLEARANCE = 0.022                  # 어깨선이 등받이 윗면에서 뜬 처음 높이
LANDED = 0.009                     # 다 내려앉은 어깨선의 높이 (부딪힘 두께만큼)
HOLD = (0.08, 0.175)               # 등받이 윗면에 얹혀 붙들리는 어깨선의 x 범위 (앞자락을 좌판이 받치면 뒤 무게에 끌려 미끄러진다)
THICK = 0.0032                     # 천 두께 (가장자리 단면)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, FRAMES
scene.render.fps = 25


# ---------------------------------------------------------------- 의자 (부딪히는 것)
def box(name, x, y, z, bevel, matrix=Matrix()):
    """deskChair.ts의 `Parts.box`와 같은 범위(월드 단위)의 모 깎은 상자"""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    size = [(b - a) * UNIT for a, b in (x, y, z)]
    middle = Vector([(a + b) / 2 * UNIT for a, b in (x, y, z)])
    for v in bm.verts:
        v.co = Vector([v.co[i] * size[i] for i in range(3)]) + middle
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel * UNIT, segments=4, profile=0.5, affect="EDGES")
    bm.transform(matrix)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.modifiers.new("collision", "COLLISION")
    c = obj.collision
    c.thickness_outer = 0.004
    c.thickness_inner = 0.03
    c.cloth_friction = 18
    c.damping = 0.6
    c.use_culling = False
    return obj


rest_matrix = Matrix.Translation((0, -BACK["offset"] * UNIT, BACK["bottom"] * UNIT)) @ Matrix.Rotation(BACK["lean"], 4, "X")
half = BACK["width"] / 2
mechanism = SEAT["top"] - 1.1
bar_y = -BACK["offset"] - 0.42
seat_x = (-SEAT["width"] / 2, SEAT["width"] / 2)
seat_y = (SEAT["forward"] - SEAT["depth"] / 2, SEAT["forward"] + SEAT["depth"] / 2)
chair = [
    # 등판과 쿠션은 겹쳐 있어 한 덩어리로 부딪힌다 (겹친 면 사이에 천이 끼지 않게)
    box("back", (-half, half), (-0.35, 0.5), (0, BACK["height"]), 0.22, rest_matrix),
    box("bar", (-0.45, 0.45), (bar_y, bar_y + 0.26), (mechanism - 0.05, BACK["bottom"] + 0.9), 0.06),
]
seat = box("seat", (seat_x[0] - 0.05, seat_x[1] + 0.05), (seat_y[0] - 0.05, seat_y[1] + 0.05), (SEAT["top"] - 0.8, SEAT["top"]), 0.25)
chair.append(seat)
for frame, drop in ((1, SEAT_DROP), (SEAT_RISE[0], SEAT_DROP), (SEAT_RISE[1], 0.0)):
    seat.location.z = -drop
    seat.keyframe_insert("location", frame=frame)


# ---------------------------------------------------------------- 옷본 → 한 장의 메시
def line(a, b):
    count = max(1, round((b - a).length / EDGE))
    return [a.lerp(b, i / count) for i in range(count + 1)]


def path(*points):
    out = [points[0]]
    for a, b in zip(points, points[1:]):
        out += line(a, b)[1:]
    return out


def mirror(points):
    return [Vector((-p.x, p.y)) for p in points]


top_seam = path(NECK, SHOULDER, CUFF_TOP)
under_seam = path(CUFF_LOW, ARMPIT, HEM)
cuff = line(CUFF_TOP, CUFF_LOW)
# 뒤 목둘레: 얕은 호
neck_count = round(2 * NECK.x / EDGE)
back_neck = [Vector((x, BACK_NECK * (1 - (x / NECK.x) ** 2))) for x in (NECK.x * (2 * i / neck_count - 1) for i in range(neck_count + 1))]
# 앞 목둘레: 앞섶 가운데에서 옆목점으로 휘며 오르는 V
v_points = []
for i in range(41):
    t = i / 40
    v_points.append(Vector((OPENING + (NECK.x - OPENING) * t ** 1.35, V_DEPTH * (1 - t))))
front_neck = [v_points[0]]
for p in v_points[1:-1]:
    if (p - front_neck[-1]).length >= EDGE and (p - v_points[-1]).length > EDGE * 0.6:
        front_neck.append(p)
front_neck.append(v_points[-1])


def loop(*parts):
    """이어진 선들을 닫힌 외곽선으로 (겹친 끝점은 하나로)"""
    out = []
    for part in parts:
        for p in part:
            if not out or (p - out[-1]).length > 1e-6:
                out.append(p)
    if (out[0] - out[-1]).length < 1e-6:
        out.pop()
    return out


front_hem = line(HEM, Vector((OPENING, HEM.y)))
front_edge = line(Vector((OPENING, HEM.y)), Vector((OPENING, V_DEPTH)))
half_front = loop(top_seam, cuff, under_seam, front_hem, front_edge, front_neck)
back_outline = loop(
    back_neck, top_seam, cuff, under_seam, line(HEM, Vector((-HEM.x, HEM.y))),
    mirror(under_seam)[::-1], mirror(cuff)[::-1], mirror(top_seam)[::-1],
)
PANELS = [("back", back_outline), ("front", half_front), ("front", mirror(half_front))]


def inside(p, poly):
    hit = False
    for a, b in zip(poly, poly[1:] + poly[:1]):
        if (a.y > p.y) != (b.y > p.y) and p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x:
            hit = not hit
    return hit


def segment_distance(p, a, b):
    d = b - a
    t = max(0.0, min(1.0, (p - a).dot(d) / d.length_squared))
    return (p - a - d * t).length


def distance(p, points, closed=False):
    pairs = list(zip(points, points[1:] + points[:1])) if closed else list(zip(points, points[1:]))
    return min(segment_distance(p, a, b) for a, b in pairs)


def seam_key(p):
    return (round(p.x, 5), round(p.y, 5))


seam_points = {seam_key(p) for part in (top_seam, under_seam) for side in (part, mirror(part)) for p in side}
seam_lines = [top_seam, under_seam, mirror(top_seam), mirror(under_seam)]

flat = []          # 점마다 옷본 자리
side_of = []       # 점마다 앞(+1)·뒤(-1)·솔기(0)
faces = []         # (a, b, c, 판)
shared = {}
for panel, outline in PANELS:
    points = list(outline)
    xs = [p.x for p in outline]
    ys = [p.y for p in outline]
    row = 0
    y = min(ys)
    while y < max(ys):
        x = min(xs) + (EDGE / 2 if row % 2 else 0)
        while x < max(xs):
            p = Vector((x, y))
            if inside(p, outline) and distance(p, outline, True) > EDGE * 0.62:
                points.append(p)
            x += EDGE
        y += EDGE * math.sqrt(3) / 2
        row += 1
    count = len(outline)
    ring = [(i, (i + 1) % count) for i in range(count)]
    coords, _, tris, *_ = delaunay_2d_cdt(points, ring, [], 1, 1e-7)
    index = []
    for p in coords:
        key = seam_key(p)
        on_seam = key in seam_points
        if on_seam and key in shared:
            index.append(shared[key])
            continue
        if on_seam:
            shared[key] = len(flat)
        index.append(len(flat))
        flat.append(Vector(p))
        side_of.append(0 if on_seam else (1 if panel == "front" else -1))
    for tri in tris:
        # 바깥이 법선 쪽: 뒤판은 -y, 앞판은 +y를 본다 (x, z 평면)
        order = tri if panel == "back" else tri[::-1]
        faces.append((*[index[i] for i in order], panel))


# ---- 입힌 처음 모양과 쉬는 모양 ----
def sleeve_amount(p):
    """몸판 밖(소매)으로 나간 거리. 몸판이면 0"""
    return max(0.0, abs(p.x) - SHOULDER.x)


seam_gap = [distance(p, seam_lines[0]) for p in flat]
for k, p in enumerate(flat):
    for other in seam_lines[1:]:
        seam_gap[k] = min(seam_gap[k], distance(p, other))


def puff(k, full, reach):
    """솔기에서 멀어질수록 앞뒤로 부푸는 거리 (단면이 둥글다)"""
    t = min(1.0, seam_gap[k] / reach)
    return side_of[k] * full * math.sqrt(max(0.0, 1 - (1 - t) ** 2))


def pinched(p):
    """고무단이 조인 옷본 자리"""
    q = p.copy()
    if abs(p.x) <= SHOULDER.x + 1e-6:
        t = max(0.0, min(1.0, (HEM.y + BAND["hem"] * 1.3 - p.y) / (BAND["hem"] * 0.3)))
        q.x *= 1 - (1 - PINCH["hem"]) * t
        return q
    mirror_x = 1 if p.x > 0 else -1
    local = Vector((abs(p.x), p.y)) - SHOULDER
    s, w = local.dot(ALONG), local.dot(ACROSS)
    t = max(0.0, min(1.0, (s - (SLEEVE - BAND["cuff"] * 1.3)) / (BAND["cuff"] * 0.3)))
    w = CUFF / 2 + (w - CUFF / 2) * (1 - (1 - PINCH["cuff"]) * t)
    moved = SHOULDER + ALONG * s + ACROSS * w
    return Vector((moved.x * mirror_x, moved.y))


top = BACK["height"] * UNIT
middle_y = 0.075 * UNIT
start, resting = [], []
for k, p in enumerate(flat):
    q = pinched(p)
    y = puff(k, 0.062, 0.035)
    if side_of[k] >= 0:
        # 앞자락은 아래로 갈수록 앞으로 벌려 올라오는 좌판 위에 얹히게 한다
        y += 0.20 * max(0.0, -p.y - 0.18) * (1 if side_of[k] > 0 else 0) * min(1.0, seam_gap[k] / 0.12)
    if side_of[k] < 0:
        # 뒤판은 등받이 대(위로 꺾인 띠) 밖에서 시작한다
        y -= 0.16 * max(0.0, -p.y - 0.15) * min(1.0, seam_gap[k] / 0.12)
    # 어깨선의 기울기를 펴 등받이 윗면에 닿게 한다. 소매까지 이어서 올리고 겨드랑이 높이에서 0이 된다
    slope = -SHOULDER.y * max(0.0, min(1.0, (abs(p.x) - NECK.x) / (SHOULDER.x - NECK.x)))
    lift = slope * max(0.0, min(1.0, (p.y - ARMPIT.y) / (SHOULDER.y - ARMPIT.y)))
    tilt = Matrix.Rotation(TILT, 3, "Y")

    def placed(flat_x, flat_z, depth, gap):
        local = tilt @ Vector((flat_x, 0, flat_z + lift))
        return rest_matrix @ Vector((local.x + SHIFT, middle_y + depth, top + gap + local.z))

    start.append(placed(p.x, p.y, y, CLEARANCE))
    # 붙들린 어깨선은 이 자리로 내려앉는다
    resting.append(placed(q.x, q.y, puff(k, 0.010, 0.03), LANDED))

mesh = bpy.data.meshes.new("cardigan")
mesh.from_pydata([tuple(p) for p in start], [], [f[:3] for f in faces])
mesh.validate()
assert len(mesh.polygons) == len(faces), "옷본 삼각형이 망가졌다"
cloth_object = bpy.data.objects.new("cardigan", mesh)
scene.collection.objects.link(cloth_object)
cloth_object.shape_key_add(name="start")
rest_key = cloth_object.shape_key_add(name="rest")
# 쉬는 길이: 부풀려 입힌 처음 모양에서 옷본 크기로 바탕 메시를 바꿔 간다 (`use_dynamic_mesh`가 프레임마다 바탕 메시에서 길이를 잰다).
# 천 설정의 `rest_shape_key`는 Blender 5.2에서 먹지 않는다. 새 키는 켜진 채 생기므로 0부터 적는다
for frame, value in ((1, 0.0), (FIT[0], 0.0), (FIT[1], 1.0)):
    rest_key.value = value
    rest_key.keyframe_insert("value", frame=frame)
for k, p in enumerate(resting):
    rest_key.data[k].co = p

cloth = cloth_object.modifiers.new("cloth", "CLOTH")
s = cloth.settings
s.quality = int(option("--quality", "14"))
s.mass = 0.18
s.air_damping = 1.2
s.tension_stiffness = 22
s.compression_stiffness = 14
s.shear_stiffness = 6
s.bending_stiffness = float(option("--bend", "0.12"))
s.tension_damping = 8
s.compression_damping = 8
s.shear_damping = 6
s.bending_damping = 0.6
s.use_dynamic_mesh = True
hold = cloth_object.vertex_groups.new(name="hold")
hold.add([k for k, p in enumerate(flat) if side_of[k] == 0 and HOLD[0] < abs(p.x) < HOLD[1] and p.y > SHOULDER.y], 1.0, "REPLACE")
s.vertex_group_mass = "hold"
s.pin_stiffness = 2
c = cloth.collision_settings
c.collision_quality = 5
c.distance_min = 0.004
c.use_self_collision = True
c.self_distance_min = 0.0045
c.self_friction = 8
cloth.point_cache.frame_start, cloth.point_cache.frame_end = 1, FRAMES

# ---- 풀기 ----
def render_views(name, views=("main", "front", "side")):
    """눈으로 보기 (개발용, --preview): 의자와 옷을 몇 방향에서 찍는다"""
    colors = {"cardigan": (0.72, 0.5, 0.18, 1), "cardigan_buttons": (0.3, 0.16, 0.08, 1), "back": (0.85, 0.82, 0.72, 1), "seat": (0.25, 0.36, 0.42, 1), "bar": (0.35, 0.2, 0.12, 1)}
    for obj in scene.objects:
        obj.color = colors.get(obj.name, (0.5, 0.5, 0.5, 1))
    scene.render.engine = "BLENDER_WORKBENCH"
    shading = scene.display.shading
    shading.light, shading.color_type, shading.cavity_type = "STUDIO", "OBJECT", "BOTH"
    shading.show_cavity = shading.show_shadows = True
    scene.render.resolution_x = scene.render.resolution_y = 700
    if not scene.camera:
        scene.camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
        scene.camera.data.lens = 55
        scene.collection.objects.link(scene.camera)
    eyes = {"main": (0.5, -1.25, 1.25), "rear": (0, -1.6, 0.7), "front": (0.5, 1.2, 1.15), "side": (1.5, -0.3, 0.75)}
    target = Vector((0, -0.18, 0.62))
    for view in views:
        scene.camera.location = Vector(eyes[view])
        scene.camera.rotation_euler = (target - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(os.path.abspath(PREVIEW), f"{name}_{view}.png")
        bpy.ops.render.render(write_still=True)


last = None
speed = 0.0
for frame in range(1, FRAMES + 1):
    scene.frame_set(frame)
    if frame == 150:
        s.air_damping = 4      # 다 처진 뒤 남은 흔들림을 가라앉힌다
    if PREVIEW and str(frame) in option("--frames", "").split(","):
        render_views(f"f{frame:03d}")
    if frame >= FRAMES - 1 or frame % 40 == 0:
        evaluated = cloth_object.evaluated_get(bpy.context.evaluated_depsgraph_get())
        now = [v.co.copy() for v in evaluated.data.vertices]
        if last and frame == FRAMES:
            speed = max((a - b).length for a, b in zip(now, last))
        last = now
        print(f"FRAME {frame} z {min(p.z for p in now):.3f}..{max(p.z for p in now):.3f}", flush=True)
settled = last

# ---------------------------------------------------------------- 굳히기
bm = bmesh.new()
verts = [bm.verts.new(p) for p in settled]
uv_layer = bm.loops.layers.uv.new("UVMap")


def band_of(p, side):
    """고무단 종류: hem·cuff·front(앞섶과 목둘레)"""
    if abs(p.x) > SHOULDER.x:
        return "cuff" if (Vector((abs(p.x), p.y)) - SHOULDER).dot(ALONG) > SLEEVE - BAND["cuff"] else None
    if p.y < HEM.y + BAND["hem"]:
        return "hem"
    if side > 0 and min(distance(Vector((abs(p.x), p.y)), front_edge), distance(Vector((abs(p.x), p.y)), front_neck)) < BAND["front"]:
        return "front"
    if side <= 0 and distance(p, back_neck) < BAND["front"]:
        return "front"
    return None


def uv_of(p, sleeve):
    """골이 몸판에서는 세로로, 소매에서는 소매 길이로 흐른다 (그림의 줄은 v 방향)"""
    if sleeve:
        local = Vector((abs(p.x), p.y)) - SHOULDER
        return (local.dot(ACROSS) / TILE, local.dot(ALONG) / TILE)
    return (p.x / TILE, p.y / TILE)


for a, b, d, panel in faces:
    face = bm.faces.new((verts[a], verts[b], verts[d]))
    face.smooth = True
    sleeve = abs((flat[a].x + flat[b].x + flat[d].x) / 3) > SHOULDER.x
    for corner, k in zip(face.loops, (a, b, d)):
        corner[uv_layer].uv = uv_of(flat[k], sleeve)
bm.verts.ensure_lookup_table()
bm.normal_update()

# 시뮬레이션의 잔 떨림만 한 번 고른다
bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.25, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bm.normal_update()

# 연결: 팔·몸통이 한 덩어리인지, 끊긴 변이 트인 곳(목둘레+앞섶+밑단, 소맷부리 둘)뿐인지
seen, stack = {0}, [bm.verts[0]]
while stack:
    for edge in stack.pop().link_edges:
        for v in edge.verts:
            if v.index not in seen:
                seen.add(v.index)
                stack.append(v)
assert len(seen) == len(bm.verts), f"메시가 끊겼다: {len(seen)}/{len(bm.verts)}"
open_next = {}
for edge in bm.edges:
    if edge.is_boundary:
        for a, b in (edge.verts, reversed(edge.verts)):
            open_next.setdefault(a.index, []).append(b.index)
assert all(len(n) == 2 for n in open_next.values()), "가장자리가 갈라졌다"
openings, left = 0, set(open_next)
while left:
    openings += 1
    stack = [left.pop()]
    while stack:
        for n in open_next[stack.pop()]:
            if n in left:
                left.remove(n)
                stack.append(n)
assert openings == 3, f"트인 곳이 {openings}곳 (앞섶·밑단 둘레 1, 소맷부리 2이어야 한다)"

# 고무단은 도톰하게 (경계에서 부드럽게 오른다)
normals = [v.normal.copy() for v in bm.verts]
for k, v in enumerate(bm.verts):
    if band_of(flat[k], side_of[k]):
        v.co += normals[k] * 0.0022
bm.normal_update()
smooth_normals = [v.normal.copy() for v in bm.verts]

# 가장자리 단면: 트인 변에서 안쪽으로 두께만큼 접어 넣는다 (종이처럼 얇아 보이지 않게)
boundary = [e for e in bm.edges if e.is_boundary]
inner = {}
for edge in boundary:
    for v in edge.verts:
        if v not in inner:
            inner[v] = bm.verts.new(v.co - v.normal * THICK)
for edge in boundary:
    existing = edge.link_loops[0]
    a, b = existing.vert, existing.link_loop_next.vert
    uvs = {a: existing[uv_layer].uv.copy(), b: existing.link_loop_next[uv_layer].uv.copy()}
    face = bm.faces.new((b, a, inner[a], inner[b]))
    face.smooth = True
    for corner, source in zip(face.loops, (b, a, a, b)):
        corner[uv_layer].uv = uvs[source] + Vector((0.02, 0.02)) * (corner.vert in inner.values())
bm.normal_update()

baked = bpy.data.meshes.new("cardigan_baked")
bm.to_mesh(baked)
bm.free()
result = bpy.data.objects.new("cardigan", baked)
cloth_object.name = "cardigan_sim"
result.name = "cardigan"

# ---- 단추: 오른쪽 앞섶을 따라 다섯, 굳은 천의 자리와 방향으로 ----
button_bm = bmesh.new()
for i in range(5):
    spot = Vector((OPENING + BAND["front"] / 2, HEM.y + 0.03 + i * (V_DEPTH - HEM.y - 0.04) / 4))
    k = min((k for k in range(len(flat)) if side_of[k] > 0), key=lambda k: (flat[k] - spot).length)
    n = smooth_normals[k]
    turn = n.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.create_cone(button_bm, cap_ends=True, segments=14, radius1=0.0085, radius2=0.0075, depth=0.0035,
                          matrix=Matrix.Translation(baked.vertices[k].co + n * 0.002) @ turn)
button_mesh = bpy.data.meshes.new("cardigan_buttons")
button_bm.to_mesh(button_mesh)
button_bm.free()
buttons = bpy.data.objects.new("cardigan_buttons", button_mesh)

# ---- 검사 ----
stretch = []
for edge in mesh.edges:
    a, b = edge.vertices
    stretch.append((settled[a] - settled[b]).length / max(1e-6, (resting[a] - resting[b]).length))
if "--debug" in argv:
    for value, edge in sorted(zip(stretch, mesh.edges), key=lambda e: -e[0])[:400:16]:
        a, b = edge.vertices
        print("INFO {stretch", round(value, 2), [round(x, 3) for x in (*flat[a], *flat[b])], side_of[a], side_of[b], "rest", round((resting[a] - resting[b]).length * 1000, 2), "start", round((start[a] - start[b]).length * 1000, 2))
stretch.sort()
deepest = 0.0
for obj in chair:
    inverse = obj.matrix_world.inverted()
    for p in settled:
        hit, where, normal, _ = obj.closest_point_on_mesh(inverse @ p)
        if hit:
            deepest = max(deepest, -(inverse @ p - where).dot(normal))
info = {
    "verts": len(baked.vertices),
    "tris": sum(len(p.vertices) - 2 for p in baked.polygons),
    "openings": openings,
    "stretch": {"p1": round(stretch[len(stretch) // 100], 3), "p50": round(stretch[len(stretch) // 2], 3), "p99": round(stretch[-len(stretch) // 100], 3)},
    "lastMoveMm": round(speed * 1000, 2),
    "insideChairMm": round(deepest * 1000, 2),
    "bounds": [[round(f(p[i] for p in settled) / UNIT, 2) for i in range(3)] for f in (min, max)],
}
print("CARDIGAN_INFO " + json.dumps(info), flush=True)

# ---- 내보내기 ----
scene.collection.objects.link(result)
scene.collection.objects.link(buttons)
for obj in scene.objects:
    obj.select_set(obj in (result, buttons))
bpy.context.view_layer.objects.active = result
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
                          export_animations=False, export_materials="NONE", export_morph=False)

# ---- 눈으로 보기 (개발용) ----
if PREVIEW:
    cloth_object.hide_render = True
    render_views("baked", ("main", "rear", "front", "side"))
if "--save-blend" in argv:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(OUT)[0] + ".blend")
