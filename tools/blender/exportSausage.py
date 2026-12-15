"""소시지 캐릭터의 Blender 원본을 게임용 glb로 굳혀 내보낸다 (docs/content/sausage.md).

실행: `npm run assets:pull -- --source`로 원본 `sausage-blend`를 꺼낸 뒤 `npm run assets:build -- sausage/model`.
직접 돌릴 때: blender --background <원본.blend> --python tools/blender/exportSausage.py -- --out <경로.glb>

원본은 서브디비전·달라붙기(Shrinkwrap)·표정 드라이버가 살아 있어 그대로는 나가지 않는다. 원본 파일은 고치지 않고,
표정마다 값을 1로 두고 굳힌 좌표를 모아 셰이프 키가 있는 메시로 다시 만든 뒤 뼈대와 함께 내보낸다.
외곽선(`Outline`)·카메라·빛·시트 그림은 내보내지 않는다 (외곽선과 툰 음영은 사이트 셰이더가 그린다).

결과 메시: Body(입 모양), Limbs(다리·꼭지·고리), Decals(띠·볼터치·주름 선), Eyes(눈), Mouth(혀·송곳니).
"""

import sys

import bpy
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

RIG = "Sausage_Rig"
MOUTH = ["Mouth_Close", "Mouth_A", "Mouth_I", "Mouth_U", "Mouth_E", "Mouth_O"]
EYES = ["Blink_L", "Blink_R", "Smile_Eyes"]
GROUPS = {
    "Body": (["Body"], MOUTH),
    "Limbs": (["Leg_L", "Leg_R", "Knot_Frill", "Knot_Clip"], []),
    "Decals": (["Peel_Stripe", "Blush_L", "Blush_R", "Ankle_Line_", "Knot_Line_", "Back_Line_"], []),
    "Eyes": (["Eye_L", "Eye_R"], EYES),
    "Mouth": (["Tongue", "Fang"], MOUTH),
}

# 몸통 겉에 붙은 부위. 달라붙기는 glb로 나가지 않으므로 바로 밑 몸통과 같은 뼈 무게를 주어, 휘어도 파묻히거나 뜨지 않게 한다
ON_BODY = ("Peel_Stripe", "Blush_", "Back_Line_", "Eye_")

out = sys.argv[sys.argv.index("--out") + 1]
rig = bpy.data.objects[RIG]
scene = bpy.context.scene
rig.data.pose_position = "REST"
for name in MOUTH + EYES:
    rig[name] = 0.0


def evaluated(obj):
    rig.update_tag()
    bpy.context.view_layer.update()
    return obj.evaluated_get(bpy.context.evaluated_depsgraph_get())


def bake(obj, keys):
    """모디파이어를 굳힌 새 오브젝트. 뼈 무게는 굳힌 정점에 이어받는다"""
    mesh = bpy.data.meshes.new_from_object(
        evaluated(obj), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get()
    )
    shapes = {}
    for key in keys:
        rig[key] = 1.0
        ev = evaluated(obj)
        posed = ev.to_mesh()
        assert len(posed.vertices) == len(mesh.vertices), f"{obj.name} {key}: 정점 수가 달라졌다"
        shapes[key] = [obj.matrix_world @ v.co for v in posed.vertices]
        ev.to_mesh_clear()
        rig[key] = 0.0
    mesh.transform(obj.matrix_world)
    mesh.validate()  # 서브디비전이 만든 1.0000001 같은 무게를 바로잡는다
    for name in [a.name for a in mesh.attributes if a.name in ("highlight_mask", "crease_edge")]:
        mesh.attributes.remove(mesh.attributes[name])
    baked = bpy.data.objects.new(f"{obj.name}_baked", mesh)
    scene.collection.objects.link(baked)
    for group in obj.vertex_groups:
        if group.name not in baked.vertex_groups:
            baked.vertex_groups.new(name=group.name)
    if keys:
        baked.shape_key_add(name="Basis")
        for key, coords in shapes.items():
            block = baked.shape_key_add(name=key, from_mix=False)
            for i, co in enumerate(coords):
                block.data[i].co = co
    return baked


def stick(baked, body):
    """가장 가까운 몸통 면의 뼈 무게를 옮긴다"""
    mesh, names = body.data, [g.name for g in body.vertex_groups]
    points = [v.co for v in mesh.vertices]
    tree = BVHTree.FromPolygons(points, [p.vertices[:] for p in mesh.polygons])
    baked.vertex_groups.clear()
    groups = {name: baked.vertex_groups.new(name=name) for name in names}
    for v in baked.data.vertices:
        spot, _, index, _ = tree.find_nearest(v.co)
        corners = mesh.polygons[index].vertices[:]
        weights = {}
        for corner, share in zip(corners, poly_3d_calc([points[c] for c in corners], spot)):
            for g in mesh.vertices[corner].groups:
                weights[names[g.group]] = weights.get(names[g.group], 0.0) + g.weight * share
        for name, weight in weights.items():
            if weight > 0.001:
                groups[name].add([v.index], weight, "REPLACE")


for obj in bpy.data.objects:
    for m in obj.modifiers:
        if m.type == "ARMATURE":
            m.show_viewport = False

results, used = [], set()
skin = bake(bpy.data.objects["Body"], [])
for group, (patterns, keys) in GROUPS.items():
    members = [o for o in bpy.data.objects if o.type == "MESH"
               and any(o.name == p or (p.endswith("_") and o.name.startswith(p)) for p in patterns)]
    assert members, f"{group}: 원본에 오브젝트가 없다 {patterns}"
    used.update(o.name for o in members)
    baked = [bake(o, keys) for o in members]
    for source, copy in zip(members, baked):
        if source.name.startswith(ON_BODY):
            stick(copy, skin)
    bpy.ops.object.select_all(action="DESELECT")
    for o in baked:
        o.select_set(True)
    bpy.context.view_layer.objects.active = baked[0]
    if len(baked) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = joined.data.name = f"Sausage{group}"
    joined.parent = rig
    joined.modifiers.new("Armature", "ARMATURE").object = rig
    results.append(joined)

bpy.data.objects.remove(skin)
character = bpy.data.collections.get("Character")
skipped = sorted(o.name for o in character.all_objects if o.type == "MESH" and o.name not in used and o.name != "Outline")
if skipped:
    print("내보내지 않은 오브젝트 (GROUPS에 더하세요):", skipped)

bpy.ops.object.select_all(action="DESELECT")
for o in [rig, *results]:
    o.hide_set(False)
    o.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(
    filepath=out, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
    export_animations=False, export_skins=True, export_morph=True, export_morph_normal=True,
    export_try_sparse_sk=True, export_texcoords=False, export_extras=False, export_cameras=False, export_lights=False,
)
print("EXPORTED", out, {o.name: (len(o.data.vertices), [m.name for m in o.data.materials]) for o in results})
