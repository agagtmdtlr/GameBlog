// 렌즈 플레어 모듈 (lib/shading/post) 1단계: 밝은 점 그림. 플레어 해상도의 타깃에 그리며, 원본 4 × 4 픽셀을 4번의 이중 선형 표본으로 모아
// 작은 하이라이트가 줄인 그림에서 빠지지 않게 한다. 가장 밝은 채널이 문턱을 넘는 만큼 빛을 남긴다 (선형 RGB).
// 머리말(createPassMaterial)이 uInput, vUv, fragColor, screenRead를 준다. 이 단계는 화면에 내지 않으므로 screenWrite를 쓰지 않는다.

uniform vec2 uSourceTexel; // 원본 한 픽셀 (uv)
uniform float uThreshold;
uniform float uSoftness;

vec3 bright(vec2 uv) {
  vec3 c = screenRead(uv).rgb;
  float peak = max(c.r, max(c.g, c.b));
  return c * smoothstep(uThreshold, uThreshold + uSoftness, peak);
}

void main() {
  vec2 o = uSourceTexel;
  vec3 sum = bright(vUv + vec2(-o.x, -o.y)) + bright(vUv + vec2(o.x, -o.y)) + bright(vUv + vec2(-o.x, o.y)) + bright(vUv + vec2(o.x, o.y));
  // 4 픽셀 중 하나만 밝아도 흐려지지 않게 평균 대신 가장 밝은 쪽에 무게를 준다.
  fragColor = vec4(sum * 0.5, 1.0);
}
