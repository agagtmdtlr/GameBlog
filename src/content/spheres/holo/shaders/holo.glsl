// 홀로그램 들판의 재질 (구체 들판 sphere.frag, shape.frag의 `#include <spheres/material>` 자리에 들어간다, graphics/holoLook.ts).
// 모든 개체가 녹은 호일 같은 무지개빛 크롬이다 (2026-12-05 사용자 요청, 홀로그래픽 호일 참고 그림).
//   물결: 개체 자기 좌표의 비틀린 사인 물결이 높이가 되고, 화면 미분(surfaceBump)으로 법선을 구긴다. 물결은 천천히 흐른다.
//   무지개빛: 보는 각(1 - N·V)과 물결 높이가 색 고리(분홍 → 하늘 → 보라 → 민트)의 자리를 정한다 (얇은 막 간섭 흉내).
//   반사: 검은 우주라 비칠 것이 없어서, 반사 방향으로 읽는 절차 스튜디오(빛 띠 + 위쪽 밝음)를 둔다. 크롬이 무지개빛으로 물든다.
//   반짝임: 직사광의 날카로운 정반사. 톤 매핑에서 흰색으로 포화해 렌즈 플레어(스크린 패스)가 이 점을 고른다.
// 앞에 shading/color, shading/surface 조각이 있어야 한다. id, clusterSrgb는 개체마다 색 자리를 흩는 데만 쓴다.

uniform float uHoloTime;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform float uRippleScale;   // 월드 한 단위에 물결 몇 개
uniform float uRippleDepth;   // 법선을 구기는 세기
uniform float uRippleFlow;    // 물결이 흐르는 빠르기
uniform float uFilmAngle;     // 가운데 → 가장자리로 색 고리가 몇 바퀴 도나
uniform float uFilmRipple;    // 물결 높이가 색을 미는 몫
uniform float uFilmSaturation;
uniform vec3 uFilmSilver;     // 색이 빠진 곳의 은빛 (선형)
uniform float uEnvIntensity;
uniform float uEnvStripes;    // 반사 속 빛 띠 수
uniform float uSpecPower;
uniform float uSpecIntensity;
uniform float uDiffuse;

// 홀로그램 호일의 색 고리 (0~1 한 바퀴): 분홍 → 보라 → 하늘 → 민트 → 연노랑 → 분홍. 노랑·초록은 짧게 지나간다.
vec3 holoHue(float t) {
  const vec3 PINK = vec3(1.0, 0.18, 0.62);
  const vec3 LAVENDER = vec3(0.45, 0.28, 1.0);
  const vec3 CYAN = vec3(0.12, 0.7, 1.0);
  const vec3 MINT = vec3(0.35, 1.0, 0.75);
  const vec3 CREAM = vec3(1.0, 0.85, 0.6);
  float x = fract(t) * 5.0;
  float f = smoothstep(0.0, 1.0, fract(x));
  int i = int(x);
  if (i == 0) return mix(PINK, LAVENDER, f);
  if (i == 1) return mix(LAVENDER, CYAN, f);
  if (i == 2) return mix(CYAN, MINT, f);
  if (i == 3) return mix(MINT, CREAM, f);
  return mix(CREAM, PINK, f);
}

// 녹아 흐른 듯한 물결 높이 (대략 -1.5 ~ 1.5)
float holoRipple(vec3 p, float t) {
  vec3 q = p + 0.55 * vec3(sin(p.y * 1.3 + t), sin(p.z * 1.1 - t * 0.7), sin(p.x * 1.7 + t * 0.5));
  q += 0.35 * vec3(sin(q.z * 2.3 - t * 0.6), sin(q.x * 2.1 + t * 0.4), sin(q.y * 1.9 + t * 0.8));
  return sin(q.x * 1.6 + q.y * 0.7) * cos(q.y * 1.4 - q.z * 0.9) + 0.5 * sin(q.z * 2.7 + q.x * 1.1);
}

// 반사 방향으로 본 스튜디오: 어두운 바탕에 비스듬한 빛 띠와 위쪽 밝음
float holoStudio(vec3 r) {
  float stripes = pow(0.5 + 0.5 * sin(r.y * uEnvStripes + r.x * 1.7 + r.z * 0.6), 3.0);
  float top = smoothstep(-0.2, 0.9, r.y);
  float side = pow(max(0.0, dot(r, normalize(vec3(-0.8, 0.1, 0.5)))), 4.0);
  return 0.06 + stripes * 0.7 + top * 0.55 + side * 0.8;
}

vec3 shadeFieldMaterial(int id, vec3 clusterSrgb, vec3 n, vec3 v, vec3 worldPos, vec3 localPos, vec3 localNormal) {
  vec3 p = localPos * uRippleScale;
  float h = holoRipple(p, uHoloTime * uRippleFlow);
  // 물결이 화면에서 픽셀보다 잘아지면(멀거나 작은 개체) 구김을 빼서 반짝이가 깜빡이지 않게 한다.
  float footprint = length(fwidth(p));
  float keep = 1.0 - smoothstep(0.25, 0.9, footprint);
  n = surfaceBump(n, worldPos, h, keep * uRippleDepth / uRippleScale);

  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float seed = dot(clusterSrgb, vec3(0.31, 0.53, 0.71)) + float(id) * 0.137;
  float phase = uFilmAngle * (1.0 - ndv) + uFilmRipple * h * keep + seed + uHoloTime * 0.02;
  vec3 film = mix(uFilmSilver, holoHue(phase), uFilmSaturation);

  vec3 r = reflect(-v, n);
  float fresnel = mix(0.55, 1.0, pow(1.0 - ndv, 5.0));
  vec3 color = film * holoStudio(r) * uEnvIntensity * fresnel;
  color += film * uDiffuse * max(dot(n, uLightDir), 0.0) * uLightColor;
  // 정반사 반짝임은 흰빛에 가깝게 (조금만 물든다)
  float spec = pow(max(dot(r, uLightDir), 0.0), uSpecPower) * uSpecIntensity;
  color += mix(vec3(1.0), film, 0.25) * uLightColor * spec;
  return color;
}
