precision highp float;

// 옛날 캠코더 화면. 이미 그려진 장면 위에 미리 곱한 색으로 덮는다 (결과 = 이 색 + 장면 × (1 - 알파)).
// 아래에서 위로 바랜 색, 비네트, 주사선, 밝기 떨림, 트래킹 띠, 필름 그레인을 겹치고, 맨 위에 뷰파인더 HUD를 그린다.
// HUD는 기준 화면(1280 × 720)의 단위(uUnit 픽셀)로 놓는다. `q`가 HUD 단위 좌표(왼쪽 아래 원점)다.

uniform vec2 uResolution;
uniform float uUnit;
uniform float uTime;      // 녹화 시간 (씬 시간)
uniform float uClock;     // 실제 시계. 그레인과 떨림은 일시 정지해도 움직인다.
uniform float uRecOn;
uniform float uExposure;
uniform sampler2D uAtlas;
uniform vec4 uTextScreen[5]; // 글자 칸의 화면 자리 (픽셀: x, y, 폭, 높이)
uniform vec4 uTextAtlas[5];  // 글자 칸의 아틀라스 자리 (u0, v0, u1, v1)
uniform float uMargin;
uniform vec2 uGrain;         // 세기, 알갱이 크기(픽셀)
uniform float uScanline;
uniform float uVignette;
uniform vec4 uWash;          // 바랜 색, 몫
uniform float uFlicker;
uniform float uExposureKick;

out vec4 fragColor;

const float TAU = 6.2831853;

vec3 color = vec3(0.0);
float alpha = 0.0;

/** 미리 곱한 색 위에 `c`를 `a`만큼 덮는다. */
void over(vec3 c, float a) {
  color = c * a + color * (1.0 - a);
  alpha = a + alpha * (1.0 - a);
}

uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

float hash(vec2 p, float seed) {
  uvec2 u = uvec2(ivec2(p) + 65536);
  return float(pcg(u.x + pcg(u.y + pcg(uint(seed))))) / 4294967295.0;
}

/** 축에 나란한 사각형의 덮임 (가장자리 1픽셀을 부드럽게) */
float rect(vec2 q, vec2 lo, vec2 hi) {
  vec2 d = max(lo - q, q - hi);
  return clamp(0.5 - max(d.x, d.y) * uUnit, 0.0, 1.0);
}

/** `origin`에서 `dir` 쪽으로 뻗은 ㄱ자 모서리 */
float corner(vec2 q, vec2 origin, vec2 dir, vec2 arm, float width) {
  vec2 local = (q - origin) * dir;
  return max(rect(local, vec2(0.0), vec2(arm.x, width)), rect(local, vec2(0.0), vec2(width, arm.y)));
}

/** HUD의 흰 도형들 (글자 빼고) */
float hudShapes(vec2 q, vec2 size) {
  float m = uMargin;
  float s = 0.0;
  // 화면 모서리 테
  s = max(s, corner(q, vec2(m, size.y - m), vec2(1.0, -1.0), vec2(90.0, 60.0), 3.0));
  s = max(s, corner(q, vec2(size.x - m, size.y - m), vec2(-1.0, -1.0), vec2(90.0, 60.0), 3.0));
  s = max(s, corner(q, vec2(m, m), vec2(1.0, 1.0), vec2(90.0, 60.0), 3.0));
  s = max(s, corner(q, vec2(size.x - m, m), vec2(-1.0, 1.0), vec2(90.0, 60.0), 3.0));

  // 가운데 조준: 작은 모서리 넷과 +
  vec2 c = size * 0.5;
  for (int i = 0; i < 4; i++) {
    vec2 sgn = vec2(i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0);
    s = max(s, corner(q, c + sgn * vec2(34.0, 26.0), -sgn, vec2(14.0), 2.0));
  }
  s = max(s, rect(q, c - vec2(8.0, 1.0), c + vec2(8.0, 1.0)));
  s = max(s, rect(q, c - vec2(1.0, 8.0), c + vec2(1.0, 8.0)));

  // 왼쪽 노출 눈금과 표시 (번개가 치면 위로 튄다)
  float x0 = m + 4.0;
  s = max(s, rect(q, vec2(x0, c.y - 80.0), vec2(x0 + 2.0, c.y + 80.0)));
  for (int i = 0; i <= 16; i++) {
    float y = c.y - 80.0 + float(i) * 10.0;
    float len = i % 4 == 0 ? 16.0 : 9.0;
    s = max(s, rect(q, vec2(x0, y - 1.0), vec2(x0 + len, y + 1.0)));
  }
  float ym = c.y + clamp(uExposure * uExposureKick + 6.0 * sin(uTime * 0.7), -78.0, 78.0);
  float tx = q.x - (x0 + 22.0);
  float tri = clamp((tx * 0.6 - abs(q.y - ym)) * uUnit + 0.5, 0.0, 1.0) * rect(q, vec2(x0 + 22.0, ym - 8.0), vec2(x0 + 31.0, ym + 8.0));
  s = max(s, tri);

  // 왼쪽 아래 배터리 (단자는 왼쪽, 세 칸 중 두 칸)
  vec2 b = vec2(m + 27.0, m + 24.0);
  vec2 bs = vec2(40.0, 18.0);
  s = max(s, rect(q, b, b + bs) * (1.0 - rect(q, b + 2.5, b + bs - 2.5)));
  s = max(s, rect(q, b + vec2(-5.0, 5.0), b + vec2(0.0, 13.0)));
  for (int k = 1; k < 3; k++) {
    vec2 lo = b + vec2(5.0 + float(k) * 11.0, 4.5);
    s = max(s, rect(q, lo, lo + vec2(8.5, 9.0)));
  }
  return s;
}

void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 uv = p / uResolution;

  // 바랜 색: 검은 곳이 들뜨고 따뜻하게 바랜다.
  over(uWash.rgb, uWash.a);
  // 비네트
  vec2 d = (uv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
  over(vec3(0.0), smoothstep(0.35, 1.05, length(d)) * uVignette);
  // 주사선
  float period = max(2.0, 2.5 * uUnit);
  over(vec3(0.0), uScanline * (0.5 + 0.5 * sin(p.y * TAU / period)));
  // 밝기 떨림 (초당 24번 바뀐다)
  over(vec3(0.0), uFlicker * hash(vec2(3.0, 7.0), floor(uClock * 24.0)));
  // 천천히 위로 흘러가는 희미한 트래킹 띠
  float band = fract(uClock * 0.06) * 1.3 - 0.15;
  float tracking = exp(-pow((uv.y - band) / 0.012, 2.0));
  over(vec3(1.0), tracking * 0.06 * hash(vec2(floor(p.x / 3.0), floor(p.y / 2.0)), floor(uClock * 30.0)));
  // 필름 그레인: 두 해시의 평균이라 가운데에 몰린다. 프레임마다 바뀐다.
  vec2 cell = floor(p / uGrain.y);
  float seed = floor(uClock * 30.0);
  float n = hash(cell, seed) + hash(cell + 101.0, seed + 17.0) - 1.0;
  over(vec3(step(0.0, n)), abs(n) * uGrain.x);

  // HUD: 그림자, 흰 도형, 글자, REC 점
  vec2 q = p / uUnit;
  vec2 size = uResolution / uUnit;
  float shadow = hudShapes(q - vec2(1.5, -1.5), size);
  over(vec3(0.0), shadow * 0.4);
  over(vec3(0.96), hudShapes(q, size));
  for (int i = 0; i < 5; i++) {
    vec4 r = uTextScreen[i];
    vec2 t = (p - r.xy) / r.zw;
    if (t.x < 0.0 || t.y < 0.0 || t.x > 1.0 || t.y > 1.0) continue;
    vec4 a = uTextAtlas[i];
    vec4 tex = texture(uAtlas, mix(a.xy, a.zw, t));
    over(tex.rgb, tex.a);
  }
  vec4 rec = uTextScreen[1];
  vec2 dotCenter = vec2(rec.x - 12.0 * uUnit, rec.y + rec.w * 0.5);
  float dotCover = clamp(9.0 * uUnit - length(p - dotCenter) + 0.5, 0.0, 1.0);
  float dotShadow = clamp(9.0 * uUnit - length(p - dotCenter - vec2(1.5, -1.5) * uUnit) + 0.5, 0.0, 1.0);
  over(vec3(0.0), dotShadow * 0.4 * uRecOn);
  over(vec3(0.92, 0.07, 0.05), dotCover * uRecOn);

  fragColor = vec4(color, alpha);
}
