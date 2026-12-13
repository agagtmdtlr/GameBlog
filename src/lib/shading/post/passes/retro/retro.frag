// 레트로 열화 모듈 (lib/shading/post, linear, warps). 옛 비디오테이프·저화질 화면처럼 만든다:
// 줄이 옆으로 흔들리고(uJitter), 빨강·파랑이 어긋나며(uAberration), 밝기는 양옆과 조금 섞여 흐리고(uSoftness),
// 색(YIQ의 I·Q)은 오른쪽으로 끌려 번진다(uBleed). 마지막에 화면 출력값 기준으로 색 단계를 줄이고 4×4 바이어 무늬로 디더링한다.
// 밝은 곳은 1로 자르므로 체인의 linear 맨 뒤에 둔다. 입력 읽기 8번.
// 머리말(createPassMaterial)이 uInput, uResolution, vUv, fragColor, screenRead/screenWrite, srgbToLinear/linearToSrgb를 준다.

uniform float uClock;       // 실제 시계 (초)
uniform float uUnit;        // 기준 화면에 대한 배율 (filmLookUnit)
uniform float uAberration;  // 픽셀 (기준 화면)
uniform float uBleed;       // 픽셀 (기준 화면)
uniform float uSoftness;
uniform float uJitter;      // 픽셀 (기준 화면), 움직임 줄이기면 0
uniform vec3 uDither;       // 단계 수, 디더링 세기, 무늬 칸(픽셀)

// RGB → YIQ와 그 반대 (열 우선)
const mat3 RGB_TO_YIQ = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
const mat3 YIQ_TO_RGB = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
const vec3 LUMA = vec3(0.299, 0.587, 0.114);

uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

float hash(vec2 p, float seed) {
  uvec2 u = uvec2(ivec2(p) + 65536);
  return float(pcg(u.x + pcg(u.y + pcg(uint(seed))))) / 4294967295.0;
}

/** 화면 출력값(sRGB, 0~1)으로 읽는다. */
vec3 readDisplay(vec2 uv) {
  return linearToSrgb(clamp(screenRead(uv).rgb, 0.0, 1.0));
}

/** 4×4 바이어 문턱 (0~1, params.ts의 bayer4와 같다) */
float bayer4(vec2 cell) {
  ivec2 i = ivec2(mod(cell, 4.0));
  int lo = (i.x & 1) + (i.y & 1) * 2;
  int hi = ((i.x >> 1) & 1) + ((i.y >> 1) & 1) * 2;
  const int B2[4] = int[4](0, 2, 3, 1);
  return (float(B2[lo] * 4 + B2[hi]) + 0.5) / 16.0;
}

void main() {
  float dx = uUnit / uResolution.x;

  // 줄 흔들림: 두 줄(기준 화면)씩 초당 15번 옆으로 밀린다. 가끔 48줄 띠 하나가 더 크게 밀린다.
  float row = floor(gl_FragCoord.y / max(1.0, 2.0 * uUnit));
  float tick = floor(uClock * 15.0);
  float n = hash(vec2(row, 5.0), tick) * 2.0 - 1.0;
  float kick = step(0.97, hash(vec2(floor(row / 24.0), 9.0), tick));
  vec2 uv = vUv + vec2(uJitter * dx * n * (0.3 + 2.0 * kick), 0.0);

  vec4 center = screenRead(uv);
  vec3 base = linearToSrgb(clamp(center.rgb, 0.0, 1.0));
  // 색 어긋남: 빨강은 오른쪽, 파랑은 왼쪽을 읽는다.
  float shift = uAberration * dx;
  base.r = readDisplay(uv + vec2(shift, 0.0)).r;
  base.b = readDisplay(uv - vec2(shift, 0.0)).b;
  vec3 yiq = RGB_TO_YIQ * base;

  // 흐림: 밝기만 양옆 1픽셀과 섞는다.
  float left = dot(LUMA, readDisplay(uv - vec2(dx, 0.0)));
  float right = dot(LUMA, readDisplay(uv + vec2(dx, 0.0)));
  yiq.x = mix(yiq.x, (left + yiq.x + right) / 3.0, uSoftness);

  // 색 번짐: 왼쪽 색을 끌어와 색이 오른쪽으로 번진다 (밝기는 그대로).
  float bleed = uBleed * dx;
  vec2 chroma = yiq.yz * 0.4;
  chroma += (RGB_TO_YIQ * readDisplay(uv - vec2(bleed, 0.0))).yz * 0.3;
  chroma += (RGB_TO_YIQ * readDisplay(uv - vec2(2.0 * bleed, 0.0))).yz * 0.2;
  chroma += (RGB_TO_YIQ * readDisplay(uv - vec2(3.0 * bleed, 0.0))).yz * 0.1;
  yiq.yz = chroma;

  vec3 color = clamp(YIQ_TO_RGB * yiq, 0.0, 1.0);

  // 색 단계 줄이기와 바이어 디더링 (화면 출력값 기준)
  if (uDither.x < 255.5) {
    float steps = uDither.x - 1.0;
    float offset = (bayer4(floor(gl_FragCoord.xy / uDither.z)) - 0.5) * uDither.y;
    color = clamp(floor(color * steps + 0.5 + offset) / steps, 0.0, 1.0);
  }

  fragColor = screenWrite(vec4(srgbToLinear(color), center.a));
}
