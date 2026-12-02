// 필름 룩 모듈 (lib/shading/post, display). 이미 그려진 화면 위에 미리 곱한 색으로 덮는다 (결과 = 이 색 + 화면 × (1 - 알파)).
// 아래에서 위로 바랜 색, 비네트, 주사선, 밝기 떨림, 트래킹 띠, 필름 그레인을 겹친다. 값은 화면 출력값 기준이다.
// 머리말(createPassMaterial)이 uResolution, vUv, fragColor를 준다.

uniform float uClock;        // 실제 시계. 그레인과 떨림은 일시 정지해도 움직인다.
uniform float uUnit;         // 주사선 단위 (픽셀)
uniform vec2 uGrain;         // 세기, 알갱이 크기(픽셀)
uniform float uScanline;
uniform float uVignette;
uniform vec4 uWash;          // 바랜 색, 몫
uniform float uFlicker;
uniform vec2 uTracking;      // 세기, 빠르기(화면 높이/초)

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
  float band = fract(uClock * uTracking.y) * 1.3 - 0.15;
  float tracking = exp(-pow((uv.y - band) / 0.012, 2.0));
  over(vec3(1.0), tracking * uTracking.x * hash(vec2(floor(p.x / 3.0), floor(p.y / 2.0)), floor(uClock * 30.0)));
  // 필름 그레인: 두 해시의 평균이라 가운데에 몰린다. 프레임마다 바뀐다.
  vec2 cell = floor(p / uGrain.y);
  float seed = floor(uClock * 30.0);
  float n = hash(cell, seed) + hash(cell + 101.0, seed + 17.0) - 1.0;
  over(vec3(step(0.0, n)), abs(n) * uGrain.x);

  fragColor = vec4(color, alpha);
}
