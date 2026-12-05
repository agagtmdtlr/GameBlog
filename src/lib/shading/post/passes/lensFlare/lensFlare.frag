// 렌즈 플레어 모듈 (lib/shading/post) 2단계: 밝은 점 그림(uBright, 밉맵)에서 플레어 빛을 모은다. 플레어 해상도의 타깃에 그린다.
//   별빛: 밝은 점마다 uRays 갈래의 줄기. 이 픽셀에서 줄기 반대 방향으로 거슬러 표본을 모은다. 끝으로 갈수록 가늘게 줄고 무지개빛이 섞인다.
//   번짐: 밉맵 몇 단을 더한 부드러운 빛.
//   고스트: 화면 가운데를 지나 반대쪽에 맺는 흐린 원들(무지개빛), 고리: 가운데 둘레의 색이 갈라진 빛 고리.
// 이 단계는 화면에 내지 않으므로 체인 머리말을 쓰지 않는다 (index.ts가 precision, vUv, fragColor를 붙인다).

#define RAY_STEPS 24
#define MAX_RAYS 12
#define MAX_GHOSTS 8

uniform sampler2D uBright;
uniform float uAspect;       // 폭 / 높이
uniform int uRays;
uniform float uRayAngle;     // 라디안
uniform float uRayLength;    // 화면 높이에 대한 몫
uniform float uRayIntensity;
uniform float uRayRainbow;
uniform float uGlow;
uniform int uGhostCount;
uniform float uGhostSpacing;
uniform float uGhostIntensity;
uniform float uHaloWidth;
uniform float uHaloIntensity;
uniform float uChroma;

// 홀로그램처럼 분홍 → 하늘 → 보라 → 민트로 도는 파스텔 무지개 (0~1 한 바퀴)
vec3 holoHue(float t) {
  return 0.55 + 0.45 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

float edgeFade(vec2 uv) {
  vec2 d = abs(uv - 0.5) * 2.0;
  return 1.0 - smoothstep(0.8, 1.0, max(d.x, d.y));
}

void main() {
  vec3 color = vec3(0.0);

  // 별빛 줄기
  if (uRayIntensity > 0.0 && uRayLength > 0.0) {
    vec3 rays = vec3(0.0);
    for (int k = 0; k < MAX_RAYS; k++) {
      if (k >= uRays) break;
      float a = uRayAngle + 6.28318 * float(k) / float(uRays);
      vec2 dir = vec2(cos(a) / uAspect, sin(a)) * uRayLength;
      for (int i = 1; i <= RAY_STEPS; i++) {
        float s = float(i) / float(RAY_STEPS);
        float w = pow(1.0 - s, 3.0);
        vec3 c = textureLod(uBright, vUv - dir * s, 0.0).rgb;
        rays += c * w * mix(vec3(1.0), holoHue(s * 1.3 + float(k) * 0.17), uRayRainbow * s);
      }
    }
    color += rays * uRayIntensity / float(RAY_STEPS) * 3.0;
  }

  // 번짐
  if (uGlow > 0.0) {
    vec3 glow = textureLod(uBright, vUv, 1.0).rgb + textureLod(uBright, vUv, 2.5).rgb + textureLod(uBright, vUv, 4.0).rgb;
    color += glow * uGlow;
  }

  // 고스트: 화면 가운데를 지나는 선 위에 맺는다.
  vec2 flip = vec2(1.0) - vUv;
  vec2 toCenter = (vec2(0.5) - flip) * uGhostSpacing;
  if (uGhostIntensity > 0.0) {
    vec3 ghosts = vec3(0.0);
    for (int i = 0; i < MAX_GHOSTS; i++) {
      if (i >= uGhostCount) break;
      vec2 uv = flip + toCenter * float(i);
      float w = pow(edgeFade(uv) * max(0.0, 1.0 - length(vec2(0.5) - uv) / 0.75), 2.0);
      ghosts += textureLod(uBright, uv, 3.0 + float(i) * 0.5).rgb * w * holoHue(float(i) / max(1.0, float(uGhostCount)) + 0.1);
    }
    color += ghosts * uGhostIntensity;
  }

  // 고리: 반대쪽 점에서 가운데 쪽으로 고리 반지름만큼. 빨강은 바깥, 파랑은 안쪽.
  if (uHaloIntensity > 0.0) {
    vec2 toward = vec2(0.5) - flip;
    vec2 unit = length(toward * vec2(uAspect, 1.0)) > 1e-4 ? normalize(toward * vec2(uAspect, 1.0)) / vec2(uAspect, 1.0) : vec2(0.0);
    vec2 base = flip + unit * uHaloWidth;
    float w = pow(edgeFade(base) * max(0.0, 1.0 - length(vec2(0.5) - base) / 0.75), 4.0);
    vec3 halo = vec3(
      textureLod(uBright, flip + unit * uHaloWidth * (1.0 + uChroma), 3.0).r,
      textureLod(uBright, base, 3.0).g,
      textureLod(uBright, flip + unit * uHaloWidth * (1.0 - uChroma), 3.0).b
    );
    color += halo * w * uHaloIntensity;
  }

  fragColor = vec4(color, 1.0);
}
