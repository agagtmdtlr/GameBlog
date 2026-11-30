// 공용 PBR 스타일: 금속성·거칠기 워크플로의 Cook-Torrance(GGX 분포, Smith-Schlick 가림, Schlick 프레넬).
// 계산은 공용 조각 shading/pbr이다. 빛은 직사광 하나와 하늘·땅 반구 앰비언트(반사는 반사 방향의 반구 색)다. 색은 선형 RGB로 받아 ACES 톤 매핑과 sRGB 변환을 해서 낸다.
// 표면 무늬(uSurface 0 이상)를 고르면 shading/surface의 무늬가 밝기·요철·거칠기·금속성을 정한다.
// 환경 큐브 맵(uEnvIntensity 0보다 큼)을 주면 반구 앰비언트 대신 그 맵에서 둘레 빛을 읽는다: 반사는 반사 방향을 거칠수록 흐린 밉으로,
// 퍼지는 빛은 법선 방향을 가장 흐린 밉 가까이에서 읽는다.
// 불투명도(uOpacity)가 1보다 작으면 반투명하다 (유리·아크릴). 반사 빛은 불투명도와 상관없이 그대로 더하고(미리 곱한 알파),
// 퍼지는 빛만 불투명도만큼 덮는다. 비스듬히 볼수록(프레넬) 반사가 세지고 뒤가 덜 비친다.
// 빛 가림 그림(uHasLightMask 1)을 주면 직사광에 그 그림의 빨강 값을 곱한다 (창 틈새로만 드는 햇빛 같은 빛 무늬).
// 그림 자리는 월드 자리를 uLightMaskMatrix로 옮긴 xy(0~1)이고, 그 밖은 가려진다.

#include <shading/color>
#include <shading/pbr>
#include <shading/surface>

uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uUp;
uniform float uMetallic;
uniform float uRoughness;
uniform vec3 uEmissive;
uniform float uExposure;
uniform float uSurface;
uniform float uMetersPerUnit;
uniform float uOpacity;
uniform samplerCube uEnvMap;
uniform float uEnvIntensity;
uniform float uEnvMaxLod;
uniform sampler2D uLightMask;
uniform mat4 uLightMaskMatrix;
uniform float uHasLightMask;

in vec3 vNormal;
in vec3 vWorldPos;
in vec3 vBaseColor;
in vec3 vLocalPos;
in vec3 vLocalNormal;

out vec4 fragColor;

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorldPos);
  if (!gl_FrontFacing) n = -n;
  vec3 base = vBaseColor;
  float metallic = uMetallic;
  float roughness = uRoughness;
  if (uSurface >= 0.0) {
    float tone, height, bump;
    surfacePattern(int(uSurface + 0.5), vLocalPos * uMetersPerUnit, normalize(vLocalNormal), vec3(1.0, 0.0, 0.0), tone, height, roughness, metallic, bump);
    base *= tone;
    // 무늬의 요철 높이는 미터라서 월드 단위로 바꿔 넘긴다.
    n = surfaceBump(n, vWorldPos, height, bump / uMetersPerUnit);
  }
  vec3 l = normalize(uLightDir);
  vec3 lightColor = uLightColor;
  if (uHasLightMask > 0.5) {
    vec2 maskUv = (uLightMaskMatrix * vec4(vWorldPos, 1.0)).xy;
    float inside = step(0.0, maskUv.x) * step(maskUv.x, 1.0) * step(0.0, maskUv.y) * step(maskUv.y, 1.0);
    lightColor *= texture(uLightMask, maskUv).r * inside;
  }
  vec3 direct = pbrDirect(n, v, l, base, metallic, roughness, lightColor);
  vec3 diffuseLight = vec3(0.0);
  vec3 specularLight = vec3(0.0);
  vec3 ambient;
  if (uEnvIntensity > 0.0) {
    float rough = clamp(roughness, 0.04, 1.0);
    vec3 r = reflect(-v, n);
    specularLight = textureLod(uEnvMap, r, sqrt(rough) * uEnvMaxLod).rgb * uEnvIntensity;
    diffuseLight = textureLod(uEnvMap, n, max(uEnvMaxLod - 2.0, 0.0)).rgb * uEnvIntensity;
    ambient = pbrAmbientLit(n, v, base, metallic, roughness, diffuseLight, specularLight);
  } else {
    ambient = pbrAmbient(n, v, uUp, base, metallic, roughness, uSkyColor, uGroundColor);
  }
  vec3 color = (direct + ambient + uEmissive) * uExposure;
  float alpha = 1.0;
  if (uOpacity < 1.0) {
    // 반사만 따로 구한다: 바탕색이 검으면 유전체는 반사(F0 4%)만 남는다.
    vec3 reflection = pbrDirect(n, v, l, vec3(0.0), 0.0, roughness, lightColor);
    reflection += uEnvIntensity > 0.0
      ? pbrAmbientLit(n, v, vec3(0.0), 0.0, roughness, diffuseLight, specularLight)
      : pbrAmbient(n, v, uUp, vec3(0.0), 0.0, roughness, uSkyColor, uGroundColor);
    reflection *= uExposure;
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 5.0);
    alpha = mix(uOpacity, 1.0, fresnel);
    // 미리 곱한 알파: 퍼지는 빛은 alpha만큼, 반사는 그대로 더한다 (재질의 premultipliedAlpha).
    color = (color - reflection) * alpha + reflection;
  }
  fragColor = vec4(linearToSrgb(acesFilm(color)), alpha);
}
