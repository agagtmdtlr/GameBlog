// 공용 툰 스타일: 세 단계로 끊는 음영과 빛 쪽 가장자리의 밝은 띠. 색은 sRGB 값 그대로 받아 그대로 낸다.
// uFade만큼 종이색 쪽으로 바래고, uFlash만큼 흰빛으로 번쩍인다.

#include <shading/toon>

uniform vec3 uLightDir;
uniform vec2 uShadeEdges;
uniform vec3 uShadeLevels;
uniform float uRim;
uniform vec3 uPaper;
uniform float uFade;
uniform float uFlash;

in vec3 vNormal;
in vec3 vColor;
in vec3 vView;

out vec4 fragColor;

void main() {
  vec3 n = normalize(vNormal);
  float ndl = dot(n, uLightDir);
  vec3 color = vColor * toonShade(ndl, uShadeEdges, uShadeLevels);
  color = mix(color, vec3(1.0), toonRim(n, normalize(vView), ndl, 0.72, 0.2) * uRim);
  color = mix(color, mix(uPaper, vec3(dot(color, vec3(0.33))), 0.35), uFade);
  color = mix(color, vec3(1.0), uFlash);
  fragColor = vec4(color, 1.0);
}
