// 공용 PBR 스타일: 금속성·거칠기 워크플로의 Cook-Torrance(GGX 분포, Smith-Schlick 가림, Schlick 프레넬).
// 빛은 직사광 하나와 하늘·땅 반구 앰비언트다. 색은 선형 RGB로 받아 ACES 톤 매핑과 sRGB 변환을 해서 낸다.

#include <shading/color>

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

const float PI = 3.14159265;

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorldPos);
  if (!gl_FrontFacing) n = -n;
  vec3 l = normalize(uLightDir);
  vec3 h = normalize(l + v);
  float NoL = max(dot(n, l), 0.0);
  float NoV = max(dot(n, v), 1e-4);
  float NoH = max(dot(n, h), 0.0);
  float VoH = max(dot(v, h), 0.0);

  float roughness = clamp(uRoughness, 0.04, 1.0);
  float a = roughness * roughness;
  float a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * d * d);
  float k = (roughness + 1.0) * (roughness + 1.0) / 8.0;
  float G = (NoV / (NoV * (1.0 - k) + k)) * (NoL / (NoL * (1.0 - k) + k));
  vec3 F0 = mix(vec3(0.04), vBaseColor, uMetallic);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VoH, 5.0);

  vec3 specular = D * G * F / (4.0 * NoV * max(NoL, 1e-4));
  vec3 diffuse = (1.0 - F) * (1.0 - uMetallic) * vBaseColor / PI;
  // 빛 색 1이면 정면에서 바탕색 그대로 보이게 PI를 곱한다.
  vec3 direct = (diffuse + specular) * uLightColor * NoL * PI;

  float hemi = dot(n, normalize(uUp)) * 0.5 + 0.5;
  vec3 ambientLight = mix(uGroundColor, uSkyColor, hemi);
  vec3 ambientF = F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(1.0 - NoV, 5.0);
  vec3 ambient = ambientLight * ((1.0 - ambientF) * (1.0 - uMetallic) * vBaseColor + ambientF * (1.0 - roughness * 0.7));

  vec3 color = (direct + ambient + uEmissive) * uExposure;
  fragColor = vec4(linearToSrgb(acesFilm(color)), 1.0);
}
