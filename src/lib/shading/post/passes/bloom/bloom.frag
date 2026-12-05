// 블룸 모듈 (lib/shading/post). 세 셰이더를 이 파일에 함께 둔다 (index.ts가 #define으로 하나를 고른다).
//   BLOOM_PREFILTER: 입력(화면)의 4 × 4 픽셀을 이중 선형 4번으로 모아 반 크기로 줄이고, 문턱·무릎을 넘는 빛만 남긴다.
//                    체인 머리말(createPassMaterial)이 uInput, screenRead를 준다.
//   BLOOM_DOWN: 한 단을 반으로 줄인다 (13탭 필터, 깜빡임이 적다).
//   BLOOM_UP: 작은 단을 텐트 필터(9탭)로 키워 이 단의 줄인 그림에 더한다. 맨 위 단이 모든 단의 합이다.
// 마지막 합치기는 index.ts의 COMPOSITE다.

#ifdef BLOOM_PREFILTER
uniform vec2 uSourceTexel;
uniform float uThreshold;
uniform float uKnee;

vec3 prefilter(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  float soft = clamp(peak - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  return c * max(soft, peak - uThreshold) / max(peak, 1e-4);
}

void main() {
  vec2 o = uSourceTexel;
  vec3 c = screenRead(vUv + vec2(-o.x, -o.y)).rgb + screenRead(vUv + vec2(o.x, -o.y)).rgb
         + screenRead(vUv + vec2(-o.x, o.y)).rgb + screenRead(vUv + vec2(o.x, o.y)).rgb;
  fragColor = vec4(prefilter(c * 0.25), 1.0);
}
#endif

#ifdef BLOOM_DOWN
uniform sampler2D uSource;
uniform vec2 uTexel; // 원본 단 한 픽셀

vec3 tap(vec2 offset) {
  return texture(uSource, vUv + offset * uTexel).rgb;
}

void main() {
  vec3 center = tap(vec2(0.0));
  vec3 inner = tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0));
  vec3 cross4 = tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, -2.0)) + tap(vec2(0.0, 2.0));
  vec3 corners = tap(vec2(-2.0, -2.0)) + tap(vec2(2.0, -2.0)) + tap(vec2(-2.0, 2.0)) + tap(vec2(2.0, 2.0));
  fragColor = vec4(center * 0.125 + inner * 0.125 + cross4 * 0.0625 + corners * 0.03125, 1.0);
}
#endif

#ifdef BLOOM_UP
uniform sampler2D uSource; // 키울 작은 단 (이미 그 아래 단들을 더한 것)
uniform sampler2D uBase;   // 이 단의 줄인 그림
uniform vec2 uTexel;       // 작은 단 한 픽셀
uniform float uRadius;

vec3 tap(vec2 offset) {
  return texture(uSource, vUv + offset * uTexel * uRadius).rgb;
}

void main() {
  vec3 tent = tap(vec2(0.0)) * 4.0
            + (tap(vec2(-1.0, 0.0)) + tap(vec2(1.0, 0.0)) + tap(vec2(0.0, -1.0)) + tap(vec2(0.0, 1.0))) * 2.0
            + tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0));
  fragColor = vec4(texture(uBase, vUv).rgb + tent / 16.0, 1.0);
}
#endif
