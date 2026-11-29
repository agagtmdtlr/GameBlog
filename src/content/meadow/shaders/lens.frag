precision highp float;

// 캠코더 렌즈 후처리. 젖은 렌즈 너머로 장면이 흐리게 보이고, 렌즈 유리에 빗방울이 맺히고 흘러내리며,
// 가장자리는 배럴 왜곡으로 눌리고 색이 살짝 갈라진다.
//
// 왜곡: 화면 모서리까지의 거리 제곱 r2(모서리가 1)로 가운데 기준 좌표에 배율 (1 + uEdge·r2²) / (1 + uEdge)를 곱한 곳을 읽는다
// (objects/camcorder.ts의 lensSourceScale). 모서리는 모서리를 읽어 화면 밖을 읽지 않는다.
//
// 맺힌 방울은 사용자가 준 셰이더를 옮겨 고친 것이다 (2026-11-29 사용자 요청):
//   "Rain drops on screen" — Author: Élie Michel, License: CC BY 3.0, July 2017 (Shadertoy ldSBWW)
//   고친 것: iChannel0 → 렌즈 왜곡을 거친 장면(uScene), iChannel1 → 생성한 RGBA 노이즈(uNoise),
//   격자 크기를 픽셀 대신 화면 높이 720 기준으로 잼, 흐림 밉맵 단계도 720 기준, 흐르는 방울이 닦은 자리는 건너뜀.
// 흐르는 방울과 그 자국은 이 프로젝트에서 더한 것이다: 세로 줄마다 하나씩 위에서 아래로 멈칫거리며(slideProgress) 흘러내리고,
// 지나간 자리를 닦아 그 자리는 또렷하고 맺힌 방울이 없다.

uniform sampler2D uScene;
uniform sampler2D uNoise;
uniform vec2 uResolution;
uniform float uTime;
uniform float uEdge;
uniform float uChroma;
uniform vec4 uBead;        // 흐림(밉맵 단계), 격자 밀도, 켜질 확률 기울기, 굴절
uniform float uBeadLayers;
uniform vec4 uSlide;       // 줄 폭, 있을 확률, 자국 길이, 비추는 넓이(반지름의 배수)
uniform vec2 uSlidePeriod; // 한 번 흘러내리는 주기 범위 (초)
uniform vec2 uSlideStops;  // 멈칫거리는 횟수 범위
uniform vec2 uSlideRadius; // 흐르는 방울 반지름 범위 (줄 폭의 몫)

in vec2 vUv;
out vec4 fragColor;

const float TAU = 6.2831853;

uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

/** 칸 번호와 소금으로 0~1 값 넷 */
vec4 hash4(vec2 cell, float salt) {
  uint a = pcg(uint(int(cell.x) + 4096) + pcg(uint(int(cell.y) + 4096) + pcg(uint(salt))));
  uint b = pcg(a);
  uint c = pcg(b);
  uint d = pcg(c);
  return vec4(uvec4(a, b, c, d)) / 4294967295.0;
}

/** 렌즈 왜곡과 색 번짐을 거친 장면 색. `lod`는 흐림 밉맵 단계다. */
vec4 lensColor(vec2 uv, float lod) {
  vec2 p = uv * 2.0 - 1.0;
  float aspect = uResolution.x / uResolution.y;
  vec2 q = p * vec2(aspect, 1.0) / sqrt(aspect * aspect + 1.0);
  float r2 = dot(q, q);
  vec2 source = p * (1.0 + uEdge * r2 * r2) / (1.0 + uEdge);
  // 색 번짐: 빨강은 조금 바깥, 파랑은 조금 안쪽을 읽는다. 가운데는 갈라지지 않는다.
  float split = uChroma * r2;
  vec4 g = textureLod(uScene, source * 0.5 + 0.5, lod);
  float red = textureLod(uScene, source * (1.0 + split) * 0.5 + 0.5, lod).r;
  float blue = textureLod(uScene, source * (1.0 - split) * 0.5 + 0.5, lod).b;
  return vec4(red, g.g, blue, g.a);
}

// ---- 흐르는 방울 ----

float gMask = 0.0;
vec2 gSample = vec2(0.0); // 방울이 비추는 자리 (P 좌표)
vec2 gDir = vec2(0.0);    // 방울 가운데에서의 상대 위치 (테두리가 길이 1)

void drop(vec2 P, vec2 center, vec2 radius) {
  vec2 d = (P - center) / radius;
  float l = length(d);
  if (l >= 1.0) return;
  float m = smoothstep(1.0, 0.82, l);
  if (m <= gMask) return;
  gMask = m;
  gSample = center - d * radius.y * uSlide.w;
  gDir = d;
}

float slideProgress(float u, float stops) {
  float x = clamp(u, 0.0, 1.0) * stops;
  float s = min(floor(x), stops - 1.0);
  float f = x - s;
  return (s + f * f * (3.0 - 2.0 * f)) / stops;
}

/** 흐르는 방울 줄이 높이 y에서 지나는 가로 자리. 조금씩 구불거린다. */
float slideX(float column, vec4 h, float y) {
  return (column + 0.5 + 0.2 * (h.w - 0.5)) * uSlide.x + 0.1 * uSlide.x * sin(y * 23.0 + h.x * 40.0);
}

/** 흐르는 방울과 자국을 놓고, 방울이 닦은 정도(0~1)를 돌려준다. 막 지나간 자리일수록 1에 가깝다. */
float slideLayer(vec2 P) {
  float column = floor(P.x / uSlide.x);
  vec4 h = hash4(vec2(column, 0.0), 11.0);
  vec4 k = hash4(vec2(column, 0.0), 23.0);
  if (k.w >= uSlide.y) return 0.0;
  float period = mix(uSlidePeriod.x, uSlidePeriod.y, h.x);
  float stops = floor(mix(uSlideStops.x, uSlideStops.y + 1.0, k.x));
  float y = 1.15 - 1.3 * slideProgress(fract(uTime / period + h.y), stops);
  float r = uSlide.x * mix(uSlideRadius.x, uSlideRadius.y, k.y);
  drop(P, vec2(slideX(column, h, y), y), vec2(r, r * 1.2));

  float above = P.y - y;
  float dx = abs(P.x - slideX(column, h, P.y));
  if (above <= 0.0 || dx >= r) return 0.0;
  if (above < uSlide.z) {
    float step = r * 1.1;
    float ty = floor(P.y / step);
    vec4 t = hash4(vec2(column, ty), 37.0);
    float cy = (ty + 0.5) * step;
    if (t.x < 0.65 && cy > y + r) {
      float fade = 1.0 - (cy - y) / uSlide.z;
      float tr = r * (0.2 + 0.25 * t.y) * fade;
      drop(P, vec2(slideX(column, h, cy) + (t.z - 0.5) * r * 0.5, cy), vec2(tr));
    }
  }
  // 줄 가운데일수록, 막 지나간 자리일수록 깨끗하다. 위로 갈수록(오래전에 지나감) 다시 흐려진다.
  return smoothstep(r, r * 0.5, dx) * (1.0 - smoothstep(0.0, 0.8, above));
}

void main() {
  vec2 u = vUv;
  float aspect = uResolution.x / uResolution.y;
  float wipe = slideLayer(vec2(u.x * aspect, u.y));

  // 젖은 렌즈: 방울 밖은 흐리다 (밉맵 단계를 화면 높이 720 기준으로 맞춘다). 흐르는 방울이 닦은 자리는 또렷하다.
  float blur = max(0.0, uBead.x + log2(uResolution.y / 720.0));
  vec4 color = lensColor(u, blur * (1.0 - wipe));

  // 맺힌 방울 (Élie Michel의 셰이더). 겹마다 격자에서 사인 무늬의 봉우리가 방울이 되고, 큰 겹이 작은 겹을 덮는다.
  if (wipe < 0.3) {
    vec2 n = texture(uNoise, u * 0.1).rg; // 방울 모양을 흔드는 변위
    vec2 grid = vec2(720.0 * aspect, 720.0) * uBead.y;
    for (float r = uBeadLayers; r > 0.0; r--) {
      vec2 x = grid * r;
      vec2 p = TAU * u * x + (n - 0.5) * 2.0;
      vec2 s = sin(p);
      // 방울마다 같은 값을 읽도록 칸 좌표를 반올림한다. r: 켜질지, g: 위상, b: 빠르기
      vec4 d = texture(uNoise, round(u * x - 0.25) / x);
      // 방울 모양과 사라짐: 생기면서 가장 크고, 주기의 절반 동안 작아져 사라진다.
      float t = (s.x + s.y) * max(0.0, 1.0 - fract(uTime * (d.b + 0.1) + d.g) * 2.0);
      if (d.r < (uBeadLayers + 1.0 - r) * uBead.z && t > 0.5) {
        vec3 v = normalize(-vec3(cos(p), mix(0.2, 2.0, t - 0.5)));
        // 방울 속은 법선만큼 비껴 또렷하게 읽는다 (원본의 "가난한 굴절").
        color = lensColor(u - v.xy * uBead.w, 0.0);
      }
    }
  }

  // 흐르는 방울: 둘레의 장면이 뒤집혀 작게 비치고, 테두리가 어둡고 위쪽에 빛이 맺힌다.
  if (gMask > 0.0) {
    vec4 inside = lensColor(vec2(gSample.x / aspect, gSample.y), 0.5);
    float l = length(gDir);
    inside.rgb *= mix(1.0, 0.45, smoothstep(0.45, 1.0, l));
    inside.rgb += 0.35 * smoothstep(0.32, 0.0, length(gDir - vec2(-0.3, 0.4)));
    color.rgb = mix(color.rgb, inside.rgb, gMask);
  }
  fragColor = color;
}
