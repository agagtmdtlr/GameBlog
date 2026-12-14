// 화면 공간 둘레 빛 가림 모듈 (lib/shading/post). 세 단계 (2026-12-14 사용자 요청: 후처리 병목 줄이기):
// SSAO_GATHER: 가림 그림 크기(그리기 버퍼보다 작을 수 있다)로 그린다. 깊이에서 뷰 공간 자리와 면 법선을 되살리고, 법선 쪽 반구에 SAMPLES개 표본을 뿌려 다른 표면 뒤에 묻힌 몫을 센다.
//   표본 무늬는 4 × 4 픽셀마다 돈다(돌리는 각). 배경(깊이 1)은 가리지 않는다. R에 보이는 몫, G·B에 뷰 거리(먼 면에 대한 몫)를 16비트로 나눠 담는다.
// SSAO_BLUR: 같은 작은 크기로 4 × 4 흐림(거리가 다른 표본은 덜 섞음)을 해 무늬를 지운다. 거리는 가운데 텍셀 것을 그대로 옮긴다.
// SSAO_COMPOSITE: 화면 크기로 그린다. 둘레 작은 텍셀 넷을 쌍선형 무게와 거리 무게로 섞어 키운 뒤 선형 RGB에 곱한다. 알파는 가운데 픽셀 것 그대로다.
// 작은 그림의 텍셀은 최근접으로 읽는다 (담은 거리는 섞으면 깨진다).

uniform sampler2D uDepth;
uniform mat4 uProjectionInverse;
uniform float uFar;

vec3 viewPosition(vec2 uv) {
  float depth = texture(uDepth, uv).r;
  vec4 p = uProjectionInverse * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}

/** 뷰 공간 z만 (역투영의 z·w 행 둘만 곱한다) */
float viewZ(vec2 uv) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, texture(uDepth, uv).r * 2.0 - 1.0, 1.0);
  return dot(vec4(uProjectionInverse[0].z, uProjectionInverse[1].z, uProjectionInverse[2].z, uProjectionInverse[3].z), ndc) /
    dot(vec4(uProjectionInverse[0].w, uProjectionInverse[1].w, uProjectionInverse[2].w, uProjectionInverse[3].w), ndc);
}

/** 뷰 거리(양수)를 먼 면에 대한 몫으로 두 8비트 채널에 */
vec2 packDistance(float distance) {
  float v = clamp(distance / uFar, 0.0, 1.0) * 255.0;
  float hi = floor(v);
  return vec2(hi / 255.0, v - hi);
}

float unpackDistance(vec2 packed) {
  return (packed.x * 255.0 + packed.y) / 255.0 * uFar;
}

/** 거리 차이(가운데 거리에 대한 몫)가 클수록 덜 섞는다 */
float depthWeight(float distance, float center, float sharpness) {
  return 1.0 / (1.0 + abs(distance - center) / max(center, 1e-4) * sharpness);
}

#ifdef SSAO_GATHER
uniform mat4 uProjection;
uniform vec2 uTexel;
uniform float uRadius;
uniform float uBias;
uniform float uPower;

const float GOLDEN_ANGLE = 2.39996323;

void main() {
  float depth = texture(uDepth, vUv).r;
  if (depth >= 1.0) {
    fragColor = vec4(1.0, packDistance(uFar), 1.0);
    return;
  }
  vec3 p = viewPosition(vUv);
  // 면 법선: 좌우·위아래 중 깊이 차이가 작은 쪽 이웃으로 (물체 경계 너머를 잇지 않게)
  vec3 left = p - viewPosition(vUv - vec2(uTexel.x, 0.0));
  vec3 right = viewPosition(vUv + vec2(uTexel.x, 0.0)) - p;
  vec3 down = p - viewPosition(vUv - vec2(0.0, uTexel.y));
  vec3 up = viewPosition(vUv + vec2(0.0, uTexel.y)) - p;
  vec3 dx = abs(left.z) < abs(right.z) ? left : right;
  vec3 dy = abs(down.z) < abs(up.z) ? down : up;
  vec3 n = normalize(cross(dx, dy));
  if (dot(n, p) > 0.0) n = -n;

  // 4 × 4 픽셀마다 도는 각으로 접선 축을 돌린다
  vec2 cell = mod(gl_FragCoord.xy, 4.0);
  float spin = (cell.x * 4.0 + cell.y) / 16.0 * 6.2831853 + fract(cell.y * 0.37) * 0.4;
  vec3 helper = abs(n.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 t0 = normalize(cross(helper, n));
  vec3 b0 = cross(n, t0);
  vec3 t = t0 * cos(spin) + b0 * sin(spin);
  vec3 b = cross(n, t);

  float occluded = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float k = (float(i) + 0.5) / float(SAMPLES);
    // 반구 위 고른 방향 (높이 k), 길이는 가운데에 모이게
    float z = 1.0 - k;
    float r = sqrt(max(0.0, 1.0 - z * z));
    float a = float(i) * GOLDEN_ANGLE;
    vec3 dir = t * (cos(a) * r) + b * (sin(a) * r) + n * z;
    float len = uRadius * mix(0.15, 1.0, fract(k * 7.31 + 0.13) * fract(k * 7.31 + 0.13));
    vec3 s = p + n * uBias + dir * len;
    vec4 clip = uProjection * vec4(s, 1.0);
    vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
    if (suv.x <= 0.0 || suv.x >= 1.0 || suv.y <= 0.0 || suv.y >= 1.0) continue;
    float sceneZ = viewZ(suv);
    // 표본 앞에 표면이 있으면 가림. 반지름보다 훨씬 앞의 표면(다른 물체)은 서서히 덜 센다
    float range = smoothstep(0.0, 1.0, uRadius / max(abs(p.z - sceneZ), 1e-5));
    occluded += step(s.z + uBias, sceneZ) * range;
  }
  float seen = pow(clamp(1.0 - occluded / float(SAMPLES), 0.0, 1.0), uPower);
  fragColor = vec4(seen, packDistance(-p.z), 1.0);
}
#endif

#ifdef SSAO_BLUR
uniform sampler2D uOcclusion;
uniform vec2 uTexel;
uniform float uBlurDepth;

void main() {
  vec4 center = texture(uOcclusion, vUv);
  float centerDistance = unpackDistance(center.gb);
  float sum = 0.0;
  float weight = 0.0;
  for (int y = -2; y < 2; y++) {
    for (int x = -2; x < 2; x++) {
      vec4 tap = texture(uOcclusion, vUv + vec2(x, y) * uTexel);
      float w = depthWeight(unpackDistance(tap.gb), centerDistance, uBlurDepth);
      sum += tap.r * w;
      weight += w;
    }
  }
  fragColor = vec4(sum / max(weight, 1e-5), center.gb, 1.0);
}
#endif

#ifdef SSAO_COMPOSITE
uniform sampler2D uOcclusion;
uniform float uIntensity;
uniform float uBlurDepth;

void main() {
  vec4 scene = screenRead(vUv);
  vec2 size = vec2(textureSize(uOcclusion, 0));
  float centerDistance = texture(uDepth, vUv).r >= 1.0 ? uFar : -viewZ(vUv);
  // 둘레 작은 텍셀 넷 (쌍선형과 같은 자리)
  vec2 pos = vUv * size - 0.5;
  vec2 base = floor(pos);
  vec2 f = pos - base;
  float sum = 0.0;
  float weight = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 offset = vec2(i & 1, i >> 1);
    vec2 uv = (clamp(base + offset, vec2(0.0), size - 1.0) + 0.5) / size;
    vec4 tap = texture(uOcclusion, uv);
    vec2 bilinear = mix(1.0 - f, f, offset);
    float w = bilinear.x * bilinear.y * depthWeight(unpackDistance(tap.gb), centerDistance, uBlurDepth) + 1e-4;
    sum += tap.r * w;
    weight += w;
  }
  float seen = sum / weight;
  fragColor = screenWrite(vec4(scene.rgb * mix(1.0, seen, uIntensity), scene.a));
}
#endif
