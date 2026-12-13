// 디퍼드 조명 패스 (lib/shading/deferred): 공용 PBR 조각 셰이더 앞에 붙고 PBR_LIGHTING_PASS를 켠다.
// 화면을 덮는 삼각형 하나로 그리며, 픽셀마다 G버퍼를 읽어 공용 PBR의 빛 계산에 넘긴다.
// 깊이는 G버퍼 깊이를 그대로 써서(gl_FragDepth) 뒤에 포워드로 그리는 물체가 디퍼드 물체와 깊이로 겹친다.

#include <shading/gbuffer>

uniform sampler2D uGBase;
uniform sampler2D uGNormal;
uniform sampler2D uGMaterial;
uniform sampler2D uGEmissive;
uniform sampler2D uGDepth;
uniform mat4 uGInverseViewProjection;

in vec2 vScreenUv;

// G버퍼에 그린 물체가 없는 픽셀이면 false (조명 패스는 그 픽셀을 버린다).
bool pbrReadGBuffer(out vec3 worldPos, out vec3 n, out vec3 base, out float roughness, out float metallic, out vec3 emissive, out float envIntensity, out float flags) {
  float depth = texture(uGDepth, vScreenUv).r;
  if (depth >= 1.0) return false;
  gl_FragDepth = depth;
  vec4 world = uGInverseViewProjection * vec4(vec3(vScreenUv, depth) * 2.0 - 1.0, 1.0);
  worldPos = world.xyz / world.w;
  n = gbufferDecodeNormal(texture(uGNormal, vScreenUv).rg);
  base = gbufferDecodeBase(texture(uGBase, vScreenUv).rgb);
  vec4 m = texture(uGMaterial, vScreenUv);
  roughness = max(m.r, 0.04);
  metallic = m.g;
  envIntensity = gbufferDecodeEnv(m.b);
  flags = m.a;
  emissive = gbufferDecodeEmissive(texture(uGEmissive, vScreenUv));
  return true;
}
