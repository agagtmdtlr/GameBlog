"""소시지 캐릭터가 앉을 게이밍 의자를 사용자의 모델 시트 픽셀 치수로 만든다.

실행: blender --background --factory-startup --python tools/blender/gamingChair.py -- --out <경로.glb> [--blend <경로.blend>] [--ref <시트 그림>]
--blend는 외곽선·카메라·빛까지 갖춘 Blender 파일, --ref는 그 안에 겹쳐 볼 시트 그림이다 (숨겨 둔 Reference 모음).
좌표: x는 앞모습 가운데(192)에서, f는 옆모습 시트의 가로 픽셀(기둥 479), y는 시트의 세로 픽셀(땅 684). 앞은 -Y.
크기는 S 하나로 바꾼다.
"""
import bisect
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def option(name):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else None


S = 0.0036  # 1픽셀 = 3.6mm, 의자 키 약 1.86m. 소시지 몸통(너비 0.56m)이 팔걸이 사이에 들어간다
GROUND, COLUMN = 684, 479


def P(x, f, y):
    return Vector((x * S, -(f - COLUMN) * S, (GROUND - y) * S))


def curve(points):
    """점을 지나는 단조 3차 곡선 (넘치지 않는다)"""
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    n = len(xs)
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1]]

    def at(v):
        if v <= xs[0]:
            return ys[0]
        if v >= xs[-1]:
            return ys[-1]
        i = bisect.bisect_right(xs, v) - 1
        h = xs[i + 1] - xs[i]
        t = (v - xs[i]) / h
        return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h * m[i]
                + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h * m[i + 1])
    return at


def smooth(a, b, v):
    t = min(1, max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def mixv(a, b, t):
    return a + (b - a) * t


def power(c, e):
    return math.copysign(abs(c) ** e, c)


# ---------------------------------------------------------------- 비우기
bpy.ops.wm.read_factory_settings(use_empty=False)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
scene = bpy.context.scene


def collection(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or scene.collection).children.link(c)
    return c


C_CHAIR = collection("Chair")
C_PARTS = collection("Chair_Parts", C_CHAIR)  # 외곽선이 붙는 부위
C_TRIM = collection("Chair_Trim", C_CHAIR)    # 천 위에 붙는 얇은 부품. 외곽선을 씌우면 이중선이 생겨 뺀다
C_LINES = collection("Chair_Lines", C_CHAIR)  # 박음질 선
C_STAGE = collection("Camera_Light")


# ---------------------------------------------------------------- 재질 (소시지 모델과 같은 두 단 툰)
def lin(h):
    v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v] + [1]


def material(name, base, shade=None, light=None, cull=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    m.diffuse_color = lin(base)
    out, e = t.nodes.new("ShaderNodeOutputMaterial"), t.nodes.new("ShaderNodeEmission")
    e.inputs[0].default_value = lin(base)
    t.links.new(e.outputs[0], out.inputs[0])
    m.use_backface_culling = cull
    if shade:
        d, s, r = (t.nodes.new(n) for n in ("ShaderNodeBsdfDiffuse", "ShaderNodeShaderToRGB", "ShaderNodeValToRGB"))
        d.inputs[0].default_value = (1, 1, 1, 1)
        r.color_ramp.interpolation = "CONSTANT"
        r.color_ramp.elements[0].color = lin(shade)
        r.color_ramp.elements[1].color = lin(base)
        r.color_ramp.elements[1].position = 0.28 if light else 0.13
        if light:  # 빛을 바로 받는 모서리
            r.color_ramp.elements.new(0.9).color = lin(light)
        t.links.new(d.outputs[0], s.inputs[0])
        t.links.new(s.outputs[0], r.inputs[0])
        t.links.new(r.outputs[0], e.inputs[0])
        for i, n in enumerate((d, s, r, e, out)):
            n.location = (i * 260 - 600, 0)
    return m


WHITE = material("Chair_White", "f0f0f0", "cfd0d8")
BLACK = material("Chair_Black", "3e3e40", "29292b", "505053")      # 인조 가죽
PLASTIC = material("Chair_Plastic", "48484b", "303032", "68686c")  # 받침, 팔걸이
STEEL = material("Chair_Steel", "c4c4c6", "a0a0a0")
LINE = material("Chair_Line", "77777c")
OUTLINE = material("Chair_Outline", "131314", cull=True)

root = bpy.data.objects.new("Chair_Root", None)      # 의자 전체를 옮긴다
swivel = bpy.data.objects.new("Chair_Swivel", None)  # Z로 돌리면 받침 위가 돈다
anchor = bpy.data.objects.new("Seat_Anchor", None)   # 캐릭터 몸통 바닥이 닿는 자리
for o, size in ((root, 0.3), (swivel, 0.2), (anchor, 0.1)):
    o.empty_display_size = size
    C_CHAIR.objects.link(o)
swivel.parent, anchor.parent = root, swivel


# ---------------------------------------------------------------- 만드는 도구
def finish(name, bm, mats, parent=swivel, coll=C_PARTS, bevel=0, mirror=False, sharp=None):
    if mirror:  # 오른쪽 반을 왼쪽으로 복사한다
        geo = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])["geom"]
        for v in geo:
            if isinstance(v, bmesh.types.BMVert):
                v.co.x = -v.co.x
        bmesh.ops.reverse_faces(bm, faces=[g for g in geo if isinstance(g, bmesh.types.BMFace)])
    if coll is not C_LINES:
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.05 * S)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.02 * S)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bad = sum(not e.is_manifold for e in bm.edges)
        if bad:
            print("NONMANIFOLD", name, bad)
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    if sharp:
        me.set_sharp_from_angle(angle=math.radians(sharp))
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    o.parent = parent
    if bevel:
        b = o.modifiers.new("Bevel", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = bevel * S, 2, "ANGLE", math.radians(35)
        o.modifiers.new("Weighted_Normal", "WEIGHTED_NORMAL")
    return o


def face(bm, vs, mat=0):
    vs = [v for i, v in enumerate(vs) if v is not vs[i - 1]]
    if len(vs) > 2:
        bm.faces.new(vs).material_index = mat


def loft(bm, rings, mat=0, closed=False):
    """같은 수의 점을 가진 고리들을 잇는다"""
    n = len(rings[0])
    for a, b in zip(rings, rings[1:] + (rings[:1] if closed else [])):
        for k in range(n):
            face(bm, [a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]], mat)
    if not closed:
        face(bm, rings[0][::-1], mat)
        face(bm, rings[-1], mat)


def add_prism(bm, poly, to_point, a, b, mat=0):
    """다각형을 a에서 b까지 밀어낸다"""
    loft(bm, [[bm.verts.new(to_point(p, t)) for p in poly] for t in (a, b)], mat)


def add_lathe(bm, profile, matrix, n=20, mat=0):
    """(반지름, 높이) 옆선을 축 둘레로 돌린다. 픽셀 단위"""
    loft(bm, [[bm.verts.new(matrix @ (Vector((r * math.cos(k * math.tau / n), r * math.sin(k * math.tau / n), h)) * S))
               for k in range(n)] for r, h in profile], mat)


def add_tube(bm, pts, sizes, normals=None, closed=False, mat=0, n=8):
    """점을 따라가는 관. sizes: (너비의 반, 두께의 반) 하나 또는 점마다 (픽셀)"""
    if isinstance(sizes, tuple):
        sizes = [sizes] * len(pts)
    rings = []
    for i, p in enumerate(pts):
        a = pts[i - 1] if i or closed else p
        b = pts[(i + 1) % len(pts)] if closed or i + 1 < len(pts) else p
        t = (b - a).normalized()
        up = normals[i] if normals else (Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((0, 1, 0)))
        side = t.cross(up).normalized()
        up = side.cross(t)
        w, h = sizes[i]
        rings.append([bm.verts.new(p + (side * math.cos(k * math.tau / n) * w + up * math.sin(k * math.tau / n) * h) * S)
                      for k in range(n)])
    loft(bm, rings, mat, closed)


def add_band(bm, pts, side, normals, w, t):
    """곡면에 붙는 납작한 띠 (끈). w: 너비의 반, t: 두께"""
    section = ((-1, -1), (1, -1), (1, t * .6), (.75, t), (-.75, t), (-1, t * .6))
    loft(bm, [[bm.verts.new(p + (side * a * w + nrm * b) * S) for a, b in section] for p, nrm in zip(pts, normals)])


def axis(origin, direction):
    """Z축이 direction을 보는 행렬"""
    return Matrix.Translation(origin) @ direction.to_track_quat("Z", "Y").to_matrix().to_4x4()


def chaikin(poly, times=2):
    """닫힌 다각형의 모서리를 깎아 둥글린다"""
    for _ in range(times):
        poly = [tuple(mixv(a, b, t) for a, b in zip(poly[i], poly[(i + 1) % len(poly)])) for i in range(len(poly)) for t in (.25, .75)]
    return poly


UP, RIGHT, REARWARD = Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0))

# ---------------------------------------------------------------- 등받이: y마다 앞면·옆면·뒷면의 단면을 잇는다
# 반 너비 (앞 테두리, 뒤 흰 판)
W = curve([(168, 14), (168.8, 22), (170.5, 30), (174, 36), (180, 41), (190, 46), (200, 49), (220, 55.5), (230, 59.5),
           (240, 65.5), (248, 74), (255, 83), (262, 91), (270, 97.5), (280, 101), (288, 101.7), (300, 99), (320, 91),
           (340, 84), (360, 80), (380, 81.5), (400, 86), (420, 88.5), (440, 86), (455, 78), (465, 69), (490, 60)])
BACK_W = curve([(168, 13.4), (168.8, 21.2), (170.5, 29.2), (174, 35), (180, 40), (190, 45), (200, 48), (220, 54.5), (235, 61), (247, 70), (262, 69.5),
                (300, 71), (340, 74), (400, 76), (440, 79), (478, 78), (486, 74), (490, 66)])
# 앞뒤 자리 (뒷면, 테두리, 날개의 가장 앞, 가운데 판)
REAR = curve([(168, 384), (170, 379), (174, 375), (180, 372.5), (200, 370), (240, 367), (290, 365), (300, 366), (340, 372), (380, 379),
              (420, 384.5), (450, 390), (470, 395), (490, 399)])
RIM = curve([(168, 386), (170, 383), (180, 380.5), (200, 380.5), (240, 385), (255, 398), (270, 409), (290, 413), (320, 411), (340, 411.5),
             (360, 418), (380, 429), (400, 441), (420, 449), (440, 449), (460, 439), (472, 430), (490, 418)])
CREST = curve([(168, 388), (170, 393), (174, 397), (180, 400), (200, 402.5), (235, 404), (250, 407), (270, 418), (300, 429), (320, 426),
               (340, 423.5), (360, 430), (380, 440), (400, 452), (420, 459.5), (440, 457), (455, 448), (470, 434), (490, 420)])
PANEL = curve([(168, 388), (170, 393), (174, 397), (180, 400), (200, 402.5), (235, 403.5), (280, 403), (340, 405), (400, 412), (460, 421),
               (490, 415)])
# 흑백이 갈리는 선
PANEL_SEAM = curve([(243, W(243) - 3.5), (256, 58.5), (270, 56), (440, 56), (465, 50), (490, 44)])
UPPER_OUT = curve([(265, 87), (269, 82), (276, 80), (290, 81), (308, 76), (322, 66), (333, 56)])
LOWER_OUT = curve([(350, 56), (355, 61), (365, 63), (380, 65), (400, 70), (420, 71), (445, 66), (460, 56), (490, 50)])
LOWER_IN = curve([(338, 56), (350, 51), (365, 46), (395, 42), (490, 42)])


def piping(y):
    w = W(y)
    return w - min(3.5, w * .12)


def seams(y):
    """가운데에서 바깥으로: 아래 검정의 안쪽, 판의 솔기, 검정의 바깥쪽, 테두리 안쪽, 테두리"""
    pipe = piping(y)
    if y < 243:
        s = pipe * mixv(.78, 1, smooth(222, 243, y))
        return s, s, mixv(s, pipe, .4), pipe, W(y)
    s = PANEL_SEAM(y)
    out = pipe if y < 265 else UPPER_OUT(y) if y < 333 else s if y < 350 else max(s, LOWER_OUT(y))
    return (s if y < 338 else min(s, LOWER_IN(y))), s, min(out, pipe), pipe, W(y)


def front_depth(x, y):
    w = W(y)
    s, pipe, c, crest, rim = min(56, w * .78), piping(y), PANEL(y), CREST(y), RIM(y)
    return curve([(0, c + .5), (s * .6, c), (s, mixv(c, crest, .35)), (mixv(s, pipe, .62), crest),
                  (pipe, mixv(rim, crest, .5)), (w, rim)])(abs(x))


def on_front(x, y, lift=0):
    return P(x, front_depth(x, y) + lift, y)


def front_normal(x, y):
    du, dv = on_front(x + .5, y) - on_front(x - .5, y), on_front(x, y - .5) - on_front(x, y + .5)
    return du.cross(dv).normalized()


def on_rear(x, y, lift=0):
    return P(x, REAR(y) + 1 * (abs(x) / BACK_W(y)) ** 4 - lift, y)


ROWS = [168, 168.3, 168.8, 169.6, 170.5, 172, 174, 176.5, 180, 185, 192, 200, 208, 216, 224, 230, 236, 240, 243, 246, 250, 254, 258, 262, 265, 267, 269, 272, 276,
        282, 288, 294, 300, 307, 314, 320, 326, 330, 333, 338, 344, 350, 352, 355, 360, 366, 373, 380, 388, 396, 404, 412, 420, 428, 436,
        444, 450, 456, 460, 465, 471, 478, 484, 488, 490]
SPLIT = (7, 2, 3, 4, 1)
bm = bmesh.new()
grid = []
for y in ROWS:
    marks = (0,) + seams(y)
    pts = [(on_front(mixv(marks[j], marks[j + 1], k / n), y), j) for j, n in enumerate(SPLIT) for k in range(n)]
    pts.append((on_front(marks[-1], y), 5))
    w, bw = W(y), BACK_W(y)
    for k in range(1, 6):  # 옆 껍데기
        t = k / 6
        x = mixv(w, bw, t ** 2.2) + 3 * smooth(310, 350, y) * math.sin(math.pi * min(1, t * 1.5))
        pts.append((P(x, mixv(RIM(y), REAR(y) + 1, t), y), 5))
    pts += [(on_rear(bw * (1 - k / 8), y), 6) for k in range(9)]
    grid.append([(bm.verts.new(p), j) for p, j in pts])
for y0, y1, a, b in zip(ROWS, ROWS[1:], grid, grid[1:]):
    ym = (y0 + y1) / 2
    for k in range(len(a) - 1):
        zone = a[k][1]
        black = zone == 5 or zone == 1 and ym > 338 or zone == 2 and (243 < ym < 333 or ym > 350)
        face(bm, [a[k][0], b[k][0], b[k + 1][0], a[k + 1][0]], int(black))
for ring in (grid[0], grid[-1]):
    face(bm, [v for v, _ in ring])
back = finish("Backrest", bm, [WHITE, BLACK], mirror=True)

# 머리받침 구멍: 뚫고 검은 틀을 두른다
HOLE = chaikin([(11.5, 229), (20, 226.5), (38, 236), (44, 250), (51.5, 276), (44, 280), (22, 279), (14, 271)])
bm = bmesh.new()
for side in (1, -1):
    add_prism(bm, HOLE, lambda p, t: P(p[0] * side, t, p[1]), 340, 440)
cutter = finish("Cutter", bm, [BLACK])
mod = back.modifiers.new("Holes", "BOOLEAN")
mod.object, mod.solver, mod.operation, mod.material_mode = cutter, "EXACT", "DIFFERENCE", "TRANSFER"
bpy.context.view_layer.objects.active = back
bpy.ops.object.modifier_apply(modifier="Holes")
bpy.data.objects.remove(cutter)
back.data.set_sharp_from_angle(angle=math.radians(55))  # 구멍 모서리의 법선이 판의 음영을 흐리지 않게
bm = bmesh.new()
for side in (1, -1):
    add_tube(bm, [on_rear(x * side, y, .5) for x, y in HOLE], (3.6, 2.2), [REARWARD] * len(HOLE), closed=True)
    add_tube(bm, [on_front(x * side, y, .5) for x, y in HOLE], (3.6, 2.2), [-REARWARD] * len(HOLE), closed=True)
finish("Headrest_Frames", bm, [BLACK], coll=C_TRIM)

# 끈과 버클
bm = bmesh.new()
for side in (1, -1):
    ys = [272 + i * 8 for i in range(18)]
    add_band(bm, [on_front(33 * side, y) for y in ys], RIGHT, [front_normal(33 * side, y) for y in ys], 4.2, 1.6)
    ys = [277 + i * 14 for i in range(16)]
    add_band(bm, [on_rear(39 * side, y) for y in ys], RIGHT, [REARWARD] * 16, 5, 1.6)
add_band(bm, [P(x, 367 - 4 * (1 - (x / 27) ** 2), 265.5) for x in range(-27, 28, 6)], UP, [REARWARD] * 10, 4.5, 1.6)
finish("Straps", bm, [BLACK], coll=C_TRIM, sharp=42)
bm = bmesh.new()
for x, y, w, h, lift, t in ((39, 333, 5, 10, 0, 4), (39, 325, 6.3, 2.2, 0, 4.6), (39, 343, 6.3, 2.2, 0, 4.6),
                            (-39, 333, 5, 10, 0, 4), (-39, 325, 6.3, 2.2, 0, 4.6), (-39, 343, 6.3, 2.2, 0, 4.6),
                            (0, 265.5, 6.5, 6.5, 3, 4.5)):
    f = REAR(y) - lift
    add_prism(bm, [(x - w, y - h), (x + w, y - h), (x + w, y + h), (x - w, y + h)], lambda p, d: P(p[0], f - d, p[1]), -1, t)
finish("Buckles", bm, [PLASTIC], coll=C_TRIM, bevel=.8)


# ---------------------------------------------------------------- 쿠션
def cushion(name, top, bottom, side, seam, depth, front, rear, nv=14):
    """top·bottom(x): 위아래 가장자리 y, side(v): 옆 가장자리의 반 너비, seam(v): 흰 부분의 반 너비, depth(x, y): 두께의 가운데"""
    bm = bmesh.new()
    for sign in (1, -1):
        rows = []
        for i in range(nv + 1):
            v = -math.cos(math.pi * i / nv)
            e, w = side(v), seam(v)
            row = []
            for x in [w * k / 4 for k in range(5)] + [mixv(w, e, t) for t in (.3, .55, .75, .9, .98, 1)]:
                y = mixv(top(x), bottom(x), (v + 1) / 2)
                y = mixv(mixv(top(x), bottom(x), .5), y, 1 - .1 * (x / e) ** 12)  # 모서리를 둥글린다
                puff = math.sqrt(max(0, 1 - (x / e) ** 4) * max(0, 1 - v ** 4))
                row.append(bm.verts.new(P(x, depth(x, y) + (front if sign > 0 else -rear) * puff, y)))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for k in range(len(a) - 1):
                face(bm, [a[k], a[k + 1], b[k + 1], b[k]], int(k >= 4))
    return finish(name, bm, [WHITE, BLACK], mirror=True)


cushion("Head_Pillow", lambda x: 238.5 - 10.5 * (abs(x) / 48) ** 2.2, lambda x: 280 + 10 * (abs(x) / 48) ** 2,
        lambda v: 41.5 + 8 * abs(v) ** 2.2 - 9 * abs(v) ** 12, lambda v: 29.5 + 2.5 * v * v + 1.5 * v,
        lambda x, y: 410 - 4 * (x / 48) ** 2, 15, 7)
cushion("Lumbar_Pillow", lambda x: 397.5 + 5 * (abs(x) / 57) ** 8, lambda x: 466 - 5 * (abs(x) / 57) ** 8,
        lambda v: 57 - 2 * v ** 6, lambda v: 39 - 2.5 * smooth(-.2, 1, v),
        lambda x, y: PANEL(y) + 9 + 4 * (x / 57) ** 2, 18, 12)

# ---------------------------------------------------------------- 좌판: 뒤에서 앞코를 돌아 바닥까지 가는 줄마다 단면을 잇는다
CUSHION = [(400, 492), (404, 484), (418, 477), (440, 471), (470, 468), (500, 466), (530, 464), (556, 462), (577, 464), (592, 473), (600, 486),
           (600, 500), (595, 511), (586, 517)]
BOLSTER = [(400, 494), (404, 487), (418, 480), (440, 475), (470, 471), (500, 463), (525, 456), (545, 455.5), (562, 461), (575, 472), (584, 486),
           (588, 499), (588, 510), (586, 517)]


def by_row(values):
    return curve(list(enumerate(values)))


cf, cy, bf, by = (by_row([p[i] for p in c]) for c in (CUSHION, BOLSTER) for i in (0, 1))
outer = by_row([80, 81, 82, 84, 92, 100, 104, 104.5, 104, 103, 100, 95, 88, 80])   # 날개 바깥
edge = by_row([62, 64, 66, 70, 73, 75, 76, 76, 76, 75.5, 75, 74, 72, 69])          # 가운데 쿠션 끝
seam = by_row([44, 46, 48, 50, 52, 54, 56, 58, 59, 59.5, 60, 59, 57, 55])          # 가운데 흰 부분 끝
LOW = curve([(0, 400), (9, 562), (13, 586)])  # 바닥 모서리의 앞뒤 자리
LAST = len(CUSHION) - 1


def seat_point(x, r):
    """윗면의 한 점 (x, f, y)"""
    e, o = edge(r), outer(r)
    q = max(0, (x - e) / (o - e))
    k = smooth(0, .55, q)
    a, b = max(0, r - .1), min(LAST, r + .1)
    t = Vector((mixv(cf(b), bf(b), k) - mixv(cf(a), bf(a), k), mixv(cy(b), by(b), k) - mixv(cy(a), by(a), k))).normalized()
    if x <= e:  # 가운데는 조금 부풀고 끝은 골로 내려간다
        lift = 1.5 * (1 - (x / e) ** 2) - 6 * (x / e) ** 8
    else:
        lift = -6 * (1 - smooth(0, .4, q)) - 3.5 * (max(0, q - .6) / .4) ** 2
    lift *= 1 - smooth(LAST - 1.2, LAST, r)
    return x, mixv(cf(r), bf(r), k) + t.y * lift, mixv(cy(r), by(r), k) - t.x * lift


bm = bmesh.new()
rows = []
for i in range(LAST * 4 + 1):
    r = i / 4
    e, o, s = edge(r), outer(r), seam(r)
    low, low_x = LOW(r), mixv(o, min(o * .94, 84), smooth(0, .3, 1 - r / LAST))
    b, pipe, live = mixv(e, o, .3), o - 3.2, 1 - r / LAST
    xs = [s * k / 6 for k in range(6)] + [mixv(s, e, k / 4) for k in range(4)] + [mixv(e, b, k / 3) for k in range(3)] \
        + [mixv(b, pipe, k / 4) for k in range(4)] + [pipe, o]
    top = [seat_point(x, r) for x in xs]
    _, ef, ey = top[-1]
    wall = [(mixv(o, low_x, t ** 1.6) + 1.5 * math.sin(math.pi * t) * live, mixv(ef, low, t), mixv(ey, 517, t)) for t in (.2, .45, .72, 1)]
    under = [(x / o * wall[-1][0], low, 517) for x in reversed(xs[:-1])]
    rows.append([bm.verts.new(P(*p)) for p in top + wall + under])
n, m = len(xs), len(rows[0])
for a, b in zip(rows, rows[1:]):
    for k in range(m - 1):
        face(bm, [a[k], a[k + 1], b[k + 1], b[k]], int(not (k < 6 or 13 <= k < n - 1)))
first = rows[0]
for k in range(n - 2):  # 뒷면: 가운데는 검정, 모서리는 흰색
    face(bm, [first[k + 1], first[k], first[m - 1 - k], first[m - 2 - k]], int(k < 10))
face(bm, first[n - 2:m - n + 2])
finish("Seat", bm, [WHITE, BLACK], mirror=True)

# ---------------------------------------------------------------- 박음질 선
bm = bmesh.new()


def stitch(pts, normals, w=.55):
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        s = normals[i].cross(t).normalized()
        rings.append([bm.verts.new(p + (normals[i] * .35 + s * d * w) * S) for d in (-1, 1)])
    for a, b in zip(rings, rings[1:]):
        face(bm, [a[1], a[0], b[0], b[1]])


def dense(pts, n=6):
    return [tuple(mixv(p, q, k / n) for p, q in zip(a, b)) for a, b in zip(pts, pts[1:]) for k in range(n)] + [pts[-1]]


def front_line(pts):
    pts = dense(pts)
    stitch([on_front(*p) for p in pts], [front_normal(*p) for p in pts])


for y in (327, 363, 399):
    front_line([(-29, y - 10), (-17, y), (17, y), (29, y - 10)])
for side in (1, -1):
    for y in (296, 333, 377):
        x = LOWER_IN(y)
        front_line([(x * side, y), (37 * side, y + (x - 37) * .72)])
    front_line([(57 * side, 351), (63 * side, 346), (71 * side, 341), (80.5 * side, 338)])
    ys = [y for y in ROWS if 171 < y < 462]
    stitch([on_front(piping(y) * side, y) for y in ys], [front_normal(piping(y) * side, y) for y in ys])
    ys = [170.5] + [y for y in ROWS if 171 < y < 246]
    stitch([on_rear((BACK_W(y) - 2) * side, y) for y in ys], [REARWARD] * len(ys))
    pts, normals = [], []
    for i in range(int((LAST - 2.5) * 4)):
        r = 2 + i / 4
        x = outer(r) - 3.2
        p, a, b, c, d = (P(*seat_point(*q)) for q in ((x, r), (x + .6, r), (x - .6, r), (x, r + .1), (x, r - .1)))
        nrm = (a - b).cross(c - d).normalized()
        if nrm.dot(p - P(0, 500, 520)) < 0:
            nrm = -nrm
        pts.append(Vector((p.x * side, p.y, p.z)))
        normals.append(Vector((nrm.x * side, nrm.y, nrm.z)))
    stitch(pts, normals)
hem = dense([(-74, 484.5), (-60, 485.5), (0, 486), (60, 485.5), (74, 484.5)])
stitch([on_rear(*p) for p in hem], [REARWARD] * len(hem))
finish("Stitches", bm, [LINE], coll=C_LINES)

# ---------------------------------------------------------------- 등받이 각도 조절 쇠
UPPER_ARM = [(396, 402), (406, 401), (411, 413), (415, 440), (419, 470), (418, 486), (411, 494), (403, 487), (400, 460), (393, 416)]
PLATE = [(396, 474), (402, 467), (418, 466), (429, 471), (440, 485), (457, 494), (466, 507), (461, 518), (403, 519), (396, 512), (392, 490)]
for side, tag in ((1, "L"), (-1, "R")):
    bm = bmesh.new()
    add_prism(bm, PLATE, lambda p, t: P(t * side, *p), 79, 90)
    add_prism(bm, UPPER_ARM, lambda p, t: P(t * side, *p), 76, 92.5)
    for f, y, x in ((404, 431, 92.5), (415, 501, 90), (453, 508, 90)):
        add_lathe(bm, [(2.6, -1), (2.6, 1), (1.8, 1.6)], axis(P(x * side, f, y), RIGHT * side), 12)
    finish(f"Recliner_{tag}", bm, [PLASTIC], bevel=1.4)
bm = bmesh.new()
add_lathe(bm, [(5, 0), (5, 12), (4, 13)], axis(P(-88, 449, 490), -RIGHT), 14)
add_prism(bm, [(446, 486), (480, 486), (484, 495), (470, 496), (446, 494)], lambda p, t: P(-t, *p), 97, 103)
finish("Recline_Handle", bm, [PLASTIC], bevel=1.2)

# ---------------------------------------------------------------- 팔걸이
ARM_X, ARM_F = 113, 513


def add_post(bm, side, sections, mat, n=20):
    """(y, 옆 반 너비, 앞뒤 반 너비) 마디를 잇는 둥근 사각 기둥"""
    angles = [(k + .5) * math.tau / n for k in range(n)]
    loft(bm, [[bm.verts.new(P(ARM_X * side + hx * power(math.cos(a), .5), ARM_F + hf * power(math.sin(a), .5), y)) for a in angles]
              for y, hx, hf in sections], mat)


for side, tag in ((1, "L"), (-1, "R")):
    bm = bmesh.new()
    add_post(bm, side, [(417, 11, 22), (420.5, 11, 22), (422, 8.5, 15), (430, 8.2, 13.5), (460, 7.2, 11.5), (482, 6.4, 9.8), (483.5, 5.6, 9)], 0)
    add_post(bm, side, [(482, 4.8, 7.6), (505, 4.8, 7.6)], 1)
    add_post(bm, side, [(501, 6, 9), (502.5, 7, 10), (517, 7.6, 11.2), (520, 6.8, 10.4)], 0)
    add_tube(bm, [P(x * side, ARM_F, 512) for x in (80, 95, 110)], (5, 3))
    add_prism(bm, [(505, 426), (521, 426), (521, 430), (505, 430)], lambda p, t: P(t * side, *p), 118, 127)
    finish(f"Armrest_Post_{tag}", bm, [PLASTIC, STEEL], sharp=42)
    bm = bmesh.new()
    rings = []
    for y, inset in ((399.5, 4.5), (400.2, 2.4), (402.5, .6), (408, 0), (414, .4), (416.8, 1.8), (417.5, 4)):
        ring = []
        for k in range(32):
            c, s = math.cos(k * math.tau / 32), math.sin(k * math.tau / 32)
            f = (48 - inset) * power(s, .55)
            x = (19 - inset) * power(c, .6) * (1 - .12 * smooth(-10, 48, f))
            ring.append(bm.verts.new(P(115 * side + x, 515.5 + f, y)))
        rings.append(ring)
    loft(bm, rings)
    finish(f"Armrest_Pad_{tag}", bm, [PLASTIC])

# ---------------------------------------------------------------- 좌판 아래 기구, 레버, 조임 손잡이
bm = bmesh.new()
add_prism(bm, [(440, 515), (505, 515), (500, 530), (488, 534), (470, 534), (458, 524)], lambda p, t: P(t, *p), -24, 24)
finish("Seat_Mechanism", bm, [BLACK], bevel=2)
bm = bmesh.new()
add_tube(bm, [P(*p) for p in ((-18, 468, 527), (-28, 467, 530), (-40, 466, 532), (-62, 464, 532), (-70, 461, 534), (-75, 456, 540),
                              (-78, 451, 545))], (1.9, 1.9))
a, b = P(-76, 453, 542), P(-86, 435, 559)  # 끝이 넓은 주걱
add_tube(bm, [a.lerp(b, t) for t in (0, .1, .5, .88, 1)], [(2.5, 2), (4, 2.8), (5.8, 3.2), (7.5, 3.4), (6, 2.4)], n=12)
finish("Control_Lever", bm, [PLASTIC], sharp=50)
bm = bmesh.new()
knob = axis(P(0, 504, 524), P(0, 512, 556) - P(0, 504, 526))
add_lathe(bm, [(7, 0), (7, 13)], knob)
add_lathe(bm, [(9.6, 12), (10.6, 13.5), (10.6, 30), (9.4, 32)], knob)
for k in range(10):
    a = k * math.tau / 10
    add_tube(bm, [knob @ (Vector((10.6 * math.cos(a), 10.6 * math.sin(a), h)) * S) for h in (15, 29)], (1, 1), n=6)
finish("Tension_Knob", bm, [PLASTIC], sharp=42)

# ---------------------------------------------------------------- 기둥과 다섯 발 받침 (돌지 않는다)
bm = bmesh.new()
add_lathe(bm, [(6, 0), (6, 14)], axis(P(0, 479, 545), UP), 20, 1)
add_lathe(bm, [(10.5, 0), (10.5, 31), (9.5, 32)], axis(P(0, 479, 574), UP), 24)
finish("Gas_Lift", bm, [PLASTIC, STEEL], parent=root, sharp=42)
bm = bmesh.new()
add_lathe(bm, [(14, 0), (13.4, 33), (12.4, 34.5)], axis(P(0, 479, 605), UP), 24)
finish("Base_Column", bm, [PLASTIC], parent=root, sharp=42)
bm = bmesh.new()
add_lathe(bm, [(13, 0), (17, 3), (18, 22), (15, 25)], axis(P(0, 479, 625), UP), 25)
for i in range(5):
    a = -math.pi / 2 + i * math.tau / 5
    out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    rings = []
    for r, top, bottom, w in ((8, 600, 623, 10), (40, 608, 629, 9.6), (80, 621.5, 641, 8.8), (112, 633, 651, 8.4), (119, 636, 652, 7.4), (120.5, 639, 650, 6)):
        mid = mixv(bottom, top, .55)
        rings.append([bm.verts.new((out * r + side * u * w + UP * (GROUND - y)) * S) for u, y in (
            (-1, bottom), (-1.08, mid), (-.72, top + .8), (-.5, top), (.5, top), (.72, top + .8), (1.08, mid), (1, bottom))])
    loft(bm, rings)
finish("Base_Star", bm, [PLASTIC], parent=root, bevel=1)
for i, twist in enumerate((0, .35, -.3, .4, -.35)):  # 바퀴는 저마다 조금씩 돌아가 있다
    a = -math.pi / 2 + i * math.tau / 5
    pin = Vector((math.cos(a), math.sin(a), 0)) * 112 * S
    d = Vector((math.cos(a + twist), math.sin(a + twist), 0))
    side = Vector((-d.y, d.x, 0))
    hub = pin + (d * 6 + UP * 14) * S
    bm = bmesh.new()
    add_lathe(bm, [(3, 0), (3, 18)], axis(pin + UP * 27 * S, UP), 12)
    for sign in (1, -1):  # 쌍바퀴
        add_lathe(bm, [(13, 0), (14, 1), (14, 6.5), (12.5, 8)], axis(hub + side * sign * 2.6 * S, side * sign), 24, 1)
        add_lathe(bm, [(8.5, 7), (8.5, 9.2), (7.5, 10)], axis(hub + side * sign * 2.6 * S, side * sign), 20)
    cover = []  # 바퀴 위 덮개
    for k in range(11):
        t = math.radians(5 + 18 * k)
        n = d * math.cos(t) + UP * math.sin(t)
        cover.append([bm.verts.new(hub + (n * r + side * w) * S) for r, w in ((13, -6), (16, -6), (16.8, -4), (16.8, 4), (16, 6), (13, 6))])
    loft(bm, cover)
    finish(f"Caster_{i + 1}", bm, [PLASTIC, BLACK], parent=root, sharp=42)

anchor.location = P(0, 520, 466)

# ---------------------------------------------------------------- 외곽선: Chair_Parts 전체를 뒤집어 부풀린 껍데기
g = bpy.data.node_groups.new("Chair_Outline_Hull", "GeometryNodeTree")
g.is_modifier = True
g.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
th = g.interface.new_socket("Thickness", in_out="INPUT", socket_type="NodeSocketFloat")
th.default_value, th.min_value, th.max_value, th.subtype = 1.7 * S, 0, 0.05, "DISTANCE"
g.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
gi, ci, ri, nn, vm, sp, ff, sme, go = nodes = [g.nodes.new(t) for t in (
    "NodeGroupInput", "GeometryNodeCollectionInfo", "GeometryNodeRealizeInstances", "GeometryNodeInputNormal", "ShaderNodeVectorMath",
    "GeometryNodeSetPosition", "GeometryNodeFlipFaces", "GeometryNodeSetMaterial", "NodeGroupOutput")]
for i, n in enumerate(nodes):
    n.location = (i * 190 - 800, 0 if i not in (3, 4) else -220)
ci.inputs["Collection"].default_value = C_PARTS
ci.transform_space = "RELATIVE"
vm.operation = "SCALE"
sme.inputs["Material"].default_value = OUTLINE
L = g.links.new
L(ci.outputs[0], ri.inputs[0])
L(ri.outputs[0], sp.inputs["Geometry"])
L(nn.outputs[0], vm.inputs[0])
L(gi.outputs["Thickness"], vm.inputs["Scale"])
L(vm.outputs[0], sp.inputs["Offset"])
L(sp.outputs[0], ff.inputs[0])
L(ff.outputs[0], sme.inputs["Geometry"])
L(sme.outputs[0], go.inputs[0])
hull = bpy.data.objects.new("Chair_Outline", bpy.data.meshes.new("Chair_Outline"))
hull.data.materials.append(OUTLINE)
C_CHAIR.objects.link(hull)
hull.modifiers.new("Outline_Hull", "NODES").node_group = g
hull.hide_select = True

# ---------------------------------------------------------------- 시트 그림, 카메라, 빛
if option("--ref"):
    C_REF = collection("Reference")
    img = bpy.data.images.load(option("--ref"))
    img.pack()
    for name, cx, loc, rz in (("Ref_Front", 192, (0, 1.2, 0), 0), ("Ref_Side", 479, (1.2, 0, 0), -math.pi / 2)):
        e = bpy.data.objects.new(name, None)
        e.empty_display_type, e.data, e.empty_display_size = "IMAGE", img, 1344 * S
        e.empty_image_offset = (-cx / 1344, -(756 - GROUND) / 756)
        e.location, e.rotation_euler = loc, (math.pi / 2, 0, rz)
        e.use_empty_image_alpha, e.hide_select = True, True
        e.color[3] = 0.6
        C_REF.objects.link(e)
    C_REF.hide_render = True
    bpy.context.view_layer.layer_collection.children["Reference"].hide_viewport = True

pivot = bpy.data.objects.new("View_Pivot", None)  # 돌리면 카메라와 빛이 함께 돈다
pivot.location = P(0, 479, 425)
pivot.empty_display_size = 0.15
C_STAGE.objects.link(pivot)
cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
cam.data.type, cam.data.ortho_scale = "ORTHO", 550 * S
cam.location, cam.rotation_euler = (0, -6, 0), (math.pi / 2, 0, 0)
sun = bpy.data.objects.new("Key_Light", bpy.data.lights.new("Key_Light", "SUN"))
sun.data.energy, sun.data.use_shadow, sun.data.angle = math.pi, False, 0
sun.rotation_euler = Vector((0.42, 0.72, -0.55)).to_track_quat("-Z", "Y").to_euler()
for o in (cam, sun):
    o.parent = pivot
    C_STAGE.objects.link(o)
scene.camera = cam
w = scene.world or bpy.data.worlds.new("World")
scene.world = w
w.use_nodes = True
t = w.node_tree
t.nodes.clear()
lp, bg, wo = (t.nodes.new(n) for n in ("ShaderNodeLightPath", "ShaderNodeBackground", "ShaderNodeOutputWorld"))
bg.inputs[0].default_value = (1, 1, 1, 1)
t.links.new(lp.outputs["Is Camera Ray"], bg.inputs[1])
t.links.new(bg.outputs[0], wo.inputs[0])
scene.render.engine = "BLENDER_EEVEE"
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x = scene.render.resolution_y = 1400
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            area.spaces[0].shading.type = "RENDERED"
            area.spaces[0].region_3d.view_perspective = "CAMERA"

# ---------------------------------------------------------------- 저장과 내보내기
parts = [*C_PARTS.objects, *C_TRIM.objects, *C_LINES.objects]
dg = bpy.context.evaluated_depsgraph_get()
counts = {}
for o in parts:
    me = o.evaluated_get(dg).to_mesh()
    me.calc_loop_triangles()
    counts[o.name] = len(me.loop_triangles)
print("CHAIR_INFO triangles", sum(counts.values()), counts)
if option("--blend"):
    bpy.ops.wm.save_as_mainfile(filepath=option("--blend"), compress=True)
if option("--out"):  # 외곽선·카메라·시트 그림은 뺀다
    def merged(name, members, parent):
        """모디파이어를 굳혀 한 메시로 합친다. 그리기 호출을 줄인다"""
        copies = [bpy.data.objects.new(name, bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)) for o in members]
        bpy.ops.object.select_all(action="DESELECT")
        for c in copies:
            scene.collection.objects.link(c)
            c.select_set(True)
        bpy.context.view_layer.objects.active = copies[0]
        bpy.ops.object.join()
        copies[0].parent = parent
        return copies[0]

    models = [merged("Chair_Base_Mesh", [o for o in C_PARTS.objects if o.parent == root], root),
              merged("Chair_Top_Mesh", [o for o in C_PARTS.objects if o.parent == swivel], swivel),
              merged("Chair_Trim_Mesh", [*C_TRIM.objects, *C_LINES.objects], swivel)]  # 외곽선을 두르지 않는다
    bpy.ops.object.select_all(action="DESELECT")
    for o in [root, swivel, anchor, *models]:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=option("--out"), export_format="GLB", use_selection=True, export_yup=True,
                              export_apply=True, export_animations=False, export_texcoords=False, export_cameras=False, export_lights=False)
