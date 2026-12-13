// 디퍼드 G버퍼 그리기 (lib/shading/deferred): 공용 PBR 조각 셰이더 앞에 붙고 PBR_GBUFFER를 켠다.
// 붙이는 쪽이 출력 넷과 pbrWriteGBuffer를 준다. 공용 PBR은 재질 값까지만 구하고 이 함수로 넘긴다.

#include <shading/gbuffer>

layout(location = 0) out vec4 gBase;      // RGBA8: 바탕색(제곱근), 알파 1
layout(location = 1) out vec4 gNormal;    // RG16F: 월드 법선(팔면체)
layout(location = 2) out vec4 gMaterial;  // RGBA8: 거칠기, 금속성, 환경 빛 세기, 표시 비트
layout(location = 3) out vec4 gEmissive;  // RGBA8: 스스로 내는 빛 (RGBM)

void pbrWriteGBuffer(vec3 base, vec3 n, float roughness, float metallic, vec3 emissive, float envIntensity, float flags) {
  gBase = vec4(gbufferEncodeBase(base), 1.0);
  gNormal = vec4(gbufferEncodeNormal(n), 0.0, 1.0);
  gMaterial = vec4(clamp(roughness, 0.0, 1.0), clamp(metallic, 0.0, 1.0), gbufferEncodeEnv(envIntensity), flags);
  gEmissive = gbufferEncodeEmissive(emissive);
}
