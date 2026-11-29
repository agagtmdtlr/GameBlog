precision highp float;

// 캠코더 렌즈 후처리. 렌즈 유리에 빗방울이 맺히고 흘러내리며, 가장자리는 배럴 왜곡으로 눌리고 색이 살짝 갈라진다.
//
// 왜곡: 화면 모서리까지의 거리 제곱 r2(모서리가 1)로 가운데 기준 좌표에 배율 (1 + uEdge·r2²) / (1 + uEdge)를 곱한 곳을 읽는다
// (objects/camcorder.ts의 lensSourceScale). 모서리는 모서리를 읽어 화면 밖을 읽지 않는다.
//
// 빗방울 (2026-11-29 사용자 요청): 길이 단위가 화면 높이인 좌표 P에서 만든다. 방울 안에는 둘레의 장면이 뒤집혀 작게,
// 조금 흐리게 비치고, 가장자리는 어둡고 위쪽에 빛이 맺힌다. 겹치면 가장 진한 방울 하나만 쓴다.
// - 맺힌 방울: 격자 칸마다 확률로 생겨 자랐다가 마른다. 큰 방울과 잔 물방울 두 겹이다.
// - 흐르는 방울: 세로 줄마다 하나씩 위에서 아래로 멈칫거리며 흘러내리고(slideProgress), 위로 작은 방울 자국을 남기며,
//   지나간 자리의 맺힌 방울을 닦아 낸다.

uniform sampler2D uScene;
uniform vec2 uResolution;
uniform float uTime;
uniform float uEdge;
uniform float uChroma;
uniform vec4 uBeadNear;    // 칸 크기, 확률, 반지름 범위(칸 크기의 몫)
uniform vec4 uBeadFine;
uniform vec2 uBeadLife;    // 맺혔다 마르는 주기 범위 (초)
uniform vec4 uSlide;       // 줄 폭, 있을 확률, 자국 길이, 비추는 넓이(반지름의 배수)
uniform vec2 uSlidePeriod; // 한 번 흘러내리는 주기 범위 (초)
uniform vec2 uSlideStops;  // 멈칫거리는 횟수 범위
uniform vec2 uSlideRadius; // 흐르는 방울 반지름 범위 (줄 폭의 몫)

in vec2 vUv;
out vec4 fragColor;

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

// 지금 점을 덮는 가장 진한 방울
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

/** 흐르는 방울과 자국. 방울이 지나간 자리면 1을 돌려준다 (맺힌 방울이 닦였다). */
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
  if (above <= 0.0 || abs(P.x - slideX(column, h, P.y)) >= r) return 0.0;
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
  return 1.0;
}

/** 맺힌 방울 한 겹 */
void beads(vec2 P, vec4 cfg, float salt) {
  vec2 cell = floor(P / cfg.x);
  vec4 h = hash4(cell, salt);
  if (h.x >= cfg.y) return;
  float life = mix(uBeadLife.x, uBeadLife.y, h.y);
  float phase = fract(uTime / life + h.z);
  float grow = smoothstep(0.0, 0.15, phase) * smoothstep(1.0, 0.6, phase);
  vec4 g = hash4(cell, salt + 1.0);
  float r = cfg.x * mix(cfg.z, cfg.w, g.x) * grow;
  if (r < 1e-4) return;
  vec2 center = (cell + 0.3 + 0.4 * g.yz) * cfg.x;
  drop(P, center, vec2(r, r * 0.92));
}

/** 렌즈 왜곡과 색 번짐을 거친 장면 색 */
vec4 lensColor(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  float aspect = uResolution.x / uResolution.y;
  vec2 q = p * vec2(aspect, 1.0) / sqrt(aspect * aspect + 1.0);
  float r2 = dot(q, q);
  vec2 source = p * (1.0 + uEdge * r2 * r2) / (1.0 + uEdge);
  // 색 번짐: 빨강은 조금 바깥, 파랑은 조금 안쪽을 읽는다. 가운데는 갈라지지 않는다.
  float split = uChroma * r2;
  vec4 g = texture(uScene, source * 0.5 + 0.5);
  float red = texture(uScene, source * (1.0 + split) * 0.5 + 0.5).r;
  float blue = texture(uScene, source * (1.0 - split) * 0.5 + 0.5).b;
  return vec4(red, g.g, blue, g.a);
}

void main() {
  float aspect = uResolution.x / uResolution.y;
  vec2 P = vec2(vUv.x * aspect, vUv.y);
  if (slideLayer(P) < 0.5) {
    beads(P, uBeadNear, 3.0);
    beads(P, uBeadFine, 7.0);
  }

  vec4 color = lensColor(vUv);
  if (gMask > 0.0) {
    vec2 uv = vec2(gSample.x / aspect, gSample.y);
    // 물방울 속은 조금 흐리다.
    const float BLUR = 0.0025;
    vec3 inside = (lensColor(uv + vec2(BLUR, 0.0)).rgb + lensColor(uv - vec2(BLUR, 0.0)).rgb
      + lensColor(uv + vec2(0.0, BLUR)).rgb + lensColor(uv - vec2(0.0, BLUR)).rgb) * 0.25;
    float l = length(gDir);
    inside *= mix(1.0, 0.45, smoothstep(0.45, 1.0, l));
    inside += 0.35 * smoothstep(0.32, 0.0, length(gDir - vec2(-0.3, 0.4)));
    color.rgb = mix(color.rgb, inside, gMask);
  }
  fragColor = color;
}
