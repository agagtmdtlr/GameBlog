// 디퍼드 G버퍼 값 싸기·풀기 (lib/shading/deferred, docs/lib/deferred.md). 쓰는 쪽(G버퍼 그리기)과 읽는 쪽(조명 패스)이 함께 쓴다.
// 한 값만 갖는 성분(거칠기·금속성·환경 빛 세기·표시)은 한 텍스처의 채널을 나눠 쓴다.

// 단위 법선 → 팔면체 펼침 두 값 (-1 ~ 1). 반정밀 실수 두 채널이면 반사광에 계단이 보이지 않는다.
vec2 gbufferEncodeNormal(vec3 n) {
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.xy;
  if (n.z < 0.0) e = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return e;
}

vec3 gbufferDecodeNormal(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-n.z, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.y += n.y >= 0.0 ? -t : t;
  return normalize(n);
}

// 바탕색 (선형, 0 ~ 2) → 8비트 세 채널. 제곱근으로 펴서 어두운 쪽 계단을 줄인다. 무늬·그림 밝기가 1을 조금 넘어도 잘리지 않는다.
vec3 gbufferEncodeBase(vec3 base) {
  return sqrt(clamp(base * 0.5, 0.0, 1.0));
}

vec3 gbufferDecodeBase(vec3 stored) {
  return stored * stored * 2.0;
}

// 스스로 내는 빛 (선형, 0 ~ 8) → 8비트 RGBM: 색 / 배율, 알파 배율.
vec4 gbufferEncodeEmissive(vec3 emissive) {
  float m = clamp(max(max(emissive.r, emissive.g), max(emissive.b, 1e-6)) / 8.0, 0.0, 1.0);
  m = ceil(m * 255.0) / 255.0;
  return m > 0.0 ? vec4(clamp(emissive / (m * 8.0), 0.0, 1.0), m) : vec4(0.0);
}

vec3 gbufferDecodeEmissive(vec4 stored) {
  return stored.rgb * stored.a * 8.0;
}

// 환경 빛 세기 (0 ~ 2) ↔ 8비트 한 채널
float gbufferEncodeEnv(float intensity) {
  return clamp(intensity * 0.5, 0.0, 1.0);
}

float gbufferDecodeEnv(float stored) {
  return stored * 2.0;
}

// 표시 비트: 0 그림자, 1 빛 가림 그림, 2 화면 빛. 8비트 한 채널에 값 / 255로 담는다.
float gbufferFlags(bool shadow, bool lightMask, bool screenLights) {
  return ((shadow ? 1.0 : 0.0) + (lightMask ? 2.0 : 0.0) + (screenLights ? 4.0 : 0.0)) / 255.0;
}

bool gbufferFlag(float flags, int bit) {
  return mod(floor(flags * 255.0 + 0.5) / exp2(float(bit)), 2.0) >= 1.0;
}
