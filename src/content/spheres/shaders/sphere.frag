precision highp float;

// 임포스터 구. 카메라에서 이 픽셀로 쏜 광선이 구에 닿는 점을 구해 법선과 깊이를 만든다. 닿지 않으면 버린다.
// 깊이를 직접 써서 구끼리, 그리고 다른 물체와 바르게 겹친다. 음영은 개체마다의 재질(material.glsl: 툰, 플라스틱, 금속, 나무 …)이고,
// 먼 구는 배경색 안개로 녹아든다.

uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uCameraPos;
uniform vec3 uFogColor;   // 배경색 (sRGB 출력값)
uniform vec2 uFogRange;

in vec3 vWorld;
flat in vec4 vSphere;
flat in vec3 vColor;
flat in int vMaterial;

out vec4 fragColor;

#include <shading/color>
#include <shading/toon>
#include <shading/pbr>
#include <shading/surface>
#include <spheres/material>

void main() {
  vec3 dir = normalize(vWorld - uCameraPos);
  vec3 oc = uCameraPos - vSphere.xyz;
  float b = dot(oc, dir);
  float c = dot(oc, oc) - vSphere.w * vSphere.w;
  float h = b * b - c;
  if (h < 0.0) discard;
  float t = -b - sqrt(h);
  vec3 hit = uCameraPos + dir * t;
  vec3 n = (hit - vSphere.xyz) / vSphere.w;

  vec4 clip = projectionMatrix * viewMatrix * vec4(hit, 1.0);
  gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;

  // 구는 돌지 않으므로 개체 좌표는 가운데에서 본 자리다. 구마다 옮겨 무늬가 겹치지 않게 한다.
  vec3 localPos = hit - vSphere.xyz + vSphere.xyz * 0.37;
  vec3 color = shadeFieldMaterial(vMaterial, vColor, n, -dir, hit, localPos, n);
  vec3 outColor = linearToSrgb(acesFilm(color));

  float fog = uFogRange.y > uFogRange.x ? smoothstep(uFogRange.x, uFogRange.y, t) : 0.0;
  fragColor = vec4(mix(outColor, uFogColor, fog), 1.0);
}
