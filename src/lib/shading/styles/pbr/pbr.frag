// 공용 PBR 스타일: 금속성·거칠기 워크플로의 Cook-Torrance(GGX 분포, Smith-Schlick 가림, Schlick 프레넬).
// 계산은 공용 조각 shading/pbr이다. 빛은 직사광 하나와 하늘·땅 반구 앰비언트(반사는 반사 방향의 반구 색)다. 색은 선형 RGB로 받아 ACES 톤 매핑과 sRGB 변환을 해서 낸다.

#include <shading/color>
#include <shading/pbr>

uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uUp;
uniform float uMetallic;
uniform float uRoughness;
uniform vec3 uEmissive;
uniform float uExposure;

in vec3 vNormal;
in vec3 vWorldPos;
in vec3 vBaseColor;

out vec4 fragColor;

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorldPos);
  if (!gl_FrontFacing) n = -n;
  vec3 direct = pbrDirect(n, v, normalize(uLightDir), vBaseColor, uMetallic, uRoughness, uLightColor);
  vec3 ambient = pbrAmbient(n, v, uUp, vBaseColor, uMetallic, uRoughness, uSkyColor, uGroundColor);
  vec3 color = (direct + ambient + uEmissive) * uExposure;
  fragColor = vec4(linearToSrgb(acesFilm(color)), 1.0);
}
