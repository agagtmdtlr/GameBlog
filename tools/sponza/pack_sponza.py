"""Sponza 원본(Khronos glTF-Sample-Assets의 glTF 폴더 묶음 zip)을 웹에서 부를 GLB 하나로 줄여 묶는다.

    python -I tools/sponza/pack_sponza.py <원본 zip> <결과 .glb> [임시 폴더]

- 그림은 긴 변을 MAX_SIZE 이하로 줄인다. 알파를 쓰는 바탕 그림(alphaMode MASK 재질)은 PNG, 나머지는 JPEG로 다시 쓴다.
- 접선(TANGENT)은 버린다. 셰이더가 화면 미분으로 노멀 맵의 접선 틀을 만든다 (lib/shading/styles/pbr).
- 나머지 구조(재질, 메시, 노드)는 그대로 둔다.
원본: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Sponza (Crytek, Frank Meinl)
"""

import io
import json
import struct
import sys
import tempfile
import zipfile
from pathlib import Path

from PIL import Image

MAX_SIZE = 1024
# 금속성·거칠기 그림은 무늬가 굵어서 더 작게 둔다.
MAX_SIZE_METAL_ROUGH = 512
JPEG_QUALITY = 86


def find_gltf(root: Path) -> Path:
    found = sorted(root.rglob("*.gltf"))
    if not found:
        raise SystemExit("zip 안에 .gltf가 없습니다")
    return found[0]


def image_roles(gltf: dict) -> dict:
    """그림 번호 → 쓰임 (base, base-alpha, normal, metal-rough)"""
    roles = {}
    texture_image = [t["source"] for t in gltf["textures"]]
    for material in gltf["materials"]:
        pbr = material.get("pbrMetallicRoughness", {})
        masked = material.get("alphaMode", "OPAQUE") != "OPAQUE"
        if "baseColorTexture" in pbr:
            roles[texture_image[pbr["baseColorTexture"]["index"]]] = "base-alpha" if masked else "base"
        if "metallicRoughnessTexture" in pbr:
            roles.setdefault(texture_image[pbr["metallicRoughnessTexture"]["index"]], "metal-rough")
        if "normalTexture" in material:
            roles.setdefault(texture_image[material["normalTexture"]["index"]], "normal")
    return roles


def shrink(path: Path, role: str) -> tuple[bytes, str]:
    image = Image.open(path)
    limit = MAX_SIZE_METAL_ROUGH if role == "metal-rough" else MAX_SIZE
    scale = min(1.0, limit / max(image.size))
    if scale < 1.0:
        size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
        image = image.resize(size, Image.LANCZOS)
    out = io.BytesIO()
    if role == "base-alpha":
        image.convert("RGBA").save(out, "PNG", optimize=True)
        return out.getvalue(), "image/png"
    image.convert("RGB").save(out, "JPEG", quality=JPEG_QUALITY, optimize=True)
    return out.getvalue(), "image/jpeg"


def pack(gltf_path: Path, out_path: Path) -> None:
    gltf = json.loads(gltf_path.read_text(encoding="utf-8"))
    folder = gltf_path.parent
    buffers = [(folder / b["uri"]).read_bytes() for b in gltf["buffers"]]

    # 접선 속성을 지운다 (접근자는 남아도 쓰지 않으면 아래에서 빠진다).
    for mesh in gltf["meshes"]:
        for primitive in mesh["primitives"]:
            primitive["attributes"].pop("TANGENT", None)

    # 쓰는 접근자만 남기고 번호를 다시 매긴다.
    used = sorted({i for m in gltf["meshes"] for p in m["primitives"] for i in [*p["attributes"].values(), p.get("indices")] if i is not None})
    remap = {old: new for new, old in enumerate(used)}
    accessors = [gltf["accessors"][i] for i in used]
    for mesh in gltf["meshes"]:
        for primitive in mesh["primitives"]:
            primitive["attributes"] = {k: remap[v] for k, v in primitive["attributes"].items()}
            if "indices" in primitive:
                primitive["indices"] = remap[primitive["indices"]]

    body = bytearray()
    views = []

    def add_view(data: bytes, target: int | None = None, stride: int | None = None) -> int:
        while len(body) % 4:
            body.append(0)
        view = {"buffer": 0, "byteOffset": len(body), "byteLength": len(data)}
        if target is not None:
            view["target"] = target
        if stride:
            view["byteStride"] = stride
        body.extend(data)
        views.append(view)
        return len(views) - 1

    # 접근자마다 제 뷰 하나로 옮긴다 (원본은 큰 뷰 하나를 여럿이 나눠 쓸 수 있다).
    component_size = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
    type_count = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    index_accessors = {p["indices"] for m in gltf["meshes"] for p in m["primitives"] if "indices" in p}
    for i, accessor in enumerate(accessors):
        old_view = gltf["bufferViews"][accessor["bufferView"]]
        element = component_size[accessor["componentType"]] * type_count[accessor["type"]]
        stride = old_view.get("byteStride", element)
        start = old_view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        source = buffers[old_view["buffer"]]
        if stride == element:
            data = source[start : start + element * accessor["count"]]
        else:
            data = b"".join(source[start + k * stride : start + k * stride + element] for k in range(accessor["count"]))
        accessor["bufferView"] = add_view(data, 34963 if i in index_accessors else 34962)
        accessor.pop("byteOffset", None)

    roles = image_roles(gltf)
    before = after = 0
    for index, image in enumerate(gltf["images"]):
        path = folder / image["uri"]
        before += path.stat().st_size
        data, mime = shrink(path, roles.get(index, "base"))
        after += len(data)
        gltf["images"][index] = {"bufferView": add_view(data), "mimeType": mime}

    while len(body) % 4:
        body.append(0)
    gltf["accessors"] = accessors
    gltf["bufferViews"] = views
    gltf["buffers"] = [{"byteLength": len(body)}]
    gltf["asset"]["generator"] = "GameBlog tools/sponza/pack_sponza.py"

    text = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    text += b" " * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(body)
    with out_path.open("wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(text), 0x4E4F534A))
        f.write(text)
        f.write(struct.pack("<II", len(body), 0x004E4942))
        f.write(body)
    print(f"그림 {before / 1e6:.1f}MB → {after / 1e6:.1f}MB, GLB {total / 1e6:.1f}MB → {out_path}")


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    source, out = Path(sys.argv[1]), Path(sys.argv[2])
    with tempfile.TemporaryDirectory(dir=sys.argv[3] if len(sys.argv) > 3 else None) as temp:
        with zipfile.ZipFile(source) as archive:
            archive.extractall(temp)
        pack(find_gltf(Path(temp)), out)


if __name__ == "__main__":
    main()
