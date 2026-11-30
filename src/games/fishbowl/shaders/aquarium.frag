// 어항 빛 추적: 화면 픽셀마다 카메라 광선을 쏘아 유리·물 경계에서 굴절과 반사를 따라간다.
//
// 장면 (어항 구 가운데가 원점, 단위 1 = 바깥 반지름):
//   유리: 반지름 uInner ~ uOuter 사이 껍데기, 높이 uCut 위는 잘려 열린 입구 (입구 테두리는 평평한 고리 면)
//   물: 안쪽 구 안, 높이 uWater 아래. 수면은 평면이고 물결·누른 자리의 물결·유리에 붙어 오르는 물은 법선으로만 기울인다.
//   물속: 자갈 바닥(높이장), 물고기 두 마리와 수초(거리장)를 광선 행진으로 찾는다.
//   바깥: 방(벽·창·바닥)과 나무 탁자. 탁자에는 어항 그림자와 물 구가 렌즈처럼 모은 빛이 맺힌다.
//
// 경계마다 프레넬(비편광 정확식)로 반사·투과를 나누고, 투과 쪽을 따라가며 반사 쪽은 방 빛으로 더한다.
// 전반사면 반사 쪽을 따라간다. 유리·물 안을 지난 거리만큼 RGB마다 흡수하고, 물은 탁함만큼 물빛으로 흐려진다.
// 빛과 색은 선형 RGB이고 마지막에 ACES 톤 매핑과 sRGB 변환을 한다.

#include <shading/color>
#include <shading/pbr>
#include <shading/surface>

uniform vec2 uResolution;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamForward;
uniform float uTanHalfFov;
uniform float uTime;

// 모양 (bowl.ts)
uniform float uOuter;
uniform float uInner;
uniform float uCut;
uniform float uWater;
uniform float uGravel;
uniform float uTable;
uniform float uMetersPerUnit;
uniform vec3 uFishPos[2];
uniform vec3 uFishDir[2];
uniform float uFishWiggle[2];
uniform vec3 uPlants;
// xy: 자리(x, z), z: 시작 시각, w: 1이면 쓰는 칸
uniform vec4 uRipples[4];

// 튜닝 (tuning.ts)
uniform float uGlassIor;
uniform vec3 uGlassAbsorb;
uniform float uWaterIor;
uniform vec3 uWaterAbsorb;
uniform float uWaterHaze;
uniform vec3 uHazeColor;
uniform float uWaveHeight;
uniform float uWaveSpeed;
uniform float uMeniscus;
uniform float uCausticStrength;
uniform float uCausticFocus;
uniform float uLensStrength;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSkyColor;
uniform vec3 uWindowColor;
uniform vec3 uLampColor;
uniform float uExposure;
uniform vec3 uWallColor;
uniform vec3 uTableColor;
uniform vec3 uFloorColor;
uniform vec3 uFishColor;
uniform vec3 uBellyColor;
uniform vec3 uFinColor;
uniform vec3 uPlantColor;
uniform vec3 uGravelA;
uniform vec3 uGravelB;

out vec4 fragColor;

const float FAR = 1e9;
const vec3 ROOM_MIN = vec3(-8.0, -4.5, -8.0);
const vec3 ROOM_MAX = vec3(8.0, 5.5, 8.0);
// 탁자 윗면 크기 (반 너비, 반 깊이)와 두께
const vec2 TABLE_HALF = vec2(3.2, 2.2);
const float TABLE_THICK = 0.09;

const int AIR = 0;
const int GLASS = 1;
const int WATER = 2;

// 물속 물체 재질
const int MAT_NONE = 0;
const int MAT_BODY = 1;
const int MAT_FIN = 2;
const int MAT_EYE = 3;
const int MAT_PLANT = 4;

vec3 lightDirection() {
  return normalize(uLightDir);
}

float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec2 hash22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

// 원점 가운데 구와 광선이 만나는 두 거리. 안 만나면 x > y
vec2 sphereHit(vec3 ro, vec3 rd, float radius) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - radius * radius;
  float h = b * b - c;
  if (h < 0.0) return vec2(FAR, -FAR);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

// 경계의 반사율 (비편광, 정확식). eta = 들어오는 쪽 굴절률 / 나가는 쪽 굴절률
float fresnel(float cosi, float eta) {
  float sint2 = eta * eta * (1.0 - cosi * cosi);
  if (sint2 >= 1.0) return 1.0;
  float cost = sqrt(1.0 - sint2);
  float rs = (eta * cosi - cost) / (eta * cosi + cost);
  float rp = (cosi - eta * cost) / (cosi + eta * cost);
  return 0.5 * (rs * rs + rp * rp);
}

// ---------------------------------------------------------------- 수면

float waterRadius() {
  return sqrt(max(uInner * uInner - uWater * uWater, 0.0));
}

float waveHeight(vec2 xz) {
  float t = uTime * uWaveSpeed;
  float h = sin(dot(xz, vec2(9.0, 4.0)) + t * 2.1) * 0.5;
  h += sin(dot(xz, vec2(-5.0, 11.0)) + t * 2.7) * 0.35;
  h += sin(dot(xz, vec2(13.0, -7.0)) - t * 3.3) * 0.2;
  h += (surfaceNoise(vec3(xz * 7.0, t * 0.5)) - 0.5) * 0.8;
  h *= uWaveHeight;
  for (int i = 0; i < 4; i++) {
    vec4 ripple = uRipples[i];
    float age = uTime - ripple.z;
    if (ripple.w < 0.5 || age < 0.0 || age > 4.0) continue;
    float d = length(xz - ripple.xy);
    float k = d - age * 0.42;
    h += 0.006 * sin(k * 70.0) * exp(-k * k * 120.0) * exp(-age * 1.1) / (1.0 + d * 6.0);
  }
  // 유리에 붙어 오르는 물 (메니스커스)
  float edge = waterRadius() - length(xz);
  h += uMeniscus * exp(-max(edge, 0.0) / 0.02);
  return h;
}

vec3 waterNormal(vec2 xz) {
  float e = 0.0015;
  float h = waveHeight(xz);
  float hx = waveHeight(xz + vec2(e, 0.0));
  float hz = waveHeight(xz + vec2(0.0, e));
  return normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
}

// 수면 물결이 모은 빛 무늬 (물결 높이장의 굽음으로 빛이 모이고 흩어진다). 평균 1 둘레
float causticField(vec2 p) {
  float t = uTime * uWaveSpeed;
  return surfaceNoise(vec3(p * 6.0, t * 0.45)) + 0.55 * surfaceNoise(vec3(p * 11.0 + 4.0, t * 0.7));
}

float causticAt(vec2 p, float depth) {
  float e = 0.012;
  float c = causticField(p);
  float lap = causticField(p + vec2(e, 0.0)) + causticField(p - vec2(e, 0.0)) + causticField(p + vec2(0.0, e)) + causticField(p - vec2(0.0, e)) - 4.0 * c;
  lap /= e * e;
  float k = lap * depth * uCausticFocus;
  float focus = min(3.5, 1.0 / max(1.0 + k, 0.22));
  return mix(1.0, focus * 0.85, uCausticStrength);
}

// ---------------------------------------------------------------- 방과 탁자

// 어항이 탁자에 드리우는 빛: 그림자, 유리만 지난 빛, 물 구가 렌즈처럼 모은 빛
vec3 bowlLight(vec3 p) {
  vec3 L = lightDirection();
  float along = dot(-p, L);
  if (along <= 0.0) return vec3(1.0);
  vec3 off = -p - along * L;
  off = -off; // 가운데에서 이 점의 광선까지 (빛과 수직)
  float b = length(off) / uOuter;
  if (b > 1.15) return vec3(1.0);
  vec3 q = off; // 광선이 가운데에 가장 가까운 자리
  float inside = 1.0 - smoothstep(0.94, 1.06, b);
  // 물 위 쪽을 지난 빛은 유리를 두 번 지나며 조금 줄고, 물 쪽을 지난 빛은 굴절로 빗나간다.
  vec3 glassOnly = exp(-uGlassAbsorb * 0.07) * 0.84;
  float aboveWater = smoothstep(uWater - 0.06, uWater + 0.06, q.y);
  // 물 쪽 그림자: 굴절로 빗나가지만 가장자리 쪽 빛(구면 수차로 일찍 모인 빛)이 엷게 남는다.
  float waterShadow = 0.14 + 0.22 * smoothstep(0.3, 0.9, b);
  vec3 direct = mix(vec3(1.0), mix(vec3(waterShadow), glassOnly, aboveWater), inside);
  // 물 구 렌즈: 가운데에서 거리 h로 들어온 빛은 along만큼 가서 h × (1 - along / f)에 닿는다.
  float f = uWaterIor * uOuter / (2.0 * (uWaterIor - 1.0));
  float k = 1.0 - along / f;
  // 초점 바로 둘레: 빛이 한 점에 모이지만 구면 수차로 작은 원만큼 퍼진다.
  k = k >= 0.0 ? max(k, 0.24) : min(k, -0.24);
  vec3 source = q / k;
  float h = length(source) / uInner;
  vec3 lens = vec3(0.0);
  vec3 water = exp(-uWaterAbsorb * 1.6) * 0.75;
  float flicker = 0.65 + 0.35 * causticField(p.xz * 1.6);
  if (h < 0.98 && source.y < uWater) {
    float focus = min(1.0 / (k * k), 9.0);
    float edge = 1.0 - smoothstep(0.4, 0.98, h);
    lens = water * focus * edge * flicker * uLensStrength;
  }
  // 모인 빛 둘레의 엷은 번짐
  float halo = exp(-h * h * 2.5) * step(source.y, uWater + 0.1) * inside;
  lens += water * 1.2 * halo * flicker * uLensStrength;
  return direct + lens;
}

// 구가 하늘 빛을 가리는 정도 (투명해서 반만)
float bowlOcclusion(vec3 p, vec3 n) {
  vec3 toCenter = -p;
  float d = length(toCenter);
  float facing = max(dot(n, toCenter / d), 0.0);
  return 1.0 - 0.55 * facing * (uOuter * uOuter) / (d * d);
}

vec3 windowSky(vec2 local, float detail) {
  // local: 창 안 자리 (0~1). 아래쪽에 먼 나무 줄
  vec3 sky = uWindowColor * mix(0.7, 1.1, local.y);
  // 먼 나무 줄: 둥근 우듬지가 이어진 윤곽, 안은 잎 덩이 그늘
  float crown = 0.24 + 0.1 * surfaceFbm(vec3(local.x * 5.0, 0.0, 1.0)) + 0.05 * sin(local.x * 23.0) * sin(local.x * 7.0);
  float leaves = surfaceFbm(vec3(local * vec2(18.0, 12.0), 3.0));
  float edge = smoothstep(crown, crown - 0.015, local.y);
  vec3 tree = vec3(0.1, 0.16, 0.06) * mix(0.55, 1.35, leaves * detail + (1.0 - detail) * 0.5) * mix(0.8, 1.6, local.y / max(crown, 0.01));
  return mix(sky, tree, edge);
}

// 창틀과 가운데 살 (1이면 유리, 0이면 틀)
float windowPane(vec2 local, vec2 size) {
  vec2 m = local * size;
  float frame = 0.08;
  float bar = 0.05;
  float pane = step(frame, m.x) * step(m.x, size.x - frame) * step(frame, m.y) * step(m.y, size.y - frame);
  pane *= step(bar, abs(m.x - size.x * 0.5));
  pane *= step(bar, abs(m.y - size.y * 0.55));
  return pane;
}

vec3 shadeDiffuse(vec3 p, vec3 n, vec3 v, vec3 base, float roughness, vec3 light, float ao) {
  vec3 L = lightDirection();
  vec3 direct = pbrDirect(n, v, L, base, 0.0, roughness, uLightColor * light);
  vec3 ambient = base * uSkyColor * (0.6 + 0.4 * n.y) * ao;
  return direct + ambient;
}

// 방 빛: 광선이 방 안 어디에 닿든 그 빛. detail이 0이면 무늬를 줄인 값싼 빛 (안쪽 반사용)
vec3 room(vec3 ro, vec3 rd, float detail) {
  vec3 safe = mix(rd, vec3(1e-5), step(abs(rd), vec3(1e-5)));
  vec3 inv = 1.0 / safe;
  vec3 v = -rd;

  // 탁자 (윗면 uTable)
  vec3 tmin3 = (vec3(-TABLE_HALF.x, uTable - TABLE_THICK, -TABLE_HALF.y) - ro) * inv;
  vec3 tmax3 = (vec3(TABLE_HALF.x, uTable, TABLE_HALF.y) - ro) * inv;
  vec3 t0 = min(tmin3, tmax3);
  vec3 t1 = max(tmin3, tmax3);
  float tn = max(max(t0.x, t0.y), t0.z);
  float tf = min(min(t1.x, t1.y), t1.z);
  if (tn < tf && tn > 0.0) {
    vec3 p = ro + rd * tn;
    vec3 n = tn == t0.y ? vec3(0.0, -sign(rd.y), 0.0) : (tn == t0.x ? vec3(-sign(rd.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(rd.z)));
    float tone = 1.0;
    float height = 0.0;
    float roughness = 0.45;
    float metallic = 0.0;
    float bump = 0.0;
    if (detail > 0.5) surfacePattern(1, p * uMetersPerUnit * 2.5, n, vec3(1.0, 0.0, 0.0), tone, height, roughness, metallic, bump);
    vec3 base = uTableColor * tone;
    if (n.y > 0.5) {
      // 니스 칠한 윗면: 거친 나무 위에 매끈한 막
      vec3 light = bowlLight(p);
      float ao = bowlOcclusion(p, n);
      float contact = smoothstep(0.0, 0.45, length(p.xz));
      vec3 color = shadeDiffuse(p, n, v, base, max(roughness, 0.35), light, ao * mix(0.35, 1.0, contact));
      float F = fresnel(max(dot(n, v), 0.0), 1.0 / 1.5);
      vec3 r = reflect(rd, n);
      // 윗면에 비치는 창 (거칠어 흐리게: 벽 빛만)
      vec3 sheen = mix(uWallColor * uSkyColor, uWindowColor * 0.08, smoothstep(0.3, 0.8, dot(r, lightDirection())));
      return color + F * sheen * contact;
    }
    return shadeDiffuse(p, n, v, base * 0.7, 0.6, vec3(1.0), 0.8);
  }

  // 방 벽·바닥·천장
  vec3 tfar = (mix(ROOM_MIN, ROOM_MAX, step(0.0, rd)) - ro) * inv;
  float t = min(min(tfar.x, tfar.y), tfar.z);
  vec3 p = ro + rd * t;
  vec3 n = t == tfar.x ? vec3(-sign(rd.x), 0.0, 0.0) : (t == tfar.y ? vec3(0.0, -sign(rd.y), 0.0) : vec3(0.0, 0.0, -sign(rd.z)));

  // 뒤 벽(-z)의 창: 바깥 하늘과 먼 나무
  if (n.z > 0.5) {
    vec2 lo = vec2(-6.2, -0.6);
    vec2 size = vec2(5.2, 4.6);
    vec2 local = (p.xy - lo) / size;
    if (local.x > 0.0 && local.x < 1.0 && local.y > 0.0 && local.y < 1.0) {
      float pane = windowPane(local, size);
      return mix(uWallColor * 0.35, windowSky(local, detail), pane);
    }
  }
  // 앞 벽(+z)의 커튼 친 밝은 창: 유리에 비치는 반사
  if (n.z < -0.5) {
    vec2 lo = vec2(-5.0, 0.2);
    vec2 size = vec2(6.0, 4.2);
    vec2 local = (p.xy - lo) / size;
    if (local.x > 0.0 && local.x < 1.0 && local.y > 0.0 && local.y < 1.0) {
      float folds = 0.85 + 0.15 * sin(local.x * 70.0 + surfaceNoise(vec3(local.x * 8.0, local.y * 2.0, 5.0)) * 2.0) * detail;
      float fade = smoothstep(0.0, 0.08, local.x) * smoothstep(1.0, 0.92, local.x) * smoothstep(0.0, 0.06, local.y) * smoothstep(1.0, 0.94, local.y);
      return mix(uWallColor * 0.4, uLampColor * folds, fade);
    }
  }
  vec3 base = uWallColor;
  float roughness = 0.9;
  if (n.y > 0.5) {
    // 마루
    float tone = 1.0;
    float height = 0.0;
    float metallic = 0.0;
    float bump = 0.0;
    if (detail > 0.5) surfacePattern(2, p * 0.35, n, vec3(1.0, 0.0, 0.0), tone, height, roughness, metallic, bump);
    base = uFloorColor * tone;
  } else if (n.y < -0.5) {
    base = uWallColor * 1.1;
  } else if (p.y < ROOM_MIN.y + 0.25) {
    base = uWallColor * 0.5; // 걸레받이
  }
  // 방 안은 창 빛이 벽에 고르게 번진 빛으로 비춘다.
  float bounce = 0.7 + 0.3 * smoothstep(ROOM_MIN.y, ROOM_MAX.y, p.y);
  return base * (uSkyColor * 1.4 * bounce + uLightColor * 0.12 * max(dot(n, lightDirection()), 0.0));
}

// ---------------------------------------------------------------- 물속 물체

// 타원체 거리 (근사, Inigo Quilez)
float ellipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / k1;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// 물고기 자체 좌표 (x 앞, y 위, z 옆)
vec3 fishLocal(vec3 p, int i) {
  vec3 forward = uFishDir[i];
  vec3 side = normalize(cross(forward, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, forward);
  vec3 d = p - uFishPos[i];
  vec3 local = vec3(dot(d, forward), dot(d, up), dot(d, side));
  // 꼬리 쪽으로 갈수록 크게 휘는 헤엄
  float bend = smoothstep(0.06, -0.2, local.x);
  local.z += 0.03 * bend * sin(uFishWiggle[i] - local.x * 9.0);
  return local;
}

float fishDistance(vec3 q, out int mat) {
  float body = ellipsoid(q - vec3(0.0, 0.0, 0.0), vec3(0.095, 0.056, 0.036));
  float head = ellipsoid(q - vec3(0.05, -0.004, 0.0), vec3(0.055, 0.045, 0.033));
  body = smin(body, head, 0.02);
  // 꼬리: 얇게 편 부채 두 장 (갈라진 꼬리)
  vec3 tq = q - vec3(-0.12, 0.0, 0.0);
  float tailUp = ellipsoid(tq - vec3(-0.035, 0.028, 0.0), vec3(0.06, 0.035, 0.004));
  float tailDown = ellipsoid(tq - vec3(-0.035, -0.028, 0.0), vec3(0.06, 0.035, 0.004));
  float fin = min(tailUp, tailDown);
  // 등지느러미, 배지느러미, 가슴지느러미
  fin = min(fin, ellipsoid(q - vec3(-0.015, 0.058, 0.0), vec3(0.045, 0.03, 0.003)));
  fin = min(fin, ellipsoid(q - vec3(-0.04, -0.055, 0.0), vec3(0.028, 0.02, 0.003)));
  vec3 pq = vec3(q.x - 0.03, q.y + 0.03, abs(q.z) - 0.04);
  fin = min(fin, ellipsoid(pq, vec3(0.026, 0.004, 0.018)));
  vec3 eq = vec3(q.x - 0.078, q.y - 0.012, abs(q.z) - 0.024);
  float eye = length(eq) - 0.011;
  float d = smin(body, fin, 0.008);
  mat = fin < body ? MAT_FIN : MAT_BODY;
  if (eye < d) {
    mat = MAT_EYE;
    d = eye;
  }
  return d;
}

// 수초: 자갈에서 올라와 물결에 흔들리는 줄기 다섯
float plantDistance(vec3 p) {
  vec3 base = vec3(uPlants.x, uGravel, uPlants.y);
  vec3 d = p - base;
  if (length(d.xz) > 0.2 || d.y > uPlants.z + 0.05 || d.y < -0.05) return max(length(d.xz) - 0.17, 0.02);
  float best = 1e3;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    vec2 at = (hash22(vec2(fi, 3.0)) - 0.5) * 0.2;
    float height = uPlants.z * (0.65 + 0.35 * hash12(vec2(fi, 9.0)));
    float y = clamp(d.y, 0.0, height);
    float s = y / height;
    vec2 sway = vec2(sin(uTime * 0.9 + fi * 1.7 + y * 6.0), cos(uTime * 0.7 + fi * 2.3 + y * 5.0)) * 0.035 * s * s;
    vec2 off = d.xz - at - sway;
    float width = mix(0.013, 0.004, s);
    best = min(best, length(vec3(off.x, d.y - y, off.y)) - width);
  }
  return best;
}

float lifeDistance(vec3 p, out int mat, out vec3 local) {
  float d = plantDistance(p);
  mat = MAT_PLANT;
  local = p;
  for (int i = 0; i < 2; i++) {
    float bound = length(p - uFishPos[i]) - 0.24;
    if (bound > 0.03) {
      if (bound < d) {
        d = bound;
        mat = MAT_NONE;
      }
      continue;
    }
    vec3 q = fishLocal(p, i);
    int m;
    float f = fishDistance(q, m) * 0.85;
    if (f < d) {
      d = f;
      mat = m;
      local = q;
    }
  }
  return d;
}

float marchLife(vec3 ro, vec3 rd, float tMax, out int mat, out vec3 local) {
  float t = 0.0;
  for (int i = 0; i < 80; i++) {
    vec3 p = ro + rd * t;
    float d = lifeDistance(p, mat, local);
    if (d < 0.0006 && mat != MAT_NONE) return t;
    t += max(d, 0.0008);
    if (t > tMax) break;
  }
  return FAR;
}

vec3 lifeNormal(vec3 p) {
  vec2 e = vec2(0.0007, -0.0007);
  int m;
  vec3 l;
  return normalize(
    e.xyy * lifeDistance(p + e.xyy, m, l) + e.yyx * lifeDistance(p + e.yyx, m, l) + e.yxy * lifeDistance(p + e.yxy, m, l) + e.xxx * lifeDistance(p + e.xxx, m, l));
}

// 자갈: 둥근 알들의 높이장. id는 알마다 0~1
float gravelHeight(vec2 xz, out float id) {
  vec2 q = xz * 15.0;
  vec2 cell = floor(q);
  vec2 f = fract(q);
  float h = 0.0;
  id = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(cell + g) * 0.7 + 0.15;
      float r = 0.42 + 0.22 * hash12(cell + g + 7.0);
      vec2 d = (g + o - f) * vec2(1.0, 0.8 + 0.4 * hash12(cell + g + 1.0));
      float dome = r * r - dot(d, d);
      if (dome > 0.0) {
        float hh = sqrt(dome) * 0.85;
        if (hh > h) {
          h = hh;
          id = hash12(cell + g + 3.0);
        }
      }
    }
  }
  float ground = 0.012 * sin(xz.x * 3.0 + 1.0) + 0.012 * cos(xz.y * 2.5);
  return uGravel + ground + h / 15.0;
}

float marchGravel(vec3 ro, vec3 rd, float tMax) {
  float top = uGravel + 0.07;
  if (rd.y >= 0.0 && ro.y > top) return FAR;
  float t = 0.0;
  if (ro.y > top) t = (top - ro.y) / rd.y;
  float id;
  float prev = t;
  float prevH = 1.0;
  for (int i = 0; i < 96; i++) {
    if (t > tMax) return FAR;
    vec3 p = ro + rd * t;
    float h = p.y - gravelHeight(p.xz, id);
    if (h < 0.0) {
      // 앞 칸과 사이를 곧게 이어 자리를 고른다.
      return mix(prev, t, prevH / max(prevH - h, 1e-5));
    }
    prev = t;
    prevH = h;
    // 알의 가장자리가 가팔라 가로로 가는 만큼도 조심해 나아간다.
    t += max(h / (abs(rd.y) + 1.6 * length(rd.xz)), 0.001);
  }
  return FAR;
}

// 물속에서 빛이 들어오는 방향 (수면에서 굴절)
vec3 underwaterLight() {
  vec3 L = lightDirection();
  vec3 inside = refract(-L, vec3(0.0, 1.0, 0.0), 1.0 / uWaterIor);
  return -inside;
}

// 물속 한 점에 닿는 해빛 (수면 빛무늬, 물 흡수, 물고기 그림자)
vec3 underwaterSun(vec3 p, bool fishShadow) {
  vec3 Lw = underwaterLight();
  float depth = max(uWater - p.y, 0.0);
  float path = depth / max(Lw.y, 0.2);
  vec2 at = p.xz + Lw.xz * path;
  vec3 light = uLightColor * 0.85 * exp(-uWaterAbsorb * path) * causticAt(at, depth);
  if (fishShadow) {
    for (int i = 0; i < 2; i++) {
      vec3 fp = uFishPos[i];
      float s = (fp.y - p.y) / max(Lw.y, 0.2);
      if (s <= 0.0) continue;
      vec3 q = p + Lw * s - fp;
      vec3 f = uFishDir[i];
      float along = dot(q, f);
      float across = length(q - f * along);
      float shadow = exp(-(along * along) / 0.006 - (across * across) / 0.0015);
      light *= 1.0 - 0.55 * shadow * smoothstep(0.0, 0.08, s) / (1.0 + s * 3.0);
    }
  }
  return light;
}

vec3 underwaterAmbient(vec3 n) {
  return uSkyColor * (0.45 + 0.35 * n.y) * exp(-uWaterAbsorb * 0.4) + uHazeColor * 0.6;
}

vec3 shadeLife(vec3 p, vec3 rd, int mat, vec3 local) {
  vec3 n = lifeNormal(p);
  vec3 v = -rd;
  vec3 Lw = underwaterLight();
  vec3 sun = underwaterSun(p, mat == MAT_PLANT);
  if (mat == MAT_EYE) {
    vec3 base = vec3(0.01);
    return pbrDirect(n, v, Lw, base, 0.0, 0.12, sun) + base * underwaterAmbient(n) + vec3(0.02) * pow(max(dot(reflect(rd, n), Lw), 0.0), 60.0) * sun;
  }
  vec3 base = vec3(0.0);
  float roughness = 0.5;
  float translucent = 0.0;
  if (mat == MAT_PLANT) {
    float s = clamp((p.y - uGravel) / uPlants.z, 0.0, 1.0);
    base = uPlantColor * (0.7 + 0.6 * s);
    roughness = 0.6;
    translucent = 0.6;
  } else if (mat == MAT_FIN) {
    base = uFinColor;
    float rays = 0.8 + 0.2 * sin(atan(local.y, local.x + 0.1) * 40.0);
    base *= rays;
    roughness = 0.5;
    translucent = 0.9;
  } else {
    // 비늘: 배는 밝고, 비늘 무늬로 반짝인다
    float belly = smoothstep(0.01, -0.035, local.y);
    base = mix(uFishColor, uBellyColor, belly);
    vec2 sc = vec2(local.x * 90.0, local.y * 90.0 + step(0.5, fract(local.x * 45.0)) * 0.5);
    float scale = smoothstep(0.25, 0.5, length(fract(sc) - 0.5));
    base *= 0.92 + 0.1 * scale;
    roughness = 0.28 + 0.15 * scale;
    translucent = 0.25;
  }
  vec3 color = pbrDirect(n, v, Lw, base, 0.0, roughness, sun);
  // 얇은 지느러미·잎은 빛을 뒤로 통과시킨다.
  color += base * sun * translucent * 0.35 * max(-dot(n, Lw), 0.0);
  color += base * underwaterAmbient(n);
  return color;
}

vec3 shadeGravel(vec3 p, vec3 rd) {
  float id;
  float h = gravelHeight(p.xz, id);
  float idx;
  float e = 0.002;
  float hx = gravelHeight(p.xz + vec2(e, 0.0), idx);
  float hz = gravelHeight(p.xz + vec2(0.0, e), idx);
  vec3 n = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
  vec3 base = id < 0.45 ? uGravelA : (id < 0.75 ? uGravelB : (id < 0.9 ? vec3(0.75, 0.72, 0.66) : vec3(0.05, 0.05, 0.06)));
  base *= 0.75 + 0.5 * hash12(vec2(id * 91.0, 4.0));
  base *= 0.85 + 0.3 * surfaceNoise(p * 160.0);
  // 알 사이 틈은 어둡다.
  float rim = smoothstep(0.0, 0.012, h - uGravel - 0.012 * sin(p.x * 3.0 + 1.0) - 0.012 * cos(p.z * 2.5));
  vec3 sun = underwaterSun(p, true);
  vec3 color = pbrDirect(n, -rd, underwaterLight(), base, 0.0, 0.42, sun) * mix(0.4, 1.0, rim);
  color += base * underwaterAmbient(n) * mix(0.25, 1.0, rim);
  return color;
}

// ---------------------------------------------------------------- 광선 따라가기

float iorOf(int medium) {
  return medium == GLASS ? uGlassIor : (medium == WATER ? uWaterIor : 1.0);
}

vec3 trace(vec3 ro, vec3 rd) {
  vec3 T = vec3(1.0);
  vec3 C = vec3(0.0);
  int medium = AIR;
  float cutInner = sqrt(max(uInner * uInner - uCut * uCut, 0.0));
  float cutOuter = sqrt(max(uOuter * uOuter - uCut * uCut, 0.0));
  float rWater = waterRadius();

  for (int bounce = 0; bounce < 14; bounce++) {
    if (max(T.r, max(T.g, T.b)) < 0.01) return C;
    float tHit = FAR;
    vec3 n = vec3(0.0, 1.0, 0.0);
    int next = -1;
    bool surface = false;

    vec2 so = sphereHit(ro, rd, uOuter);
    vec2 si = sphereHit(ro, rd, uInner);

    if (medium == AIR) {
      // 유리 겉면·안쪽 면 (잘린 입구 아래만), 입구 테두리, 수면
      for (int k = 0; k < 4; k++) {
        float t = k == 0 ? so.x : (k == 1 ? so.y : (k == 2 ? si.x : si.y));
        if (t > 1e-4 && t < tHit) {
          vec3 p = ro + rd * t;
          if (p.y < uCut) {
            tHit = t;
            n = p / length(p);
            next = GLASS;
          }
        }
      }
      if (abs(rd.y) > 1e-5) {
        float t = (uCut - ro.y) / rd.y;
        vec3 p = ro + rd * t;
        float r = length(p.xz);
        if (t > 1e-4 && t < tHit && r > cutInner && r < cutOuter) {
          tHit = t;
          n = vec3(0.0, 1.0, 0.0);
          next = GLASS;
        }
      }
      if (rd.y < 0.0 && ro.y > uWater) {
        float t = (uWater - ro.y) / rd.y;
        vec3 p = ro + rd * t;
        if (t > 1e-4 && t < tHit && length(p.xz) < rWater) {
          tHit = t;
          next = WATER;
          surface = true;
        }
      }
      if (next < 0) return C + T * room(ro, rd, bounce == 0 ? 1.0 : 0.6);
    } else if (medium == GLASS) {
      if (so.y > 1e-4) {
        tHit = so.y;
        vec3 p = ro + rd * tHit;
        n = p / length(p);
        next = AIR;
      }
      if (si.x > 1e-4 && si.x <= si.y && si.x < tHit) {
        vec3 p = ro + rd * si.x;
        if (p.y < uCut) {
          tHit = si.x;
          n = p / length(p);
          next = p.y < uWater ? WATER : AIR;
        }
      }
      if (rd.y > 1e-5) {
        float t = (uCut - ro.y) / rd.y;
        vec3 p = ro + rd * t;
        float r = length(p.xz);
        if (t > 1e-4 && t < tHit && r > cutInner - 0.002 && r < cutOuter + 0.002) {
          tHit = t;
          n = vec3(0.0, 1.0, 0.0);
          next = AIR;
        }
      }
      if (next < 0) return C + T * room(ro, rd, 0.0);
      T *= exp(-uGlassAbsorb * tHit);
    } else {
      if (si.y > 1e-4) {
        tHit = si.y;
        vec3 p = ro + rd * tHit;
        n = p / length(p);
        next = GLASS;
      }
      if (rd.y > 1e-5) {
        float t = (uWater - ro.y) / rd.y;
        if (t > 1e-4 && t < tHit) {
          tHit = t;
          next = AIR;
          surface = true;
        }
      }
      // 물속 물체
      int mat;
      vec3 local;
      float tLife = marchLife(ro, rd, min(tHit, 3.0), mat, local);
      float tGravel = marchGravel(ro, rd, min(tHit, tLife));
      float tObject = min(tLife, tGravel);
      float travel = min(tObject, tHit);
      if (travel >= FAR) return C + T * room(ro, rd, 0.0);
      float haze = 1.0 - exp(-uWaterHaze * travel);
      vec3 absorb = exp(-uWaterAbsorb * travel);
      C += T * haze * uHazeColor;
      T *= absorb * (1.0 - haze);
      if (tObject < tHit) {
        vec3 p = ro + rd * tObject;
        vec3 color = tGravel < tLife ? shadeGravel(p, rd) : shadeLife(p, rd, mat, local);
        return C + T * color;
      }
    }

    vec3 p = ro + rd * tHit;
    if (surface) n = waterNormal(p.xz);
    vec3 facing = dot(n, rd) < 0.0 ? n : -n;
    float cosi = -dot(facing, rd);
    float eta = iorOf(medium) / iorOf(next);
    float F = fresnel(cosi, eta);
    vec3 refl = reflect(rd, facing);
    if (F >= 1.0) {
      // 전반사: 같은 물질 안에서 되튄다.
      rd = refl;
      ro = p + rd * 2e-4;
      continue;
    }
    vec3 refr = refract(rd, facing, eta);
    C += T * F * room(p, refl, bounce == 0 ? 1.0 : 0.0);
    T *= 1.0 - F;
    rd = normalize(refr);
    ro = p + rd * 2e-4;
    medium = next;
  }
  return C + T * room(ro, rd, 0.0);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * uResolution.y);
  vec3 rd = normalize(uCamForward + (uCamRight * uv.x + uCamUp * uv.y) * uTanHalfFov);
  vec3 color = trace(uCamPos, rd) * uExposure;
  color = linearToSrgb(acesFilm(color));
  // 띠 무늬를 흩는 아주 작은 떨림
  color += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  fragColor = vec4(color, 1.0);
}
