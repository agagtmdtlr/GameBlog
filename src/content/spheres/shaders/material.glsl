// 구체 들판의 재질 (sphere.frag, shape.frag가 함께 쓴다. 층이 `#include <spheres/material>` 자리에 넣는다).
// 개체마다 재질 번호를 받아 재질 표(uMatBase, uMatParams)를 읽는다 (objects/materials.ts의 FIELD_MATERIALS 순서).
//   params = (거칠기, 금속성, 표면 무늬 번호(-1 없음, -2 툰), 무리 색 몫)
// 툰은 지금까지처럼 세 단계 음영 + 가장자리 빛이고, 나머지는 공용 PBR(직사광 + 하늘·땅 반구 앰비언트)과 공용 절차 무늬(나무결, 솔질, 돌)다.
// 앞에 shading/color, shading/toon, shading/pbr, shading/surface 조각이 있어야 한다.

#define FIELD_MATERIAL_COUNT 9

uniform vec3 uMatBase[FIELD_MATERIAL_COUNT];
uniform vec4 uMatParams[FIELD_MATERIAL_COUNT];
// 무늬 자리: 월드 한 단위를 몇 미터로 볼지. 클수록 무늬가 잘다.
uniform float uPatternScale;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec2 uToonEdges;
uniform vec3 uToonLevels;
uniform float uRim;
uniform float uRimEdge;

// 재질로 비춘 선형 색.
//   id: 재질 번호, clusterSrgb: 무리 색(sRGB), n·v: 월드 법선과 표면→카메라, worldPos: 월드 자리,
//   localPos·localNormal: 개체 자신의 좌표(월드 단위, 개체와 함께 돈다)의 자리와 법선. 무늬가 개체에 붙어 돈다.
vec3 shadeFieldMaterial(int id, vec3 clusterSrgb, vec3 n, vec3 v, vec3 worldPos, vec3 localPos, vec3 localNormal) {
  vec3 cluster = srgbToLinear(clusterSrgb);
  vec4 params = uMatParams[id];
  if (params.z < -1.5) {
    float ndl = dot(n, uLightDir);
    float shade = toonShade(ndl, uToonEdges, uToonLevels);
    vec3 ambient = mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5);
    vec3 color = cluster * (ambient + uLightColor * shade);
    return color + uLightColor * uRim * toonRim(n, v, ndl, uRimEdge, 0.0);
  }
  vec3 base = mix(uMatBase[id], cluster, params.w);
  float roughness = params.x;
  float metallic = params.y;
  if (params.z >= 0.0) {
    float tone, height, bump;
    surfacePattern(int(params.z + 0.5), localPos * uPatternScale, normalize(localNormal), vec3(0.0, 1.0, 0.0), tone, height, roughness, metallic, bump);
    base *= tone;
    // 무늬의 요철 높이는 미터라서 월드 단위로 바꿔 넘긴다.
    n = surfaceBump(n, worldPos, height, bump / uPatternScale);
  }
  vec3 direct = pbrDirect(n, v, uLightDir, base, metallic, roughness, uLightColor);
  vec3 ambient = pbrAmbient(n, v, vec3(0.0, 1.0, 0.0), base, metallic, roughness, uSkyColor, uGroundColor);
  return direct + ambient;
}
