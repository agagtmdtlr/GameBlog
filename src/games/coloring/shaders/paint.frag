// 칠할 수 있는 메시. 안 칠하면 종이색, 누르면 누른 자리(uOrigin, 메시 자체 좌표)에서 새 색이 둥글게 번진다.
// 빛은 PBR(공용 조각 shading/pbr)이고, 재질(나무·종이·금속…)의 무늬와 거칠기·금속성은 공용 조각 shading/surface가 만든다.
// 안 칠한 조각은 종이 위에 재질 무늬가 옅게(uPaperDetail) 비치고, 칠하면 번지는 자리부터 칠한 색의 그 재질이 된다.
// 색은 sRGB로 받아 선형으로 빛을 계산하고, ACES 톤 매핑 뒤 sRGB로 낸다. 빛나는 조각(해, 등, 창)은 음영 없이 칠한 색 그대로 밝다.
// 해를 다 칠하면 그림자(uShadow), 조명을 다 칠하면 그 조명이 아래로 비추는 빛(uLamp*)이 더해진다.

#include <shading/color>
#include <shading/pbr>
#include <shading/surface>

uniform vec3 uNew;
uniform vec3 uPrev;
uniform vec3 uOrigin;
uniform float uStart;
uniform float uReach;
uniform float uUnfilled;
uniform float uGlow;
// 재질 (shading/surface의 kind), 결 방향(물체 자체 좌표), 칠하기 전·뒤에 칠해져 있었는지
uniform float uSurface;
uniform vec3 uGrainAxis;
uniform float uPrevPainted;
uniform float uPainted;

uniform float uTime;
uniform float uHint;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uHintColor;
// 아래는 튜닝(tuning.ts의 paint)이다.
// 노출, 해 빛 세기, 반구 앰비언트(바깥·방 안, sRGB)와 세기, 방 안에 드는 해 빛 몫
uniform float uExposure;
uniform float uSunLight;
uniform vec3 uSkyAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uRoomSky;
uniform vec3 uRoomGround;
uniform float uAmbient;
uniform float uRoomSun;
// 요철 세기 배율, 안 칠한 조각에 비치는 재질 무늬 몫, 조명 빛 세기
uniform float uBump;
uniform float uPaperDetail;
uniform float uLampStrength;
// 빛 색을 섞는 몫, 빛나는 조각 밝기
uniform float uLightTint;
uniform float uGlowBoost;
// 번지는 시간(초)과 번지는 물결 띠 밝기
uniform float uSpreadSeconds;
uniform float uSpreadRim;
// 그림자 속에 남는 해 빛 몫과, 그림자 속 앰비언트 빛깔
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
in vec3 vLocalNormal;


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

// 조명 하나가 이 자리에 비추는 빛 (선형 RGB, albedo는 선형 바탕색)
vec3 lampLight(int i, vec3 n, vec3 albedo) {
  vec3 toFrag = vWorld - uLampPos[i];
  float dist = length(toFrag);
  vec3 dir = toFrag / max(dist, 1e-4);
  // 아래(-y)를 가운데로 하는 원뿔
  float cone = smoothstep(uLampCone[i], uLampCone[i] + 0.18, -dir.y);
  float fade = clamp(1.0 - dist / uLampRange[i], 0.0, 1.0);
  float facing = clamp(dot(n, -dir) * 0.8 + 0.2, 0.0, 1.0);
  float match = 1.0 - abs(uInside - uLampInside[i]);
  float amount = uLampOn[i] * cone * fade * fade * facing * match;
  return (albedo + 0.03) * srgbToLinear(uLampColor[i]) * amount * uLampStrength;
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

  // 재질 무늬: 안 칠한 곳은 옅게, 칠한 곳은 온전히
  float detail = mix(mix(uPaperDetail, 1.0, uPrevPainted), mix(uPaperDetail, 1.0, uPainted), inside);
  float tone, height, roughness, metallic, bump;
  surfacePattern(int(uSurface + 0.5), vLocal, normalize(vLocalNormal), uGrainAxis, tone, height, roughness, metallic, bump);
  tone = mix(1.0, tone, detail);
  roughness = mix(0.9, roughness, detail);
  metallic *= detail;

  // 납작한 판도 양면으로 그리지만 법선은 늘 지오메트리가 정한 쪽을 쓴다.
  vec3 n0 = normalize(vNormal);
  vec3 n = surfaceBump(n0, vWorld, height, bump * uBump * detail);
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 albedo = srgbToLinear(clamp(base * tone, 0.0, 1.0));

  // 해 빛: 방 안에는 조금만 든다. 해 그림자는 바깥에서 빛을 받는 면에만 진다.
  vec3 sun = srgbToLinear(mix(vec3(1.0), uLightColor, uLightTint)) * uSunLight * mix(1.0, uRoomSun, uInside);
  vec3 direct = pbrDirect(n, v, uLightDir, albedo, metallic, roughness, sun);
  float dark = 0.0;
  if (uShadow > 0.0 && uInside < 0.5 && dot(n0, uLightDir) > -0.1) dark = shadowed(n0) * uShadow;
  direct *= mix(1.0, uShadowDark, dark);
  vec3 sky = srgbToLinear(mix(uSkyAmbient, uRoomSky, uInside));
  vec3 ground = srgbToLinear(mix(uGroundAmbient, uRoomGround, uInside));
  vec3 ambient = pbrAmbient(n, v, vec3(0.0, 1.0, 0.0), albedo, metallic, roughness, sky, ground) * uAmbient;
  ambient *= mix(vec3(1.0), uShadowTint, dark);
  vec3 light = direct + ambient;
  for (int i = 0; i < LAMPS; i++) {
    if (uLampOn[i] > 0.0) light += lampLight(i, n, albedo);
  }
  vec3 lit = linearToSrgb(acesFilm(light * uExposure));
  vec3 color = mix(lit, base * uGlowBoost, uGlow);

  if (uUnfilled > 0.5 && uHint > 0.0) {
    float pulse = 0.5 + 0.5 * sin(uTime * 5.0);
    color = mix(color, uHintColor, uHint * pulse * uHintAmount);
  }
  fragColor = vec4(color, 1.0);
}
