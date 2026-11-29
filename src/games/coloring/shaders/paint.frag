// 칠할 수 있는 메시. 안 칠하면 종이색, 누르면 누른 자리(uOrigin, 메시 자체 좌표)에서 새 색이 둥글게 번진다.
// 빛은 세 단계로 끊는 툰 음영(공용 조각 toonShade)이다. 빛나는 조각(해, 가로등 머리)은 음영 없이 칠한 색 그대로 밝다.
// 해를 다 칠하면 그림자(uShadow), 조명을 다 칠하면 그 조명이 아래로 비추는 빛(uLamp*)이 더해진다.

#include <shading/toon>

uniform vec3 uNew;
uniform vec3 uPrev;
uniform vec3 uOrigin;
uniform float uStart;
uniform float uReach;
uniform float uUnfilled;
uniform float uGlow;

uniform float uTime;
uniform float uHint;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uHintColor;
// 아래는 튜닝(tuning.ts의 paint)이다.
uniform vec2 uShadeEdges;
uniform vec3 uShadeLevels;
// 칠한 색에 빛 색을 곱하는 몫, 빛나는 조각 밝기
uniform float uLightTint;
uniform float uGlowBoost;
// 번지는 시간(초)과 번지는 물결 띠 밝기
uniform float uSpreadSeconds;
uniform float uSpreadRim;
// 그림자 속 밝기와 빛깔
uniform float uShadowDark;
uniform vec3 uShadowTint;
// 안 칠한 조각 반짝임 세기
uniform float uHintAmount;

// 그림자: 빛 쪽에서 그린 깊이 지도. uShadow는 켜진 정도 0~1
uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadow;
uniform vec2 uShadowTexel;
// 이 조각이 방 안에 있는지 (방 안은 해 그림자를 받지 않고, 방 안 조명만 받는다)
uniform float uInside;

const int LAMPS = 3;
uniform vec3 uLampPos[LAMPS];
uniform vec3 uLampColor[LAMPS];
uniform float uLampOn[LAMPS];
uniform float uLampCone[LAMPS];
uniform float uLampRange[LAMPS];
uniform float uLampInside[LAMPS];

in vec3 vLocal;
in vec3 vNormal;
in vec3 vWorld;


// 빛이 닿지 않는 정도 0~1 (3×3 표본 평균으로 가장자리를 부드럽게)
float shadowed(vec3 n) {
  vec4 coord = uShadowMatrix * vec4(vWorld + n * 0.04, 1.0);
  vec3 p = coord.xyz / coord.w;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 0.0;
  float bias = 0.0015;
  float dark = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float depth = texture(uShadowMap, p.xy + vec2(x, y) * uShadowTexel).r;
      dark += p.z - bias > depth ? 1.0 : 0.0;
    }
  }
  return dark / 9.0;
}

// 조명 하나가 이 자리에 비추는 빛
vec3 lampLight(int i, vec3 n, vec3 base) {
  vec3 toFrag = vWorld - uLampPos[i];
  float dist = length(toFrag);
  vec3 dir = toFrag / max(dist, 1e-4);
  // 아래(-y)를 가운데로 하는 원뿔
  float cone = smoothstep(uLampCone[i], uLampCone[i] + 0.18, -dir.y);
  float fade = clamp(1.0 - dist / uLampRange[i], 0.0, 1.0);
  float facing = clamp(dot(n, -dir) * 0.8 + 0.2, 0.0, 1.0);
  float match = 1.0 - abs(uInside - uLampInside[i]);
  float amount = uLampOn[i] * cone * fade * fade * facing * match;
  return (base * 0.9 + 0.12) * uLampColor[i] * amount;
}

out vec4 fragColor;

void main() {
  float t = clamp((uTime - uStart) / uSpreadSeconds, 0.0, 1.0);
  float radius = (1.0 - pow(1.0 - t, 3.0)) * uReach;
  float d = distance(vLocal, uOrigin);
  float edge = max(uReach * 0.02, 0.02);
  float inside = 1.0 - smoothstep(radius - edge, radius, d);
  vec3 base = mix(uPrev, uNew, inside);
  // 번지는 물결 앞의 밝은 띠
  float rim = (1.0 - t) * smoothstep(radius - edge * 6.0, radius - edge, d) * inside;
  base = mix(base, vec3(1.0), rim * uSpreadRim);

  // 납작한 띠(도로)는 양면으로 그리지만 법선은 늘 지오메트리가 정한 쪽(위)을 쓴다.
  vec3 n = normalize(vNormal);
  float ndl = dot(n, uLightDir);
  float shade = toonShade(ndl, uShadeEdges, uShadeLevels);
  vec3 lit = base * shade * mix(vec3(1.0), uLightColor, uLightTint);
  // 해 그림자: 빛을 등진 면은 이미 어두우므로 빛을 받는 면만 가린다. 그림자는 살짝 푸르스름하다.
  if (uShadow > 0.0 && uInside < 0.5 && ndl > -0.1) {
    float dark = shadowed(n) * uShadow;
    lit = mix(lit, base * uShadowDark * uShadowTint, dark);
  }
  for (int i = 0; i < LAMPS; i++) {
    if (uLampOn[i] > 0.0) lit += lampLight(i, n, base);
  }
  vec3 color = mix(lit, base * uGlowBoost, uGlow);

  if (uUnfilled > 0.5 && uHint > 0.0) {
    float pulse = 0.5 + 0.5 * sin(uTime * 5.0);
    color = mix(color, uHintColor, uHint * pulse * uHintAmount);
  }
  fragColor = vec4(color, 1.0);
}
