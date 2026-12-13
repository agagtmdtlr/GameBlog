// 창밖 풍경 (`handheld/graphics/outsideView.ts`). 선형 RGB로 노을빛을 받고, 멀수록 뒤 하늘 판의 색으로 옅어진다.
// 하늘 판(`deskRoom.ts`)이 톤 매핑 없이 sRGB로 나가므로 여기도 톤 매핑 없이 sRGB로 바꿔 낸다.

#include <shading/color>

uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform float uSunLight;
uniform float uShade;
uniform float uLeafGlow;
uniform vec3 uWindowColor;
uniform float uWindowLight;
uniform float uLit;
uniform sampler2D uSky;
uniform mat4 uSkyInverse;
uniform vec2 uSkySize;
uniform float uSkyBrightness;
uniform float uHaze;
uniform float uHazeStart;
uniform float uHazeDistance;
uniform float uMetersPerUnit;

varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vGlow;
varying float vLeaf;

// 카메라에서 이 자리를 지나 뒤 하늘 판에 닿는 곳의 하늘색 (판 그림 좌표로 읽는다)
vec3 skyBehind() {
  vec3 o = (uSkyInverse * vec4(cameraPosition, 1.0)).xyz;
  vec3 d = (uSkyInverse * vec4(vWorld, 1.0)).xyz - o;
  float t = -o.z / (abs(d.z) < 1e-5 ? 1e-5 : d.z);
  vec2 uv = (o.xy + d.xy * t) / uSkySize + 0.5;
  return texture2D(uSky, clamp(uv, 0.0, 1.0)).rgb * uSkyBrightness;
}

void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 toCamera = normalize(cameraPosition - vWorld);
  vec3 color = vColor * (uAmbient * uShade + uSunColor * max(dot(n, uSunDirection), 0.0) * uSunLight);
  // 잎은 해를 등지고 볼 때 빛이 비쳐 밝다
  color += vLeaf * vColor * uSunColor * uLeafGlow * pow(max(dot(-toCamera, uSunDirection), 0.0), 2.0);
  // 창: 시드가 켜진 몫보다 작으면 불이 켜져 있다 (창마다 조금 다른 밝기)
  if (vGlow > 0.5) {
    float seed = vGlow - 1.0;
    float on = step(seed, uLit);
    color = mix(color, uWindowColor * uWindowLight * (0.7 + 0.3 * fract(seed * 7.31)), on);
  }
  float meters = max(length(vWorld - cameraPosition) * uMetersPerUnit - uHazeStart, 0.0);
  float haze = uHaze * (1.0 - exp(-meters / uHazeDistance));
  color = mix(color, skyBehind(), haze);
  gl_FragColor = vec4(linearToSrgb(color), 1.0);
}
