// 화면 공간 둘레 빛 가림 모듈 (lib/shading/post). 두 단계:
// SSAO_GATHER: 가림 그림 크기(그리기 버퍼보다 작을 수 있다)로 그린다. 깊이에서 뷰 공간 자리와 면 법선을 되살리고, 법선 쪽 반구에 SAMPLES개 표본을 뿌려 다른 표면 뒤에 묻힌 몫을 센다.
//   표본 무늬는 4 × 4 픽셀마다 돌고(돌리는 각), 합치기 단계의 4 × 4 흐림이 그것을 지운다. 배경(깊이 1)은 가리지 않는다.
// SSAO_COMPOSITE: 화면 크기로 그린다. 가림 그림의 텍셀 간격으로 4 × 4 흐림(깊이가 다른 표본은 덜 섞음)을 해 무늬를 지우며 키운 뒤 선형 RGB에 곱한다. 알파는 가운데 픽셀 것 그대로다.

uniform sampler2D uDepth;
uniform mat4 uProjection;
uniform mat4 uProjectionInverse;

vec3 viewPosition(vec2 uv) {
  float depth = texture(uDepth, uv).r;
  vec4 p = uProjectionInverse * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}

#ifdef SSAO_GATHER
uniform vec2 uTexel;
uniform float uRadius;
uniform float uBias;
uniform float uPower;

const float GOLDEN_ANGLE = 2.39996323;

void main() {
  float depth = texture(uDepth, vUv).r;
  if (depth >= 1.0) {
    fragColor = vec4(1.0);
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
    float sceneZ = viewPosition(suv).z;
    // 표본 앞에 표면이 있으면 가림. 반지름보다 훨씬 앞의 표면(다른 물체)은 서서히 덜 센다
    float range = smoothstep(0.0, 1.0, uRadius / max(abs(p.z - sceneZ), 1e-5));
    occluded += step(s.z + uBias, sceneZ) * range;
  }
  float seen = pow(clamp(1.0 - occluded / float(SAMPLES), 0.0, 1.0), uPower);
  fragColor = vec4(seen, seen, seen, 1.0);
}
#endif

#ifdef SSAO_COMPOSITE
uniform sampler2D uOcclusion;
uniform float uIntensity;
uniform float uBlurDepth;
uniform vec2 uOcclusionTexel;

void main() {
  vec4 scene = screenRead(vUv);
  vec2 texel = uOcclusionTexel;
  float centerZ = viewPosition(vUv).z;
  float sum = 0.0;
  float weight = 0.0;
  for (int y = -2; y < 2; y++) {
    for (int x = -2; x < 2; x++) {
      vec2 uv = vUv + (vec2(x, y) + 0.5) * texel;
      float z = viewPosition(uv).z;
      float w = 1.0 / (1.0 + abs(z - centerZ) / max(abs(centerZ), 1e-4) * uBlurDepth);
      sum += texture(uOcclusion, uv).r * w;
      weight += w;
    }
  }
  float seen = sum / max(weight, 1e-5);
  fragColor = screenWrite(vec4(scene.rgb * mix(1.0, seen, uIntensity), scene.a));
}
#endif
