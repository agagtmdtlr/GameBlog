precision highp float;

// 하늘 텔레비전을 매단 줄. 어두운 줄이 흐린 날 빛을 조금 받고(번개가 치면 밝아진다), 텔레비전과 같은 거리 안개로 흐려진다.

uniform vec3 uCameraPos;
uniform vec3 uLightColor;
uniform vec3 uSkyColor;
uniform vec3 uAlbedo;
uniform vec3 uFogColor;
uniform vec2 uFogRange;

in vec3 vWorldPos;
in float vAcross;
in float vCoverage;

out vec4 fragColor;

const float PI = 3.14159265;

#include <shading/color>

void main() {
  vec3 color = linearToSrgb(uAlbedo * (uSkyColor + uLightColor / PI));
  if (uFogRange.y > uFogRange.x) {
    float fog = smoothstep(uFogRange.x, uFogRange.y, length(uCameraPos - vWorldPos));
    color = mix(color, uFogColor, fog);
  }
  // 폭 가운데가 진하고 가장자리로 부드럽게 사라진다. 최소 픽셀 폭으로 넓힌 만큼 옅어지되,
  // 렌즈 흐림에 묻히지 않도록 제곱근으로 덜 옅게 한다.
  float edge = 1.0 - smoothstep(0.4, 1.0, abs(vAcross));
  fragColor = vec4(color, edge * sqrt(clamp(vCoverage, 0.0, 1.0)));
}
