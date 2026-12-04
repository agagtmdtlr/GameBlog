precision highp float;

// 구가 아닌 모양의 음영. 구(sphere.frag)와 같은 공용 툰 조각(세 단계 + 가장자리 빛)과 배경색 거리 안개를 써서 함께 어울린다.

uniform vec3 uCameraPos;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;   // 배경색 (sRGB 출력값)
uniform vec2 uFogRange;
uniform vec2 uToonEdges;
uniform vec3 uToonLevels;
uniform float uRim;
uniform float uRimEdge;

in vec3 vWorld;
in vec3 vNormal;
flat in vec3 vColor;

out vec4 fragColor;

#include <shading/color>
#include <shading/toon>

void main() {
  vec3 n = normalize(vNormal);
  vec3 toCamera = uCameraPos - vWorld;
  float dist = length(toCamera);
  vec3 view = toCamera / dist;

  vec3 albedo = srgbToLinear(vColor);
  float ndl = dot(n, uLightDir);
  float shade = toonShade(ndl, uToonEdges, uToonLevels);
  vec3 ambient = mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5);
  vec3 color = albedo * (ambient + uLightColor * shade);
  color += uLightColor * uRim * toonRim(n, view, ndl, uRimEdge, 0.0);
  vec3 outColor = linearToSrgb(acesFilm(color));

  float fog = uFogRange.y > uFogRange.x ? smoothstep(uFogRange.x, uFogRange.y, dist) : 0.0;
  fragColor = vec4(mix(outColor, uFogColor, fog), 1.0);
}
