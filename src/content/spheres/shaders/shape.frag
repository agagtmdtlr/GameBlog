precision highp float;

// 구가 아닌 모양의 음영. 구(sphere.frag)와 같은 개체별 재질(material.glsl)과 배경색 거리 안개를 써서 함께 어울린다.

uniform vec3 uCameraPos;
uniform vec3 uFogColor;   // 배경색 (sRGB 출력값)
uniform vec2 uFogRange;

in vec3 vWorld;
in vec3 vNormal;
flat in vec3 vColor;
flat in int vMaterial;
in vec3 vLocalPos;
in vec3 vLocalNormal;

out vec4 fragColor;

#include <shading/color>
#include <shading/toon>
#include <shading/pbr>
#include <shading/surface>
#include <spheres/material>

void main() {
  vec3 n = normalize(vNormal);
  vec3 toCamera = uCameraPos - vWorld;
  float dist = length(toCamera);
  vec3 view = toCamera / dist;

  vec3 color = shadeFieldMaterial(vMaterial, vColor, n, view, vWorld, vLocalPos, vLocalNormal);
  vec3 outColor = linearToSrgb(acesFilm(color));

  float fog = uFogRange.y > uFogRange.x ? smoothstep(uFogRange.x, uFogRange.y, dist) : 0.0;
  fragColor = vec4(mix(outColor, uFogColor, fog), 1.0);
}
