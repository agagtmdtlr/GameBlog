// 공용 PBR 스타일: 금속성·거칠기 워크플로의 Cook-Torrance(GGX 분포, Smith-Schlick 가림, Schlick 프레넬).
// 계산은 공용 조각 shading/pbr이다. 빛은 직사광 하나와 하늘·땅 반구 앰비언트(반사는 반사 방향의 반구 색)다. 색은 선형 RGB로 받아 ACES 톤 매핑과 sRGB 변환을 해서 낸다.
// 표면 무늬(uSurface 0 이상)를 고르면 shading/surface의 무늬가 밝기·요철·거칠기·금속성을 정한다.
// 환경 큐브 맵(uEnvIntensity 0보다 큼)을 주면 반구 앰비언트 대신 그 맵에서 둘레 빛을 읽는다: 반사는 반사 방향을 거칠수록 흐린 밉으로,
// 퍼지는 빛은 법선 방향을 가장 흐린 밉 가까이에서 읽는다.
// 불투명도(uOpacity)가 1보다 작으면 반투명하다. 비스듬히 볼수록(프레넬) 불투명해진다.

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
  vec3 direct = pbrDirect(n, v, normalize(uLightDir), base, metallic, roughness, uLightColor);
  vec3 ambient;
  if (uEnvIntensity > 0.0) {
    float rough = clamp(roughness, 0.04, 1.0);
    vec3 r = reflect(-v, n);
    vec3 specularLight = textureLod(uEnvMap, r, sqrt(rough) * uEnvMaxLod).rgb * uEnvIntensity;
    vec3 diffuseLight = textureLod(uEnvMap, n, max(uEnvMaxLod - 2.0, 0.0)).rgb * uEnvIntensity;
    ambient = pbrAmbientLit(n, v, base, metallic, roughness, diffuseLight, specularLight);
  } else {
    ambient = pbrAmbient(n, v, uUp, base, metallic, roughness, uSkyColor, uGroundColor);
  }
  vec3 color = (direct + ambient + uEmissive) * uExposure;
  float alpha = 1.0;
  if (uOpacity < 1.0) alpha = mix(uOpacity, 1.0, pow(1.0 - max(dot(n, v), 0.0), 5.0));
  fragColor = vec4(linearToSrgb(acesFilm(color)), alpha);
}
